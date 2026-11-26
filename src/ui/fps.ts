/**
 * Compteur d'images par seconde, écrit directement dans le DOM (pas d'état React par image).
 */
class FpsMeter {
  private el: HTMLElement | null = null;
  private acc = 0;
  private frames = 0;
  private simAcc = 0;
  /** Dernière mesure (images par seconde), lisible par l'interface et les tests. */
  fps = 0;
  simMs = 0;

  attach(el: HTMLElement | null): void {
    this.el = el;
  }

  frame(delta: number, simMs: number): void {
    this.acc += delta;
    this.frames++;
    this.simAcc += simMs;
    if (this.acc >= 0.5) {
      this.fps = this.frames / this.acc;
      this.simMs = this.simAcc / this.frames;
      this.acc = 0;
      this.frames = 0;
      this.simAcc = 0;
      if (this.el) this.el.textContent = `${Math.round(this.fps)} images/s, calcul ${this.simMs.toFixed(1).replace(".", ",")} ms`;
    }
  }
}

export const fpsMeter = new FpsMeter();
