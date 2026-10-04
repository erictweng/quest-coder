import type { ReactNode } from "react";
import { levelFromXp } from "../../lib/levels";
import { StatBar } from "../medieval/primitives";
import { PixelSprite } from "../medieval/sprites";
import { MEDIEVAL } from "../medieval/tokens";

/** In-game top bar for the solve screen: way home, the quest, the player, and account controls. */
export function SolveHud({ playerName, xp, questTitle, regionTitle, isBoss, statusLabel, statusGood, onHome, account }: {
  playerName: string | null;
  xp: number;
  questTitle: string;
  regionTitle: string;
  isBoss: boolean;
  statusLabel: string;
  statusGood: boolean;
  onHome: () => void;
  account: ReactNode;
}) {
  const level = levelFromXp(xp);
  return (
    <div className="mq-panel mq-panel--oak mq-notch flex flex-wrap items-center justify-between gap-x-4 gap-y-2 !px-3 !py-2" data-testid="solve-hud">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <button type="button" className="mq-btn mq-btn--wood mq-notch !min-h-[40px] !px-3 !py-1 text-sm" onClick={onHome} title="Return to town"><PixelSprite name="castle" scale={2} />Home</button>
        <div className="min-w-0">
          <p className="m-0 hidden text-xs uppercase tracking-[0.2em] text-[var(--mq-gold)] sm:block">{isBoss ? "Boss fight" : "Quest"} · {regionTitle}</p>
          <p className="m-0 max-w-[60vw] truncate text-sm text-[var(--mq-text)] sm:max-w-[40vw]">{questTitle}</p>
        </div>
        <span className="hidden sm:inline" role="status">
          <span className="mq-hud-chip text-xs"><PixelSprite name={statusGood ? "check" : "sword"} scale={2} />{statusLabel}</span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {playerName ? (
          <div className="flex items-center gap-2" data-testid="hud-player">
            <PixelSprite name="knight" scale={2} />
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
