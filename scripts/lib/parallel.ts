/**
 * Exécution parallèle de tâches indépendantes dans des processus enfants (un cœur chacun).
 * Le script appelant se relance lui-même avec PARALLEL_CHILD=1 ; l'enfant reçoit une tâche,
 * appelle `work` et renvoie le résultat.
 */
import { fork } from "node:child_process";
import { cpus } from "node:os";

export async function runTasks<T, R>(selfPath: string, tasks: T[], work: (t: T) => R): Promise<R[]> {
  if (process.env.PARALLEL_CHILD === "1") {
    await new Promise<void>((resolve) => {
      process.on("message", (t: T) => {
        const r = work(t);
        process.send?.(r, () => { resolve(); process.exit(0); });
      });
    });
    return [];
  }
  const results: R[] = new Array(tasks.length);
  let next = 0;
  const workers = Math.max(1, Math.min(cpus().length, tasks.length));
  await Promise.all(Array.from({ length: workers }, async () => {
    while (next < tasks.length) {
      const idx = next++;
      results[idx] = await new Promise<R>((resolve, reject) => {
        const child = fork(selfPath, process.argv.slice(2), { env: { ...process.env, PARALLEL_CHILD: "1" }, execArgv: process.execArgv });
        child.once("message", (m) => resolve(m as R));
        child.once("error", reject);
        child.send(tasks[idx] as object);
      });
      process.stdout.write(".");
    }
  }));
  process.stdout.write("\n");
  return results;
}

export const isChild = (): boolean => process.env.PARALLEL_CHILD === "1";
