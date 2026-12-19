import type { VRM } from '@pixiv/three-vrm';
import {
  VISEME_NAMES,
  maxVisemeLevel,
  type VisemeName,
  type VisemeWeights,
} from './visemeLipsync';

const EMOTION_NAMES = [
  'neutral',
  'happy',
  'angry',
  'sad',
  'relaxed',
  'surprised',
] as const;

type ExpressionNameCandidate = string | readonly string[];

export interface VrmExpressionPart {
  name: ExpressionNameCandidate;
  intensity?: number;
  fadeMs?: number;
  holdMs?: number;
}

interface ExpressionChannel {
  current: number;
  target: number;
  fadeMs: number;
  holdUntil: number | null;
}

const MOUTH_AFFECTING_PRESETS = new Set([
  'happy',
  'joy',
  'surprised',
  'relaxed',
  'fun',
]);

export const EXPRESSION_ALIASES: Record<string, readonly string[]> = {
  happy: ['happy', 'joy', 'Joy', 'Happy'],
  sad: ['sad', 'sorrow', 'Sorrow', 'Sad'],
  angry: ['angry', 'Angry'],
  surprised: ['surprised', 'Surprised'],
  relaxed: ['relaxed', 'fun', 'Fun', 'Relaxed'],
  neutral: ['neutral', 'Neutral'],
  aa: ['aa', 'a', 'A', 'jawOpen'],
  ih: ['ih', 'i', 'I'],
  ou: ['ou', 'u', 'U'],
  ee: ['ee', 'e', 'E'],
  oh: ['oh', 'o', 'O'],
  blink: ['blink', 'Blink', 'eyeBlink', 'eyeBlinkLeft', 'eyeBlinkRight'],
};

export type VrmCapabilityId =
  | 'happy'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'relaxed'
  | 'blink'
  | 'lipsync';

export interface VrmExpressionCapability {
  id: VrmCapabilityId;
  label: string;
  supported: boolean;
  matchedName: string | null;
}

const CAPABILITY_DEFINITIONS: ReadonlyArray<{
  id: VrmCapabilityId;
  label: string;
  candidates: readonly string[];
}> = [
  { id: 'happy', label: 'Feliz', candidates: ['happy', 'joy'] },
  { id: 'sad', label: 'Triste', candidates: ['sad', 'sorrow'] },
  { id: 'angry', label: 'Brava', candidates: ['angry'] },
  { id: 'surprised', label: 'Surpresa', candidates: ['surprised'] },
  { id: 'relaxed', label: 'Relaxada', candidates: ['relaxed', 'fun'] },
  {
    id: 'blink',
    label: 'Piscar',
    candidates: ['blink', 'eyeBlink', 'eyeBlinkLeft', 'eyeBlinkRight'],
  },
  { id: 'lipsync', label: 'Lip-sync', candidates: ['aa', 'a', 'jawOpen'] },
];

export function matchExpressionName(
  available: ReadonlySet<string>,
  lowerMap: ReadonlyMap<string, string>,
  name: string,
): string | null {
  if (available.has(name)) return name;
  const lower = name.toLowerCase();
  const caseInsensitive = lowerMap.get(lower);
  if (caseInsensitive) return caseInsensitive;

  const aliases = EXPRESSION_ALIASES[lower];
  if (aliases) {
    for (const alias of aliases) {
      if (available.has(alias)) return alias;
      const aliasLower = lowerMap.get(alias.toLowerCase());
      if (aliasLower) return aliasLower;
    }
  }
  return null;
}

export function inspectVrmExpressionCapabilities(
  availableExpressions: Iterable<string>,
): VrmExpressionCapability[] {
  const names = [...availableExpressions];
  const available = new Set(names);
  const lowerMap = new Map<string, string>();
  for (const name of names) {
    const lower = name.toLowerCase();
    if (!lowerMap.has(lower)) {
      lowerMap.set(lower, name);
    }
  }

  return CAPABILITY_DEFINITIONS.map((def) => {
    let matchedName: string | null = null;
    for (const candidate of def.candidates) {
      const matched = matchExpressionName(available, lowerMap, candidate);
      if (matched) {
        matchedName = matched;
        break;
      }
    }
    return {
      id: def.id,
      label: def.label,
      supported: matchedName !== null,
      matchedName,
    };
  });
}

export class VrmExpressionController {
  readonly available: ReadonlySet<string>;

