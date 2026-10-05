import type { QuestState } from "../medieval/primitives";

/** View models the page computes from progress; hub components only render them. */
export type HubQuest = {
  id: string;
  title: string;
  brief: string;
  xp: number;
  gold: number;
  shards: number;
  isBoss: boolean;
  state: QuestState;
  lockedReason?: string;
};

export type HubRegion = {
  slug: string;
  title: string;
  cleared: number;
  total: number;
  boss: HubQuest;
};
