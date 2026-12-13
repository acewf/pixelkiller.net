import { describe, expect, it } from "vitest";
import { ASSEMBLE, createSynth, GROOVE, grooveStep, HOVER, KILL, MASTER_CEILING_DBFS, MASTER_GAIN, TICK, tickHz, type ContextLike } from "./synth";

type Param = ReturnType<typeof param>;
function param() {
  return {
    value: 0,
    events: [] as [string, number, number][],
    setValueAtTime(v: number, t: number) {
      this.events.push(["set", v, t]);
    },
    linearRampToValueAtTime(v: number, t: number) {
      this.events.push(["lin", v, t]);
    },
    exponentialRampToValueAtTime(v: number, t: number) {
      this.events.push(["exp", v, t]);
    },
  };
}

interface Node {
  kind: string;
  to: unknown[];
  type?: string;
  buffer?: unknown;
  gain?: Param;
  frequency?: Param;
  Q?: Param;
  started?: number;
  stopped?: number;
}

function fakeContext() {
  const nodes: Node[] = [];
  const make = (kind: string, extra: Partial<Node> = {}): Node & { connect(d: unknown): void; start(t: number): void; stop(t: number): void } => {
    const node = {
      kind,
      to: [] as unknown[],
      connect(d: unknown) {
        node.to.push(d);
      },
      start(t: number) {
        node.started = t;
      },
      stop(t: number) {
        node.stopped = t;
      },
      ...extra,
    };
    nodes.push(node);
    return node;
  };
  const destination = { kind: "destination" };
  const ctx = {
    currentTime: 2,
    sampleRate: 1000,
    destination,
    createGain: () => make("gain", { gain: param() }),
    createOscillator: () => make("osc", { frequency: param(), type: "sine" }),
    createBiquadFilter: () => make("filter", { frequency: param(), Q: param(), type: "lowpass" }),
    createBufferSource: () => make("source"),
    createBuffer: (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }),
  };
  return { ctx: ctx as unknown as ContextLike, nodes, destination };
}

const of = (nodes: Node[], kind: string) => nodes.filter((n) => n.kind === kind);

describe("master gain", () => {
  it("is a single gain into the destination, at or below -18 dBFS", () => {
    const { ctx, nodes, destination } = fakeContext();
    createSynth(ctx);
    const [master] = of(nodes, "gain");
    expect(master.to).toEqual([destination]);
    expect(20 * Math.log10(master.gain!.value)).toBeLessThanOrEqual(MASTER_CEILING_DBFS);
    expect(master.gain!.value).toBe(MASTER_GAIN);
  });

  it("keeps every voice at or under unity, so the master is the cap", () => {
    const { ctx, nodes } = fakeContext();
    const synth = createSynth(ctx);
    synth.tick();
    synth.hover();
    synth.kill();
    synth.assemble();
    for (let i = 0; i < GROOVE.steps; i++) synth.groove(i);
    for (let i = 0; i < GROOVE.turns; i++) synth.turn(i);
    const peaks = of(nodes, "gain")
      .slice(1)
      .flatMap((g) => g.gain!.events.map((e) => e[1]));
    expect(Math.max(...peaks)).toBeLessThanOrEqual(1);
  });
});

describe("cell placed", () => {
  it("is a 50 ms square tick between 300 and 1,000 Hz", () => {
    const { ctx, nodes } = fakeContext();
    createSynth(ctx).tick(0);
    createSynth(ctx).tick(1);
    const [low, high] = of(nodes, "osc");
    expect(low.type).toBe("square");
    expect(low.frequency!.events[0].slice(0, 2)).toEqual(["set", 300]);
    expect(high.frequency!.events[0][1]).toBe(1000);
    expect(low.stopped! - low.started!).toBeCloseTo(TICK.seconds, 10);
    expect(low.started).toBe(2);
  });

  it("maps the loader's progress onto the range, clamped", () => {
    expect(tickHz(-1)).toBe(300);
    expect(tickHz(0.5)).toBe(650);
    expect(tickHz(9)).toBe(1000);
  });
});

describe("hover", () => {
  it("is an 880 Hz sine for 30 ms", () => {
    const { ctx, nodes } = fakeContext();
    createSynth(ctx).hover();
    const [osc] = of(nodes, "osc");
    expect(osc.type).toBe("sine");
    expect(osc.frequency!.events[0][1]).toBe(HOVER.hz);
    expect(osc.stopped! - osc.started!).toBeCloseTo(0.03, 10);
  });
});

