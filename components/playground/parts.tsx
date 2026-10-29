"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Header shown above the full-size playground (hidden in the compact combat-log variant). */
export function PlaygroundHead({ compact, sub }: { compact?: boolean; sub: string }) {
  if (compact) return null;
  return (
    <div className="mq-pg-head">
      <h3>Playground</h3>
      <span className="mq-pg-head__sub">{sub}</span>
    </div>
  );
}

/** One of the three numbered steps: Input, Predict, Watch it. */
export function PlaygroundStep({ n, title, sub, children }: { n: 1 | 2 | 3; title: string; sub: string; children: ReactNode }) {
  return (
    <div className="mq-pg-sec" role="group" aria-label={`Step ${n}: ${title}`}>
      <h4>
        <span className="mq-pg-n" aria-hidden="true">
          {n}
        </span>
        {title} <small>{sub}</small>
      </h4>
      {children}
    </div>
  );
}

/** The technique is a Hint, not part of the playground. */
export function LockedLine({ what }: { what: string }) {
  return (
    <p className="mq-pg-locked">
      <span aria-hidden="true">🔒</span>
      <span>
        Technique walkthrough ({what}) stays behind <b>Hints</b>. This playground only shows <i>what is being asked</i>.
      </span>
    </p>
  );
}

/** Dark caption box under the step player. Announced politely so screen-reader users hear each frame. */
export function Caption({ children }: { children: ReactNode }) {
  return (
    <div className="mq-pg-caption" aria-live="polite" data-testid="pg-caption">
      {children}
    </div>
  );
}

/**
 * Integer field that keeps a local draft while typing ("-", "") and commits every valid integer at once,
 * so warnings and the flap react live. Leaving the field restores the committed value.
 */
export function IntField({ value, onCommit, label, className = "", maxLength = 4, digitsOnly = false }: { value: number | string; onCommit: (value: string) => void; label: string; className?: string; maxLength?: number; digitsOnly?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(value);
  return (
    <input
      className={`mq-pg-num ${className}`}
      type="text"
      inputMode={digitsOnly ? "numeric" : "text"}
      autoComplete="off"
      spellCheck={false}
      maxLength={maxLength}
      aria-label={label}
      value={shown}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        if (digitsOnly ? /^\d*$/.test(next) : /^-?\d+$/.test(next)) onCommit(next);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

/** prefers-reduced-motion, read after mount (SSR renders the motion-on markup; CSS also guards). */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced;
}
