/**
 * Expériences sur les applaudissements (sans interface). Lancement : npm run exp:applause
 *
 * 1. q en fonction de K pour chaque mode : seuils K_c trouvés numériquement (Néda 2000 : la formule
 *    de K_c est illisible dans le PDF), comparés au résultat de Kuramoto pour une loi normale.
 * 2. Stabilité de l'intégration : q(t) avec dt et dt/2.
 * 3. Protocole du papier (basculement imposé) : q(t) pour N = 70 (papier), 2 000 et la taille du stade.
 * 4. Basculement émergent : hypothèse H1 du brief et ses variantes (étude d'ablation), q(t).
 * 5. Régime local (délai du son) contre champ moyen, sur la géométrie du stade.
 *
 * Tous les temps sont dans l'unité du papier (λ = 1). Sorties : data/applause_*.csv, public/data/applause.json.
 */
import { APPLAUSE } from "../src/sim/config";
import { ApplauseSim, buildLocalGeometry, type ApplauseParams } from "../src/sim/applause";
import { buildStadium } from "../src/sim/stadium";
import { mean } from "../src/sim/metrics";
import { timer, writeCsv, writeJson } from "./lib/csv";

const clock = timer();
const D = APPLAUSE.dispersion;
const W = APPLAUSE.omegaMean;

function params(over: Partial<ApplauseParams> = {}): ApplauseParams {
  return {
    omegaMean: W, dispersion: D, K: APPLAUSE.K, periodRatio: APPLAUSE.periodRatio, dispersionRatio: APPLAUSE.dispersionRatio,
    dt: APPLAUSE.dt, noiseWindow: APPLAUSE.noiseWindow, scenario: "protocole", regime: "champMoyen",
    protocol: APPLAUSE.protocol, emergent: { ...APPLAUSE.emergentH2 }, userWeight: 0, ...over,
  };
}
const NEVER = { doubleAt: 1e9, rampFrom: 1e9, rampTo: 1e9 };
const common = {
  source: "Néda et al. 2000, Phys. Rev. E 61, 6987 (cond-mat/0006423), section V et fig. 6",
  omegaMean: "2π s⁻¹", D: "2π/6,9 s⁻¹", K_papier: APPLAUSE.K, dt: APPLAUSE.dt, integrateur: "Heun (ordre 2), champ moyen",
};
const STADIUM_N = buildStadium().n;

// 1. q(K) par mode ---------------------------------------------------------------------------
console.log("1. q(K) par mode");
const modes = [
  { name: "mode I", omega: W, disp: D },
  { name: "mode II (rapport 2)", omega: W / 2, disp: D / 2 },
  { name: "mode II (rapport 2,5)", omega: W / 2, disp: D / 2.5 },
];
const Ks = Array.from({ length: 31 }, (_, k) => +(k * 0.1).toFixed(2));
const qkRows: (number | string)[][] = [];
const thresholds: { mode: string; N: number; Kc_mesure: number; Kc_theorie: number }[] = [];
const qkSeries: { mode: string; N: number; K: number[]; q: number[] }[] = [];
for (const N of [70, 2000]) {
  const seeds = N === 70 ? 16 : 4;
  for (const m of modes) {
    const qs: number[] = [];
    for (const K of Ks) {
      const vals: number[] = [];
      for (let s = 0; s < seeds; s++) {
        const sim = new ApplauseSim(N, params({ K, omegaMean: m.omega, dispersion: m.disp, protocol: NEVER }), 1000 + s);
        let acc = 0, c = 0;
        for (let k = 0; k < Math.round(60 / APPLAUSE.dt); k++) { sim.step(); if (sim.t >= 30) { acc += sim.q; c++; } }
        vals.push(acc / c);
      }
      const q = mean(vals);
      qs.push(q);
      qkRows.push([m.name, N, K, q, seeds]);
    }
    // Seuil mesuré : premier K où q dépasse le niveau du hasard de plus de 0,2.
    const base = qs[0];
    const idx = qs.findIndex((q) => q > base + 0.2);
    const Kc = idx > 0 ? Ks[idx - 1] + ((base + 0.2 - qs[idx - 1]) / (qs[idx] - qs[idx - 1])) * (Ks[idx] - Ks[idx - 1]) : NaN;
    const theory = Math.sqrt(8 / Math.PI) * m.disp; // Kuramoto, loi normale : K_c = 2 / (π g(0))
    thresholds.push({ mode: m.name, N, Kc_mesure: Kc, Kc_theorie: theory });
    qkSeries.push({ mode: m.name, N, K: Ks, q: qs });
    console.log(`  N=${N} ${m.name.padEnd(22)} : K_c mesuré ≈ ${Kc.toFixed(2)}, théorie (N infini) ${theory.toFixed(2)}`);
  }
}
writeCsv("applause_q_K.csv", { ...common, mesure: "q moyen entre 30 et 60 s", graines: "1000.." }, ["mode", "N", "K", "q", "graines"], qkRows);
writeCsv("applause_seuils.csv", { ...common, critere: "q dépasse q(K=0) + 0,2", theorie: "K_c = sqrt(8/π)·D (Kuramoto, loi normale)" },
  ["mode", "N", "Kc_mesure", "Kc_theorie"], thresholds.map((t) => [t.mode, t.N, t.Kc_mesure, t.Kc_theorie]));

