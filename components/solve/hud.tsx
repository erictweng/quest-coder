import type { ReactNode } from "react";
import { levelFromXp } from "../../lib/levels";
import { StatBar } from "../medieval/primitives";
import { PixelSprite } from "../medieval/sprites";
import { MEDIEVAL } from "../medieval/tokens";
import { BrandButton } from "../frame/top-bar";

/** Slim top bar for the solve screen: brand (way home), the quest, the player's level, and the avatar (or sign-in). */
export function SolveHud({ playerName, xp, questTitle, regionTitle, isBoss, statusLabel, statusGood, onHome, account, party }: {
  playerName: string | null;
  xp: number;
  questTitle: string;
  regionTitle: string;
  isBoss: boolean;
  statusLabel: string;
  statusGood: boolean;
  onHome: () => void;
  account: ReactNode;
  /** Party: the ✚ teammate chips (help someone still solving), after the quest title. */
  party?: ReactNode;
}) {
  const level = levelFromXp(xp);
  return (
    <div className="mq-topbar mq-topbar--slim" data-testid="solve-hud">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <BrandButton onHome={onHome} />
        <div className="min-w-0">
          <p className="m-0 hidden text-xs uppercase tracking-[0.2em] text-[var(--mq-gold)] sm:block">{isBoss ? "Boss fight" : "Quest"} · {regionTitle}</p>
          <p className="m-0 max-w-[60vw] truncate text-sm text-[var(--mq-text)] sm:max-w-[40vw]">{questTitle}</p>
        </div>
        <span className="hidden sm:inline" role="status">
          <span className="mq-hud-chip text-xs"><PixelSprite name={statusGood ? "check" : "sword"} scale={2} />{statusLabel}</span>
        </span>
        {party}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {playerName ? (
          <div className="flex items-center gap-2" data-testid="hud-player">
            <div className="text-xs sm:w-[180px]">
              <p className="m-0 truncate text-[var(--mq-text)]">{playerName} · Lv {level.level}<span className="sm:hidden"> · {level.xpIntoLevel}/{level.xpForNext} XP</span></p>
              <div className="mq-hud-bar hidden sm:block"><StatBar label="XP" value={level.xpIntoLevel} max={level.xpForNext} color={MEDIEVAL.gold} /></div>
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 text-xs">{account}</div>
      </div>
    </div>
  );
}
