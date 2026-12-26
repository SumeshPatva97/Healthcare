/** Where the jar is and what it does. The scroll changes it, the scene reads it in each frame. */
export type Pose = {
  /** From -1 at the left edge to 1 at the right edge. */
  x: number;
  y: number;
  size: number;
  turn: number;
  tilt: number;
  /** 0 closed, 1 open with everything inside floating around it. */
  open: number;
  /** How far the small things keep away from the jar. */
  spread: number;
};

export const START: Pose = { x: 0.48, y: -0.05, size: 1.12, turn: -0.35, tilt: 0.06, open: 0, spread: 1 };
/** On a tall screen the words are at the bottom, so the jar stands above them. */
export const START_TALL: Pose = { ...START, x: 0, y: 1.84, size: 0.56 };

/** One entry for each section after the opening. */
export function posesFor(tall: boolean): Partial<Pose>[] {
  return tall
    ? [
        { x: 1.7, y: 1.9, size: 0.5, turn: 0.6, spread: 1.4 },
        { x: 0, y: 1.05, size: 0.95, turn: 1.2, tilt: 0.12, spread: 1.05 },
        { x: 0, y: 0.75, size: 0.78, turn: 2.6, tilt: 0.02, open: 1, spread: 1.25 },
        { x: 0, y: 1.05, size: 0.8, turn: Math.PI * 2 - 0.3, tilt: 0.05, open: 0, spread: 1.15 },
      ]
    : [
        { x: 1.2, y: 0.5, size: 0.8, turn: 0.5, spread: 1.3 },
        { x: -0.45, y: -0.1, size: 1.5, turn: 1.2, tilt: 0.14, spread: 1.1 },
        { x: 0.46, y: -0.4, size: 1.08, turn: 2.6, tilt: 0.03, open: 1, spread: 1.2 },
        { x: -0.45, y: -0.05, size: 1.15, turn: Math.PI * 2 - 0.3, tilt: 0.06, open: 0, spread: 1.05 },
      ];
}
