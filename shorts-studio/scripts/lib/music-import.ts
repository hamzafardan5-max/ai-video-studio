import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';

const {Midi} = createRequire(import.meta.url)('@tonejs/midi') as typeof import('@tonejs/midi');

export type Marker = {time: number; midi?: number; strength: number};

export function midiMarkers(bytes: Uint8Array, trackIndex?: number): Marker[] {
  const song = new Midi(bytes);
  if (trackIndex !== undefined && !song.tracks[trackIndex]) throw new Error(`MIDI track ${trackIndex} does not exist (${song.tracks.length} tracks).`);
  const tracks = trackIndex === undefined ? song.tracks : [song.tracks[trackIndex]];
  const melodic = tracks.filter((track) => !track.instrument.percussion);
  if (!melodic.length) throw new Error('No melodic MIDI tracks selected. Track indexes are zero-based.');
  return melodic.flatMap((track) => track.notes.filter((note) => note.midi >= 21 && note.midi <= 108)
    .map((note) => ({time: note.time, midi: note.midi, strength: note.velocity})));
}

export function thinMarkers(markers: Marker[], gap: number): Marker[] {
  const sorted = markers.slice().sort((a, b) => a.time - b.time || (b.midi ?? 0) - (a.midi ?? 0) || b.strength - a.strength);
  const selected: Marker[] = [];
  for (const marker of sorted) {
    const prev = selected.at(-1);
    if (!prev || marker.time - prev.time >= gap - 1e-7) selected.push(marker);
  }
  return selected;
}

export function detectOnsets(file: string, start: number, length: number, grid?: {bpm: number; phase: number}): Marker[] {
  const hz = 22_050;
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe',
    '-ss', String(start), '-i', file, '-t', String(length), '-map', '0:a:0', '-ac', '1', '-ar', String(hz), '-f', 'f32le', 'pipe:1'],
  {timeout: 60_000, maxBuffer: 24 * 1024 * 1024});
  if (result.error || result.status !== 0) throw new Error(`FFmpeg could not decode audio: ${result.error?.message ?? result.stderr.toString().trim()}`);
  const samples = result.stdout.length / 4;
  if (grid) {
    const markers: Marker[] = [];
    for (let t = grid.phase; t < samples / hz; t += 60 / grid.bpm) markers.push({time: start + t, strength: 1});
    return markers;
  }
  const hop = Math.round(hz / 100);
  let low = 0, mid = 0;
  let previous = [0, 0, 0];
  const novelty: number[] = [];
  for (let i = 0; i + hop <= samples; i += hop) {
    let bass = 0, body = 0, treble = 0;
    for (let j = i; j < i + hop; j++) {
      const x = result.stdout.readFloatLE(j * 4);
      low += 0.048 * (x - low);
      mid += 0.30 * (x - mid);
      bass += low ** 2;
      body += (mid - low) ** 2;
      treble += (x - mid) ** 2;
    }
    const energy = [bass, body, treble].map((v) => Math.log1p(80 * Math.sqrt(v / hop)));
    novelty.push(energy.reduce((sum, value, band) => sum + Math.max(0, value - previous[band]), 0));
    previous = energy;
  }
  const markers: Marker[] = [];
  const peak = novelty.reduce((max, v) => Math.max(v, max), 0);
  novelty.forEach((strength, i) => {
    const neighbors = novelty.slice(Math.max(0, i - 12), i + 13).sort((a, b) => a - b);
    if (strength < Math.max(0.035, 0.09 * peak, 2.6 * neighbors[Math.floor(neighbors.length / 2)]) ||
      strength <= (novelty[i - 1] ?? -1) || strength < (novelty[i + 1] ?? -1)) return;
    markers.push({time: start + i * hop / hz, strength});
  });
  return thinMarkers(markers, 0.09);
}
