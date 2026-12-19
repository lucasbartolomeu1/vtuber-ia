export const DEFAULT_AVATAR_ID = 'default-miko';

export type BuiltInAvatarGender = 'Feminino' | 'Masculino' | 'Estilizado';

export interface BuiltInAvatarMetadata {
  id: string;
  name: string;
  shortName: string;
  fileName: string;
  sizeBytes: number;
  vrmVersion: '0.x' | '1.0';
  gender: BuiltInAvatarGender;
  description: string;
  author: string;
  licenseName: string;
  licenseUrl: string;
  sourceUrl: string;
  creditRequired: boolean;
  creditNote: string;
  verifiedAt: string;
  defaultPersonalityId: string;
}

export const BUILT_IN_AVATARS: readonly BuiltInAvatarMetadata[] = [
  {
    id: DEFAULT_AVATAR_ID,
    name: 'Miko (padrão)',
    shortName: 'Miko',
    fileName: 'miko.vrm',
    sizeBytes: 25_189_204,
    vrmVersion: '0.x',
    gender: 'Feminino',
    description: 'Avatar oficial do AITuber OnAir com blendshapes ARKit completos.',
    author: 'Yuki Shindo (AITuber OnAir)',
    licenseName: 'Miko Character Usage Guidelines',
    licenseUrl: 'https://miko.aituberonair.com/#terms',
    sourceUrl: 'https://miko.aituberonair.com/#terms',
    creditRequired: false,
    creditNote:
      'Redistribuição permitida como parte integrante do app; crédito recomendado sem implicar afiliação oficial.',
    verifiedAt: '18/12/2026',
    defaultPersonalityId: 'miko-animada',
  },
  {
    id: 'default-vrm1-sample',
    name: 'Luna — VRM1 Sample',
    shortName: 'Luna',
    fileName: 'vrm1-sample.vrm',
    sizeBytes: 10_776_032,
    vrmVersion: '1.0',
    gender: 'Feminino',
    description: 'Modelo oficial de amostra VRM 1.0 da pixiv Inc. com movimentos suaves.',
    author: 'pixiv Inc.',
    licenseName: 'VRM Public License 1.0',
    licenseUrl: 'https://vrm.dev/licenses/1.0/',
    sourceUrl:
      'https://github.com/vrm-c/vrm-specification/tree/master/samples/VRM1_Constraint_Twist_Sample',
    creditRequired: false,
    creditNote:
      'Uso pessoal/comercial, redistribuição e modificação permitidos pela VRM Public License 1.0.',
    verifiedAt: '18/12/2026',
    defaultPersonalityId: 'luna-calma',
  },
  {
    id: 'default-seed-san',
    name: 'Seed-san',
    shortName: 'Seed-san',
    fileName: 'seed-san.vrm',
    sizeBytes: 10_917_800,
    vrmVersion: '1.0',
    gender: 'Estilizado',
    description: 'Avatar oficial de amostra VRM 1.0 da VirtualCast com visual estilizado/tech.',
    author: 'VirtualCast, Inc.',
    licenseName: 'VRM Public License 1.0',
    licenseUrl: 'https://vrm.dev/licenses/1.0/',
    sourceUrl:
      'https://github.com/vrm-c/vrm-specification/tree/master/samples/Seed-san',
    creditRequired: true,
    creditNote:
      'Crédito obrigatório a VirtualCast, Inc. conforme metadado VRM Public License 1.0.',
    verifiedAt: '18/12/2026',
    defaultPersonalityId: 'kaori-sarcastica',
  },
  {
    id: 'default-sakurada-fumiriya',
    name: 'Sakurada Fumiriya (Masculino)',
    shortName: 'Sakurada Fumiriya',
    fileName: 'sakurada-fumiriya.vrm',
    sizeBytes: 19_342_280,
    vrmVersion: '0.x',
    gender: 'Masculino',
    description: 'Avatar masculino oficial de amostra do VRoid Studio Beta em domínio público.',
    author: 'pixiv Inc. (VRoid Studio Beta Sample)',
    licenseName: 'CC0 1.0 Universal (Domínio Público)',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    sourceUrl: 'https://vroid.pixiv.help/hc/en-us/articles/4402614652569',
    creditRequired: false,
    creditNote:
      'Domínio público (CC0 1.0): uso em live, comercial, redistribuição e modificação totalmente livres.',
    verifiedAt: '18/12/2026',
    defaultPersonalityId: 'ren-descontraido',
  },
  {
    id: 'default-arthur-rocketbox',
    name: 'Arthur — Rocketbox (Homem mais velho)',
    shortName: 'Arthur',
    fileName: 'arthur-rocketbox.vrm',
    sizeBytes: 11_932_400,
    vrmVersion: '0.x',
    gender: 'Masculino',
    description:
      'Avatar masculino mais velho da biblioteca Microsoft Rocketbox (Male Adult 03) com expressões ARKit e visual realista.',
    author: 'Microsoft Rocketbox (conversão VRM por Shapeweld)',
    licenseName: 'MIT License (Copyright (c) 2020 Microsoft)',
    licenseUrl:
      'https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE.md',
    sourceUrl: 'https://shapeweld.com/free-vrm-models/rocketbox-male-adult-03',
    creditRequired: true,
    creditNote:
      'Licença MIT (Copyright (c) 2020 Microsoft): uso em live, comercial, redistribuição e modificação permitidos mantendo o aviso de copyright. Conversão VRM 0.x por shapeweld.com com grupo Surprised adicionado a partir dos blendshapes ARKit nativos.',
    verifiedAt: '18/12/2026',
    defaultPersonalityId: 'arthur-veterano',
  },
] as const;

export const DEFAULT_BUILT_IN_AVATAR: BuiltInAvatarMetadata =
  BUILT_IN_AVATARS[0];

export function getBuiltInAvatarById(
  id: string | undefined | null,
): BuiltInAvatarMetadata | undefined {
  if (!id) return undefined;
  return BUILT_IN_AVATARS.find((avatar) => avatar.id === id);
}

export function isBuiltInAvatarId(id: string | undefined | null): boolean {
  return Boolean(getBuiltInAvatarById(id));
}

function getBaseUrl(): string {
  return (import.meta.env && import.meta.env.BASE_URL) || '/';
}

export function getBuiltInAvatarUrl(
  avatarOrId: BuiltInAvatarMetadata | string,
): string {
  const avatar =
    typeof avatarOrId === 'string'
      ? (getBuiltInAvatarById(avatarOrId) ?? DEFAULT_BUILT_IN_AVATAR)
      : avatarOrId;
  return `${getBaseUrl()}avatar/${avatar.fileName}`;
}

export function getBuiltInAvatarSelectLabel(
  avatar: BuiltInAvatarMetadata,
): string {
  if (avatar.id === DEFAULT_AVATAR_ID) {
    return `${avatar.name} · Feminino · VRM ${avatar.vrmVersion}`;
  }
  if (avatar.name.includes(`(${avatar.gender})`)) {
    return `${avatar.name} · VRM ${avatar.vrmVersion}`;
  }
  return `${avatar.name} · ${avatar.gender} · VRM ${avatar.vrmVersion}`;
}
