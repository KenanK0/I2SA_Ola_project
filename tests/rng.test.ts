import { describe, expect, it } from "vitest";
import { Rng } from "@/sim/rng";

describe("Rng", () => {
  it("même graine, même suite", () => {
    const a = new Rng(42), b = new Rng(42);
    for (let k = 0; k < 1000; k++) expect(a.next()).toBe(b.next());
  });
  it("graines différentes, suites différentes", () => {
    const a = new Rng(1), b = new Rng(2);
    let same = 0;
    for (let k = 0; k < 100; k++) if (a.next() === b.next()) same++;
    expect(same).toBeLessThan(3);
  });
  it("uniforme dans [0,1) et moyenne proche de 0,5", () => {
    const r = new Rng(7);
    let s = 0;
    for (let k = 0; k < 100000; k++) { const v = r.next(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); s += v; }
    expect(Math.abs(s / 100000 - 0.5)).toBeLessThan(0.005);
  });
  it("loi normale : moyenne et écart-type", () => {
    const r = new Rng(9);
    const n = 200000;
    let s = 0, s2 = 0;
    for (let k = 0; k < n; k++) { const v = r.normal(3, 2); s += v; s2 += v * v; }
    const m = s / n;
    expect(Math.abs(m - 3)).toBeLessThan(0.02);
    expect(Math.abs(Math.sqrt(s2 / n - m * m) - 2)).toBeLessThan(0.02);
  });
});