describe("kill", () => {
  it("is 120 ms of noise through a band-pass falling 1,800 to 200 Hz, plus a 60 Hz sine for 180 ms", () => {
    const { ctx, nodes } = fakeContext();
    createSynth(ctx).kill(5);
    const [source] = of(nodes, "source");
    const [filter] = of(nodes, "filter");
    const [osc] = of(nodes, "osc");
    expect(filter.type).toBe("bandpass");
    expect(filter.frequency!.events).toEqual([
      ["set", 1800, 5],
      ["exp", 200, 5 + 0.12],
    ]);
    expect(source.started).toBe(5);
    expect(source.stopped! - source.started!).toBeCloseTo(KILL.noiseSeconds, 10);
    expect(source.to).toEqual([filter]);
    expect((source.buffer as { length: number }).length).toBe(120);
    expect(osc.frequency!.events[0][1]).toBe(60);
    expect(osc.type).toBe("sine");
    expect(osc.stopped! - osc.started!).toBeCloseTo(0.18, 10);
  });

  it("reuses one noise buffer", () => {
    const { ctx, nodes } = fakeContext();
    const synth = createSynth(ctx);
    synth.kill();
    synth.kill();
    const [a, b] = of(nodes, "source");
    expect(a.buffer).toBe(b.buffer);
  });
});

describe("assemble", () => {
  it("is five rising ticks, one after another", () => {
    const { ctx, nodes } = fakeContext();
    createSynth(ctx).assemble(1);
    const oscs = of(nodes, "osc");
    expect(oscs).toHaveLength(ASSEMBLE.count);
    const hz = oscs.map((o) => o.frequency!.events[0][1]);
    expect(hz).toEqual([...hz].sort((a, b) => a - b));
    expect(new Set(hz).size).toBe(5);
    expect(hz[0]).toBeGreaterThanOrEqual(300);
    expect(hz[4]).toBeLessThanOrEqual(1000);
    const starts = oscs.map((o) => o.started!);
    expect(starts[0]).toBe(1);
    expect(starts[4]).toBeCloseTo(1 + 4 * ASSEMBLE.gap, 10);
  });
});

describe("the Pkage groove", () => {
  it("is two bars of sixteenths at 124 BPM: a kick on every beat, a hat on every off-beat, a few bass blips", () => {
    expect(60 / (GROOVE.step * 4)).toBeCloseTo(124, 0);
    const bars = Array.from({ length: GROOVE.steps }, (_, i) => grooveStep(i));
    expect(bars.filter((s) => s.kick)).toHaveLength(8);
    bars.forEach((s, i) => {
      expect(s.kick, `step ${i}`).toBe(i % 4 === 0);
      expect(s.hat, `step ${i}`).toBe(i % 4 === 2);
      // The bass never doubles the kick: it falls between the beats.
      if (s.bass) expect(i % 4, `step ${i}`).not.toBe(0);
    });
    const notes = bars.filter((s) => s.bass);
    expect(notes.length).toBeGreaterThan(2);
    expect(notes.length).toBeLessThanOrEqual(GROOVE.steps / 4);
    for (const s of notes) expect(s.bass).toBeLessThan(120);
    // It loops, either way round.
    expect(grooveStep(GROOVE.steps + 3)).toEqual(grooveStep(3));
    expect(grooveStep(-1)).toEqual(grooveStep(GROOVE.steps - 1));
  });

  it("kicks with a sine falling in pitch, hats with high-passed noise, and plucks the bass through a closing low-pass", () => {
    const { ctx, nodes } = fakeContext();
    const synth = createSynth(ctx);
    synth.groove(0, 3);
    const [kick] = of(nodes, "osc");
    expect(kick.type).toBe("sine");
    expect(kick.frequency!.events).toEqual([
      ["set", GROOVE.kick.from, 3],
      ["exp", GROOVE.kick.to, 3 + GROOVE.kick.seconds * 0.7],
    ]);
    expect(kick.started).toBe(3);
    expect(kick.stopped! - kick.started!).toBeCloseTo(GROOVE.kick.seconds, 10);
    expect(of(nodes, "source")).toHaveLength(0);

    synth.groove(2, 4);
    const [hat] = of(nodes, "source");
    const [high] = of(nodes, "filter");
    expect(high.type).toBe("highpass");
    expect(hat.started).toBe(4);
    expect(hat.stopped! - hat.started!).toBeCloseTo(GROOVE.hat.seconds, 10);

    const note = Object.keys(GROOVE.notes).map(Number)[0];
    synth.groove(note, 5);
    const bass = of(nodes, "osc")[1];
    const low = of(nodes, "filter")[1];
    expect(bass.type).toBe("square");
    expect(bass.frequency!.events[0]).toEqual(["set", GROOVE.notes[note], 5]);
    expect(low.type).toBe("lowpass");
    expect(low.frequency!.events[1][0]).toBe("exp");
    expect(low.frequency!.events[1][1]).toBeLessThan(low.frequency!.events[0][1]);
  });

  it("ticks each cube's turn softly, rising from the first to the last, within the tick's range", () => {
    const { ctx, nodes } = fakeContext();
    const synth = createSynth(ctx);
    for (let i = 0; i < GROOVE.turns; i++) synth.turn(i, 1 + i * GROOVE.step);
    const oscs = of(nodes, "osc");
    expect(oscs).toHaveLength(GROOVE.turns);
    const hz = oscs.map((o) => o.frequency!.events[0][1]);
    expect(hz).toEqual([...hz].sort((a, b) => a - b));
    expect(hz[0]).toBe(TICK.min);
    expect(hz[GROOVE.turns - 1]).toBe(TICK.max);
    expect(oscs[3].started).toBeCloseTo(1 + 3 * GROOVE.step, 10);
  });
});