  private readonly expressionManager: NonNullable<VRM['expressionManager']>;
  private readonly availableLowerMap: ReadonlyMap<string, string>;
  private readonly binaryExpressions: ReadonlySet<string>;
  private readonly channels = new Map<string, ExpressionChannel>();
  private readonly resolvedVisemeNames: Record<VisemeName, string | null>;
  private readonly fallbackMouthName: string | null;
  private blinkWaitSeconds = 1 + Math.random() * 3;
  private blinkElapsedSeconds: number | null = null;

  autoBlink = true;

  constructor(vrm: VRM) {
    if (!vrm.expressionManager) {
      throw new Error('VRM expression manager is unavailable.');
    }

    this.expressionManager = vrm.expressionManager;
    const names = this.expressionManager.expressions.map(
      (expression) => expression.expressionName,
    );
    this.available = new Set(names);
    const binarySet = new Set<string>();
    for (const expression of this.expressionManager.expressions) {
      if ((expression as { isBinary?: boolean }).isBinary === true) {
        binarySet.add(expression.expressionName);
      }
    }
    this.binaryExpressions = binarySet;
    const lowerMap = new Map<string, string>();
    for (const name of names) {
      const lower = name.toLowerCase();
      if (!lowerMap.has(lower)) {
        lowerMap.set(lower, name);
      }
    }
    this.availableLowerMap = lowerMap;
    this.resolvedVisemeNames = {
      aa: this.resolveExpressionName(['aa', 'a', 'A', 'jawOpen']),
      ih: this.resolveExpressionName(['ih', 'i', 'I']),
      ou: this.resolveExpressionName(['ou', 'u', 'U']),
      ee: this.resolveExpressionName(['ee', 'e', 'E']),
      oh: this.resolveExpressionName(['oh', 'o', 'O']),
    };
    this.fallbackMouthName =
      this.resolvedVisemeNames.aa ??
      this.resolvedVisemeNames.oh ??
      this.resolveExpressionName(['jawOpen', 'aa', 'a', 'oh']);
  }

  /**
   * Aplica os 5 visemas vocálicos (`aa`, `ih`, `ou`, `ee`, `oh`) ao VRM.
   * Se algum visema não existir no modelo, o seu peso é redirecionado ao fallback (`aa`/`jawOpen`).
   */
  applyVisemes(visemes: VisemeWeights, fallbackMouthLevel?: number): void {
    let fallbackWeight =
      typeof fallbackMouthLevel === 'number' && Number.isFinite(fallbackMouthLevel)
        ? clamp01(fallbackMouthLevel)
        : 0;
    let hasAnyDedicatedViseme = false;

    for (const key of VISEME_NAMES) {
      const exprName = this.resolvedVisemeNames[key];
      const weight = clamp01(visemes[key]);
      if (exprName) {
        if (key !== 'aa') {
          hasAnyDedicatedViseme = true;
        }
        if (exprName === this.fallbackMouthName) {
          fallbackWeight = Math.max(fallbackWeight, weight);
        } else {
          this.expressionManager.setValue(exprName, weight);
        }
      } else if (weight > 0) {
        // Redireciona visemas ausentes para o blendshape de fallback (ex.: aa / jawOpen)
        fallbackWeight = Math.max(fallbackWeight, weight * 0.85);
      }
    }

    if (this.fallbackMouthName) {
      const effectiveFallback = hasAnyDedicatedViseme
        ? fallbackWeight
        : Math.max(fallbackWeight, maxVisemeLevel(visemes));
      this.expressionManager.setValue(this.fallbackMouthName, effectiveFallback);
    }
  }

  private matchSingleName(name: string): string | null {
    return matchExpressionName(this.available, this.availableLowerMap, name);
  }

  resolveExpressionName(candidate: ExpressionNameCandidate): string | null {
    if (typeof candidate !== 'string') {
      for (const name of candidate) {
        const matched = this.matchSingleName(name.toString());
        if (matched) return matched;
      }
      return null;
    }

    return this.matchSingleName(candidate);
  }

  set(
    candidate: ExpressionNameCandidate,
    intensity = 1,
    fadeMs = 150,
    holdMs: number | null = null,
  ): boolean {
    const name = this.resolveExpressionName(candidate);
    if (!name) {
      return false;
    }

    const channel = this.getChannel(name);
    channel.target = clamp01(intensity);
    channel.fadeMs = Math.max(1, fadeMs);
    channel.holdUntil =
      holdMs == null ? null : window.performance.now() + Math.max(0, holdMs);
    return true;
  }

