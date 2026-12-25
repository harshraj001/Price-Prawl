export type Mood = 'idle' | 'happy' | 'asleep' | 'away' | 'puzzled' | 'listen' | 'proud' | 'startled';

/** Everything a face can say. The cat moves towards it on springs. */
export interface Expression {
  /** The head: to the side, up or down, tilted, and stretched forward. */
  yaw: number;
  pitch: number;
  roll: number;
  lean: number;
  /** Where the eyes look, seen from the head. */
  gazeX: number;
  gazeY: number;
  /** How open the eyes are, from 0 to 1, and how much of a smile is in them. */
  open: number;
  smile: number;
  /** From a slit at 0 to round at 1. */
  pupil: number;
  /** Ears turned outwards. */
  earL: number;
  earR: number;
}

/** Turns "looking over there" into a mood. `lively` is 0 when nothing should move, and 1 otherwise. */
export function express(mood: Mood, looking: Expression, time: number, lively: number): Expression {
  switch (mood) {
    case 'idle':
      return looking;
    case 'happy':
      return {
        ...looking,
        smile: 1,
        open: 0,
        roll: Math.sin(time * 2.1) * 0.07 * lively,
        pitch: looking.pitch * 0.4 - 0.07 + Math.sin(time * 4.2) * 0.025 * lively,
      };
    case 'proud':
      return { ...looking, smile: 1, open: 0, pitch: -0.16 };
    case 'away': {
      // it won't look at that price, except for a quick peek
      const peek = lively * Math.max(0, Math.sin(time * 0.55) - 0.82) * 5;
      return {
        ...looking,
        yaw: 0.86 - peek * 0.55,
        pitch: -0.07,
        roll: -0.05,
        gazeX: 0.3 - peek * 0.75,
        gazeY: 0.08,
        open: 0.62 + peek * 0.4,
        pupil: 0.28,
        earL: 0.25,
      };
    }
    case 'puzzled':
      return {
        ...looking,
        roll: 0.3 + Math.sin(time * 0.9) * 0.05 * lively,
        pitch: looking.pitch - 0.03,
        pupil: 0.72,
        earR: 0.45,
      };
    case 'listen':
      return { ...looking, pupil: 0.85, lean: 0.1, earL: -0.14, earR: -0.14 };
    case 'startled':
      return { ...looking, pupil: 1, earL: 0.6, earR: 0.6 };
    case 'asleep':
      return { ...looking, yaw: 0, pitch: 0, open: 0, smile: 0, earL: 0.05, earR: 0.05 };
  }
}
