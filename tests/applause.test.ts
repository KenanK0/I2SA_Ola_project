import { describe, expect, it } from "vitest";
import { APPLAUSE } from "@/sim/config";
import { ApplauseSim, type ApplauseParams } from "@/sim/applause";

function params(over: Partial<ApplauseParams> = {}): ApplauseParams {
  return {
    omegaMean: APPLAUSE.omegaMean, dispersion: APPLAUSE.dispersion, K: APPLAUSE.K,
    periodRatio: APPLAUSE.periodRatio, dispersionRatio: APPLAUSE.dispersionRatio, dt: APPLAUSE.dt,
    noiseWindow: APPLAUSE.noiseWindow, scenario: "protocole", regime: "champMoyen", protocol: APPLAUSE.protocol,
    emergent: { ...APPLAUSE.emergentH2 }, userWeight: 0, ...over,
  };
}

/** q moyen sur [from, T] avec le tempo bloqué en mode I (protocole avant la bascule). */
function meanQ(N: number, p: ApplauseParams, seed: number, T = 20, from = 10): number {
  const sim = new ApplauseSim(N, { ...p, protocol: { doubleAt: 1e9, rampFrom: 1e9, rampTo: 1e9 } }, seed);
  let s = 0, c = 0;
  for (let k = 0; k < Math.round(T / p.dt); k++) {
    sim.step();
    if (sim.t >= from) { s += sim.q; c++; }
  }
  return s / c;
}

describe("applaudissements (Kuramoto en champ moyen)", () => {
  it("K = 0 : q reste faible (de l'ordre de 1/√N)", () => {
    const q = meanQ(2000, params({ K: 0 }), 1);
    expect(q).toBeLessThan(0.06);
  });

  it("K grand : q tend vers 1", () => {
    const q = meanQ(2000, params({ K: 6 }), 1);
    expect(q).toBeGreaterThan(0.95);
  });

  it("K = 0,8 : pas de synchronie en mode I, synchronie en mode II (seuils de part et d'autre)", () => {
    const qI = meanQ(2000, params(), 2, 40, 20);
    const pII = params({ omegaMean: APPLAUSE.omegaMean / 2, dispersion: APPLAUSE.dispersion / APPLAUSE.dispersionRatio });
    const qII = meanQ(2000, pII, 2, 40, 20);
    expect(qI).toBeLessThan(0.15);
    expect(qII).toBeGreaterThan(0.6);
  });

  it("intégration stable : diviser le pas par deux ne change pas q(t)", () => {
    const run = (dt: number) => {
      const sim = new ApplauseSim(1000, params({ dt, K: 1.6 }), 3);
      const qs: number[] = [];
      for (let k = 1; k <= Math.round(50 / dt); k++) {
        sim.step();
        if (k % Math.round(5 / dt) === 0) qs.push(sim.q);
      }
      return qs;
    };
    const a = run(APPLAUSE.dt), b = run(APPLAUSE.dt / 2);
    expect(a.length).toBe(b.length);
    for (let k = 0; k < a.length; k++) expect(Math.abs(a[k] - b[k])).toBeLessThan(0.02);
  });

  it("protocole du papier : la synchronie monte après le doublement des périodes puis retombe", () => {
    const sim = new ApplauseSim(2000, params({ scenario: "protocole" }), 4);
    const at = (t: number) => { while (sim.t < t) sim.step(); return sim.q; };
    const before = at(20);
    const during = Math.max(at(38), at(40), at(42));
    const after = at(69);
    expect(before).toBeLessThan(0.15);
    expect(during).toBeGreaterThan(0.4);
    expect(after).toBeLessThan(during);
  });

  it("même graine, même résultat (règles émergentes comprises)", () => {
    const run = () => {
      const sim = new ApplauseSim(500, params({ scenario: "emergent" }), 9);
      for (let k = 0; k < 2000; k++) sim.step();
      return [sim.q, sim.noise, sim.countClapping(), sim.phase[17]];
    };
    expect(run()).toEqual(run());
  });

  it("les claquements comptés correspondent aux franchissements de 2π", () => {
    const sim = new ApplauseSim(300, params({ K: 0 }), 5);
    let claps = 0;
    const steps = Math.round(10 / sim.params.dt);
    for (let k = 0; k < steps; k++) { sim.step(); claps += sim.clapsLastStep; }
    // en mode I, chaque agent claque en moyenne ω̄ / 2π = 1 fois par seconde
    expect(claps / 300 / 10).toBeGreaterThan(0.9);
    expect(claps / 300 / 10).toBeLessThan(1.1);
  });
});
