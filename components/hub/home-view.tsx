"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  FOG_SIGNS, FRAME_GAP, GRID_H, GRID_W, ISLAND_SLOT, REGION_SLOTS, WORLD_H, WORLD_W, clampCamera, drawTerrain, questlinePoints,
  toScreen, tornEdge, treesAround, type Camera, type Point
} from "../../lib/world-map";
import {
  THUD_S, WIND_S, boardLayout, closedRolled, easeOut, fallAt, fallSeconds, pullState, thudAt
} from "../../lib/home-pull";
import { HomeLoader } from "./home-loader";
import { PixelSprite } from "../medieval/sprites";
import type { HubQuest } from "./types";
import type { PublicPlayer } from "../profile/public-card";
import { regionLabel, type RegionArt } from "../../lib/region-art";
import { HASHBURY, HASHBURY_BOSSES, HASHBURY_NAME, HASHBURY_REGION_LABEL, stopOf } from "../../lib/hashbury";
import { hashburyTown } from "../../lib/hashbury-town";
import { HashburyArt, HashburyBossCard, HashburyCubbyPlates, HashburyDirectoryCard, HashburyRoute, HashburyStops, HashburyTownCard, openBoss, type HashburyErrandInfo, type HashburyKeysInfo, type HashburyStates } from "./hashbury-map";

export type MapRegion = { slug: string; title: string; topic: string; cleared: number; total: number; quests: HubQuest[]; art?: RegionArt };
/** Tutorial Island on the map: one sign for the category, one flag per questline (in play order) and side boss. */
export type MapIslandEntry = { slug: string; title: string; label: string; side: boolean; state: "open" | "locked" | "cleared"; lockedReason?: string; cleared: number; total: number; questIds: string[]; next: HubQuest | null };
export type MapIsland = { name: string; label: string; blurb: string; entries: MapIslandEntry[] };
export type MapPlayer = PublicPlayer;

const PHONE_QUERY = "(max-width: 639px)";
const TAB_BAR = 64;

function stateWord(quest: HubQuest) {
  if (quest.isBoss) return quest.state === "locked" ? "boss gate locked" : quest.state === "cleared" ? "boss defeated" : quest.state === "review" ? "rematch due" : "boss gate open";
  return quest.state === "cleared" ? "cleared" : quest.state === "locked" ? "locked" : quest.state === "review" ? "rematch due" : "available";
}
function stopLabel(quest: HubQuest) {
  return quest.title.replace(/^(Quest \d+|Boss):\s*/, "");
}
function actionLabel(quest: HubQuest) {
  if (quest.state === "cleared") return "Replay";
  if (quest.state === "review") return "Rematch";
  return quest.isBoss ? "Fight the boss" : "Start quest";
}

type Placed = { region: MapRegion; index: number; points: Point[]; slot: (typeof REGION_SLOTS)[number] };
type Card = { region: number; quest: string | null } | null;
/** Hashbury's cards: a boss (1-9), the Town Directory board, or the town sign. */
type HbCard = { kind: "boss"; n: number } | { kind: "dir" } | { kind: "town" } | null;

/** Half-width (world px) of what a Hashbury card points at, so the card opens beside it, not over it. */
const hbOff = (c: NonNullable<HbCard>) => (c.kind === "boss" ? 70 : c.kind === "dir" ? 90 : 0);

/** Detail shown at each zoom: far = buildings only; mid = lane plates, signposts, townsfolk; near = house numbers, notes. */
export const lodFor = (zoom: number) => (zoom < 0.6 ? "far" : zoom < 1.1 ? "mid" : "near");

/**
 * Home, bulletin first: the cork Quest Bulletin is the page, and the world map is a parchment shade wound up under
 * the top bar with a strip of its torn edge hanging out. Only the brass tab opens it: the map drops open with gravity
 * over the bulletin (no dragging, so you read the bulletin first). The tab, Esc or scrolling the page winds it away. Dragging inside the open map moves the map, as before. Pure maths: lib/home-pull.ts.
 */
