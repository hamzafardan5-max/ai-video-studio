import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {extname, join, resolve} from 'node:path';
import {midiToNote, noteToMidi} from '../src/engine/music';
import type {Cue} from '../src/engine/types';
import {detectOnsets, midiMarkers, thinMarkers} from './lib/music-import';
import {compDir, loadConfig, parseArgs, requireCompId} from './lib/pipeline';

const args = parseArgs();
const id = requireCompId(args);
const config = await loadConfig(id, false);
const path = args.file && args.file !== 'true' ? resolve(args.file) : null;
if (!path || !statSync(path, {throwIfNoEntry: false})?.isFile()) throw new Error('Supply an existing local file with --file=<path>.');
const size = statSync(path).size;
if (size > 256 * 1024 * 1024) throw new Error('Trim the input file below 256 MB before importing.');
const ext = extname(path).toLowerCase();
const midi = ext === '.mid' || ext === '.midi';
if (!midi && !['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus'].includes(ext)) throw new Error(`Unsupported music file extension: ${ext}`);
if (midi && (args.bpm || args.phase || args.notes)) throw new Error('--bpm, --phase and --notes apply only to audio files.');
if (!midi && args.track) throw new Error('--track applies only to MIDI files.');
if (args.phase && !args.bpm) throw new Error('--phase requires --bpm.');

function numberOption(key: string, fallback: number, min: number, max: number) {
  const value = args[key] === undefined ? fallback : Number(args[key]);
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`--${key} must be between ${min} and ${max}.`);
  return value;
}

const start = numberOption('start', 0, 0, 86_400);
const lead = numberOption('lead', 0.8, 0.3, 10);
const gap = numberOption('gap', 0.6, 0.24, 5);
const length = numberOption('length', Math.min(config.durationSec - lead - 0.35, 180), 0.1, 180);
if (lead + length > config.durationSec - 0.3) throw new Error('Import window does not fit durationSec. Shorten --length or extend the composition.');
const track = args.track === undefined ? undefined : numberOption('track', 0, 0, 65535);
if (track !== undefined && !Number.isInteger(track)) throw new Error('--track must be a zero-based integer.');
const pitches = (args.notes ?? 'C4,Eb4,G4,Bb4,D5,G4,Eb4').split(',').map(noteToMidi);
const markers = midi ? midiMarkers(readFileSync(path), track) : detectOnsets(path, start, length, args.bpm ? {
  bpm: numberOption('bpm', 0, 30, 300), phase: numberOption('phase', 0, 0, 10),
} : undefined);
const selected = thinMarkers(markers.filter(({time}) => time >= start && time < start + length), gap);
if (!selected.length) throw new Error('No usable rhythmic markers in this window. Check the file, track and trim range.');
const cues: Cue[] = selected.map(({time, midi: pitch}, i) => ({
  time: Number((time - start + lead).toFixed(4)), kind: 'rod', note: midiToNote(pitch ?? pitches[i % pitches.length]),
}));
writeFileSync(join(compDir(id), 'music.cues.json'), JSON.stringify(cues, null, 2) + '\n', {flag: args.replace === 'true' ? 'w' : 'wx'});
console.log(`[music] ${id}: ${cues.length} piano cues from ${midi ? 'tempo-aware MIDI note onsets' : args.bpm ? 'the supplied beat grid' : 'estimated audio onsets'}. Only the cue JSON is saved.`);
console.log(`[music] Next: npm run build:comp -- --comp=${id} --strict`);