  emote(
    name: string,
    intensity = 1,
    fadeMs = 250,
    holdMs: number | null = null,
  ) {
    const resolvedTarget =
      name !== 'neutral' ? this.resolveExpressionName(name) : null;

    for (const activeChannelName of this.channels.keys()) {
      if (activeChannelName !== resolvedTarget) {
        this.set(activeChannelName, 0, fadeMs);
      }
    }

    for (const emotionName of EMOTION_NAMES) {
      if (emotionName !== name) {
        this.set(emotionName, 0, fadeMs);
      }
    }

    if (name !== 'neutral') {
      this.set(name, intensity, fadeMs, holdMs);
    }
  }

  gesture(
    parts: readonly VrmExpressionPart[],
    fadeMs = 200,
    holdMs: number | null = null,
  ) {
    for (const part of parts) {
      this.set(
        part.name,
        part.intensity ?? 1,
        part.fadeMs ?? fadeMs,
        part.holdMs ?? holdMs,
      );
    }
  }

  reset(fadeMs = 200) {
    for (const name of this.channels.keys()) {
      this.set(name, 0, fadeMs);
    }
  }

  update(deltaSeconds: number, mouthWeight = 0) {
    const now = window.performance.now();

    for (const [name, channel] of this.channels) {
      if (channel.holdUntil != null && now >= channel.holdUntil) {
        channel.target = 0;
        channel.holdUntil = null;
      }

      const k = Math.min(1, (deltaSeconds * 1000) / channel.fadeMs);
      channel.current += (channel.target - channel.current) * k;
      if (Math.abs(channel.current - channel.target) < 0.001) {
        channel.current = channel.target;
      }

      // Gently soften full-face presets during wide mouth openings so lip-sync stays clear,
      // without crushing facial expressions into invisibility (or below 0.5 on isBinary VRM 1.0 models).
      let effectiveWeight = channel.current;
      if (
        mouthWeight > 0.05 &&
        MOUTH_AFFECTING_PRESETS.has(name.toLowerCase())
      ) {
        if (this.binaryExpressions.has(name)) {
          effectiveWeight = channel.current > 0.5 ? Math.max(channel.current, 0.55) : channel.current;
        } else {
          effectiveWeight = channel.current * Math.max(0.75, 1 - mouthWeight * 0.22);
        }
      }
      this.expressionManager.setValue(name, effectiveWeight);
    }

    // Pause auto-blink during momentary anime smiling eyes (happy/joy ^^) so blink doesn't fight it
    const happyName = this.resolveExpressionName('happy');
    const happyWeight =
      (happyName ? this.channels.get(happyName)?.current : 0) ?? 0;
    const suppressAutoBlink = happyWeight > 0.35;
    const blinkWeight = suppressAutoBlink ? 0 : this.updateBlink(deltaSeconds);

    const unifiedBlinkName = this.resolveExpressionName(['blink', 'eyeBlink']);
    if (unifiedBlinkName) {
      const manualBlink = this.channels.get(unifiedBlinkName);
      if (!manualBlink || manualBlink.target === 0) {
        this.expressionManager.setValue(unifiedBlinkName, blinkWeight);
      }
    } else {
      // Models without a unified blink blendshape (ARKit-style separate eyeBlinkLeft / eyeBlinkRight)
      const leftBlink = this.resolveExpressionName(['eyeBlinkLeft', 'blinkLeft']);
      const rightBlink = this.resolveExpressionName([
        'eyeBlinkRight',
        'blinkRight',
      ]);
      for (const eyeBlinkName of [leftBlink, rightBlink]) {
        if (!eyeBlinkName) continue;
        const manualEyeBlink = this.channels.get(eyeBlinkName);
        if (!manualEyeBlink || manualEyeBlink.target === 0) {
          this.expressionManager.setValue(eyeBlinkName, blinkWeight);
        }
      }
    }
  }

  private getChannel(name: string): ExpressionChannel {
    const existing = this.channels.get(name);
    if (existing) return existing;

    const channel: ExpressionChannel = {
      current: 0,
      target: 0,
      fadeMs: 150,
      holdUntil: null,
    };
    this.channels.set(name, channel);
    return channel;
  }

