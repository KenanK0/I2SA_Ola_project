import { beforeAll, describe, expect, it } from "vitest";
import { OLA } from "@/sim/config";
import { OlaSim, pickInitiators } from "@/sim/ola";
import { buildNeighbors, buildPaperTribune, buildStadium, wrapAngle, type NeighborCSR, type SeatLayout } from "@/sim/stadium";
import { WaveTracker } from "@/sim/metrics";

const R = OLA.radiusReading === "A" ? OLA.radiusSeatsA : OLA.radiusSeatsB;
const params = { c: OLA.c, deltaC: OLA.deltaC, nActive: OLA.nActive, nRefractory: OLA.nRefractory };

function midSeat(L: SeatLayout, beta = Math.PI / 2): number {
  const mid = Math.floor(L.rows / 2);
  let best = 0, bestD = Infinity;
  for (let i = 0; i < L.n; i++) {
    if (L.row[i] !== mid) continue;
    const d = Math.abs(wrapAngle(L.phase[i] - beta));
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

let L: SeatLayout;
let csr: NeighborCSR;
beforeAll(() => {
  L = buildStadium({ rows: 24 });
  csr = buildNeighbors(L, R, OLA.w0, 1);
});

describe("géométrie et voisinages", () => {
  it("le stade par défaut compte environ 50 000 places", () => {
    const S = buildStadium();
    expect(S.n).toBeGreaterThan(45000);
    expect(S.n).toBeLessThan(55000);
  });
  it("totalW est la somme des poids reçus", () => {
    const sum = new Float64Array(L.n);
    for (let j = 0; j < L.n; j++) for (let k = csr.outOffsets[j]; k < csr.outOffsets[j + 1]; k++) sum[csr.outIdx[k]] += csr.outW[k];
    for (let i = 0; i < L.n; i += 97) expect(sum[i]).toBeCloseTo(csr.totalW[i], 4);
  });
  it("les poids sont entre w0·exp(-1) et 1, plus forts en amont", () => {
    const T = buildPaperTribune(20, 60);
    const c2 = buildNeighbors(T, 3, 0.5, 1);
    const i = 10 * 60 + 30;
    const wFrom = (j: number) => { for (let k = c2.outOffsets[j]; k < c2.outOffsets[j + 1]; k++) if (c2.outIdx[k] === i) return c2.outW[k]; return NaN; };
    const upstream = wFrom(i - 1), downstream = wFrom(i + 1);
    expect(upstream).toBeCloseTo(Math.exp(-1 / 3), 5);
    expect(downstream).toBeCloseTo(0.5 * Math.exp(-1 / 3), 5);
  });
});

describe("ola", () => {
  it("même graine, même résultat", () => {
    const run = () => {
      const sim = new OlaSim(L, csr, params, 123);
      const c = midSeat(L);
      const g = pickInitiators(L, csr, c, 30, true, 1);
      sim.trigger(g.initiators, g.behind);
      for (let s = 0; s < 60; s++) sim.step();
      return Array.from(sim.state);
    };
    expect(run()).toEqual(run());
  });

  it("la mise à jour par propagation donne le même résultat qu'une évaluation de tous les sièges", () => {
    const sim = new OlaSim(L, csr, params, 5);
    const c = midSeat(L);
    const g = pickInitiators(L, csr, c, 30, false, 1);
    sim.trigger(g.initiators, g.behind);
    const ref = Uint8Array.from(sim.state);
    const nA = params.nActive, last = params.nActive + params.nRefractory;
    for (let s = 0; s < 40; s++) {
      // référence : S_i calculé pour tous les sièges au repos
      const acc = new Float64Array(L.n);
      for (let j = 0; j < L.n; j++) {
        if (ref[j] < 1 || ref[j] > nA) continue;
        for (let k = csr.outOffsets[j]; k < csr.outOffsets[j + 1]; k++) acc[csr.outIdx[k]] += csr.outW[k];
      }
      const next = Uint8Array.from(ref);
      for (let i = 0; i < L.n; i++) {
        if (ref[i] === 0) { if (acc[i] / csr.totalW[i] > sim.threshold[i]) next[i] = 1; }
        else next[i] = ref[i] + 1 > last ? 0 : ref[i] + 1;
      }
      ref.set(next);
      sim.step();
      let diff = 0;
      for (let i = 0; i < L.n; i++) if (ref[i] !== sim.state[i]) diff++;
      // écarts possibles seulement si S_i tombe exactement sur le seuil (arrondis float32)
      expect(diff).toBeLessThanOrEqual(2);
      ref.set(sim.state);
    }
  });

  it("départ dans un seul sens : la vague ne repart pas en arrière", () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = new OlaSim(L, csr, params, seed);
      const c = midSeat(L);
      const g = pickInitiators(L, csr, c, OLA.triggerN, true, 1);
      sim.trigger(g.initiators, g.behind);
      let maxBack = 0;
      let alive = false;
      for (let s = 0; s < 80; s++) {
        sim.step();
        alive = false;
        for (const i of sim.busyView()) {
          if (!sim.isActive(i)) continue;
          alive = true;
          const d = (wrapAngle(L.phase[i] - L.phase[c]) * L.rowLengthSeats[i]) / (2 * Math.PI);
          if (-d > maxBack) maxBack = -d;
        }
      }
      expect(alive).toBe(true);
      // aucun spectateur debout à plus de 2R sièges derrière le centre du groupe
      expect(maxBack).toBeLessThan(2 * R + 1);
    }
  });

  it("un spectateur seul ne déclenche pas de vague (paramètres par défaut)", () => {
    for (let seed = 0; seed < 20; seed++) {
      const sim = new OlaSim(L, csr, params, seed);
      const c = midSeat(L, seed * 0.3);
      sim.trigger([c]);
      for (let s = 0; s < 30; s++) sim.step();
      expect(sim.countActive()).toBe(0);
    }
  });

  it("le suivi mesure une vitesse cohérente avec le déplacement du front", () => {
    const sim = new OlaSim(L, csr, params, 11);
    const c = midSeat(L);
    const g = pickInitiators(L, csr, c, OLA.triggerN, true, 1);
    sim.trigger(g.initiators, g.behind);
    const tr = new WaveTracker(L, 1, 12);
    tr.start(c);
    const fronts: number[] = [];
    let speed = NaN;
    for (let s = 0; s < 70; s++) {
      sim.step();
      const snap = tr.update(sim);
      if (s === 40 || s === 60) fronts.push(snap.front);
      if (s === 60) speed = snap.speed;
    }
    const fromFront = (fronts[1] - fronts[0]) / 20;
    expect(speed).toBeGreaterThan(1);
    expect(Math.abs(speed - fromFront) / fromFront).toBeLessThan(0.25);
  });
});
