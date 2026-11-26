/**
 * Séries temporelles à capacité fixe pour les graphiques en direct.
 * Écrites par la simulation à chaque pas, lues par les graphiques quelques fois par seconde.
 */
export class TimeSeries {
  readonly t: Float64Array;
  readonly ys: Float64Array[];
  private head = 0;
  private size = 0;
  /** Incrémenté à chaque ajout : les graphiques ne redessinent que si la série a changé. */
  version = 0;

  constructor(readonly capacity: number, readonly channels: number) {
    this.t = new Float64Array(capacity);
    this.ys = Array.from({ length: channels }, () => new Float64Array(capacity));
  }

  push(t: number, ...values: number[]): void {
    this.t[this.head] = t;
    for (let c = 0; c < this.channels; c++) this.ys[c][this.head] = values[c] ?? NaN;
    this.head = (this.head + 1) % this.capacity;
    this.size = Math.min(this.size + 1, this.capacity);
    this.version++;
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
    this.version++;
  }

  get length(): number {
    return this.size;
  }

  last(channel: number): number {
    if (this.size === 0) return NaN;
    return this.ys[channel][(this.head - 1 + this.capacity) % this.capacity];
  }

  /** Données au format uPlot : [x, y1, y2, ...], dans l'ordre chronologique. */
  toAligned(): (number | null)[][] {
    const n = this.size;
    const start = (this.head - n + this.capacity) % this.capacity;
    const out: (number | null)[][] = [new Array(n)];
    for (let c = 0; c < this.channels; c++) out.push(new Array(n));
    for (let k = 0; k < n; k++) {
      const idx = (start + k) % this.capacity;
      out[0][k] = this.t[idx];
      for (let c = 0; c < this.channels; c++) {
        const v = this.ys[c][idx];
        out[c + 1][k] = Number.isFinite(v) ? v : null;
      }
    }
    return out;
  }
}
