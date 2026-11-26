"use client";
import { requestReset, setState, useUi, type Tab } from "./store";

const TABS: { id: Tab; label: string }[] = [
  { id: "ola", label: "Ola" },
  { id: "applause", label: "Applaudissements" },
  { id: "crowd", label: "Sortie" },
  { id: "soiree", label: "Soirée" },
];

function PlayIcon({ playing }: { playing: boolean }) {
  return playing ? (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="1" width="3.5" height="12" fill="currentColor" /><rect x="8.5" y="1" width="3.5" height="12" fill="currentColor" /></svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1 L13 7 L3 13 Z" fill="currentColor" /></svg>
  );
}

function ResetIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M3 8 a5 5 0 1 0 1.6 -3.7" /><path d="M3 2.5 V5.2 H5.7" />
    </svg>
  );
}

export function TopBar({ disabledTabs = [] }: { disabledTabs?: Tab[] }) {
  const tab = useUi((s) => s.tab);
  const playing = useUi((s) => s.playing);
  const speed = useUi((s) => s.speed);
  const seed = useUi((s) => s.seed);
  return (
    <header className="barre">
      <div className="marque">Le Stade</div>
      <nav className="onglets" role="tablist" aria-label="Modules">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            className="onglet"
            aria-selected={tab === t.id}
            disabled={disabledTabs.includes(t.id)}
            onClick={() => setState({ tab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div className="commandes">
        <button className="bouton-icone" onClick={() => setState({ playing: !playing })} aria-label={playing ? "Mettre en pause" : "Lancer"} title={playing ? "Pause" : "Lecture"}>
          <PlayIcon playing={playing} />
        </button>
        <button className="bouton-icone" onClick={requestReset} aria-label="Réinitialiser" title="Réinitialiser">
          <ResetIcon />
        </button>
        <div className="segments" role="group" aria-label="Vitesse de simulation">
          {([1, 2, 4] as const).map((v) => (
            <button key={v} aria-pressed={speed === v} onClick={() => setState({ speed: v })}>×{v}</button>
          ))}
        </div>
        <label className="graine">
          Graine
          <input
            type="number"
            value={seed}
            min={0}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) setState({ seed: Math.max(0, Math.floor(v)) });
            }}
          />
        </label>
      </div>
    </header>
  );
}