// 2. Stabilité de l'intégration ------------------------------------------------------------------
console.log("2. Stabilité de l'intégration");
const dtRows: (number | string)[][] = [];
let maxDiff = 0;
for (const K of [0.8, 1.6, 3]) {
  const runs = [APPLAUSE.dt, APPLAUSE.dt / 2, APPLAUSE.dt / 4].map((dt) => {
    const sim = new ApplauseSim(2000, params({ K, dt }), 7);
    const out: number[] = [];
    for (let k = 1; k <= Math.round(60 / dt); k++) { sim.step(); if (k % Math.round(5 / dt) === 0) out.push(sim.q); }
    return out;
  });
  runs[0].forEach((_, i) => {
    dtRows.push([K, (i + 1) * 5, runs[0][i], runs[1][i], runs[2][i]]);
    maxDiff = Math.max(maxDiff, Math.abs(runs[0][i] - runs[1][i]));
  });
}
console.log(`  écart maximal de q entre dt et dt/2 : ${maxDiff.toFixed(4)}`);
writeCsv("applause_pas.csv", { ...common, N: 2000, scenario: "protocole", graine: 7 }, ["K", "t", "q_dt", "q_dt_sur_2", "q_dt_sur_4"], dtRows);

// 3. Protocole du papier ------------------------------------------------------------------------
console.log("3. Protocole du papier");
const protoRows: (number | string)[][] = [];
const protoSeries: { label: string; t: number[]; q: number[]; noise: number[] }[] = [];
for (const [N, seeds] of [[70, 16], [2000, 4], [STADIUM_N, 1]] as const) {
  for (const ratio of [2, 2.5]) {
    const T = APPLAUSE.protocol.duration;
    const nS = Math.round(T / 1);
    const qAcc = new Float64Array(nS), nAcc = new Float64Array(nS);
    for (let s = 0; s < seeds; s++) {
      const sim = new ApplauseSim(N, params({ dispersionRatio: ratio }), 2000 + s);
      let next = 1;
      while (sim.t < T - 1e-9) {
        sim.step();
        if (sim.t >= next - 1e-9 && next <= nS) { qAcc[next - 1] += sim.q; nAcc[next - 1] += sim.noise; next++; }
      }
    }
    const t = Array.from({ length: nS }, (_, k) => k + 1);
    const q = Array.from(qAcc, (v) => v / seeds), noise = Array.from(nAcc, (v) => v / seeds);
    t.forEach((tt, k) => protoRows.push([N, ratio, tt, q[k], noise[k], seeds]));
    protoSeries.push({ label: `N = ${N}, rapport ${ratio}`, t, q, noise });
    console.log(`  N=${N} rapport ${ratio} : q max ${Math.max(...q).toFixed(2)} à t = ${t[q.indexOf(Math.max(...q))]} s`);
  }
}
writeCsv("applause_protocole.csv", { ...common, protocole: "périodes doublées à 21 s, retour linéaire de 35 à 65 s", graines: "2000.." },
  ["N", "rapport_dispersions", "t", "q", "bruit_par_spectateur", "graines"], protoRows);

