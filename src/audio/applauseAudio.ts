/**
 * Son des applaudissements (Web Audio API), synthétisé : aucun fichier à charger.
 *
 * Méthode granulaire (décision Q16) : à chaque image, on joue jusqu'à MAX_GRAINS claquements courts,
 * décalés au hasard dans l'intervalle de temps simulé, avec un volume qui suit le nombre de
 * claquements de la foule. En désordre, cela donne un bruissement continu ; en synchronie, les
 * claquements se regroupent et le son devient rythmé, sans programmer ce rythme.
 * Un fond de bruit filtré suit l'enveloppe globale pour épaissir la foule.
 *
 * Le contexte audio n'est créé qu'après une action de l'utilisateur (règle des navigateurs).
 */
import type { ClapBurst } from "@/ui/controllers/applauseController";

const MAX_GRAINS = 10; // par image
const LATENCY = 0.06; // s : marge pour programmer les sons dans le futur proche
const VARIANTS = 8;

export class ApplauseAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private claps: AudioBuffer[] = [];
  private volume = 0.8;
  private muted = false;
  private lastSimT = -1;

  get started(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** À appeler depuis un geste de l'utilisateur (clic, touche). */
  async start(): Promise<void> {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);
      this.claps = Array.from({ length: VARIANTS }, (_, k) => synthClap(ctx, k));
      this.startBed(ctx);
    }
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  setVolume(v: number, muted: boolean): void {
    this.volume = v;
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : v, this.ctx.currentTime, 0.05);
  }

  /** Coupe le fond sonore (changement d'onglet, pause). */
  silence(): void {
    if (this.bedGain && this.ctx) this.bedGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }

  /**
   * Joue les claquements simulés depuis le dernier appel.
   * simNow : temps simulé réel courant ; speed : facteur de vitesse de la simulation.
   */
  pump(bursts: ClapBurst[], simNow: number, speed: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || !this.master || !this.bedGain) return;
    const fresh = bursts.filter((b) => b.t > this.lastSimT);
    this.lastSimT = simNow;
    if (!fresh.length) {
      this.bedGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      return;
    }
    let total = 0;
    for (const b of fresh) total += b.share;
    // Enveloppe du fond : racine de la part de la foule qui claque par seconde simulée.
    const now = ctx.currentTime + LATENCY;
    for (const b of fresh) {
      const at = now + (b.t - simNow) / speed;
      const level = Math.min(1.2, Math.sqrt(b.share / Math.max(1e-4, b.span)) * 0.08);
      this.bedGain.gain.setTargetAtTime(level, Math.max(ctx.currentTime, at), 0.015);
    }
    // Grains : répartis selon le nombre de claquements de chaque pas.
    const grains = Math.min(MAX_GRAINS, Math.ceil(total * 400));
    if (grains === 0 || total <= 0) return;
    const perGrain = Math.min(0.5, Math.sqrt(total) / Math.sqrt(grains)) * 0.9;
    for (let g = 0; g < grains; g++) {
      // tirage d'un pas proportionnellement à sa part de claquements
      let r = Math.random() * total;
      let pick = fresh[fresh.length - 1];
      for (const b of fresh) { r -= b.share; if (r <= 0) { pick = b; break; } }
      const jitter = Math.random() * pick.span;
      const at = now + (pick.t + jitter - simNow) / speed;
      this.playClap(Math.max(ctx.currentTime, at), perGrain * (0.75 + 0.5 * Math.random()));
    }
  }

  /** Claquement de l'utilisateur : net, immédiat. */
  userClap(): void {
    if (!this.ctx || this.ctx.state !== "running") return;
    this.playClap(this.ctx.currentTime + 0.005, 0.9);
  }

  private playClap(at: number, gain: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.claps[Math.floor(Math.random() * this.claps.length)];
    src.playbackRate.value = 0.9 + Math.random() * 0.25;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.master!);
    src.start(at);
  }

  private startBed(ctx: AudioContext): void {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1500;
    bp.Q.value = 0.7;
    this.bedGain = ctx.createGain();
    this.bedGain.gain.value = 0;
    src.connect(bp).connect(this.bedGain).connect(this.master!);
    src.start();
  }
}

/** Un claquement : bruit blanc, attaque d'1 ms, décroissance exponentielle, filtre passe-bande. */
function synthClap(ctx: AudioContext, variant: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 0.12);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const f0 = 900 + 180 * variant; // centre du filtre (Hz)
  const q = 1.1 + 0.15 * (variant % 3);
  const tau = 0.012 + 0.002 * (variant % 4); // décroissance (s)
  // biquad passe-bande (RBJ), gain de crête constant
  const w0 = (2 * Math.PI * f0) / sr;
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0, b2 = -alpha / a0, a1 = (-2 * Math.cos(w0)) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = (t < 0.001 ? t / 0.001 : 1) * Math.exp(-t / tau) + 0.25 * Math.exp(-t / (tau * 3.5));
    const x = (Math.random() * 2 - 1) * env;
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    d[i] = y;
    peak = Math.max(peak, Math.abs(y));
  }
  for (let i = 0; i < len; i++) d[i] /= peak || 1;
  return buf;
}

export const applauseAudio = new ApplauseAudio();
