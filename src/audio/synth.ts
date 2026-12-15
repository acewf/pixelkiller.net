/**
 * The site's sounds, synthesised with Web Audio: no files, no ambient loop. Everything runs through one
 * master gain held at or below -18 dBFS. This module is loaded only once sound is turned on (sound.ts imports
 * it dynamically), so nothing here is in the first paint's bundle.
 *
 * It takes the context as an argument and uses a small structural slice of the Web Audio API, so the unit
 * tests drive it with a fake context and check the node graph, the frequencies, the durations and the gain cap.
 */

/** The master level: -20 dBFS (10^(-20/20)), under the -18 dBFS ceiling. */
export const MASTER_GAIN = 0.1;
export const MASTER_CEILING_DBFS = -18;

export const TICK = { min: 300, max: 1000, seconds: 0.05 } as const;
export const HOVER = { hz: 880, seconds: 0.03 } as const;
export const KILL = { noiseSeconds: 0.12, from: 1800, to: 200, q: 2, thudHz: 60, thudSeconds: 0.18 } as const;
/** Five rising ticks, this far apart (seconds). */
export const ASSEMBLE = { count: 5, from: 400, to: 900, gap: 0.07 } as const;

/** The slice of Web Audio the synth uses. A real AudioContext satisfies it. */
export interface ParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
}
export interface NodeLike {
  connect(destination: unknown): unknown;
}
export interface GainLike extends NodeLike {
  gain: ParamLike;
}
export interface OscillatorLike extends NodeLike {
  type: string;
  frequency: ParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}
export interface FilterLike extends NodeLike {
  type: string;
  frequency: ParamLike;
  Q: ParamLike;
}
export interface BufferSourceLike extends NodeLike {
  buffer: unknown;
  start(when?: number): void;
  stop(when?: number): void;
}
export interface ContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: unknown;
  createGain(): GainLike;
  createOscillator(): OscillatorLike;
  createBiquadFilter(): FilterLike;
  createBufferSource(): BufferSourceLike;
  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData(channel: number): Float32Array };
}

export interface Synth {
  /** `step` 0..1 along the loader: 300 Hz to 1,000 Hz. */
  tick(step?: number, at?: number): void;
  hover(at?: number): void;
  kill(at?: number): void;
  assemble(at?: number): void;
}

/** The tick's pitch for a position 0..1 along the loader. */
export const tickHz = (step: number): number => TICK.min + Math.min(1, Math.max(0, step)) * (TICK.max - TICK.min);

export function createSynth(ctx: ContextLike): Synth {
  const master = ctx.createGain();
  master.gain.value = MASTER_GAIN;
  master.connect(ctx.destination);

  let noise: ReturnType<ContextLike["createBuffer"]> | null = null;
  const noiseBuffer = () => {
    if (!noise) {
      const length = Math.ceil(ctx.sampleRate * KILL.noiseSeconds);
      noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noise;
  };

  /** One enveloped oscillator: a short attack, then a ramp to silence at the end of `seconds`. */
  const voice = (type: string, hz: number, start: number, seconds: number, peak: number) => {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, start);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(peak, start + 0.004);
    amp.gain.linearRampToValueAtTime(0, start + seconds);
    osc.connect(amp);
    amp.connect(master);
    osc.start(start);
    osc.stop(start + seconds);
  };

  const tick = (step = 0.5, at = ctx.currentTime) => voice("square", tickHz(step), at, TICK.seconds, 0.6);

  return {
    tick,
    hover: (at = ctx.currentTime) => voice("sine", HOVER.hz, at, HOVER.seconds, 0.8),
    kill(at = ctx.currentTime) {
      const src = ctx.createBufferSource();
      const band = ctx.createBiquadFilter();
      const amp = ctx.createGain();
      src.buffer = noiseBuffer();
      band.type = "bandpass";
      band.Q.value = KILL.q;
      band.frequency.setValueAtTime(KILL.from, at);
      band.frequency.exponentialRampToValueAtTime(KILL.to, at + KILL.noiseSeconds);
      amp.gain.setValueAtTime(0.9, at);
      amp.gain.linearRampToValueAtTime(0, at + KILL.noiseSeconds);
      src.connect(band);
      band.connect(amp);
      amp.connect(master);
      src.start(at);
      src.stop(at + KILL.noiseSeconds);
      voice("sine", KILL.thudHz, at, KILL.thudSeconds, 1);
    },
    assemble(at = ctx.currentTime) {
      for (let i = 0; i < ASSEMBLE.count; i++) {
        const hz = ASSEMBLE.from + (i / (ASSEMBLE.count - 1)) * (ASSEMBLE.to - ASSEMBLE.from);
        voice("square", hz, at + i * ASSEMBLE.gap, TICK.seconds, 0.6);
      }
    },
  };
}
