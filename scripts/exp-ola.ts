/**
 * Expériences sur la ola (sans interface). Lancement : npm run exp:ola  [--quick]
 *
 * 1. Lectures de R (décision Q12) : R = 3 sièges (A) ou R = 3 m = 5 sièges (B).
 *    Pour chacune : vitesse (sièges/pas), largeur (sièges), nombre de vagues, départ dans un seul sens.
 * 2. Vitesse et largeur en fonction de c et du pas de temps dt.
 * 3. Calibrage : dt tel que la vitesse vaille 20 sièges/s (Farkas 2002).
 * 4. Masse critique P(N, c) : 128 essais par point (Farkas 2002, fig. 1c), tribune de 80 rangées,
 *    puis P(N) sur le stade, avec la perception du papier et la perception latérale.
 *    Critère de succès (Q14) : front actif à 100 sièges du groupe.
 * 5. Forme du front au départ : petit groupe ou bloc de tribune, perception du papier ou latérale.
 *    Écart du front à une droite (sièges), inclinaison par rapport à la verticale de la tribune.
 * 6. Calibrage de la version « comme en vrai » (perception latérale, participation) : dt pour
 *    20 sièges/s au premier tour, largeur.
 * 7. Fatigue : nombre de tours et durée de vie de la vague.
 *
 * Sorties : data/ola_*.csv (paramètres en tête), public/data/ola.json (courbes pour l'interface).
 * Les essais P(N, c) sont répartis sur plusieurs processus (un par série).
 */
import { fork } from "node:child_process";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { OLA, REAL, STADIUM } from "../src/sim/config";
import { mean, WaveTracker } from "../src/sim/metrics";
import { OlaSim, pickBlock, pickInitiators, seatsByDistance } from "../src/sim/ola";
import { buildNeighbors, buildPaperTribune, buildStadium, wrapAngle, type SeatLayout } from "../src/sim/stadium";
import { timer, writeCsv, writeJson } from "./lib/csv";

const QUICK = process.argv.includes("--quick") || process.env.EXP_OLA_QUICK === "1";
const TRIALS = QUICK ? 16 : OLA.trialsPerPoint;
const N_VALUES = Array.from({ length: 60 }, (_, k) => k + 1);
const C_VALUES = [0.25, 0.26, 0.27, 0.28, 0.29, 0.3]; // source: Farkas et al. 2002, fig. 1c (axe « Activation threshold (c) » de 0.25 à 0.3)
const READINGS = { A: OLA.radiusSeatsA, B: OLA.radiusSeatsB } as const;
type Reading = keyof typeof READINGS;
type LayoutKind = "tribune" | "stade";

type Perception = "papier" | "laterale";
interface PnTask { index: number; layout: LayoutKind; reading: Reading; c: number; oneWay: boolean; seedBase: number; perception: Perception }
interface PnResult { task: PnTask; successes: number[]; trials: number; meanSteps: number[] }

// ---------------------------------------------------------------------------
// Outils communs
// ---------------------------------------------------------------------------
function makeLayout(kind: LayoutKind): SeatLayout {
  return kind === "tribune" ? buildPaperTribune(OLA.paperTribuneRows, OLA.paperTribuneLength) : buildStadium();
}

