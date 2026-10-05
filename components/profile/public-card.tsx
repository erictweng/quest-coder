"use client";

import { levelFromXp } from "../../lib/levels";

/** What other players may see. Shown on the home map's player badge and from the profile page. */
export type PublicPlayer = { name: string | null; xp: number; shards: number; questsCleared: number; bossesLabel: string; bestSkill: string | null };

export function PublicCardBody({ player }: { player: PublicPlayer }) {
  const level = levelFromXp(player.xp);
  return (
    <>
      <p className="mq-hm-card__pub"><span>Public player card</span><span>Level {level.level} · {level.title}</span></p>
      <div className="mq-hm-stats">
        <span><b>{player.questsCleared}</b>Quests</span>
        <span><b>{player.bossesLabel.split(" ")[0]}</b>Bosses</span>
        <span><b>{player.shards}</b>Shards</span>
      </div>
      <p className="mq-hm-kv"><span>Bosses</span><b>{player.bossesLabel}</b></p>
      <p className="mq-hm-kv"><span>Best skill</span><b>{player.bestSkill ?? "None yet"}</b></p>
      <p className="mq-hm-kv"><span>Experience</span><b>{player.xp} XP total</b></p>
    </>
  );
}
