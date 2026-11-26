"use client";
/**
 * Mode Soirée : panneau de l'orateur, frise des étapes, graphiques de l'étape en cours.
 * Clavier : → ou Page suivante pour avancer, ← ou Page précédente pour revenir (télécommande de
 * présentation), A pour le mode automatique.
 */
import { useEffect, useRef } from "react";
import { applauseAudio } from "@/audio/applauseAudio";
import { STAGES } from "../controllers/soireeController";
import { ApplauseCharts } from "../applause/ApplauseModule";
import { CrowdCharts } from "../crowd/CrowdModule";
import { getEngine } from "../engine";
import { OlaCharts } from "../ola/OlaModule";
import { getState, setSoiree, setState, useUi } from "../store";

export function goToStage(index: number): void {
  const i = Math.max(0, Math.min(STAGES.length - 1, index));
  setSoiree({ stage: i, started: true });
  setState({ playing: true });
}

export function startSoiree(): void {
  void applauseAudio.start();
  setSoiree({ started: true, stage: 0 });
  setState({ playing: true });
}

/** Raccourcis clavier de l'orateur (actifs dans l'onglet Soirée). */
export function useSoireeKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = getState();
      if (s.tab !== "soiree") return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        void applauseAudio.start();
        if (!s.soiree.started) startSoiree();
        else goToStage(s.soiree.stage + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        goToStage(s.soiree.stage - 1);
      } else if (e.key === "a" || e.key === "A") {
        setSoiree({ auto: !s.soiree.auto });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function SoireePanel() {
  const so = useUi((s) => s.soiree);
  const stage = STAGES[so.stage];
  return (
    <>
      <section className="bloc">
        <div className="etape-numero">Étape {so.stage + 1} sur {STAGES.length}</div>
        <h2 className="etape-titre">{stage.title}</h2>
        <p className="etape-texte">{stage.what}</p>
        <p className="etape-regard">{stage.look}</p>
        {stage.id === "applaudissements" && so.leader ? (
          <p className="etape-note">Un meneur de tribune frappe le rythme lent à partir de 6 s, avec le poids de 10 % de la foule. Barre espace : frappez avec lui.</p>
        ) : null}
      </section>
      <section className="bloc">
        <h2>Conduite</h2>
        {!so.started ? (
          <button className="action" onClick={startSoiree}>Commencer la soirée</button>
        ) : (
          <div className="choix" role="group" aria-label="Étapes">
            <button onClick={() => goToStage(so.stage - 1)} disabled={so.stage === 0}>Étape précédente</button>
            <button onClick={() => goToStage(so.stage + 1)} disabled={so.stage === STAGES.length - 1}>Étape suivante</button>
          </div>
        )}
        <div className="choix" role="group" aria-label="Enchaînement">
          <button aria-pressed={!so.auto} onClick={() => setSoiree({ auto: false })}>Au clavier</button>
          <button aria-pressed={so.auto} onClick={() => setSoiree({ auto: true })}>Automatique</button>
        </div>
        <div className="choix" role="group" aria-label="Meneur">
          <button aria-pressed={so.leader} onClick={() => setSoiree({ leader: true })}>Avec meneur</button>
          <button aria-pressed={!so.leader} onClick={() => setSoiree({ leader: false })}>Sans meneur</button>
        </div>
        <ul className="touches">
          <li><kbd>→</kbd> ou <kbd>Page suivante</kbd> : étape suivante</li>
          <li><kbd>←</kbd> ou <kbd>Page précédente</kbd> : étape précédente</li>
          <li><kbd>A</kbd> : enchaînement automatique</li>
          <li><kbd>Espace</kbd> : applaudir pendant l’étape 3</li>
        </ul>
      </section>
    </>
  );
}

/** Frise des étapes, cliquable ; une barre montre le temps écoulé dans l'étape. */
export function Frise() {
  const so = useUi((s) => s.soiree);
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const eng = getEngine();
      const st = STAGES[eng.soiree.stage];
      if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, eng.soiree.stageTime / st.duration)})`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <ol className="frise" aria-label="Étapes de la soirée">
      {STAGES.map((st, k) => (
        <li key={st.id} className={k === so.stage ? "actuelle" : k < so.stage ? "passee" : ""}>
          <button onClick={() => goToStage(k)} aria-current={k === so.stage ? "step" : undefined}>
            <span className="frise-num">{k + 1}</span>
            <span className="frise-nom">{st.title}</span>
          </button>
          <div className="frise-barre">{k === so.stage && so.started ? <div ref={barRef} /> : null}</div>
        </li>
      ))}
    </ol>
  );
}

export function SoireeCharts() {
  const stage = useUi((s) => STAGES[s.soiree.stage].id);
  if (stage === "ola") return <OlaCharts />;
  if (stage === "applaudissements") return <ApplauseCharts />;
  if (stage === "sortie") return <CrowdCharts scene="vomitoire" />;
  return (
    <div className="graphe graphe-vide">
      <p>Les mesures commencent avec la ola. Appuyez sur → pour passer à l’étape suivante.</p>
    </div>
  );
}
