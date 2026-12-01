import type {Cue} from './types';

const PITCHES: Record<string, number> = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function noteToMidi(note: string): number {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(note.trim());
  if (!m) throw new Error(`Invalid piano note "${note}". Use scientific pitch like C5, F#4, Bb3.`);
  const midi = (Number(m[3]) + 1) * 12 + PITCHES[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  if (midi < 21 || midi > 108) throw new Error(`Piano note "${note}" is outside A0–C8.`);
  return midi;
}

export const midiToNote = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

export function buildCues({bpm, pattern, startBeat = 2, stepBeats = 1}: {
  bpm: number; pattern: string[]; startBeat?: number; stepBeats?: number;
}): Cue[] {
  if (![bpm, startBeat, stepBeats].every(Number.isFinite) || bpm <= 0 || startBeat < 0 || stepBeats <= 0) {
    throw new Error('Expected positive bpm and stepBeats and nonnegative startBeat.');
  }
  const cues: Cue[] = [];
  pattern.forEach((raw, i) => {
    const token = raw.trim();
    if (!token || token === '.') return;
    if (/^(kick|snare|hat|clap|bass)$/i.test(token)) throw new Error(`Unsupported drum token "${token}": use a piano note, slide, or rest.`);
    const [note, suffix, extra] = token.split('/');
    if (suffix !== undefined && (extra !== undefined || !/^[+-]?\d+$/.test(suffix))) throw new Error(`Invalid slide token "${token}". Use E5/+7.`);
    cues.push({time: Number(((startBeat + i * stepBeats) * 60 / bpm).toFixed(4)), kind: suffix === undefined ? 'rod' : 'slide', note: midiToNote(noteToMidi(note))});
  });
  return cues;
}
