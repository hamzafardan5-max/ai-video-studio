/**
 * Audio engine for musical shorts pipeline
 * Handles both live Tone.js preview and deterministic offline rendering
 */

import * as Tone from 'tone';
import { PhysicsEvent, AUDIO_CONFIG, FRAME_COUNT, FIXED_DT, SAMPLE_RATE } from './config';

export interface AudioEvent {
  time: number;
  type: 'melody' | 'kick' | 'snare' | 'hat' | 'slide' | 'bass';
  note?: string;
  velocity?: number;
  duration?: number;
  frequency?: number;
  frequencyEnd?: number;
  slideIndex?: number;
}

export interface ScorePlan {
  events: AudioEvent[];
  duration: number;
}

export class AudioEngine {
  private initialized: boolean = false;
  private liveMode: boolean = false;
  private scorePlan: ScorePlan | null = null;
  private melodyIndex: number = 0;
  private melodyNotes: string[] = ['A4', 'E5', 'B4', 'C5', 'A4', 'E5', 'B4', 'C5', 'A5', 'E6', 'B5', 'C6'];
  private bassNotes: string[] = ['A1', 'E2', 'B1', 'C2', 'A1', 'E2', 'B1', 'C2'];
  private bassIndex: number = 0;
  private activeSlideSynths: Map<number, Tone.FMSynth> = new Map();
  private reverb: Tone.Reverb | null = null;
  private limiter: Tone.Limiter | null = null;

  /** Initialize Tone.js audio context (requires user gesture) */
  async initialize(liveMode: boolean = true): Promise<void> {
    if (this.initialized) return;

    await Tone.start();
    this.liveMode = liveMode;

    // Master chain
    this.reverb = new Tone.Reverb({
      roomSize: AUDIO_CONFIG.reverb.roomSize,
      dampening: AUDIO_CONFIG.reverb.dampening,
      wet: AUDIO_CONFIG.reverb.wet,
    }).toDestination();

    this.limiter = new Tone.Limiter({
      threshold: AUDIO_CONFIG.limiter.threshold,
    }).toDestination();

    // Route reverb through limiter
    this.reverb.connect(this.limiter);

    // Initialize synths for live mode
    if (liveMode) {
      this.setupLiveSynths();
    }

    this.initialized = true;
  }

  private setupLiveSynths(): void {
    // Synths are created on-demand in live mode for better performance
  }

  /** Build deterministic score plan from physics events */
  buildScorePlan(events: PhysicsEvent[]): ScorePlan {
    const audioEvents: AudioEvent[] = [];
    let melodyIdx = 0;
    let bassIdx = 0;
    const slideSustainEvents: Map<number, { note: string; startTime: number }> = new Map();

    for (const event of events) {
      const time = event.time;

      switch (event.type) {
        case 'melody_rod': {
          const note = this.melodyNotes[melodyIdx % this.melodyNotes.length];
          melodyIdx++;
          // Escalate octave over time for intensity
          const octaveShift = Math.floor(time / 10);
          const escalatedNote = this.shiftOctave(note, octaveShift);
          audioEvents.push({
            time,
            type: 'melody',
            note: escalatedNote,
            velocity: 0.6 + (time / FRAME_COUNT * FIXED_DT) * 0.4,
            duration: 0.6,
          });
          // Add bass note every other melody hit
          if (melodyIdx % 2 === 0) {
            const bassNote = this.bassNotes[bassIdx % this.bassNotes.length];
            bassIdx++;
            const escalatedBass = this.shiftOctave(bassNote, octaveShift);
            audioEvents.push({
              time,
              type: 'bass',
              note: escalatedBass,
              velocity: 0.5,
              duration: 1.2,
            });
          }
          break;
        }

        case 'beat_peg': {
          const pegType = event.data.type as string;
          if (pegType === 'kick') {
            audioEvents.push({ time, type: 'kick', velocity: 0.9 });
          } else if (pegType === 'snare') {
            audioEvents.push({ time, type: 'snare', velocity: 0.7 });
          } else if (pegType === 'hat') {
            audioEvents.push({ time, type: 'hat', velocity: 0.5 });
          }
          break;
        }

        case 'pitch_slide_enter': {
          const slideIndex = event.data.slideIndex as number;
          const slideData = events.find(e => e.type === 'pitch_slide_enter' && e.data.slideIndex === slideIndex);
          // Note: we'll handle slide notes via slide_note events
          break;
        }

        case 'slide_note': {
          const slideIndex = event.data.slideIndex as number;
          const note = event.data.note as string;
          const progress = event.data.progress as number;

          // For live mode, we'd use frequency ramping
          // For offline, schedule frequency automation
          audioEvents.push({
            time,
            type: 'slide',
            note,
            frequency: Tone.Frequency(note).toFrequency(),
            velocity: 0.4 + progress * 0.3,
            duration: 0.5,
            slideIndex,
          });
          break;
        }

        case 'pitch_slide_exit': {
          // End any sustained slide notes
          break;
        }
      }
    }

    this.scorePlan = {
      events: audioEvents,
      duration: FRAME_COUNT * FIXED_DT,
    };

    return this.scorePlan;
  }

