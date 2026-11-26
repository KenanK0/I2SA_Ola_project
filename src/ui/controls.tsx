"use client";
/** Réglages réutilisables du panneau latéral. */
import type { ReactNode } from "react";

export function Slider({ label, value, min, max, step, onChange, format, hint }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  hint?: ReactNode;
}) {
  const id = `r-${label.replace(/\W+/g, "-")}`;
  return (
    <div className="reglage">
      <div className="reglage-tete">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{format ? format(value) : String(value)}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

export function Choice<T extends string | number>({ label, value, options, onChange }: {
  label?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="reglage">
      {label ? <div className="reglage-tete"><label>{label}</label></div> : null}
      <div className="choix" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={String(o.value)} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string; detail?: string }[] }) {
  return (
    <ul className="legende">
      {items.map((it) => (
        <li key={it.label}>
          <span className="pastille" style={{ background: it.color }} />
          <span>{it.label}</span>
          {it.detail ? <em>{it.detail}</em> : null}
        </li>
      ))}
    </ul>
  );
}

export const fr = (v: number, digits = 2) => v.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
