import { describe, expect, it } from "vitest";
import { CROWD } from "@/sim/config";
import { CrowdSim, SpatialHash, laneIndex } from "@/sim/crowd";

describe("grille de hachage spatial", () => {
  it("trouve les mêmes voisins qu'une recherche exhaustive", () => {
    const sim = CrowdSim.coursive({ width: 10, length: 50, density: 0.5, seed: 1 });
    const s = sim.s;
    const cut = 3;
    const h = new SpatialHash(0, -1, 50, 11, cut, s.n, 1);
    h.build(s);
    for (let a = 0; a < s.n; a += 7) {
      const found = new Set<number>();
      h.forNear(s.x[a], s.y[a], (b) => {
        let dx = s.x[a] - s.x[b];
        dx -= 50 * Math.round(dx / 50);
        if (b !== a && Math.hypot(dx, s.y[a] - s.y[b]) < cut) found.add(b);
      });
      const brute = new Set<number>();
      for (let b = 0; b < s.n; b++) {
        let dx = s.x[a] - s.x[b];
        dx -= 50 * Math.round(dx / 50);
        if (b !== a && Math.hypot(dx, s.y[a] - s.y[b]) < cut) brute.add(b);
      }
      expect(found).toEqual(brute);
    }
  });
});

describe("vomitoire (Helbing, Farkas, Vicsek 2000)", () => {
  it("personne ne traverse les murs, tout le monde finit par sortir", () => {
    const sim = CrowdSim.vomitoire({ count: 60, doorWidth: 1, desiredSpeed: 1.2, seed: 3 });
    const size = CROWD.door.roomSize;
    let crossed = 0;
    while (sim.remaining() > 0 && sim.t < 200) {
      sim.step();
      const s = sim.s;
      for (let i = 0; i < s.n; i++) {
        if (!s.alive[i]) continue;
        if (s.x[i] < -0.1 || s.y[i] < -0.1 || s.y[i] > size + 0.1) crossed++;
        // à droite du mur, on ne peut être que dans l'ouverture
        if (s.x[i] > size + 0.05 && (s.y[i] < sim.geom.doorY0 - 0.05 || s.y[i] > sim.geom.doorY1 + 0.05)) crossed++;
        expect(Number.isFinite(s.x[i]) && Number.isFinite(s.y[i])).toBe(true);
      }
    }
    expect(crossed).toBe(0);
    expect(sim.remaining()).toBe(0);
  });

  it("le débit croît avec la largeur de la porte", () => {
    const flow = (door: number) => {
      const sim = CrowdSim.vomitoire({ count: 120, doorWidth: door, desiredSpeed: 1, seed: 5 });
      while (sim.remaining() > 0 && sim.t < 400) sim.step();
      const ex = sim.exits;
      return (ex.length - 20) / (ex[ex.length - 11] - ex[9]);
    };
    expect(flow(2)).toBeGreaterThan(flow(1) * 1.3);
  });
});

describe("coursive (Helbing et Molnár 1995)", () => {
  it("les vitesses restent sous vmax = 1,3 v0", () => {
    const sim = CrowdSim.coursive({ width: 8, length: 50, density: 0.4, seed: 2 });
    for (let k = 0; k < 1500; k++) sim.step();
    const s = sim.s;
    for (let a = 0; a < s.n; a++) expect(Math.hypot(s.vx[a], s.vy[a])).toBeLessThanOrEqual(CROWD.corridor.vMaxFactor * s.v0[a] + 1e-9);
  });

  it("des files se forment : l’indicateur dépasse le mélange au hasard (0,5)", () => {
    const sim = CrowdSim.coursive({ width: 10, length: 50, density: 0.3, seed: 3 });
    const start = laneIndex(sim, CROWD.corridor.laneBand);
    const vals: number[] = [];
    for (let k = 1; k <= Math.round(240 / sim.dt); k++) {
      sim.step();
      if (k > Math.round(120 / sim.dt) && k % Math.round(10 / sim.dt) === 0) vals.push(laneIndex(sim, CROWD.corridor.laneBand));
    }
    const late = vals.reduce((a, b) => a + b, 0) / vals.length;
    expect(start).toBeLessThan(0.6);
    expect(late).toBeGreaterThan(0.56);
  });
});