/** Siège central : milieu de la tribune, ou tribune latérale du stade à mi-hauteur. */
function centerSeat(L: SeatLayout): number {
  if (L.kind === "lattice") return Math.floor(L.rows / 2) * L.periodicLength + Math.floor(L.periodicLength / 2);
  const midRow = Math.floor(L.rows / 2);
  let best = 0, bestD = Infinity;
  for (let i = 0; i < L.n; i++) {
    if (L.row[i] !== midRow) continue;
    const d = Math.abs(wrapAngle(L.phase[i] - Math.PI / 2));
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Distance du front au centre (sièges) : maximum sur les spectateurs debout. */
function frontDistance(sim: OlaSim, L: SeatLayout, center: number): { alive: boolean; front: number } {
  const nA = sim.params.nActive;
  const busy = sim.busyView();
  let alive = false, front = 0;
  const b0 = L.phase[center];
  for (let k = 0; k < busy.length; k++) {
    const i = busy[k];
    const s = sim.state[i];
    if (s < 1 || s > nA) continue;
    alive = true;
    const d = (Math.abs(wrapAngle(L.phase[i] - b0)) * L.rowLengthSeats[i]) / (2 * Math.PI);
    if (d > front) front = d;
  }
  return { alive, front };
}

function runPn(task: PnTask): PnResult {
  const L = makeLayout(task.layout);
  const lateral = task.perception === "laterale";
  const csr = buildNeighbors(L, READINGS[task.reading], OLA.w0, 1, lateral ? REAL.perceptionKappa : 1);
  const sim = new OlaSim(L, csr, { c: task.c, deltaC: OLA.deltaC, nActive: OLA.nActive, nRefractory: OLA.nRefractory, participation: lateral ? REAL.participation : 1 }, 0);
  const center = centerSeat(L);
  const order = seatsByDistance(L, center, N_VALUES[N_VALUES.length - 1]);
  const groups = new Map<number, { initiators: Int32Array; behind: Int32Array }>();
  for (const N of N_VALUES) {
    groups.set(N, task.oneWay ? pickInitiators(L, csr, center, N, true, 1) : { initiators: Int32Array.from(order.slice(0, N)), behind: new Int32Array(0) });
  }
  const successes: number[] = [];
  const meanSteps: number[] = [];
  const maxSteps = 600;
  for (const N of N_VALUES) {
    let ok = 0, stepsSum = 0;
    for (let k = 0; k < TRIALS; k++) {
      sim.reset(task.seedBase + 7919 * N + k);
      const g = groups.get(N)!;
      sim.trigger(g.initiators, g.behind);
      let steps = 0;
      for (; steps < maxSteps; steps++) {
        sim.step();
        const { alive, front } = frontDistance(sim, L, center);
        if (!alive) break;
        if (front >= OLA.successDistance) { ok++; break; }
      }
      stepsSum += steps;
    }
    successes.push(ok);
    meanSteps.push(stepsSum / TRIALS);
  }
  return { task, successes, trials: TRIALS, meanSteps };
}

// ---------------------------------------------------------------------------
// Processus enfant : exécute une série P(N) et renvoie le résultat
// ---------------------------------------------------------------------------
if (process.env.EXP_OLA_CHILD === "1") {
  process.on("message", (task: PnTask) => {
    const res = runPn(task);
    process.send?.(res, () => process.exit(0));
  });
} else {
  await main();
}

async function runParallel(tasks: PnTask[]): Promise<PnResult[]> {
  const self = fileURLToPath(import.meta.url);
  const workers = Math.max(1, Math.min(cpus().length, tasks.length));
  const results: PnResult[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < tasks.length) {
        const task = tasks[next++];
        const res = await new Promise<PnResult>((resolveRes, reject) => {
          const child = fork(self, [], { env: { ...process.env, EXP_OLA_CHILD: "1", EXP_OLA_QUICK: QUICK ? "1" : "0" }, execArgv: process.execArgv });
          child.once("message", (m) => resolveRes(m as PnResult));
          child.once("error", reject);
          child.send(task);
        });
        results.push(res);
        process.stdout.write(".");
      }
    }),
  );
  process.stdout.write("\n");
  return results;
}

// ---------------------------------------------------------------------------
// Mesure de la vitesse et de la largeur
// ---------------------------------------------------------------------------
interface WaveMeasure { stepsPerSeat: number; seatsPerStep: number; width: number; waves: number; backward: boolean }

/**
 * Lance une vague bien au-dessus du seuil (N = 60) et mesure la vague principale.
 *  - `window` : pas sur lesquels on moyenne vitesse et largeur. Régime établi : [150, 400]
 *    (plusieurs passages dans les virages du stade) ; début de vague : [40, 70] (avant qu'une
 *    vague partie en arrière ne rencontre la vague principale sur l'anneau).
 *  - `backward` : au pas 70 (ou en fin de fenêtre), des spectateurs sont debout à plus de 2R sièges en amont du centre.
 *  - `waves` : nombre maximal de vagues distinctes vues pendant la fenêtre.
 */