  private shiftOctave(note: string, octaves: number): string {
    const match = note.match(/^([A-G]#?)(\d+)$/);
    if (!match) return note;
    const pitch = match[1];
    const octave = parseInt(match[2]) + octaves;
    return `${pitch}${Math.max(0, Math.min(8, octave))}`;
  }

  /** Play score in live mode */
  async playLive(scorePlan: ScorePlan): Promise<void> {
    if (!this.liveMode || !this.initialized) return;

    const now = Tone.now();
    const scheduleAheadTime = 0.1;

    // Schedule all events
    for (const event of scorePlan.events) {
      const eventTime = now + event.time;
      this.scheduleLiveEvent(event, eventTime);
    }

    // Start transport
    Tone.Transport.start();
  }

  private scheduleLiveEvent(event: AudioEvent, time: number): void {
    switch (event.type) {
      case 'melody': {
        const synth = new Tone.FMSynth(AUDIO_CONFIG.melodySynth).connect(this.reverb!);
        synth.triggerAttackRelease(event.note!, event.duration!, time, event.velocity!);
        // Dispose after release
        setTimeout(() => synth.dispose(), (event.time + event.duration! + 1) * 1000);
        break;
      }
      case 'bass': {
        const synth = new Tone.MonoSynth(AUDIO_CONFIG.bassSynth).connect(this.reverb!);
        synth.triggerAttackRelease(event.note!, event.duration!, time, event.velocity!);
        setTimeout(() => synth.dispose(), (event.time + event.duration! + 1) * 1000);
        break;
      }
      case 'kick': {
        const synth = new Tone.MembraneSynth(AUDIO_CONFIG.kickSynth).connect(this.limiter!);
        synth.triggerAttackRelease('C1', '8n', time, event.velocity!);
        setTimeout(() => synth.dispose(), (event.time + 1) * 1000);
        break;
      }
      case 'snare': {
        const synth = new Tone.NoiseSynth(AUDIO_CONFIG.snareSynth).connect(this.limiter!);
        synth.triggerAttackRelease('8n', time, event.velocity!);
        setTimeout(() => synth.dispose(), (event.time + 1) * 1000);
        break;
      }
      case 'hat': {
        const synth = new Tone.NoiseSynth(AUDIO_CONFIG.hatSynth).connect(this.limiter!);
        synth.triggerAttackRelease('32n', time, event.velocity!);
        setTimeout(() => synth.dispose(), (event.time + 1) * 1000);
        break;
      }
      case 'slide': {
        const slideIndex = event.slideIndex ?? 0;
        let synth = this.activeSlideSynths.get(slideIndex);
        if (!synth) {
          synth = new Tone.FMSynth(AUDIO_CONFIG.slideSynth).connect(this.reverb!);
          this.activeSlideSynths.set(slideIndex, synth);
        }
        if (event.frequency) {
          synth.triggerAttack(event.frequency, time, event.velocity!);
          // Schedule release after duration
          setTimeout(() => {
            synth?.triggerRelease(time + (event.duration ?? 0.5));
          }, 0);
        }
        break;
      }
    }
  }

  /** Stop live playback */
  stopLive(): void {
    if (this.liveMode) {
      Tone.Transport.stop();
      Tone.Transport.cancel();
      this.activeSlideSynths.forEach(synth => {
        synth.triggerRelease();
        synth.dispose();
      });
      this.activeSlideSynths.clear();
    }
  }

  /** Render offline audio to WAV ArrayBuffer */
  async renderOffline(scorePlan: ScorePlan): Promise<ArrayBuffer> {
    // Ensure we have a valid score plan
    if (!scorePlan || scorePlan.events.length === 0) {
      return this.generateSilence(scorePlan?.duration ?? FRAME_COUNT * FIXED_DT);
    }

    // Use Tone.Offline for deterministic rendering
    const duration = scorePlan.duration;
    const sampleRate = SAMPLE_RATE;

    const audioBuffer = await Tone.Offline(async () => {
      // Create master chain for offline
      const offlineReverb = new Tone.Reverb({
        roomSize: AUDIO_CONFIG.reverb.roomSize,
        dampening: AUDIO_CONFIG.reverb.dampening,
        wet: AUDIO_CONFIG.reverb.wet,
      }).toDestination();

      const offlineLimiter = new Tone.Limiter({
        threshold: AUDIO_CONFIG.limiter.threshold,
      }).toDestination();

      offlineReverb.connect(offlineLimiter);

      // Schedule all events
      for (const event of scorePlan.events) {
        this.scheduleOfflineEvent(event, offlineReverb, offlineLimiter);
      }
    }, duration);

    // Convert to WAV
    return this.audioBufferToWav(audioBuffer);
  }

  private scheduleOfflineEvent(
    event: AudioEvent,
    reverb: Tone.Reverb,
    limiter: Tone.Limiter
  ): void {
    const time = event.time;

    switch (event.type) {
      case 'melody': {
        const synth = new Tone.FMSynth(AUDIO_CONFIG.melodySynth).connect(reverb);
        synth.triggerAttackRelease(event.note!, event.duration!, time, event.velocity!);
        break;
      }
      case 'bass': {
        const synth = new Tone.MonoSynth(AUDIO_CONFIG.bassSynth).connect(reverb);
        synth.triggerAttackRelease(event.note!, event.duration!, time, event.velocity!);
        break;
      }
      case 'kick': {
        const synth = new Tone.MembraneSynth(AUDIO_CONFIG.kickSynth).connect(limiter);
        synth.triggerAttackRelease('C1', '8n', time, event.velocity!);
        break;
      }
      case 'snare': {
        const synth = new Tone.NoiseSynth(AUDIO_CONFIG.snareSynth).connect(limiter);
        synth.triggerAttackRelease('8n', time, event.velocity!);
        break;
      }
      case 'hat': {
        const synth = new Tone.NoiseSynth(AUDIO_CONFIG.hatSynth).connect(limiter);
        synth.triggerAttackRelease('32n', time, event.velocity!);
        break;
      }
      case 'slide': {
        const synth = new Tone.FMSynth(AUDIO_CONFIG.slideSynth).connect(reverb);
        if (event.frequency && event.frequencyEnd) {
          // Frequency ramp for glide
          synth.triggerAttack(event.frequency, time, event.velocity!);
          synth.frequency.rampTo(event.frequencyEnd, event.duration ?? 0.5, time);
          synth.triggerRelease(time + (event.duration ?? 0.5));
        } else if (event.frequency) {
          synth.triggerAttackRelease(event.frequency, event.duration!, time, event.velocity!);
        }
        break;
      }
    }
  }

  private generateSilence(duration: number): ArrayBuffer {
    const sampleRate = SAMPLE_RATE;
    const numSamples = Math.ceil(duration * sampleRate);
    const buffer = new ArrayBuffer(44 + numSamples * 2 * 2); // stereo 16-bit
    const view = new DataView(buffer);

    // Write WAV header
    this.writeWavHeader(view, numSamples, sampleRate, 2, 16);

    return buffer;
  }

  private audioBufferToWav(audioBuffer: AudioBuffer): ArrayBuffer {
    const numChannels = audioBuffer.numberOfChannels;
    const sampleRate = audioBuffer.sampleRate;
    const numSamples = audioBuffer.length;
    const bytesPerSample = 2; // 16-bit
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = numSamples * blockAlign;
    const bufferSize = 44 + dataSize;

    const buffer = new ArrayBuffer(bufferSize);
    const view = new DataView(buffer);

    this.writeWavHeader(view, numSamples, sampleRate, numChannels, 16);

    // Write interleaved PCM data
    const offset = 44;
    const channelData = [];
    for (let c = 0; c < numChannels; c++) {
      channelData.push(audioBuffer.getChannelData(c));
    }

    let idx = offset;
    for (let i = 0; i < numSamples; i++) {
      for (let c = 0; c < numChannels; c++) {
        const sample = Math.max(-1, Math.min(1, channelData[c][i]));
        view.setInt16(idx, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
        idx += 2;
      }
    }

    return buffer;
  }

  private writeWavHeader(
    view: DataView,
    numSamples: number,
    sampleRate: number,
    numChannels: number,
    bitsPerSample: number
  ): void {
    const bytesPerSample = bitsPerSample / 8;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = numSamples * blockAlign;

    let offset = 0;
    const writeString = (s: string) => {
      for (let i = 0; i < s.length; i++) {
        view.setUint8(offset++, s.charCodeAt(i));
      }
    };

    // RIFF header
    writeString('RIFF');
    view.setUint32(offset, 36 + dataSize, true); offset += 4;
    writeString('WAVE');

    // fmt chunk
    writeString('fmt ');
    view.setUint32(offset, 16, true); offset += 4; // chunk size
    view.setUint16(offset, 1, true); offset += 2; // PCM format
    view.setUint16(offset, numChannels, true); offset += 2;
    view.setUint32(offset, sampleRate, true); offset += 4;
    view.setUint32(offset, byteRate, true); offset += 4;
    view.setUint16(offset, blockAlign, true); offset += 2;
    view.setUint16(offset, bitsPerSample, true); offset += 2;

    // data chunk
    writeString('data');
    view.setUint32(offset, dataSize, true); offset += 4;
  }

  /** Get current score plan */
  getScorePlan(): ScorePlan | null {
    return this.scorePlan;
  }

  /** Dispose all resources */
  dispose(): void {
    this.stopLive();
    this.reverb?.dispose();
    this.limiter?.dispose();
    this.reverb = null;
    this.limiter = null;
    this.initialized = false;
  }
}