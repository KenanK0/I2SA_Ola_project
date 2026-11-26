/**
 * Expériences sur la sortie (sans interface). Lancement : npm run exp:crowd
 *
 * 1. Vomitoire (Helbing, Farkas, Vicsek 2000) : débit à la porte en fonction de la vitesse désirée
 *    (effet « plus vite, c'est plus lent ») et de la largeur de la porte ; 200 personnes, salle de
 *    15 × 15 m. Référence : 0,73 personne/s pour une porte de 1 m à v0 ≈ 0,8 m/s.
 * 2. Coursive (Helbing et Molnár 1995) : nombre de files en fonction de la largeur du couloir,
 *    à 0,3 piéton/m², pour Δt = 0,5 s (retenu) et Δt = 2 s (valeur du papier).
 *    Référence : N(W) = 0,36 W + 0,59 (fig. 3).
 * 3. Coursive : indicateur de files et débit en fonction de la densité.
 *
 * Sorties : data/crowd_*.csv, public/data/crowd.json.
 */
import { fileURLToPath } from "node:url";
import { CROWD } from "../src/sim/config";
import { CrowdSim, LaneProfile, laneIndex } from "../src/sim/crowd";
import { mean, stdev } from "../src/sim/metrics";
import { timer, writeCsv, writeJson } from "./lib/csv";
import { isChild, runTasks } from "./lib/parallel";

type Task =
  | { kind: "porte"; v0: number; door: number; seed: number }
  | { kind: "couloir"; width: number; density: number; stepTime: number; seed: number; T: number };
interface Result { task: Task; flow?: number; leaving?: number; exited?: number; lanes?: number; laneIdx?: number; corridorFlow?: number }

function work(task: Task): Result {
  if (task.kind === "porte") {
    const sim = CrowdSim.vomitoire({ count: CROWD.door.count, doorWidth: task.door, desiredSpeed: task.v0, seed: task.seed });
    while (sim.remaining() > 0 && sim.t < 600) sim.step();
    const ex = sim.exits;
    const n = ex.length;
    // débit en régime : entre la 10e et la (n − 10)e sortie
    const flow = n > 30 ? (n - 20) / (ex[n - 11] - ex[9]) : NaN;
    return { task, flow, leaving: n === CROWD.door.count ? ex[n - 1] : NaN, exited: n };
  }
  (CROWD.corridor as unknown as { stepTime: number }).stepTime = task.stepTime;
  const sim = CrowdSim.coursive({ width: task.width, length: CROWD.corridor.length, density: task.density, seed: task.seed, reentry: "aleatoire" });
  const lanes: number[] = [], idx: number[] = [];
  const steps = Math.round(task.T / sim.dt);
  const every = Math.round(10 / sim.dt);
  const sampleEvery = Math.round(0.5 / sim.dt);
  const profile = new LaneProfile(task.width, 10);
  let passStart = 0;
  for (let k = 1; k <= steps; k++) {
    sim.step();
    if (k % sampleEvery === 0) profile.add(sim);
    if (k === Math.round(steps / 2)) passStart = sim.passages.length;
    if (k > steps / 2 && k % every === 0) { lanes.push(profile.lanes()); idx.push(laneIndex(sim, CROWD.corridor.laneBand)); }
  }
  // débit : passages en bout de couloir par seconde et par mètre de largeur, sur la 2e moitié
  const corridorFlow = (sim.passages.length - passStart) / (task.T / 2) / task.width;
  return { task, lanes: mean(lanes), laneIdx: mean(idx), corridorFlow };
}

