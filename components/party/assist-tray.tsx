"use client";

import { useEffect, useRef, useState } from "react";
import { assistTargets, type AssistTarget } from "../../lib/assist-targets";
import { FIGHTER_COLORS } from "../../lib/party-boss";
import type { PartyApi } from "./party";

type Props = {
  party: PartyApi;
  labelOf: (quest: string) => string;
  titleOf: (quest: string) => string;
  /** Join their quest in the shared editor; resolves to a problem to show, or null. */
  onAssist: (quest: string) => Promise<string | null>;
  /** Back to a room you're already helping in. */
  onOpenQuest: (quest: string) => void;
};

const colorOf = (t: AssistTarget) => FIGHTER_COLORS[t.index % FIGHTER_COLORS.length];
const firstName = (name: string) => name.trim().charAt(0).toUpperCase() || "?";

/** One teammate: their colour square + initial, a bobbing green ✚, "Ben · Q2". */
function Chip({ t, labelOf, open, onClick }: { t: AssistTarget; labelOf: Props["labelOf"]; open: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`mq-assist-chip${t.helping ? " is-helping" : ""}`} style={{ ["--c" as string]: colorOf(t) }} aria-expanded={open} aria-haspopup="dialog"
      aria-label={t.helping ? `Back to ${t.name}'s editor (${labelOf(t.quest)})` : `Assist ${t.name} on ${labelOf(t.quest)}`} data-testid="assist-chip" data-name={t.name} onClick={onClick}>
      <span className="mq-assist-chip__av" aria-hidden="true">{firstName(t.name)}</span>
      <span className="mq-assist-chip__plus" aria-hidden="true">✚</span>
      <span className="mq-assist-chip__txt">{t.name} · {labelOf(t.quest)}</span>
    </button>
  );
}

/** The small card under a chip: who, which quest, the rule, Hop in. Nothing joins until you press it. */
function HopIn({ t, labelOf, titleOf, onAssist, onOpenQuest, onClose }: Omit<Props, "party"> & { t: AssistTarget; onClose: () => void }) {
  const [joining, setJoining] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const hop = async () => {
    if (t.helping) { onClose(); onOpenQuest(t.quest); return; }
    setJoining(true);
    setProblem(null);
    const p = await onAssist(t.quest);
    setJoining(false);
    if (p) setProblem(p); else onClose();
  };
  return (
    <div className="mq-assist-pop" role="dialog" aria-label={`Assist ${t.name}`} data-testid="assist-pop" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <b>✚ {t.helping ? `Helping ${t.name}` : `Assist ${t.name}`}</b>
      <span>{labelOf(t.quest)}: {titleOf(t.quest)}</span>
      <span className="mq-assist-pop__note">{t.full ? "Their editor already has 2 helpers." : `You join their editor. ${t.name} keeps Submit and the rewards.`}</span>
      {problem ? <span className="mq-assist-pop__note is-warn" role="alert">{problem}</span> : null}
      <span className="mq-assist-pop__btns">
        {t.full ? null : <button type="button" className="mq-btn mq-btn--primary mq-notch" disabled={joining} onClick={() => void hop()}>{joining ? "Joining…" : t.helping ? "Back to editor" : "Hop in"}</button>}
        <button type="button" className="mq-party-link" onClick={onClose}>Not now</button>
      </span>
    </div>
  );
}

/** Close the open card on an outside click. */
function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open, close]);
  return ref;
}

/** Solve top bar: "Party" + one ✚ chip per teammate still solving (only once your own quest is done). */
export function AssistTray({ party, ...rest }: Props) {
  const targets = assistTargets(party.state?.party);
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  const ref = useOutside(open !== null, close);
  if (!targets.length) return null;
  return (
    <span ref={ref} className="mq-assist-tray" data-testid="assist-tray" role="group" aria-label="Help a teammate">
      <span className="mq-assist-tray__label" aria-hidden="true">Party</span>
      {targets.map((t) => (
        <span key={t.memberId} className="mq-assist-slot">
          <Chip t={t} labelOf={rest.labelOf} open={open === t.memberId} onClick={() => setOpen((o) => (o === t.memberId ? null : t.memberId))} />
          {open === t.memberId ? <HopIn t={t} {...rest} onClose={close} /> : null}
        </span>
      ))}
    </span>
  );
}

/** Map party card: the same ✚ chip for this member (if you can help them), opening the same Hop in card. */
export function AssistRowChip({ party, memberId, ...rest }: Props & { memberId: string }) {
  const t = assistTargets(party.state?.party).find((x) => x.memberId === memberId);
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useOutside(open, close);
  if (!t) return null;
  return (
    <span ref={ref} className="mq-assist-slot mq-assist-slot--row">
      <Chip t={t} labelOf={rest.labelOf} open={open} onClick={() => setOpen((o) => !o)} />
      {open ? <HopIn t={t} {...rest} onClose={close} /> : null}
    </span>
  );
}