function measureWaveCsr(L: SeatLayout, csr: ReturnType<typeof buildNeighbors>, c: number, oneWay: boolean, seed: number, window: [number, number] = [150, 400]): WaveMeasure {
  const sim = new OlaSim(L, csr, { c, deltaC: OLA.deltaC, nActive: OLA.nActive, nRefractory: OLA.nRefractory }, seed);
  const center = centerSeat(L);
  const g = pickInitiators(L, csr, center, 60, oneWay, 1);
  sim.trigger(g.initiators, g.behind);
  const tracker = new WaveTracker(L, 1, 20); // dt = 1 : vitesse en sièges/pas ; fenêtre de 20 pas
  tracker.start(center);
  const speeds: number[] = [], widths: number[] = [], waves: number[] = [];
  let backward = false;
  for (let s = 0; s < window[1]; s++) {
    sim.step();
    const snap = tracker.update(sim);
    if (s >= window[0] && Number.isFinite(snap.speed)) { speeds.push(snap.speed); widths.push(snap.width); waves.push(snap.waves); }
    if (s === Math.min(70, window[1]) - 1) {
      const busy = sim.busyView();
      for (let k = 0; k < busy.length; k++) {
        const i = busy[k];
        if (!sim.isActive(i)) continue;
        const d = (wrapAngle(L.phase[i] - L.phase[center]) * L.rowLengthSeats[i]) / (2 * Math.PI);
        if (d < -2 * csr.radius) { backward = true; break; }
      }
    }
    if (snap.standing === 0) break;
  }
  const sp = mean(speeds);
  return { seatsPerStep: sp, stepsPerSeat: 1 / sp, width: mean(widths), waves: Math.max(...waves, 0), backward };
}

// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  const clock = timer();
  const common = {
    source: "Farkas, Helbing, Vicsek 2002 (cond-mat/0210073), légende fig. 1",
    nActive: OLA.nActive, nRefractory: OLA.nRefractory, deltaC: OLA.deltaC, w0: OLA.w0,
    poids: "reconstruction exp(-d/R)*((1+w0)/2+(1-w0)/2*cos(theta))",
    tribune: `${OLA.paperTribuneRows} rangées x ${OLA.paperTribuneLength} sièges, périodique`,
    stade: `${STADIUM.rows} rangées, ${STADIUM.sectors} tribunes`,
  };
  const tribune = makeLayout("tribune");
  const stade = makeLayout("stade");

  // 1. Lectures de R --------------------------------------------------------
  console.log("1. Lectures de R");
  const lectRows: (number | string)[][] = [];
  const lectures: Record<string, unknown> = {};
  for (const reading of ["A", "B"] as Reading[]) {
    for (const [kind, L] of [["tribune", tribune], ["stade", stade]] as const) {
      const csr = buildNeighbors(L, READINGS[reading], OLA.w0, 1);
      for (const oneWay of [true, false]) {
        const ms: WaveMeasure[] = [];
        for (let s = 0; s < 8; s++) ms.push(measureWaveCsr(L, csr, OLA.c, oneWay, 100 + s, [40, 70]));
        const row = {
          seatsPerStep: mean(ms.map((m) => m.seatsPerStep)),
          width: mean(ms.map((m) => m.width)),
          wavesMax: Math.max(...ms.map((m) => m.waves)),
          backwardShare: ms.filter((m) => m.backward).length / ms.length,
        };
        lectRows.push([reading, READINGS[reading], kind, oneWay ? "un sens" : "libre", row.seatsPerStep, row.width, row.wavesMax, row.backwardShare]);
        lectures[`${reading}-${kind}-${oneWay ? "unSens" : "libre"}`] = row;
        console.log(`  R=${READINGS[reading]} ${kind} ${oneWay ? "un sens" : "libre "} : ${row.seatsPerStep.toFixed(2)} sièges/pas, largeur ${row.width.toFixed(1)}, vagues max ${row.wavesMax}, activité amont ${(row.backwardShare * 100).toFixed(0)} %`);
      }
    }
  }
  writeCsv("ola_lectures_R.csv", { ...common, c: OLA.c, N: 60, graines: "100..107", mesure: "début de vague : vitesse et largeur sur les pas 40 à 70 ; activité amont au pas 70" },
    ["lecture", "R_sieges", "disposition", "depart", "sieges_par_pas", "largeur_sieges", "vagues_max", "part_activite_amont"], lectRows);

  // 2. Vitesse et largeur en fonction de c et de dt ------------------------------
  console.log("2. Vitesse et largeur en fonction de c et de dt");
  const vlRows: (number | string)[][] = [];
  const cScan = [0.2, 0.22, 0.24, 0.25, 0.26, 0.28, 0.3, 0.32];
  const dtScan = [0.08, 0.1, 0.12, 0.14, 0.15, 0.18];
  const perReading: Record<string, { c: number; s: number; width: number }[]> = {};
  for (const reading of ["A", "B"] as Reading[]) {
    const csr = buildNeighbors(tribune, READINGS[reading], OLA.w0, 1);
    perReading[reading] = [];
    for (const c of cScan) {
      const ms: WaveMeasure[] = [];
      for (let s = 0; s < 6; s++) ms.push(measureWaveCsr(tribune, csr, c, true, 200 + s));
      const ok = ms.filter((m) => Number.isFinite(m.seatsPerStep));
      const sps = ok.length ? mean(ok.map((m) => m.seatsPerStep)) : NaN;
      const width = ok.length ? mean(ok.map((m) => m.width)) : NaN;
      perReading[reading].push({ c, s: sps, width });
      for (const dt of dtScan) vlRows.push([reading, READINGS[reading], c, dt, sps, width, sps / dt]);
    }
  }
  writeCsv("ola_vitesse_largeur.csv", { ...common, disposition: "tribune", depart: "un sens", N: 60, graines: "200..205", mesure: "régime établi, pas 150 à 400" },
    ["lecture", "R_sieges", "c", "dt_s", "sieges_par_pas", "largeur_sieges", "vitesse_sieges_par_s"], vlRows);

  // 3. Calibrage -----------------------------------------------------------------
  const target = 20; // source: Farkas et al. 2002, texte p. 1 : « 12m/s (20 seats/s) »
  const calib: Record<string, { seatsPerStep: number; dt: number; width: number }> = {};
  for (const reading of ["A", "B"] as Reading[]) {
    const m = perReading[reading].find((x) => x.c === OLA.c)!;
    calib[reading] = { seatsPerStep: m.s, dt: m.s / target, width: m.width };
    console.log(`3. Calibrage lecture ${reading} : ${m.s.toFixed(3)} sièges/pas, dt = ${(m.s / target).toFixed(4)} s pour 20 sièges/s, largeur ${m.width.toFixed(1)} sièges (cible 15)`);
  }
  // Calibrage sur le stade de la démo (8 graines), pour chaque lecture.
  const chosen = OLA.radiusReading;
  const calibStade: Record<string, { seatsPerStep: number; dt: number; width: number; speedWithConfigDt: number }> = {};
  for (const reading of ["A", "B"] as Reading[]) {
    const csr = buildNeighbors(stade, READINGS[reading], OLA.w0, 1);
    const ms: WaveMeasure[] = [];
    for (let s = 0; s < 8; s++) ms.push(measureWaveCsr(stade, csr, OLA.c, true, 300 + s));
    const sps = mean(ms.map((m) => m.seatsPerStep));
    const width = mean(ms.map((m) => m.width));
    calibStade[reading] = { seatsPerStep: sps, dt: sps / target, width, speedWithConfigDt: sps / OLA.dt };
    console.log(`   stade, lecture ${reading} : ${sps.toFixed(3)} sièges/pas, dt = ${(sps / target).toFixed(4)} s pour 20 sièges/s, largeur ${width.toFixed(1)} sièges ; avec dt = ${OLA.dt} s : ${(sps / OLA.dt).toFixed(1)} sièges/s`);
  }
  writeCsv("ola_calibrage.csv", { ...common, cible_vitesse: "20 sièges/s (Farkas 2002)", cible_largeur: "15 sièges (Farkas 2002)", c: OLA.c, dt_config: OLA.dt, graines: "tribune 200..205, stade 300..307" },
    ["disposition", "lecture", "R_sieges", "sieges_par_pas", "dt_calibre_s", "largeur_sieges", "vitesse_avec_dt_config"],
    [
      ...(["A", "B"] as Reading[]).map((r) => ["tribune", r, READINGS[r], calib[r].seatsPerStep, calib[r].dt, calib[r].width, calib[r].seatsPerStep / OLA.dt]),
      ...(["A", "B"] as Reading[]).map((r) => ["stade", r, READINGS[r], calibStade[r].seatsPerStep, calibStade[r].dt, calibStade[r].width, calibStade[r].speedWithConfigDt]),
    ]);

  // 4. Masse critique -------------------------------------------------------------
  console.log(`4. Masse critique (${TRIALS} essais par point, ${N_VALUES.length} valeurs de N)`);
  const tasks: PnTask[] = [];
  let seedBase = 1_000_000;
  const add = (layout: LayoutKind, reading: Reading, c: number, oneWay: boolean, perception: Perception = "papier") =>
    tasks.push({ index: tasks.length, layout, reading, c, oneWay, perception, seedBase: (seedBase += 100_000) });
  for (const reading of ["A", "B"] as Reading[]) for (const c of C_VALUES) add("tribune", reading, c, false);
  for (const reading of ["A", "B"] as Reading[]) add("tribune", reading, OLA.c, true);
  for (const reading of ["A", "B"] as Reading[]) add("stade", reading, OLA.c, false);
  for (const reading of ["A", "B"] as Reading[]) add("stade", reading, OLA.c, true);
  add("stade", "B", OLA.c, false, "laterale");
  add("stade", "B", OLA.c, true, "laterale");
  const results = await runParallel(tasks);
  results.sort((a, b) => a.task.index - b.task.index);

  const pnRows: (number | string)[][] = [];
  const series: { layout: LayoutKind; reading: Reading; R: number; c: number; depart: string; perception: Perception; N: number[]; P: number[]; N50: number }[] = [];
  for (const res of results) {
    const t = res.task;
    const P = res.successes.map((s) => s / res.trials);
    const N50 = interpolateN50(N_VALUES, P);
    series.push({ layout: t.layout, reading: t.reading, R: READINGS[t.reading], c: t.c, depart: t.oneWay ? "un sens" : "libre", perception: t.perception, N: N_VALUES, P, N50 });
    N_VALUES.forEach((N, k) => pnRows.push([t.layout, t.perception, t.reading, READINGS[t.reading], t.c, t.oneWay ? "un sens" : "libre", N, res.successes[k], res.trials, P[k], res.meanSteps[k]]));
    console.log(`  ${t.layout} ${t.perception} R=${READINGS[t.reading]} c=${t.c.toFixed(2)} ${t.oneWay ? "un sens" : "libre  "} : N(P=0,5) ≈ ${Number.isFinite(N50) ? N50.toFixed(1) : "hors plage"}`);
  }
  writeCsv("ola_masse_critique.csv", { ...common, essais_par_point: TRIALS, critere_succes: `front actif à ${OLA.successDistance} sièges du centre`, pas_max: 600, groupe: "N sièges les plus proches du centre" },
    ["disposition", "perception", "lecture", "R_sieges", "c", "depart", "N", "succes", "essais", "P", "pas_moyens"], pnRows);

  const real = realExperiments(stade, common);

  writeJson("ola.json", {
    generatedBy: "npm run exp:ola" + (QUICK ? " --quick" : ""),
    trials: TRIALS,
    successDistance: OLA.successDistance,
    lectures, calibrage: { tribune: calib, stade: calibStade }, chosenReading: chosen, dt: OLA.dt, series,
    reel: real,
  });
  console.log(`Terminé en ${clock()}.`);
}

