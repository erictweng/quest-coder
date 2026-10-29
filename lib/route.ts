/**
 * The address bar mirrors the screen: every page of the app has its own URL, so Refresh and Back keep the player
 * where they were. One client page still draws every screen (next.config.ts rewrites these paths to `/`); the
 * solve screen moves to a real `app/quest/[id]` page later, at the same `/quest/<id>` address.
 *
 *   /                       Home (map + bulletin)
 *   /campaigns/<region>     Campaigns, with that region selected
 *   /quests?q=&status=&region=&difficulty=&category=   the Quests list and its filters
 *   /quest/<id>             the solve screen for one quest
 *   /profile                your private profile
 *
 * Pure: parse/format only. Whether a quest or region exists is checked by the page, which knows the packs.
 */
import type { QuestFilters, StatusFilter } from "./quest-list.ts";

export type Route =
  | { view: "hub" }
  | { view: "profile" }
  | { view: "campaigns"; region: string | null }
  | { view: "questions"; filters: QuestFilters }
  | { view: "solve"; quest: string; legacyLink?: boolean };

/** sessionStorage: the screen to return to after Google sign-in. */
export const RETURN_TO_KEY = "quest-coder:return-to";

export const EMPTY_QUEST_FILTERS: QuestFilters = { query: "", status: "all", region: "all", difficulty: "all", category: "all" };
const STATUSES: StatusFilter[] = ["all", "notStarted", "inProgress", "cleared"];
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/i;

/** Paths next.config.ts rewrites to the app page. Keep in sync with `parseRoute`. */
export const APP_PATH_SOURCES = ["/quest/:id", "/campaigns", "/campaigns/:region", "/quests", "/profile"] as const;

function segment(raw: string | undefined) {
  if (!raw) return null;
  try {
    const value = decodeURIComponent(raw);
    return SLUG.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function parseRoute(pathname: string, search = ""): Route {
  const params = new URLSearchParams(search);
  const parts = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  if (parts.length === 0) {
    // Older links: /?quest=<id>. They open fresh, like any link, and are rewritten to /quest/<id>.
    const legacy = segment(params.get("quest") ?? undefined);
    return legacy ? { view: "solve", quest: legacy, legacyLink: true } : { view: "hub" };
  }
  const [head, second, ...rest] = parts;
  if (rest.length) return { view: "hub" };
  if (head === "quest") {
    const quest = segment(second);
    return quest ? { view: "solve", quest } : { view: "hub" };
  }
  if (head === "campaigns") return second === undefined ? { view: "campaigns", region: null } : { view: "campaigns", region: segment(second) };
  if (second !== undefined) return { view: "hub" };
  if (head === "profile") return { view: "profile" };
  if (head === "quests") {
    const status = params.get("status") as StatusFilter | null;
    const difficulty = Number(params.get("difficulty"));
    return {
      view: "questions",
      filters: {
        query: (params.get("q") ?? "").slice(0, 100),
        status: status && STATUSES.includes(status) ? status : "all",
        region: segment(params.get("region") ?? undefined) ?? "all",
        difficulty: [1, 2, 3].includes(difficulty) ? difficulty : "all",
        category: segment(params.get("category") ?? undefined)?.toLowerCase() ?? "all"
      }
    };
  }
  return { view: "hub" };
}

export function formatRoute(route: Route): string {
  switch (route.view) {
    case "hub": return "/";
    case "profile": return "/profile";
    case "campaigns": return route.region ? `/campaigns/${encodeURIComponent(route.region)}` : "/campaigns";
    case "solve": return `/quest/${encodeURIComponent(route.quest)}`;
    case "questions": {
      const { query, status, region, difficulty, category } = route.filters;
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (status !== "all") params.set("status", status);
      if (region !== "all") params.set("region", region);
      if (difficulty !== "all") params.set("difficulty", String(difficulty));
      if (category && category !== "all") params.set("category", category);
      const search = params.toString();
      return search ? `/quests?${search}` : "/quests";
    }
  }
}

/**
 * New history entry or replace the current one? A different screen or a different quest is a step Back can return
 * to; changing a filter or the selected region refines the same screen, so it replaces (no Back spam while typing).
 */
export function isNewEntry(from: string, to: string): boolean {
  const a = parseRoute(...splitPath(from)), b = parseRoute(...splitPath(to));
  if (a.view !== b.view) return true;
  if (a.view === "solve" && b.view === "solve") return a.quest !== b.quest;
  return false;
}

export function splitPath(path: string): [string, string] {
  const i = path.indexOf("?");
  return i < 0 ? [path, ""] : [path.slice(0, i), path.slice(i)];
}

/** Where to go back to after sign-in: only an app path we can parse, never another site. */
export function safeReturnPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  const [path, search] = splitPath(raw);
  const route = parseRoute(path, search);
  return route.view === "hub" ? null : formatRoute(route);
}

/** Refresh and Back/Forward resume the attempt in progress; a typed or shared link starts fresh. */
export function resumesOnLoad(navigationType: string | undefined): boolean {
  return navigationType === "reload" || navigationType === "back_forward";
}
