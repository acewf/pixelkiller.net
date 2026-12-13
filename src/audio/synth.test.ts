import { describe, expect, it } from "vitest";
import { ASSEMBLE, createSynth, HOVER, KILL, MASTER_CEILING_DBFS, MASTER_GAIN, TICK, tickHz, type ContextLike } from "./synth";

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