// 4. Basculement émergent : H1 et étude d'ablation ---------------------------------------------------
console.log("4. Basculement émergent (étude d'ablation)");
const H1 = { ...APPLAUSE.emergent };
const H2 = { ...APPLAUSE.emergentH2 };
const variants: { name: string; e: ApplauseParams["emergent"] }[] = [
  { name: "H1 (brief)", e: H1 },
  { name: "H1 + patience", e: { ...H1, patience: H2.patience } },
  { name: "H1 + imitation de q (H2a)", e: { ...H1, switchRate: H2.switchRate, imitationGain: H2.imitationGain, imitationOf: "synchronie" } },
  { name: "H1 + imitation du mode", e: { ...H1, switchRate: H2.switchRate, imitationGain: H2.imitationGain, imitationOf: "mode" } },
  { name: "imitation du mode + patience", e: { ...H2, relaxWhenSatisfied: false } },
  { name: "H2 retenue (+ retour au rythme lent)", e: H2 },
];
const ablRows: (number | string)[][] = [];
const emRows: (number | string)[][] = [];
const emSeries: { label: string; N: number; t: number[]; q: number[]; slow: number[]; noise: number[] }[] = [];
const T_EM = 200;
for (const v of variants) {
  for (const [N, seeds] of [[2000, 3], [STADIUM_N, 1]] as const) {
    const eps: number[] = [], syncT: number[] = [], firsts: number[] = [], ends: number[] = [];
    for (let s = 0; s < seeds; s++) {
      const sim = new ApplauseSim(N, params({ scenario: "emergent", emergent: v.e }), 3000 + s);
      let inSync = false, episodes = 0, sync = 0, first = NaN, end = NaN, next = 1;
      const t: number[] = [], q: number[] = [], slow: number[] = [], noise: number[] = [];
      while (sim.t < T_EM - 1e-9) {
        sim.step();
        if (sim.t >= next - 1e-9) {
          next++;
          const st = sim.modeStats();
          const active = st.clapping >= 0.2 * N;
          if (active) {
            if (!inSync && sim.q > 0.35) { inSync = true; episodes++; if (!Number.isFinite(first)) first = sim.t; }
            else if (inSync && sim.q < 0.15) inSync = false;
            if (sim.q > 0.35) sync += 1;
          } else if (!Number.isFinite(end)) end = sim.t;
          if (s === 0) { t.push(Math.round(sim.t)); q.push(sim.q); slow.push(st.slowShare); noise.push(sim.noise); }
          if (s === 0) emRows.push([v.name, N, Math.round(sim.t), sim.q, st.slowShare, sim.noise, st.clapping / N]);
        }
      }
      eps.push(episodes); syncT.push(sync); firsts.push(first); ends.push(end);
      if (s === 0) emSeries.push({ label: v.name, N, t, q, slow, noise });
    }
    ablRows.push([v.name, N, seeds, eps.join(" "), mean(eps), mean(syncT), firsts.map((x) => (Number.isFinite(x) ? x.toFixed(0) : "-")).join(" "), mean(ends.filter(Number.isFinite))]);
    console.log(`  ${v.name.padEnd(38)} N=${String(N).padEnd(6)} épisodes ${eps.join(",")}  temps synchronisé ${mean(syncT).toFixed(0)} s  premier ${firsts.map((x) => (Number.isFinite(x) ? x.toFixed(0) : "-")).join(",")}`);
  }
}
writeCsv("applause_ablation.csv", { ...common, duree: T_EM, critere_episode: "q > 0,35 puis q < 0,15 (hystérésis), tant que 20 % au moins applaudissent", rapport_dispersions: APPLAUSE.dispersionRatio, H1: H1, H2: H2 },
  ["variante", "N", "graines", "episodes_par_graine", "episodes_moyen", "temps_synchronise_s", "premier_episode_s", "fin_s"], ablRows);
