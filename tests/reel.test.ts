/**
 * La ola « comme en vrai » : lancement en bloc, perception latérale, participation, fatigue.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { OLA, REAL } from "@/sim/config";
import { NEVER, OlaSim, pickBlock, pickInitiators } from "@/sim/ola";
import { buildNeighbors, buildStadium, wrapAngle, type NeighborCSR, type SeatLayout } from "@/sim/stadium";
import { WaveTracker } from "@/sim/metrics";

const R = OLA.radiusSeatsB;
const base = { c: OLA.c, deltaC: OLA.deltaC, nActive: OLA.nActive, nRefractory: OLA.nRefractory };

// milieu d'une tribune (les allées sont aux multiples de 2π/20)
function seatAt(L: SeatLayout, row: number, beta = Math.PI / 2 + Math.PI / 20): number {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < L.n; i++) {
    if (L.row[i] !== row) continue;
    const d = Math.abs(wrapAngle(L.phase[i] - beta));
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Écart du front (siège debout le plus en avant de chaque rangée) entre les rangées, en sièges. */
function frontSpread(sim: OlaSim, L: SeatLayout, center: number): { rows: number; spread: number } {
  const best = new Float64Array(L.rows).fill(-Infinity);
  for (const i of sim.busyView()) {
    if (!sim.isActive(i)) continue;
    const a = (wrapAngle(L.phase[i] - L.phase[center]) * L.rowLengthSeats[i]) / (2 * Math.PI);
    if (a > best[L.row[i]]) best[L.row[i]] = a;
  }
  const v = Array.from(best).filter(Number.isFinite).sort((a, b) => a - b);
  return { rows: v.length, spread: v.length ? v[Math.floor(v.length * 0.9)] - v[Math.floor(v.length * 0.1)] : NaN };
}

let L: SeatLayout;
let csrPaper: NeighborCSR;
let csrLat: NeighborCSR;
let center: number;
beforeAll(() => {
  L = buildStadium({ rows: 30 });
  csrPaper = buildNeighbors(L, R, OLA.w0, 1, 1);
  csrLat = buildNeighbors(L, R, OLA.w0, 1, REAL.perceptionKappa);
  center = seatAt(L, 15);
}, 60_000);

describe("voisinage elliptique", () => {
  it("kappa = 1 redonne exactement le voisinage du papier", () => {
    const again = buildNeighbors(L, R, OLA.w0, 1);
    expect(Array.from(again.totalW.subarray(0, 500))).toEqual(Array.from(csrPaper.totalW.subarray(0, 500)));
  });
  it("kappa > 1 voit plus loin en travers des rangées", () => {
    expect(csrLat.outIdx.length).toBeGreaterThan(1.5 * csrPaper.outIdx.length);
  });
});

describe("lancement en bloc", () => {
  it("le bloc couvre toutes les rangées sur la largeur demandée", () => {
    const g = pickBlock(L, center, REAL.blockWidth, true, 1, R);
    const rows = new Set(Array.from(g.initiators, (i) => L.row[i]));
    expect(rows.size).toBe(L.rows);
    // environ blockWidth sièges par rangée
    expect(g.initiators.length / L.rows).toBeGreaterThan(REAL.blockWidth - 1);
    expect(g.initiators.length / L.rows).toBeLessThan(REAL.blockWidth + 1);
    expect(g.behind.length).toBeGreaterThan(0);
  });

  it("le front est droit dès le départ, alors qu'un petit groupe part en arc", () => {
    const run = (launch: "bloc" | "groupe") => {
      const sim = new OlaSim(L, csrLat, { ...base, participation: REAL.participation }, 3);
      const g = launch === "bloc" ? pickBlock(L, center, REAL.blockWidth, true, 1, R) : pickInitiators(L, csrPaper, center, OLA.triggerN, true, 1);
      sim.trigger(g.initiators, g.behind);
      for (let s = 0; s < 3; s++) sim.step();
      return frontSpread(sim, L, center);
    };
    const bloc = run("bloc");
    const groupe = run("groupe");
    expect(bloc.rows).toBe(L.rows);
    expect(bloc.spread).toBeLessThan(3);
    // le petit groupe n'a pas encore atteint le haut et le bas de la tribune
    expect(groupe.rows).toBeLessThan(L.rows);
  });

  it("lancement échelonné : les initiateurs en retard se lèvent plus tard", () => {
    const sim = new OlaSim(L, csrLat, base, 1);
    const g = pickBlock(L, center, 4, true, 1, R);
    const delays = Array.from(g.initiators, (_, k) => (k % 2 === 0 ? 0 : 2));
    sim.trigger(g.initiators, g.behind, delays);
    const late = g.initiators[1];
    expect(sim.activatedAt[late]).toBe(NEVER);
    sim.step();
    sim.step();
    sim.step();
    expect(sim.activatedAt[late]).toBeGreaterThan(0);
  });
});

describe("participation et fatigue", () => {
  it("les non-participants ne se lèvent jamais", () => {
    const sim = new OlaSim(L, csrLat, { ...base, participation: 0.8 }, 9);
    const g = pickBlock(L, center, REAL.blockWidth, true, 1, R);
    sim.trigger(g.initiators, g.behind);
    const initiators = new Set(g.initiators);
    for (let s = 0; s < 60; s++) sim.step();
    let standersOut = 0, total = 0;
    for (let i = 0; i < L.n; i++) {
      if (initiators.has(i)) continue;
      if (sim.participant[i] === 0) { total++; if (sim.activatedAt[i] !== NEVER) standersOut++; }
    }
    expect(total).toBeGreaterThan(0);
    expect(standersOut).toBe(0);
  });

  it("la fatigue use la vague : elle meurt après quelques tours, pas sans fatigue", () => {
    // petit anneau : un tour en quelques dizaines de pas
    const S = buildStadium({ rows: 10, innerSemiAxisX: 22, innerSemiAxisY: 14, sectors: 8 });
    const csr = buildNeighbors(S, R, OLA.w0, 1, REAL.perceptionKappa);
    const c0 = seatAt(S, 5);
    const run = (fatigue: number) => {
      const sim = new OlaSim(S, csr, { ...base, fatigue, recoverySteps: REAL.recoverySeconds / REAL.dt }, 4);
      const g = pickBlock(S, c0, REAL.blockWidth, true, 1, R);
      sim.trigger(g.initiators, g.behind);
      const tr = new WaveTracker(S, 1);
      tr.start(c0);
      let laps = 0, s = 0;
      for (s = 0; s < 3000 && sim.alive; s++) { sim.step(); laps = tr.update(sim).laps; }
      return { alive: sim.alive, laps };
    };
    const tired = run(REAL.fatigue);
    expect(tired.alive).toBe(false);
    expect(tired.laps).toBeGreaterThanOrEqual(1);
    expect(run(0).alive).toBe(true);
  }, 30_000);
});