export function HomeView({ regions, island, hashbury, hashburyErrands, hashburyKeys, onStartHashbury, currentQuestId, player, ready, focusRegion = null, onFocused, onOpenQuest, onOpenRegion, children, partyMark, partyRegion, autoOpen = false }: {
  regions: MapRegion[];
  /**
   * Hashbury (Region 1) per-boss state, keyed by boss number. Absent = every boss "coming soon" (no packs yet); a later
   * PR passes real progress, which also draws the gold route to the open boss.
   */
  hashbury?: HashburyStates;
  /** Released (or previewed) errand packs: their titles, LC labels and step rewards replace the placeholders. */
  hashburyErrands?: HashburyErrandInfo[];
  /** Brass plates and the Town Key (lib/hashbury-progress.ts hashburyKeys), shown on the Cubby Wall and town card. */
  hashburyKeys?: HashburyKeysInfo;
  onStartHashbury?: (n: number) => void;
  /** Tutorial Island (its own category, off the region chain). Absent until an island questline is released. */
  island?: MapIsland | null;
  currentQuestId: string;
  /** Only the name is used now (the marker on the map); the card lives in the crew box. */
  player: Pick<MapPlayer, "name">;
  /** False while the save is loading: the top bar may still change height, so the layers wait (no layout shift). */
  ready: boolean;
  /** Fly to this region and open its card once the map is shown ("View on map" from Campaigns). */
  focusRegion?: string | null;
  onFocused?: () => void;
  onOpenQuest: (id: string) => void;
  onOpenRegion: (slug: string) => void;
  /** The quest bulletin (under the map). */
  children: ReactNode;
  /** The party compass / questline card at the top-right of the map (C2, C3). */
  /** In a party: PARTY n of 3 / leader / Leave party, above your own card (everyone is one list). */
  partyMark?: ReactNode;
  /** In a party: the leader can make a region the party's region from its map card. */
  partyRegion?: { leader: boolean; current: string | null; onPick: (slug: string) => void };
  /** In a party lobby or a running questline the map drops open by itself (the party lives on the map). */
  autoOpen?: boolean;
}) {
  const placed: Placed[] = useMemo(() => regions.slice(0, REGION_SLOTS.length).map((region, index) => ({
    region, index, slot: REGION_SLOTS[index], points: questlinePoints(REGION_SLOTS[index], region.quests.length)
  })), [regions]);
  const discovered = useMemo(() => placed.filter((p) => p.region.quests.some((q) => q.state !== "locked") || p.index === 0).map((p) => p.slot.centre), [placed]);
  const hasIsland = Boolean(island && island.entries.length);
  const islandStops = useMemo(() => (island?.entries ?? []).slice(0, ISLAND_SLOT.stops.length).map((entry, i) => ({ entry, at: ISLAND_SLOT.stops[i] })), [island]);
  const playerAt = useMemo(() => {
    const onIsland = islandStops.find((s) => s.entry.questIds.includes(currentQuestId));
    if (onIsland) return { x: onIsland.at.x - 70, y: onIsland.at.y - 40 };
    for (const p of placed) {
      const i = p.region.quests.findIndex((q) => q.id === currentQuestId);
      if (i >= 0) return { x: p.points[i].x - 70, y: p.points[i].y - 40 };
    }
    return placed[0] ? { x: placed[0].slot.town.x + 60, y: placed[0].slot.town.y - 40 } : { x: WORLD_W / 2, y: WORLD_H / 2 };
  }, [placed, currentQuestId]);

  const rootRef = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const bulletinRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const [phone, setPhone] = useState(false);
  const [layout, setLayout] = useState({ navH: 110, mapH: 600, mapW: 1200, boardTop: 58, scrollHeight: 2000 });
  const [shown, setShown] = useState(false);
  const measureRef = useRef<() => void>(() => {});
  const [card, setCard] = useState<Card>(null);
  // The island's card: one questline (slug) or the whole island ("all").
  const [islandCard, setIslandCard] = useState<string | null>(null);
  const [hbCard, setHbCard] = useState<HbCard>(null);
  // Where focus goes back to when a Hashbury card closes with Escape or its ✕ (WAI dialog pattern).
  const hbOpener = useRef<HTMLElement | null>(null);
  const [notice, setNotice] = useState("");
  const cam = useRef<Camera>({ cx: playerAt.x, cy: playerAt.y, zoom: 1 });
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: number } | null>(null);
  const metrics = useRef(layout);
  metrics.current = layout;
  // The shade: how far the sheet is wound up (0 = open), whether it's open, and a running animation.
  const rolledRef = useRef<number | null>(null);
  const shakeRef = useRef(0);
  const [mapOpen, setMapOpen] = useState(false);
  const openRef = useRef(false);
  const animRef = useRef(0);

  // ── camera ────────────────────────────────────────────────────────────
  const apply = useCallback((animate: boolean) => {
    const vp = viewportRef.current, world = worldRef.current;
    if (!vp || !world) return;
    const w = vp.clientWidth, h = metrics.current.mapH;
    cam.current = clampCamera(cam.current, w, h);
    const { cx, cy, zoom } = cam.current;
    // Wound up, the picture slides down so the hanging strip shows the land around you.
    const shift = pullState(rolledRef.current ?? closedRolled(h), h).camShift;
    world.classList.toggle("is-animating", animate);
    world.style.transform = `translate(${w / 2 - cx * zoom}px, ${h / 2 - cy * zoom + shift}px) scale(${zoom})`;
    world.dataset.lod = lodFor(zoom);
    const el = cardRef.current;
    if (el && el.dataset.anchorX && !window.matchMedia(PHONE_QUERY).matches) {
      const s = toScreen({ x: Number(el.dataset.anchorX), y: Number(el.dataset.anchorY) }, cam.current, w, h);
      // Wide anchors (Hashbury's buildings, the directory board) keep their half-width clear of the card.
      const off = Number(el.dataset.anchorOff ?? 0) * zoom;
      let left = s.x + 60 + off;
      if (left + 360 > w) left = s.x - 420 - off;
      el.style.left = `${Math.max(12, left)}px`;
      el.style.top = `${Math.max(96, Math.min(h - el.offsetHeight - 40, s.y - 140))}px`;
    }
  }, []);
  const flyTo = useCallback((p: Point, zoom?: number) => {
    cam.current = { cx: p.x, cy: p.y, zoom: zoom ?? cam.current.zoom };
    apply(true);
  }, [apply]);
  const zoomBy = useCallback((f: number) => { cam.current = { ...cam.current, zoom: cam.current.zoom * f }; apply(true); }, [apply]);
  const centreOnMe = useCallback(() => flyTo(playerAt, Math.max(cam.current.zoom, window.matchMedia(PHONE_QUERY).matches ? 0.8 : 1)), [flyTo, playerAt]);

  // ── layout: header height, map size, scroll length ────────────────────
  useLayoutEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const measure = () => {
      const isPhone = mq.matches;
      setPhone(isPhone);
      const nav = document.querySelector(".mq-topbar-wrap") as HTMLElement | null;
      // Home hangs everything from the top of the bar's bottom oak rail, so the roll covers that rail
      // (the layers sit at navH - 4, hence the + 4).
      const bar = nav?.querySelector(".mq-topbar") as HTMLElement | null;
      const rail = bar ? parseFloat(getComputedStyle(bar).borderBottomWidth) || 0 : 0;
      const navH = (nav?.offsetHeight ?? 110) - (rail ? rail - 4 : 0);
      const bulletinH = bulletinRef.current?.offsetHeight ?? 0;
      // The gap under the frame's bottom edge matches the gap above the top bar.
      const gap = nav ? parseFloat(getComputedStyle(nav).paddingTop) || undefined : undefined;
      const tabBar = isPhone ? TAB_BAR : 0;
      // Open, the map fills the screen under the bar (a strip of cork peeks below it, as before).
      const mapH = Math.max(320, window.innerHeight - navH + 4 - (isPhone ? 34 : 46) - tabBar);
      const b = boardLayout({ viewportH: window.innerHeight, navH, tabBar, bulletinH, gap: gap ?? FRAME_GAP });
      // The page also holds the top bar and padding; the spacer makes up the rest of the scroll length.
      const spacerH = spacerRef.current?.offsetHeight ?? 0;
      const other = Math.max(0, document.documentElement.scrollHeight - spacerH);
      setLayout({ navH, mapH, mapW: viewportRef.current?.offsetWidth ?? window.innerWidth, boardTop: b.boardTop, scrollHeight: Math.max(0, b.scrollHeight - other) });
    };
    measureRef.current = measure;
    measure();
    const ro = new ResizeObserver(measure);
    const nav = document.querySelector(".mq-topbar-wrap");
    if (nav) ro.observe(nav);
    if (bulletinRef.current) ro.observe(bulletinRef.current);
    if (viewportRef.current) ro.observe(viewportRef.current);
    window.addEventListener("resize", measure);
    mq.addEventListener("change", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); mq.removeEventListener("change", measure); };
  }, []);

  // Show the layers only once the save has loaded and the top bar has its final height (no layout shift).
  useLayoutEffect(() => {
    if (!ready) return;
    measureRef.current();
    setShown(true);
  }, [ready]);

  // First frame: phones start zoomed out a little.
  useLayoutEffect(() => {
    if (window.matchMedia(PHONE_QUERY).matches) cam.current = { ...cam.current, zoom: 0.62 };
    apply(false);
  }, [apply]);
  useLayoutEffect(() => { apply(false); }, [layout, card, islandCard, hbCard, apply]);

  // ── terrain ───────────────────────────────────────────────────────────
  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const pixels = drawTerrain(discovered, hasIsland ? ISLAND_SLOT.centre : undefined);
    ctx.putImageData(new ImageData(pixels, GRID_W, GRID_H), 0, 0);
  }, [discovered, hasIsland]);

  // ── the shade ─────────────────────────────────────────────────────────
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Put everything where `rolled` says: sheet, roll thickness, the board under it, the strip's picture. */
  const paint = useCallback(() => {
    const { mapH, boardTop } = metrics.current;
    const rolled = rolledRef.current ?? closedRolled(mapH);
    const st = pullState(rolled, mapH);
    const shake = shakeRef.current;
    if (sheetRef.current) sheetRef.current.style.transform = `translateY(${-rolled + shake}px)`;
    if (bulletinRef.current) bulletinRef.current.style.transform = `translateY(${boardTop - window.scrollY + shake}px)`;
    const root = rootRef.current;
    if (root) {
      root.style.setProperty("--mq-roll-h", `${st.rollH}px`);
      root.style.setProperty("--mq-wind", `${st.wind}px`);
    }
    apply(false);
  }, [apply]);
  const animate = useCallback((dur: number, step: (u: number) => void, done?: () => void) => {
    cancelAnimationFrame(animRef.current);
    if (dur <= 0 || reduced()) { step(1); paint(); done?.(); return; }
    const t0 = performance.now();
    const tick = (now: number) => {
      const u = Math.min(1, (now - t0) / 1000 / dur);
      step(u); paint();
      if (u < 1) animRef.current = requestAnimationFrame(tick); else { animRef.current = 0; done?.(); }
    };
    animRef.current = requestAnimationFrame(tick);
  }, [paint]);
  const setOpen = useCallback((value: boolean) => {
    openRef.current = value;
    setMapOpen(value);
    rootRef.current?.classList.toggle("is-open", value);
  }, []);
  /** Drop it open from wherever it is: distance grows with time² (slow, then fast), then a small thud. */
  const dropOpen = useCallback(() => {
    const max = closedRolled(metrics.current.mapH);
    const from = rolledRef.current ?? max;
    rootRef.current?.classList.remove("is-open");
    // Falling: the Friends button (it sits on the map) is already there, so focus can return to it.
    rootRef.current?.classList.add("is-opening");
    animate(fallSeconds(from, max), (u) => { rolledRef.current = from * (1 - fallAt(u)); }, () => {
      rootRef.current?.classList.remove("is-opening");
      setOpen(true);
      animate(THUD_S, (u) => { const t = thudAt(u); rolledRef.current = u >= 1 ? 0 : t.rolled; shakeRef.current = u >= 1 ? 0 : t.shake; });
    });
  }, [animate, setOpen]);
  /** Wind it back up into the bar: fast, then easing in. */
  const windUp = useCallback(() => {
    const max = closedRolled(metrics.current.mapH);
    const from = rolledRef.current ?? max;
    setOpen(false);
    rootRef.current?.classList.remove("is-opening");
    setCard(null); setIslandCard(null);
    shakeRef.current = 0;
    animate(WIND_S * Math.max(0.3, 1 - from / Math.max(1, max)), (u) => { rolledRef.current = from + (max - from) * easeOut(u); });
  }, [animate, setOpen]);
  const openMap = useCallback(() => { if (!openRef.current) dropOpen(); }, [dropOpen]);
  const toggleMap = useCallback(() => { if (openRef.current) windUp(); else dropOpen(); }, [dropOpen, windUp]);

  // New layout (first measure, resize): keep the shade where it is (open stays open, wound up stays wound up).
  useEffect(() => {
    rolledRef.current = openRef.current ? 0 : closedRolled(layout.mapH);
    paint();
  }, [layout, paint]);

  // Page scrolling moves the bulletin only. The map shade is controlled by its button, never the wheel.
  useEffect(() => {
    const onScroll = () => paint();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(animRef.current); };
  }, [paint]);

  // Something that lives on the map opened (the Friends book): pull the map down.
  useEffect(() => {
    const onOpen = () => openMap();
    window.addEventListener("quest-coder:open-map", onOpen);
    return () => window.removeEventListener("quest-coder:open-map", onOpen);
  }, [openMap]);

  // Party lobby / running questline: drop it open once (closing it again is up to you).
  const autoDone = useRef(false);
  useEffect(() => {
    if (!autoOpen) { autoDone.current = false; return; }
    if (!shown || autoDone.current) return;
    autoDone.current = true;
    const t = window.setTimeout(openMap, 350);
    return () => window.clearTimeout(t);
  }, [autoOpen, shown, openMap]);

  const skipToBulletin = () => { if (openRef.current) windUp(); window.scrollTo({ top: 0 }); titleRef.current?.focus({ preventScroll: true }); };

  // ── input ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    // Ctrl/⌘ + wheel (and trackpad pinch) zooms; a plain wheel scrolls the page, which rolls the map.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      cam.current = { ...cam.current, zoom: cam.current.zoom * (event.deltaY < 0 ? 1.08 : 0.93) };
      apply(false);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [apply]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button, a, .mq-hm-ov")) return;
    drag.current = { x: event.clientX, y: event.clientY, cx: cam.current.cx, cy: cam.current.cy, moved: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add("is-dragging");
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const z = cam.current.zoom;
    cam.current = { ...cam.current, cx: d.cx - (event.clientX - d.x) / z, cy: d.cy - (event.clientY - d.y) / z };
    d.moved = Math.abs(event.clientX - d.x) + Math.abs(event.clientY - d.y);
    apply(false);
  };
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    event.currentTarget.classList.remove("is-dragging");
    if (d && d.moved < 4) { setCard(null); setIslandCard(null); setHbCard(null); }
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const step = 80 / cam.current.zoom;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      cam.current = { ...cam.current, cx: cam.current.cx + moves[event.key][0], cy: cam.current.cy + moves[event.key][1] };
      apply(true);
    } else if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomBy(1.25); }
    else if (event.key === "-") { event.preventDefault(); zoomBy(0.8); }
  };
  const closeHb = useCallback((restore: boolean) => {
    setHbCard((was) => {
      const opener = hbOpener.current;
      if (was && restore && opener && document.contains(opener)) window.setTimeout(() => opener.focus({ preventScroll: true }), 0);
      return null;
    });
  }, []);
  // Esc closes an open card first, then winds the map away.
  const popupOpen = useRef(false);
  popupOpen.current = Boolean(card || islandCard || hbCard);
  useEffect(() => {
    const onEsc = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Esc in a book or dialog over the map (Friends, a party card) closes that, not the map.
      if (document.querySelector('[role="dialog"]:not(.mq-hm-pop), [data-testid="friends-book"]')) return;
      if (popupOpen.current) { setCard(null); setIslandCard(null); closeHb(true); }
      else if (openRef.current) windUp();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [windUp, closeHb]);

  // A Hashbury card takes focus (its ✕) when it opens; Escape or ✕ hands focus back to the building that opened it.
  useEffect(() => {
    if (hbCard) (cardRef.current?.querySelector(".mq-hm-pop__x") as HTMLElement | null)?.focus({ preventScroll: true });
  }, [hbCard]);

  const openStop = (p: Placed, quest: HubQuest, at: Point) => { setNotice(""); setIslandCard(null); setHbCard(null); setCard({ region: p.index, quest: quest.id }); flyTo({ x: at.x + 120, y: at.y }); };
  const openRegion = (p: Placed) => { setNotice(""); setIslandCard(null); setHbCard(null); setCard({ region: p.index, quest: null }); flyTo(p.slot.centre, Math.max(cam.current.zoom, 1)); };
  const openIsland = (slug: string, at: Point) => { setNotice(""); setCard(null); setHbCard(null); setIslandCard(slug); flyTo({ x: at.x + 120, y: at.y }, Math.max(cam.current.zoom, 0.9)); };
  const openHb = (next: NonNullable<HbCard>, at: Point, opener: HTMLElement | null) => {
    setNotice(""); setCard(null); setIslandCard(null);
    hbOpener.current = opener;
    setHbCard(next);
    const phoneNow = window.matchMedia(PHONE_QUERY).matches;
    const zoom = Math.max(cam.current.zoom, phoneNow ? 0.62 : 0.9);
    // Phones: the card is a bottom sheet, so the stop goes in the upper half. Desktop: the stop sits left of centre.
    if (phoneNow) flyTo({ x: at.x, y: at.y + 150 / zoom }, zoom);
    else flyTo({ x: at.x + 120 + hbOff(next), y: at.y }, zoom);
  };

  // Keyboard users tab through stops that may be off screen: the browser would scroll the clipped viewport to show
  // them (breaking the camera), so undo that scroll and move the camera to the focused stop instead.
  const onWorldFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    const vp = viewportRef.current, target = event.target as HTMLElement;
    if (!vp || target === vp) return;
    for (const el of [vp, vp.parentElement]) if (el && (el.scrollLeft || el.scrollTop)) { el.scrollLeft = 0; el.scrollTop = 0; }
    const box = target.getBoundingClientRect(), view = vp.getBoundingClientRect();
    const inside = box.left >= view.left + 8 && box.right <= view.right - 8 && box.top >= view.top + 8 && box.bottom <= view.bottom - 8;
    if (inside) return;
    const { cx, cy, zoom } = cam.current;
    const sx = box.left + box.width / 2 - view.left, sy = box.top + box.height / 2 - view.top;
    flyTo({ x: cx + (sx - view.width / 2) / zoom, y: cy + (sy - view.height / 2) / zoom });
  };

  useEffect(() => {
    if (!shown || !focusRegion) return;
    openMap();
    const target = placed.find((p) => p.region.slug === focusRegion);
    const stop = islandStops.find((s) => s.entry.slug === focusRegion);
    if (target) openRegion(target);
    else if (stop) openIsland(stop.entry.slug, stop.at);
    onFocused?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per focus request
  }, [shown, focusRegion]);

  const open = card ? placed[card.region] : null;
  const openQuest = open && card?.quest ? open.region.quests.find((q) => q.id === card.quest) ?? null : null;
  const nextQuest = open ? open.region.quests.find((q) => q.state === "available" || q.state === "review") ?? null : null;
  const anchor = open ? (openQuest ? open.points[open.region.quests.indexOf(openQuest)] : open.slot.sign) : null;
  const slugs = placed.map((p) => p.region.slug);
  const labelOf = (index: number) => regionLabel(slugs, index);
  const side = (index: number) => labelOf(index) === "Side quest";
  const hbOpenBoss = openBoss(hashbury);
  const hbAnchor = hbCard ? (hbCard.kind === "boss" ? stopOf(HASHBURY_BOSSES[hbCard.n - 1]) : hbCard.kind === "dir" ? hashburyTown().dir : HASHBURY.sign) : null;
  const fogSigns = FOG_SIGNS.filter((f) => !placed.some((p) => Math.hypot(p.slot.sign.x - f.at.x, p.slot.sign.y - f.at.y) < 200));
  const firstBoss = placed[0]?.region.quests[placed[0].region.quests.length - 1];
  const hideAtTop = { top: `${layout.navH - 4}px` };
  const islandOpen = island && islandCard ? islandStops.find((s) => s.entry.slug === islandCard) ?? null : null;
  const islandAnchor = islandCard ? (islandOpen?.at ?? ISLAND_SLOT.sign) : null;

  return (
    <section ref={rootRef} className={`mq-home${shown ? "" : " is-measuring"}${mapOpen ? " is-open" : ""}`} aria-label="Town hub" style={{ ["--mq-nav-h" as string]: `${layout.navH}px`, ["--mq-board-top" as string]: `${layout.boardTop}px` }}>
      <HomeLoader loaded={shown} />
      <a className="mq-skip" href="#quest-bulletin" onClick={(event) => { event.preventDefault(); skipToBulletin(); }}>Skip to Quest Bulletin</a>

      {/* The paper wound up under the top bar; it thickens as the map winds away. */}
      <div className="mq-hm-roll" style={hideAtTop} aria-hidden="true"><span className="mq-hm-roll__paper" /><span className="mq-hm-roll__cap mq-hm-roll__cap--l" /><span className="mq-hm-roll__cap mq-hm-roll__cap--r" /></div>

      {/* Bottom layer: the bulletin board. */}
      <div ref={bulletinRef} className="mq-hm-bulletin" style={hideAtTop}>
        <div className="mq-hm-board">
          <h2 id="quest-bulletin" ref={titleRef} tabIndex={-1} className="mq-hm-board__title">Quest Bulletin</h2>
          {children}
        </div>
      </div>

      {/* Top layer: the map sheet. */}
      <div ref={sheetRef} className="mq-hm-sheet" style={hideAtTop}>
        <section id="world-map" className={card || islandCard || hbCard ? "mq-hm-map has-card" : "mq-hm-map"} aria-label="World map" inert={!mapOpen} data-testid="world-map" style={{ height: layout.mapH, clipPath: tornEdge(layout.mapW, layout.mapH) }}>
          <div
            ref={viewportRef}
            className="mq-hm-viewport"
            role="application"
            aria-label="Map. Drag or use the arrow keys to move, plus and minus to zoom."
            aria-roledescription="map"
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            onFocus={onWorldFocus}
          >
            <div ref={worldRef} className="mq-hm-world" style={{ width: WORLD_W, height: WORLD_H }} data-testid="map-world">
              <canvas ref={canvasRef} width={GRID_W} height={GRID_H} className="mq-hm-terrain" aria-hidden="true" />
              <svg className="mq-hm-paths" width={WORLD_W} height={WORLD_H} viewBox={`0 0 ${WORLD_W} ${WORLD_H}`} aria-hidden="true">
                {placed.map((p) => {
                  const pts = [p.slot.town, ...p.points];
                  return <polyline key={p.region.slug} points={pts.map((pt) => `${pt.x},${pt.y}`).join(" ")} fill="none" stroke="#5B4632" strokeWidth="5" strokeDasharray="12 10" />;
                })}
              </svg>
              <HashburyArt routeLane={hbOpenBoss?.lane ?? null} />
              {hbOpenBoss ? <HashburyRoute boss={hbOpenBoss} /> : null}
              <HashburyCubbyPlates keys={hashburyKeys} />
              {placed.map((p) => treesAround(p.slot, p.points, p.region.art?.prop === "chest" ? 22 : 46).map((t, i) => (
                <span key={`${p.region.slug}-tree-${i}`} className="mq-hm-node mq-hm-tree" style={{ left: t.x, top: t.y }} aria-hidden="true"><PixelSprite name={p.region.art?.prop ?? "tree"} scale={4} /></span>
              )))}
              {placed.map((p) => (
                <span key={`${p.region.slug}-town`} className="mq-hm-node mq-hm-node--town" style={{ left: p.slot.town.x, top: p.slot.town.y }} aria-hidden="true">
                  <span className="mq-hm-pin"><PixelSprite name="house" scale={3} /></span><span className="mq-hm-tag">{p.region.art?.town ?? "Haven Town"}</span>
                </span>
              ))}
              {placed.map((p) => p.region.quests.map((quest, i) => {
                const at = p.points[i];
                const current = quest.id === currentQuestId;
                return (
                  <span key={quest.id} className={`mq-hm-node mq-hm-node--${quest.state}${quest.isBoss ? " mq-hm-node--boss" : ""}${current ? " is-current" : ""}`} style={{ left: at.x, top: at.y }}>
                    <button type="button" className="mq-hm-pin" aria-label={`${quest.title}: ${stateWord(quest)}`} onClick={() => openStop(p, quest, at)}>
                      {quest.isBoss ? <PixelSprite name={quest.state === "locked" ? "lock" : "castle"} scale={4} /> : <span aria-hidden="true">{i + 1}</span>}
                    </button>
                    <span className="mq-hm-tag" aria-hidden="true">{quest.state === "cleared" ? "✓ " : quest.state === "locked" ? "Locked · " : current ? "▶ " : ""}{quest.isBoss ? `Boss: ${stopLabel(quest)}` : stopLabel(quest)}</span>
                  </span>
                );
              }))}
              <HashburyStops
                states={hashbury}
                errands={hashburyErrands}
                onOpenBoss={(n, opener) => openHb({ kind: "boss", n }, stopOf(HASHBURY_BOSSES[n - 1]), opener)}
                onOpenDirectory={(opener) => openHb({ kind: "dir" }, hashburyTown().dir, opener)}
              />
              <span className="mq-hm-player" style={{ left: playerAt.x, top: playerAt.y }} aria-hidden="true">
                <span className="mq-hm-player__name">{player.name ?? "You"}</span><PixelSprite name="knight" scale={4} /><span className="mq-hm-player__ring" />
              </span>
              <button type="button" className="mq-hm-sign mq-hm-sign--town" style={{ left: HASHBURY.sign.x, top: HASHBURY.sign.y }} onClick={(event) => openHb({ kind: "town" }, HASHBURY.sign, event.currentTarget)}>
                {HASHBURY_NAME}<small>{HASHBURY_REGION_LABEL}</small>
              </button>
              {placed.map((p) => (
                <button key={`${p.region.slug}-sign`} type="button" className={side(p.index) ? "mq-hm-sign mq-hm-sign--side" : "mq-hm-sign"} style={{ left: p.slot.sign.x, top: p.slot.sign.y }} onClick={() => openRegion(p)}>
                  {p.region.title}<small>{labelOf(p.index)} · {p.region.topic}</small>
                </button>
              ))}
              {fogSigns.map((f) => (
                <button key={f.name} type="button" className="mq-hm-sign mq-hm-sign--fog" style={{ left: f.at.x, top: f.at.y }}
                  onClick={() => { setCard(null); setHbCard(null); flyTo(f.at, 0.9); setNotice(firstBoss ? `Undiscovered. Beat ${firstBoss.title.replace(/^Boss:\s*/, "")} to reveal new regions.` : "Undiscovered."); }}>
                  {f.name}<small>Undiscovered</small>
                </button>
              ))}
              {island && hasIsland ? (
                <>
                  <svg className="mq-hm-paths" width={WORLD_W} height={WORLD_H} viewBox={`0 0 ${WORLD_W} ${WORLD_H}`} aria-hidden="true">
                    <polyline points={[ISLAND_SLOT.dock, ...islandStops.filter((s) => !s.entry.side).map((s) => s.at)].map((pt) => `${pt.x},${pt.y}`).join(" ")} fill="none" stroke="#5B4632" strokeWidth="5" strokeDasharray="12 10" />
                  </svg>
                  <span className="mq-hm-node mq-hm-node--town" style={{ left: ISLAND_SLOT.dock.x, top: ISLAND_SLOT.dock.y }} aria-hidden="true">
                    <span className="mq-hm-pin"><PixelSprite name="house" scale={3} /></span><span className="mq-hm-tag">Herald&apos;s Dock</span>
                  </span>
                  {islandStops.map(({ entry, at }) => {
                    const current = entry.questIds.includes(currentQuestId);
                    const word = entry.state === "cleared" ? "boss defeated" : entry.state === "locked" ? "locked" : "open";
                    return (
                      <span key={entry.slug} className={`mq-hm-node mq-hm-node--${entry.state === "open" ? "available" : entry.state}${entry.side ? " mq-hm-node--side" : ""}${current ? " is-current" : ""}`} style={{ left: at.x, top: at.y }} data-testid="island-stop">
                        <button type="button" className="mq-hm-pin" aria-label={`Tutorial Island, ${entry.label}: ${entry.title}, ${word}`} onClick={() => openIsland(entry.slug, at)}>
                          {entry.state === "locked" ? <PixelSprite name="lock" scale={3} /> : <PixelSprite name="banner" scale={3} />}
                        </button>
                        <span className="mq-hm-tag" aria-hidden="true">{entry.state === "cleared" ? "✓ " : entry.state === "locked" ? "Locked · " : current ? "▶ " : ""}{entry.title}</span>
                      </span>
                    );
                  })}
                  <button type="button" className="mq-hm-sign mq-hm-sign--island" style={{ left: ISLAND_SLOT.sign.x, top: ISLAND_SLOT.sign.y }} onClick={() => openIsland("all", ISLAND_SLOT.sign)}>
                    {island.name}<small>{island.label}</small>
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {/* Overlays: the party compass (top-right), controls, questline card, legend. */}
          {partyMark}

          <div className="mq-hm-ov mq-hm-ctrls" role="group" aria-label="Map controls">
            <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>+</button>
            <button type="button" aria-label="Zoom out" onClick={() => zoomBy(0.8)}>−</button>
            <button type="button" aria-label="Centre on me" onClick={centreOnMe}><PixelSprite name="target" scale={3} /></button>
          </div>

          {open && anchor ? (
            <div ref={cardRef} className="mq-hm-ov mq-hm-pop" role="dialog" aria-labelledby="map-card-title" data-anchor-x={anchor.x} data-anchor-y={anchor.y} data-testid="map-card">
              <button type="button" className="mq-hm-pop__x" aria-label="Close map card" onClick={() => setCard(null)}>✕</button>
              <p className="mq-hm-pop__eb">{open.region.title}</p>
              <h3 id="map-card-title">{openQuest ? openQuest.title : open.region.title}</h3>
              <p className="mq-hm-pop__sub">{labelOf(open.index)} · {open.region.topic} · {open.region.cleared} of {open.region.total} cleared</p>
              <ul className="mq-hm-pop__list">
                {open.region.quests.map((q) => (
                  <li key={q.id} className={q.id === openQuest?.id ? "is-selected" : undefined}>
                    <span aria-hidden="true" className={q.state === "cleared" ? "text-emerald-300" : q.state === "locked" ? "" : "text-gold-300"}>{q.state === "cleared" ? "✓" : q.state === "locked" ? "■" : "▶"}</span>
                    <span>{q.title}</span>
                    <span className="mq-hm-pop__st">{q.state === "cleared" ? "Cleared" : q.state === "locked" ? "Locked" : q.state === "review" ? "Rematch due" : `${q.xp} XP`}</span>
                  </li>
                ))}
              </ul>
              {openQuest ? (
                openQuest.state === "locked"
                  ? <p className="mq-hm-pop__locked">Locked: {openQuest.lockedReason}</p>
                  : <button type="button" className="mq-btn mq-btn--primary mq-hm-pop__go" onClick={() => onOpenQuest(openQuest.id)}>{actionLabel(openQuest)}</button>
              ) : nextQuest ? (
                <button type="button" className="mq-btn mq-btn--primary mq-hm-pop__go" onClick={() => onOpenQuest(nextQuest.id)}>{actionLabel(nextQuest)}: {stopLabel(nextQuest)}</button>
              ) : null}
              <button type="button" className="mq-btn mq-btn--secondary mq-hm-pop__go" onClick={() => onOpenRegion(open.region.slug)}>Open campaign</button>
              {partyRegion?.leader ? (
                partyRegion.current === open.region.slug
                  ? <p className="mq-hm-pop__party" role="status">♛ This is your party's region</p>
                  : <button type="button" className="mq-btn mq-btn--secondary mq-hm-pop__go" onClick={() => partyRegion.onPick(open.region.slug)}>♛ Make this the party's region</button>
              ) : null}
            </div>
          ) : null}

          {island && islandCard && islandAnchor ? (
            <div ref={cardRef} className="mq-hm-ov mq-hm-pop" role="dialog" aria-labelledby="map-card-title" data-anchor-x={islandAnchor.x} data-anchor-y={islandAnchor.y} data-testid="island-card">
              <button type="button" className="mq-hm-pop__x" aria-label="Close map card" onClick={() => setIslandCard(null)}>✕</button>
              <p className="mq-hm-pop__eb">{island.name} · {island.label}</p>
              <h3 id="map-card-title">{islandOpen ? islandOpen.entry.title : island.name}</h3>
              <p className="mq-hm-pop__sub">{islandOpen ? `${islandOpen.entry.label} · ${islandOpen.entry.cleared} of ${islandOpen.entry.total} cleared` : island.blurb}</p>
              <ul className="mq-hm-pop__list">
                {island.entries.map((e) => (
                  <li key={e.slug} className={e.slug === islandOpen?.entry.slug ? "is-selected" : undefined}>
                    <span aria-hidden="true" className={e.state === "cleared" ? "text-emerald-300" : e.state === "locked" ? "" : "text-gold-300"}>{e.state === "cleared" ? "✓" : e.state === "locked" ? "■" : "▶"}</span>
                    <span>{e.label}: {e.title}</span>
                    <span className="mq-hm-pop__st">{e.state === "cleared" ? "Cleared" : e.state === "locked" ? "Locked" : `${e.cleared} of ${e.total}`}</span>
                  </li>
                ))}
              </ul>
              {islandOpen?.entry.state === "locked" ? <p className="mq-hm-pop__locked">Locked: {islandOpen.entry.lockedReason}</p> : null}
              {(() => {
                const target = islandOpen?.entry ?? island.entries.find((e) => e.state === "open") ?? null;
                return target?.next && target.state !== "locked" ? <button type="button" className="mq-btn mq-btn--primary mq-hm-pop__go" onClick={() => onOpenQuest(target.next!.id)}>{actionLabel(target.next)}: {stopLabel(target.next)}</button> : null;
              })()}
              <button type="button" className="mq-btn mq-btn--secondary mq-hm-pop__go" onClick={() => onOpenRegion(islandOpen?.entry.slug ?? (island.entries.find((e) => e.state === "open") ?? island.entries[0]).slug)}>Open in Campaigns</button>
            </div>
          ) : null}

          {hbCard && hbAnchor ? (
            <div ref={cardRef} className="mq-hm-ov mq-hm-pop mq-hm-pop--hb" role="dialog" aria-labelledby="map-card-title" data-anchor-x={hbAnchor.x} data-anchor-y={hbAnchor.y} data-anchor-off={hbOff(hbCard)} data-testid="hashbury-card">
              <button type="button" className="mq-hm-pop__x" aria-label="Close map card" onClick={() => closeHb(true)}>✕</button>
              {hbCard.kind === "boss" ? <HashburyBossCard n={hbCard.n} states={hashbury} errands={hashburyErrands} onStart={onStartHashbury} />
                : hbCard.kind === "dir" ? <HashburyDirectoryCard states={hashbury} errands={hashburyErrands} />
                : <HashburyTownCard states={hashbury} errands={hashburyErrands} keys={hashburyKeys} />}
            </div>
          ) : null}

          <p className="mq-hm-notice" role="status">{notice}</p>
          {phone ? null : (
            <div className="mq-hm-ov mq-hm-legend" aria-hidden="true">
              <span><i style={{ background: "#CDEBC9" }} />Cleared</span><span><i style={{ background: "var(--mq-gold)" }} />Up next</span><span><i style={{ background: "#D9CCB0" }} />Locked or soon (padlock)</span><span><i className="dash" />Side quest</span><span><i style={{ background: "#837D72" }} />Undiscovered</span>
            </div>
          )}
        </section>
        <span className="mq-hm-flap" aria-hidden="true" />
        <button type="button" className="mq-hm-pull" aria-controls="world-map" aria-expanded={mapOpen} data-testid="map-pull"
          aria-label={mapOpen ? "Roll up the world map" : "Pull down the world map"}
          onClick={toggleMap}>
          <span className="mq-hm-pull__plate" aria-hidden="true">{mapOpen ? "▴" : "▾"}</span>
        </button>
      </div>

      {/* Gives the page its scroll length: the bulletin. */}
      <div ref={spacerRef} className="mq-hm-spacer" style={{ height: layout.scrollHeight }} aria-hidden="true" />
    </section>
  );
}