writeCsv("applause_emergent.csv", { ...common, duree: T_EM, graine: 3000 }, ["variante", "N", "t", "q", "part_mode_lent", "bruit_par_spectateur", "part_qui_applaudit"], emRows);

// 5. Régime local contre champ moyen --------------------------------------------------------------
console.log("5. Régime local (délai du son) contre champ moyen");
const L = buildStadium();
const S = APPLAUSE.local.sectors;
const sectorOf = new Uint16Array(L.n);
const cx = new Float64Array(S), cz = new Float64Array(S), cn = new Float64Array(S);
for (let i = 0; i < L.n; i++) {
  const s = Math.min(S - 1, Math.floor((L.phase[i] / (2 * Math.PI)) * S));
  sectorOf[i] = s; cx[s] += L.px[i]; cz[s] += L.pz[i]; cn[s]++;
}
const centers = Array.from({ length: S }, (_, s) => ({ x: cx[s] / cn[s], z: cz[s] / cn[s] }));
const localGeo = buildLocalGeometry(sectorOf, centers, APPLAUSE.dt, APPLAUSE.local.soundSpeed, APPLAUSE.local.attenuationDistance);
const locRows: (number | string)[][] = [];
const locSeries: { label: string; t: number[]; q: number[]; qLocal: number[] }[] = [];
for (const regime of ["champMoyen", "local"] as const) {
  for (const scenario of ["protocole", "emergent"] as const) {
    const sim = new ApplauseSim(L.n, params({ regime, scenario }), 4000, localGeo);
    const t: number[] = [], q: number[] = [], qLocal: number[] = [];
    let next = 1;
    const T = scenario === "protocole" ? APPLAUSE.protocol.duration : T_EM;
    while (sim.t < T - 1e-9) {
      sim.step();
      if (sim.t >= next - 1e-9) {
        next++;
        // synchronie locale : moyenne sur les secteurs de |moyenne des phaseurs du secteur|
        const re = new Float64Array(S), im = new Float64Array(S), n = new Float64Array(S);
        for (let k = 0; k < L.n; k++) {
          if (!sim.clapping[k]) continue;
          const s = sectorOf[k];
          re[s] += Math.cos(sim.phase[k]); im[s] += Math.sin(sim.phase[k]); n[s]++;
        }
        let ql = 0, c = 0;
        for (let s = 0; s < S; s++) if (n[s] > 0) { ql += Math.hypot(re[s], im[s]) / n[s]; c++; }
        t.push(Math.round(sim.t)); q.push(sim.q); qLocal.push(c ? ql / c : 0);
        locRows.push([regime, scenario, Math.round(sim.t), sim.q, c ? ql / c : 0]);
      }
    }
    locSeries.push({ label: `${regime === "local" ? "stade réel" : "salle de concert"}, ${scenario}`, t, q, qLocal });
    console.log(`  ${regime.padEnd(10)} ${scenario.padEnd(9)} : q global max ${Math.max(...q).toFixed(2)}, synchronie locale max ${Math.max(...qLocal).toFixed(2)}`);
  }
}
writeCsv("applause_local.csv", { ...common, N: L.n, secteurs: S, vitesse_son: APPLAUSE.local.soundSpeed, attenuation_d0: APPLAUSE.local.attenuationDistance, graine: 4000 },
  ["regime", "scenario", "t", "q_global", "q_local_moyen"], locRows);

writeJson("applause.json", { thresholds, qk: qkSeries, protocol: protoSeries, emergent: emSeries, local: locSeries, maxDtDiff: maxDiff });
console.log(`Terminé en ${clock()}.`);
