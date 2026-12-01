import type {Cue, DrumName} from './types';

const NOTE_INDEX: Record<string, number> = {
  C: 0, 'C#': 1, DB: 1, D: 2, 'D#': 3, EB: 3, E: 4, F: 5, 'F#': 6, GB: 6,
  G: 7, 'G#': 8, AB: 8, A: 9, 'A#': 10, BB: 10, B: 11,
};

export const DRUMS: readonly DrumName[] = ['kick', 'snare', 'hat', 'clap', 'bass'];

export function noteToMidi(note: string): number {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(note.trim());
  if (!m) throw new Error(`Invalid note "${note}". Use scientific pitch like C5, F#4, Bb3.`);
  const key = m[1].toUpperCase() + (m[2] === '#' ? '#' : m[2] === 'b' ? 'B' : '');
  return (Number(m[3]) + 1) * 12 + NOTE_INDEX[key];
}

export const midiToFreq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/**
 * Pattern tokens (one per step, `stepBeats` apart):
 *   "C5", "F#4"       -> Melody Rod playing that note
 *   "kick" | "snare" | "hat" | "clap" | "bass" -> Beat Peg
 *   "E5/+7", "C6/-5"  -> Curved Pitch-Glide Slide starting at E5, bending +7 / -5 semitones
 *   "." or ""         -> rest (leave rests after slides so the ball can roll)
 */
export function buildCues(opts: {
  bpm: number;
  pattern: string[];
  startBeat?: number;
  stepBeats?: number;
}): Cue[] {
  const {bpm, pattern, startBeat = 2, stepBeats = 1} = opts;
  const beat = 60 / bpm;
  const cues: Cue[] = [];
  pattern.forEach((raw, i) => {
    const token = raw.trim();
    if (!token || token === '.') return;
    const time = Number(((startBeat + i * stepBeats) * beat).toFixed(4));
    if ((DRUMS as readonly string[]).includes(token)) {
      cues.push({time, kind: 'peg', drum: token as DrumName});
    } else if (token.includes('/')) {
      const [note, glideRaw] = token.split('/');
      noteToMidi(note);
      const glide = Number(glideRaw);
      if (!Number.isFinite(glide)) throw new Error(`Invalid glide token "${token}"`);
      cues.push({time, kind: 'slide', note, glide});
    } else {
      noteToMidi(token);
      cues.push({time, kind: 'rod', note: token});
    }
  });
  return cues;
}
