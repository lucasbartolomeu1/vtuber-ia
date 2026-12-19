import { AnimationClip } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VRM } from '@pixiv/three-vrm';
import {
  VRMAnimationLoaderPlugin,
  createVRMAnimationClip,
  type VRMAnimation,
} from '@pixiv/three-vrm-animation';

export interface VrmaTestRequest {
  id: number;
  url: string;
  fileName: string;
}

/**
 * Carrega um arquivo `.vrma` (por URL ou Object URL) e cria um `AnimationClip`
 * estabilizado (removendo translação de `hips.position` para evitar deslocar o avatar).
 * Em caso de falha ou arquivo inválido, retorna `null` para manter fallback limpo ao procedural.
 */
export async function loadVrmaAnimationClip(
  url: string,
  vrm: VRM,
): Promise<AnimationClip | null> {
  if (!url || !vrm) return null;

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser));

  try {
    const gltf = await loader.loadAsync(url);
    const vrmAnimations = gltf.userData.vrmAnimations as
      | VRMAnimation[]
      | undefined;
    const animation = vrmAnimations?.[0];
    if (!animation) {
      return null;
    }

    const rawClip = createVRMAnimationClip(
      animation,
      vrm as unknown as Parameters<typeof createVRMAnimationClip>[1],
    );
    const hipsNodeName = vrm.humanoid?.getNormalizedBoneNode('hips')?.name;
    const stabilizedTracks = hipsNodeName
      ? rawClip.tracks.filter((track) => track.name !== `${hipsNodeName}.position`)
      : rawClip.tracks;

    return new AnimationClip(rawClip.name, rawClip.duration, stabilizedTracks);
  } catch (error) {
    console.warn('Falha ao carregar animação .vrma opcional:', error);
    return null;
  }
}