  private updateBlink(deltaSeconds: number): number {
    if (!this.autoBlink || this.blinkElapsedSeconds == null) {
      this.blinkWaitSeconds -= deltaSeconds;
      if (this.autoBlink && this.blinkWaitSeconds <= 0) {
        this.blinkElapsedSeconds = 0;
        this.blinkWaitSeconds = 1.5 + Math.random() * 4;
      }
    }

    if (this.blinkElapsedSeconds == null) {
      return 0;
    }

    this.blinkElapsedSeconds += deltaSeconds;
    const elapsed = this.blinkElapsedSeconds;

    if (elapsed < 0.08) return elapsed / 0.08;
    if (elapsed < 0.12) return 1;
    if (elapsed < 0.25) return 1 - (elapsed - 0.12) / 0.13;

    this.blinkElapsedSeconds = null;
    return 0;
  }
}

export type VrmOneShotAnimationName = 'laugh' | 'pout' | 'teary';

export interface VrmIdleMotion {
  parts: readonly VrmExpressionPart[];
  fadeMs: number;
  holdMs: number;
}

// Subtle closed-mouth, eyes-open idle motions (never use full-face presets
// like relaxed/surprised/happy that force the mouth open or eyes closed).
const IDLE_MOTIONS: readonly VrmIdleMotion[] = [
  {
    parts: [
      { name: 'mouthSmileLeft', intensity: 0.28 },
      { name: 'mouthSmileRight', intensity: 0.28 },
    ],
    fadeMs: 520,
    holdMs: 2100,
  },
  {
    parts: [
      { name: 'browOuterUpLeft', intensity: 0.36 },
      { name: 'browOuterUpRight', intensity: 0.26 },
      { name: 'mouthSmileLeft', intensity: 0.18 },
    ],
    fadeMs: 360,
    holdMs: 1200,
  },
  {
    parts: [
      { name: 'eyeWideLeft', intensity: 0.25 },
      { name: 'eyeWideRight', intensity: 0.25 },
      { name: 'browInnerUp', intensity: 0.22 },
    ],
    fadeMs: 280,
    holdMs: 900,
  },
];

export function pickVrmIdleMotion(
  controller: VrmExpressionController,
): VrmIdleMotion | null {
  const availableMotions = IDLE_MOTIONS.filter((motion) =>
    motion.parts.some((part) => controller.resolveExpressionName(part.name)),
  );

  if (availableMotions.length === 0) {
    return null;
  }

  return availableMotions[Math.floor(Math.random() * availableMotions.length)];
}

export async function runVrmOneShotAnimation(
  name: VrmOneShotAnimationName,
  setExpression: (
    name: ExpressionNameCandidate,
    intensity: number,
    fadeMs?: number,
  ) => void,
  isAlive: () => boolean,
) {
  if (name === 'laugh') {
    setExpression('happy', 0.85);
    for (let i = 0; i < 8 && isAlive(); i += 1) {
      setExpression('aa', i % 2 ? 0.45 : 0.12, 100);
      await sleep(130);
    }
    setExpression('aa', 0, 100);
    await sleep(450);
    if (!isAlive()) return;
    setExpression('happy', 0, 300);
    setExpression('relaxed', 0.4, 250);
    await sleep(650);
    return;
  }

  if (name === 'pout') {
    setExpression('angry', 0.8);
    setExpression('browDownLeft', 0.5);
    setExpression('browDownRight', 0.5);
    for (let i = 0; i < 3 && isAlive(); i += 1) {
      setExpression('mouthPucker', 0.7, 120);
      await sleep(260);
      setExpression('mouthPucker', 0.25, 120);
      await sleep(220);
    }
    await sleep(500);
    return;
  }

  for (let value = 0.2; value <= 0.85 && isAlive(); value += 0.16) {
    setExpression('sad', value, 140);
    setExpression('browInnerUp', value, 140);
    await sleep(180);
  }
  for (let i = 0; i < 3 && isAlive(); i += 1) {
    setExpression(['blink', 'eyeBlinkLeft', 'eyeBlinkRight'], 1, 60);
    await sleep(110);
    setExpression(['blink', 'eyeBlinkLeft', 'eyeBlinkRight'], 0, 80);
    await sleep(140);
  }
  if (!isAlive()) return;
  setExpression('mouthFrownLeft', 0.45, 160);
  setExpression('mouthFrownRight', 0.45, 160);
  await sleep(1000);
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
