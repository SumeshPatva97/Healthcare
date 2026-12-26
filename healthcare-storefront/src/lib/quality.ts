// Decides how much 3D a device gets. This file must stay free of Three.js, because every page loads it.

export const LEVELS = ["static", "low", "balanced", "high"] as const;
export type Quality = (typeof LEVELS)[number];
export type QualityChoice = "auto" | Quality;

export type DeviceFacts = {
  webgl2: boolean;
  /** Name of the graphics hardware, or empty when the browser hides it. */
  renderer: string;
  maxTexture: number;
  /** Gigabytes, or undefined when the browser does not say. */
  memory?: number;
  cores: number;
  touch: boolean;
  reducedMotion: boolean;
  saveData: boolean;
};

const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;
const STRONG = /nvidia|geforce|rtx|radeon (?:rx|pro)|apple m\d|\barc\b/i;

/** Drawing by the processor instead of graphics hardware would make the whole page slow. */
const cannotDraw = ({ webgl2, renderer, maxTexture }: DeviceFacts) => !webgl2 || SOFTWARE.test(renderer) || maxTexture < 4096;

/** The level to start with. The scene goes lower by itself when it turns out to be too slow. */
export function chooseQuality(facts: DeviceFacts, choice: QualityChoice = "auto"): Quality {
  if (!facts.webgl2) return "static";
  // Someone who asks for 3D gets it, also on a device we would have judged too weak.
  if (choice !== "auto") return choice;
  const { memory = 4, cores, touch, renderer, maxTexture } = facts;
  if (cannotDraw(facts) || facts.reducedMotion || facts.saveData || memory <= 2 || cores <= 2) return "static";
  if (touch) return memory >= 8 && cores >= 8 && maxTexture >= 8192 ? "balanced" : "low";
  if (cores <= 4 || memory < 4) return "low";
  return STRONG.test(renderer) && cores >= 8 && maxTexture >= 16384 ? "high" : "balanced";
}

export const oneLower = (quality: Quality): Quality => LEVELS[Math.max(0, LEVELS.indexOf(quality) - 1)]!;
export const lowest = (a: Quality, b: Quality): Quality => (LEVELS.indexOf(a) < LEVELS.indexOf(b) ? a : b);

function readFacts(): DeviceFacts {
  const { deviceMemory, connection, hardwareConcurrency } = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const facts: DeviceFacts = {
    webgl2: false, renderer: "", maxTexture: 0, memory: deviceMemory, cores: hardwareConcurrency || 4, touch: matchMedia("(pointer: coarse)").matches,
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, saveData: connection?.saveData === true,
  };
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!gl) return facts;
    const names = gl.getExtension("WEBGL_debug_renderer_info");
    facts.webgl2 = true;
    facts.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    facts.renderer = names ? String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    // Some privacy settings make this throw. The still picture is right then.
  }
  return facts;
}

export const QUALITY_KEY = "healtheasy-quality";
export const MOTION_KEY = "healtheasy-motion";
const LIMIT_KEY = "healtheasy-quality-limit";

const read = (storage: () => Storage, key: string) => {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
};
const write = (storage: () => Storage, key: string, value: string | null) => {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    // Storage can be blocked. The choice then lasts until the page closes.
  }
};
const local = () => localStorage;
const session = () => sessionStorage;

let facts: DeviceFacts | undefined;
let choice: QualityChoice | undefined;
/** The highest level this device could hold during this visit. */
let limit: Quality | undefined;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
export const subscribeToQuality = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const isLevel = (value: unknown): value is Quality => LEVELS.includes(value as Quality);

export function getChoice(): QualityChoice {
  const saved = (choice ??= (read(local, QUALITY_KEY) as QualityChoice | null) ?? "auto");
  return isLevel(saved) ? saved : "auto";
}

export function getQuality(): Quality {
  const wanted = getChoice();
  // Without a question to the graphics hardware when the answer is already known.
  if (wanted === "static") return "static";
  const saved = (limit ??= (read(session, LIMIT_KEY) as Quality | null) ?? "high");
  return lowest(chooseQuality((facts ??= readFacts()), wanted), isLevel(saved) ? saved : "high");
}

/** Whether 3D is possible at all. For things people start themselves. */
export const canShow3D = (): boolean => (facts ??= readFacts()).webgl2;

export function setChoice(next: QualityChoice): void {
  choice = next;
  limit = "high";
  write(local, QUALITY_KEY, next === "auto" ? null : next);
  write(session, LIMIT_KEY, null);
  tell();
}

/** The scene was too slow, or the graphics hardware gave up. */
export function limitQuality(to: Quality): void {
  limit = to;
  write(session, LIMIT_KEY, to);
  tell();
}

export const isMoving = () => document.documentElement.dataset.motion !== "off";
export function setMoving(moving: boolean): void {
  if (moving) delete document.documentElement.dataset.motion;
  else document.documentElement.dataset.motion = "off";
  write(local, MOTION_KEY, moving ? null : "off");
  tell();
}
/** Runs before the page is painted, together with the script for the theme. */
export const motionScript = `try{if(localStorage.getItem("${MOTION_KEY}")==="off")document.documentElement.dataset.motion="off"}catch{}`;