if (isChild()) {
  await runTasks(fileURLToPath(import.meta.url), [], work);
} else {
  const clock = timer();
  const self = fileURLToPath(import.meta.url);
  const tasks: Task[] = [];
  const V0 = [0.6, 0.8, 1, 1.2, 1.5, 2, 3, 4, 5]; // source: Helbing et al. 2000, fig. 1c (axe des vitesses désirées)
  for (const v0 of V0) for (const seed of [1, 2, 3]) tasks.push({ kind: "porte", v0, door: 1, seed });
  const DOORS = [0.8, 1, 1.2, 1.6, 2];
  for (const door of DOORS) for (const v0 of [0.8, 5]) for (const seed of [1, 2]) tasks.push({ kind: "porte", v0, door, seed });
  const WIDTHS = [4, 6, 8, 10, 12];
  for (const width of WIDTHS) for (const stepTime of [CROWD.corridor.stepTime, CROWD.corridor.stepTimePaper]) for (const seed of [1, 2]) tasks.push({ kind: "couloir", width, density: CROWD.corridor.density, stepTime, seed, T: 240 });
  const DENS = [0.1, 0.2, 0.3, 0.5, 0.7, 0.9];
  for (const density of DENS) for (const seed of [1, 2]) tasks.push({ kind: "couloir", width: 10, density, stepTime: CROWD.corridor.stepTime, seed, T: 240 });
  console.log(`${tasks.length} simulations`);
  const res = await runTasks(self, tasks, work);

  const common = { modele_porte: "Helbing, Farkas, Vicsek 2000 (cond-mat/0009448), éq. (1) à (3)", modele_couloir: "Helbing et Molnár 1995 (cond-mat/9805244), éq. (2) à (6)" };
  // 1a. débit selon v0
  const flowV0 = V0.map((v0) => {
    const r = res.filter((x) => x.task.kind === "porte" && x.task.v0 === v0 && x.task.door === 1);
    return { v0, flow: mean(r.map((x) => x.flow!)), flowSd: stdev(r.map((x) => x.flow!)), leaving: mean(r.map((x) => x.leaving!).filter(Number.isFinite)) };
  });
  flowV0.forEach((f) => console.log(`  porte 1 m, v0 = ${f.v0} m/s : débit ${f.flow.toFixed(2)} pers./s, évacuation des 200 en ${f.leaving.toFixed(0)} s`));
  writeCsv("crowd_debit_vitesse.csv", { ...common, personnes: CROWD.door.count, salle: "15 x 15 m", porte_m: 1, graines: "1,2,3", reference: "0,73 pers./s à v0 ≈ 0,8 m/s (Helbing 2000, p. 4)" },
    ["v0_m_s", "debit_pers_s", "ecart_type", "temps_evacuation_s", "debit_sur_v0"], flowV0.map((f) => [f.v0, f.flow, f.flowSd, f.leaving, f.flow / f.v0]));
  // 1b. débit selon la largeur
  const flowDoor: { door: number; v0: number; flow: number }[] = [];
  for (const door of DOORS) for (const v0 of [0.8, 5]) {
    const r = res.filter((x) => x.task.kind === "porte" && x.task.door === door && x.task.v0 === v0);
    flowDoor.push({ door, v0, flow: mean(r.map((x) => x.flow!)) });
  }
  flowDoor.forEach((f) => console.log(`  porte ${f.door} m, v0 = ${f.v0} m/s : débit ${f.flow.toFixed(2)} pers./s`));
  writeCsv("crowd_debit_porte.csv", { ...common, personnes: CROWD.door.count, graines: "1,2" }, ["largeur_porte_m", "v0_m_s", "debit_pers_s"], flowDoor.map((f) => [f.door, f.v0, f.flow]));
  // 2. files selon la largeur
  const lanesW: { width: number; stepTime: number; lanes: number; laneIdx: number; reference: number }[] = [];
  for (const width of WIDTHS) for (const stepTime of [CROWD.corridor.stepTime, CROWD.corridor.stepTimePaper]) {
    const r = res.filter((x) => x.task.kind === "couloir" && x.task.width === width && x.task.stepTime === stepTime && x.task.density === CROWD.corridor.density);
    lanesW.push({ width, stepTime, lanes: mean(r.map((x) => x.lanes!)), laneIdx: mean(r.map((x) => x.laneIdx!)), reference: CROWD.corridor.lanesSlope * width + CROWD.corridor.lanesIntercept });
  }
  lanesW.forEach((l) => console.log(`  couloir ${l.width} m, Δt = ${l.stepTime} s : ${l.lanes.toFixed(1)} files (papier ${l.reference.toFixed(1)}), indicateur ${l.laneIdx.toFixed(2)}`));
  writeCsv("crowd_files_largeur.csv", { ...common, densite: CROWD.corridor.density, longueur_m: CROWD.corridor.length, duree_s: 240, mesure: "moyenne sur la 2e moitié, toutes les 10 s", comptage: "profil sur 10 s, bandes de 0,5 m lissées sur 1,5 m, files d'au moins 1 m", graines: "1,2" },
    ["largeur_m", "dt_ellipse_s", "files", "files_papier", "indicateur_files"], lanesW.map((l) => [l.width, l.stepTime, l.lanes, l.reference, l.laneIdx]));
  // 3. indicateur selon la densité
  const laneD = DENS.map((density) => {
    const r = res.filter((x) => x.task.kind === "couloir" && x.task.width === 10 && x.task.density === density && x.task.stepTime === CROWD.corridor.stepTime);
    return { density, laneIdx: mean(r.map((x) => x.laneIdx!)), lanes: mean(r.map((x) => x.lanes!)), flow: mean(r.map((x) => x.corridorFlow!)) };
  });
  laneD.forEach((l) => console.log(`  densité ${l.density} : indicateur ${l.laneIdx.toFixed(2)}, ${l.lanes.toFixed(1)} files, débit ${l.flow.toFixed(2)} pers./s/m`));
  writeCsv("crowd_files_densite.csv", { ...common, largeur_m: 10, dt_ellipse_s: CROWD.corridor.stepTime, bande_indicateur_m: CROWD.corridor.laneBand, graines: "1,2" },
    ["densite_par_m2", "indicateur_files", "files", "debit_pers_s_m"], laneD.map((l) => [l.density, l.laneIdx, l.lanes, l.flow]));
  writeJson("crowd.json", { flowV0, flowDoor, lanesW, laneD, referenceFlow: CROWD.door.referenceFlow });
  console.log(`Terminé en ${clock()}.`);
}
