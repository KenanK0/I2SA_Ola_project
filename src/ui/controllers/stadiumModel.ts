/**
 * Le stade partagé par la ola et les applaudissements (une même population de spectateurs).
 */
import { PlanGrid, buildStadium, type SeatLayout } from "@/sim/stadium";

export class StadiumModel {
  layout: SeatLayout;
  grid: PlanGrid;
  rows: number;
  /** Incrémenté à chaque reconstruction : le rendu recrée ses tampons. */
  version = 0;

  constructor(rows: number) {
    this.rows = rows;
    this.layout = buildStadium({ rows });
    this.grid = new PlanGrid(this.layout, 4);
  }

  rebuild(rows: number): void {
    if (rows === this.rows) return;
    this.rows = rows;
    this.layout = buildStadium({ rows });
    this.grid = new PlanGrid(this.layout, 4);
    this.version++;
  }

  /** Siège le plus proche d'un point du plan (x, z). */
  nearestSeat(x: number, z: number): number {
    return this.grid.nearest(x, z);
  }
}