/** N pour lequel P franchit 0,5 (interpolation linéaire). */
function interpolateN50(Ns: number[], P: number[]): number {
  for (let k = 1; k < Ns.length; k++) {
    if (P[k - 1] < 0.5 && P[k] >= 0.5) return Ns[k - 1] + ((0.5 - P[k - 1]) / (P[k] - P[k - 1])) * (Ns[k] - Ns[k - 1]);
  }
  return P[0] >= 0.5 ? Ns[0] : NaN;
}

// ---------------------------------------------------------------------------
// 5 à 7 : la version « comme en vrai »
// ---------------------------------------------------------------------------
interface FrontShape { cover: number; arc: number; tilt: number }

/** Forme du front : siège debout le plus en avant de chaque rangée, ajusté par une droite (en mètres). */
function frontShape(sim: OlaSim, L: SeatLayout, center: number, dir: 1 | -1): FrontShape {
  const best = new Float64Array(L.rows).fill(-Infinity);
  const seat = new Int32Array(L.rows).fill(-1);
  const busy = sim.busyView();
  for (let k = 0; k < busy.length; k++) {
    const i = busy[k];
    if (!sim.isActive(i)) continue;
    const a = (dir * wrapAngle(L.phase[i] - L.phase[center]) * L.rowLengthSeats[i]) / (2 * Math.PI);
    if (a > best[L.row[i]]) { best[L.row[i]] = a; seat[L.row[i]] = i; }
  }
  const pts: [number, number][] = [];
  for (const i of seat) if (i >= 0) pts.push([L.px[i], L.pz[i]]);
  if (pts.length < 3) return { cover: pts.length / L.rows, arc: NaN, tilt: NaN };
  const mx = mean(pts.map((p) => p[0])), mz = mean(pts.map((p) => p[1]));
  let sxx = 0, szz = 0, sxz = 0;
  for (const [x, z] of pts) { sxx += (x - mx) ** 2; szz += (z - mz) ** 2; sxz += (x - mx) * (z - mz); }
  const th = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const ux = Math.cos(th), uz = Math.sin(th);
  let res = 0;
  for (const [x, z] of pts) res += (-(x - mx) * uz + (z - mz) * ux) ** 2;
  // inclinaison : angle entre la droite ajustée et la normale de la tribune au point moyen
  let bi = 0, bd = Infinity;
  for (const i of seat) if (i >= 0) { const d = (L.px[i] - mx) ** 2 + (L.pz[i] - mz) ** 2; if (d < bd) { bd = d; bi = i; } }
  const tilt = (Math.acos(Math.min(1, Math.abs(ux * L.nx[bi] + uz * L.nz[bi]))) * 180) / Math.PI;
  return { cover: pts.length / L.rows, arc: Math.sqrt(res / pts.length) / STADIUM.seatSpacing, tilt };
}

function realExperiments(stade: SeatLayout, common: Record<string, unknown>) {
  const center = centerSeat(stade);
  const csrPaper = buildNeighbors(stade, OLA.radiusSeatsB, OLA.w0, 1, 1);
  const csrLat = buildNeighbors(stade, OLA.radiusSeatsB, OLA.w0, 1, REAL.perceptionKappa);
  const SEEDS = QUICK ? 3 : 8;

  // 5. Forme du front ------------------------------------------------------------
  console.log("5. Forme du front au départ");
  const times = [0.5, 1, 2, 4, 8, 15];
  const shapeRows: (number | string)[][] = [];
  const shapes: Record<string, { t: number; cover: number; arc: number; tilt: number }[]> = {};
  for (const [perception, csr, dt, part] of [["papier", csrPaper, OLA.dt, 1], ["laterale", csrLat, REAL.dt, REAL.participation]] as const) {
    for (const launch of ["groupe", "bloc"] as const) {
      const acc = times.map(() => ({ cover: [] as number[], arc: [] as number[], tilt: [] as number[] }));
      for (let sd = 0; sd < SEEDS; sd++) {
        const sim = new OlaSim(stade, csr, { c: OLA.c, deltaC: OLA.deltaC, nActive: OLA.nActive, nRefractory: OLA.nRefractory, participation: part }, 500 + sd);
        const g = launch === "bloc" ? pickBlock(stade, center, REAL.blockWidth, true, 1, OLA.radiusSeatsB) : pickInitiators(stade, csr, center, OLA.triggerN, true, 1);
        sim.trigger(g.initiators, g.behind);
        const last = Math.round(times[times.length - 1] / dt);
        for (let s = 1; s <= last; s++) {
          sim.step();
          times.forEach((T, k) => {
            if (s !== Math.round(T / dt)) return;
            const f = frontShape(sim, stade, center, 1);
            acc[k].cover.push(f.cover);
            if (Number.isFinite(f.arc)) { acc[k].arc.push(f.arc); acc[k].tilt.push(f.tilt); }
          });
        }
      }
      const key = `${launch}-${perception}`;
      shapes[key] = times.map((T, k) => ({ t: T, cover: mean(acc[k].cover), arc: mean(acc[k].arc), tilt: mean(acc[k].tilt) }));
      shapes[key].forEach((r) => shapeRows.push([launch, perception, r.t, r.cover, r.arc, r.tilt]));
      console.log(`  ${launch.padEnd(6)} ${perception.padEnd(8)} : ` + shapes[key].map((r) => `${r.t} s : hauteur ${(r.cover * 100).toFixed(0)} %, écart ${r.arc.toFixed(1)}, incl. ${r.tilt.toFixed(0)}°`).join(" | "));
    }
  }
  writeCsv("ola_forme_front.csv", { ...common, graines: `500..${499 + SEEDS}`, groupe: `${OLA.triggerN} sièges les plus proches du centre`, bloc: `${REAL.blockWidth} sièges de large sur toute la hauteur`, kappa_laterale: REAL.perceptionKappa,
    mesure: "front = siège debout le plus en avant de chaque rangée ; écart = écart quadratique moyen à la droite ajustée (sièges de 0,6 m) ; inclinaison = angle entre cette droite et la normale de la tribune" },
    ["lancement", "perception", "t_s", "part_des_rangees_atteintes", "ecart_a_la_droite_sieges", "inclinaison_deg"], shapeRows);

  // 6. Calibrage de la version réaliste ----------------------------------------------
  console.log("6. Calibrage de la version « comme en vrai »");
  const target = 20; // source: Farkas et al. 2002, texte p. 1 : « 12m/s (20 seats/s) »
  const sps: number[] = [], wid: number[] = [];
  for (let sd = 0; sd < SEEDS; sd++) {
    const sim = new OlaSim(stade, csrLat, { c: OLA.c, deltaC: OLA.deltaC, nActive: OLA.nActive, nRefractory: OLA.nRefractory, participation: REAL.participation }, 600 + sd);
    const g = pickBlock(stade, center, REAL.blockWidth, true, 1, OLA.radiusSeatsB);
    sim.trigger(g.initiators, g.behind);
    const tr = new WaveTracker(stade, 1, 20);
    tr.start(center);
    // premier tour : du pas 30 au pas 180 (environ 500 sièges), avant tout effet de fatigue
    for (let s = 1; s <= 180; s++) {
      sim.step();
      const snap = tr.update(sim);
      if (s >= 30 && Number.isFinite(snap.speed)) { sps.push(snap.speed); wid.push(snap.width); }
    }
  }
  const calib = { seatsPerStep: mean(sps), dt: mean(sps) / target, width: mean(wid), speedWithConfigDt: mean(sps) / REAL.dt };
  console.log(`  ${calib.seatsPerStep.toFixed(3)} sièges/pas, dt = ${calib.dt.toFixed(4)} s pour 20 sièges/s, largeur ${calib.width.toFixed(1)} sièges ; avec dt = ${REAL.dt} s : ${calib.speedWithConfigDt.toFixed(1)} sièges/s`);
  writeCsv("ola_calibrage_reel.csv", { ...common, kappa: REAL.perceptionKappa, participation: REAL.participation, lancement: `bloc de ${REAL.blockWidth} sièges`, fenetre: "pas 30 à 180", graines: `600..${599 + SEEDS}` },
    ["sieges_par_pas", "dt_calibre_s", "largeur_sieges", "dt_config_s", "vitesse_avec_dt_config"],
    [[calib.seatsPerStep, calib.dt, calib.width, REAL.dt, calib.speedWithConfigDt]]);

  // 7. Fatigue -----------------------------------------------------------------------
  console.log("7. Fatigue");
  const fatRows: (number | string)[][] = [];
  const fatigue: { seed: number; lifetime: number; laps: number }[] = [];
  for (let sd = 0; sd < SEEDS; sd++) {
    const sim = new OlaSim(stade, csrLat, {
      c: OLA.c, deltaC: OLA.deltaC, nActive: OLA.nActive, nRefractory: OLA.nRefractory,
      participation: REAL.participation, fatigue: REAL.fatigue, recoverySteps: REAL.recoverySeconds / REAL.dt,
    }, 700 + sd);
    const g = pickBlock(stade, center, REAL.blockWidth, true, 1, OLA.radiusSeatsB);
    sim.trigger(g.initiators, g.behind);
    const tr = new WaveTracker(stade, REAL.dt);
    tr.start(center);
    let s = 0, laps = 0;
    const maxSteps = Math.round(900 / REAL.dt);
    for (s = 1; s <= maxSteps; s++) {
      sim.step();
      const snap = tr.update(sim);
      laps = snap.laps;
      if (!sim.alive) break;
    }
    const lifetime = s * REAL.dt;
    fatigue.push({ seed: 700 + sd, lifetime, laps });
    fatRows.push([700 + sd, lifetime, laps]);
  }
  console.log(`  durée de vie ${mean(fatigue.map((f) => f.lifetime)).toFixed(0)} s en moyenne, tours : ${fatigue.map((f) => f.laps).join(", ")}`);
  writeCsv("ola_fatigue.csv", { ...common, fatigue: REAL.fatigue, recuperation_s: REAL.recoverySeconds, participation: REAL.participation, kappa: REAL.perceptionKappa, dt: REAL.dt, limite_s: 900 },
    ["graine", "duree_de_vie_s", "tours_complets"], fatRows);

  return { shapes, calibrage: calib, fatigue };
}
