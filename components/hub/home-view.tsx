"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { levelFromXp } from "../../lib/levels";
import {
  FOG_SIGNS, FRAME_GAP, GRID_H, GRID_W, ISLAND_SLOT, REGION_SLOTS, WORLD_H, WORLD_W, clampCamera, drawTerrain, questlinePoints,
  toScreen, tornEdge, treesAround, type Camera, type Point
} from "../../lib/world-map";
import {
  GRIP_OPEN, PEEK, SPRING_S, THUD_S, WIND_S, boardLayout, closedRolled, easeOut, fallAt, fallSeconds, pullState, settleTo, thudAt
} from "../../lib/home-pull";
import { HomeLoader } from "./home-loader";
import { PixelSprite } from "../medieval/sprites";
import type { HubQuest } from "./types";
import { PublicCardBody, type PublicPlayer } from "../profile/public-card";
import type { RegionArt } from "../../lib/region-art";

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

/**
 * Home, bulletin first: the cork Quest Bulletin is the page, and the world map is a parchment shade wound up under
 * the top bar with a strip of its torn edge hanging out. Pull the strip (or the brass tab) down to open the map over
 * the bulletin: past a third it drops open with gravity. Push it back up, tap the tab, press Esc or scroll the page
 * to wind it away. Dragging inside the open map moves the map, as before. Pure maths: lib/home-pull.ts.
 */
export function HomeView({ regions, island, currentQuestId, player, ready, focusRegion = null, onFocused, onOpenQuest, onOpenRegion, onOpenProfile, children, partyHead, partyRows, partyMark, partyRegion, autoOpen = false }: {
  regions: MapRegion[];
  /** Tutorial Island (its own category, off the region chain). Absent until an island questline is released. */
  island?: MapIsland | null;
  currentQuestId: string;
  player: MapPlayer;
  /** False while the save is loading: the top bar may still change height, so the layers wait (no layout shift). */
  ready: boolean;
  /** Fly to this region and open its card once the map is shown ("View on map" from Campaigns). */
  focusRegion?: string | null;
  onFocused?: () => void;
  onOpenQuest: (id: string) => void;
  onOpenRegion: (slug: string) => void;
  onOpenProfile: () => void;
  /** The quest bulletin (under the map). */
  children: ReactNode;
  /** Party members under the player card, and the READY mark at the bottom-right of the map (C2). */
  partyRows?: ReactNode;
  /** In a party: PARTY n of 3 / leader / Leave party, above your own card (everyone is one list). */
  partyHead?: ReactNode;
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
  const gripRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const [phone, setPhone] = useState(false);
  const [layout, setLayout] = useState({ navH: 110, mapH: 600, mapW: 1200, boardTop: 58, scrollHeight: 2000 });
  const [shown, setShown] = useState(false);
  const measureRef = useRef<() => void>(() => {});
  const [expanded, setExpanded] = useState(false);
  const [card, setCard] = useState<Card>(null);
  // The island's card: one questline (slug) or the whole island ("all").
  const [islandCard, setIslandCard] = useState<string | null>(null);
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
  const scrollAtOpen = useRef(0);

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
    const el = cardRef.current;
    if (el && el.dataset.anchorX && !window.matchMedia(PHONE_QUERY).matches) {
      const s = toScreen({ x: Number(el.dataset.anchorX), y: Number(el.dataset.anchorY) }, cam.current, w, h);
      let left = s.x + 60;
      if (left + 360 > w) left = s.x - 420;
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
  useLayoutEffect(() => { apply(false); }, [layout, card, islandCard, apply]);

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
    if (gripRef.current) gripRef.current.style.height = `${openRef.current ? GRIP_OPEN : PEEK + 6}px`;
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
    if (value) scrollAtOpen.current = window.scrollY;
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
    setCard(null); setIslandCard(null); setExpanded(false);
    shakeRef.current = 0;
    animate(WIND_S * Math.max(0.3, 1 - from / Math.max(1, max)), (u) => { rolledRef.current = from + (max - from) * easeOut(u); });
  }, [animate, setOpen]);
  const springTo = useCallback((target: number, done?: () => void) => {
    const from = rolledRef.current ?? target;
    animate(SPRING_S, (u) => { rolledRef.current = from + (target - from) * easeOut(u); }, done);
  }, [animate]);
  const openMap = useCallback(() => { if (!openRef.current) dropOpen(); }, [dropOpen]);
  const toggleMap = useCallback(() => { if (openRef.current) windUp(); else dropOpen(); }, [dropOpen, windUp]);

  // New layout (first measure, resize): keep the shade where it is (open stays open, wound up stays wound up).
  useEffect(() => {
    rolledRef.current = openRef.current ? 0 : closedRolled(layout.mapH);
    paint();
  }, [layout, paint]);

  // The page scrolls the bulletin; scrolling (or a wheel turn down) while the map is open winds it away.
  useEffect(() => {
    const onScroll = () => {
      paint();
      if (openRef.current && !animRef.current && Math.abs(window.scrollY - scrollAtOpen.current) > 8) windUp();
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      if (openRef.current && !animRef.current && event.deltaY > 0) windUp();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("wheel", onWheel); cancelAnimationFrame(animRef.current); };
  }, [paint, windUp]);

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

  // The grip: the hanging strip (wound up) or the paper's bottom edge (open). Follows the pointer; a click toggles.
  const pull = useRef<{ y: number; from: number; wasOpen: boolean; moved: boolean } | null>(null);
  const onGripDown = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    cancelAnimationFrame(animRef.current); animRef.current = 0;
    shakeRef.current = 0;
    pull.current = { y: event.clientY, from: rolledRef.current ?? closedRolled(metrics.current.mapH), wasOpen: openRef.current, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    rootRef.current?.classList.add("is-pulling");
  };
  const onGripMove = (event: React.PointerEvent<HTMLElement>) => {
    const p = pull.current;
    if (!p) return;
    const dy = event.clientY - p.y;
    if (Math.abs(dy) > 4 && !p.moved) {
      p.moved = true;
      if (p.wasOpen) { openRef.current = false; rootRef.current?.classList.remove("is-open"); }
    }
    if (!p.moved) return;
    rolledRef.current = Math.max(0, Math.min(closedRolled(metrics.current.mapH), p.from - dy));
    paint();
  };
  const onGripUp = (event: React.PointerEvent<HTMLElement>) => {
    const p = pull.current;
    pull.current = null;
    rootRef.current?.classList.remove("is-pulling");
    if (!p) return;
    if (!p.moved) { if (event.type === "pointerup") toggleMap(); return; }
    const to = settleTo(rolledRef.current ?? 0, metrics.current.mapH, p.wasOpen);
    if (to === "open") { if (p.wasOpen) springTo(0, () => setOpen(true)); else dropOpen(); }
    else if (p.wasOpen) windUp();
    else springTo(closedRolled(metrics.current.mapH));
  };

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
    if (d && d.moved < 4) { setCard(null); setIslandCard(null); }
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
  // Esc closes an open card first, then winds the map away.
  const popupOpen = useRef(false);
  popupOpen.current = Boolean(card || islandCard || expanded);
  useEffect(() => {
    const onEsc = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Esc in a book or dialog over the map (Friends, a party card) closes that, not the map.
      if (document.querySelector('[role="dialog"]:not(.mq-hm-pop), [data-testid="friends-book"]')) return;
      if (popupOpen.current) { setCard(null); setIslandCard(null); setExpanded(false); }
      else if (openRef.current) windUp();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [windUp]);

  const openStop = (p: Placed, quest: HubQuest, at: Point) => { setNotice(""); setExpanded(false); setIslandCard(null); setCard({ region: p.index, quest: quest.id }); flyTo({ x: at.x + 120, y: at.y }); };
  const openRegion = (p: Placed) => { setNotice(""); setExpanded(false); setIslandCard(null); setCard({ region: p.index, quest: null }); flyTo(p.slot.centre, Math.max(cam.current.zoom, 1)); };
  const openIsland = (slug: string, at: Point) => { setNotice(""); setExpanded(false); setCard(null); setIslandCard(slug); flyTo({ x: at.x + 120, y: at.y }, Math.max(cam.current.zoom, 0.9)); };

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

  const level = levelFromXp(player.xp);
  const levelPct = level.xpForNext ? Math.round((level.xpIntoLevel / level.xpForNext) * 100) : 100;
  const open = card ? placed[card.region] : null;
  const openQuest = open && card?.quest ? open.region.quests.find((q) => q.id === card.quest) ?? null : null;
  const nextQuest = open ? open.region.quests.find((q) => q.state === "available" || q.state === "review") ?? null : null;
  const anchor = open ? (openQuest ? open.points[open.region.quests.indexOf(openQuest)] : open.slot.sign) : null;
  const regionNumber = open ? open.index + 1 : 0;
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
        <section id="world-map" className={card || islandCard ? "mq-hm-map has-card" : "mq-hm-map"} aria-label="World map" inert={!mapOpen} data-testid="world-map" style={{ height: layout.mapH, clipPath: tornEdge(layout.mapW, layout.mapH) }}>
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
          >
            <div ref={worldRef} className="mq-hm-world" style={{ width: WORLD_W, height: WORLD_H }} data-testid="map-world">
              <canvas ref={canvasRef} width={GRID_W} height={GRID_H} className="mq-hm-terrain" aria-hidden="true" />
              <svg className="mq-hm-paths" width={WORLD_W} height={WORLD_H} viewBox={`0 0 ${WORLD_W} ${WORLD_H}`} aria-hidden="true">
                {placed.map((p) => {
                  const pts = [p.slot.town, ...p.points];
                  return <polyline key={p.region.slug} points={pts.map((pt) => `${pt.x},${pt.y}`).join(" ")} fill="none" stroke="#5B4632" strokeWidth="5" strokeDasharray="12 10" />;
                })}
              </svg>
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
              <span className="mq-hm-player" style={{ left: playerAt.x, top: playerAt.y }} aria-hidden="true">
                <span className="mq-hm-player__name">{player.name ?? "You"}</span><PixelSprite name="knight" scale={4} /><span className="mq-hm-player__ring" />
              </span>
              {placed.map((p) => (
                <button key={`${p.region.slug}-sign`} type="button" className="mq-hm-sign" style={{ left: p.slot.sign.x, top: p.slot.sign.y }} onClick={() => openRegion(p)}>
                  {p.region.title}<small>Region {p.index + 1} · {p.region.topic}</small>
                </button>
              ))}
              {fogSigns.map((f) => (
                <button key={f.name} type="button" className="mq-hm-sign mq-hm-sign--fog" style={{ left: f.at.x, top: f.at.y }}
                  onClick={() => { setCard(null); flyTo(f.at, 0.9); setNotice(firstBoss ? `Undiscovered. Beat ${firstBoss.title.replace(/^Boss:\s*/, "")} to reveal new regions.` : "Undiscovered."); }}>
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

          {/* Overlays: public player card, controls, questline card, hint, legend. */}
          <div className="mq-hm-left">
          {partyHead}
          <div className="mq-hm-ov mq-hm-badge" data-testid="character-sheet">
            <button type="button" className="mq-hm-badge__toggle" aria-expanded={expanded} aria-controls="player-card" onClick={() => { setCard(null); setIslandCard(null); setExpanded((v) => !v); }}>
              <span className="mq-hm-badge__av"><PixelSprite name="knight" scale={3} /></span>
              <span className="mq-hm-badge__name">{player.name ?? "Wandering guest"} <small>Lv {level.level}</small></span>
              <span className="mq-hm-badge__chev" aria-hidden="true">▼</span>
              <span className="mq-hm-badge__xp">
                <span className="mq-hm-bar" role="img" aria-label={`${level.xpIntoLevel} of ${level.xpForNext} XP`}><i style={{ width: `${levelPct}%` }} /></span>
                <span>{level.xpIntoLevel} / {level.xpForNext} XP to Lv {level.level + 1}</span>
              </span>
              <span className="sr-only">Player card</span>
            </button>
            <div id="player-card" className="mq-hm-card" hidden={!expanded}>
              <PublicCardBody player={player} />
              <button type="button" className="mq-btn mq-btn--secondary mq-hm-card__open" onClick={onOpenProfile}>Open my profile →</button>
            </div>
          </div>
          {partyRows}
          </div>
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
              <p className="mq-hm-pop__sub">Region {regionNumber} · {open.region.topic} · {open.region.cleared} of {open.region.total} cleared</p>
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

          <p className="mq-hm-notice" role="status">{notice}</p>
          {phone ? null : (
            <div className="mq-hm-ov mq-hm-legend" aria-hidden="true">
              <span><i style={{ background: "#CDEBC9" }} />Cleared</span><span><i style={{ background: "var(--mq-gold)" }} />Up next</span><span><i style={{ background: "#837D72" }} />Undiscovered</span>
            </div>
          )}
        </section>
        <span className="mq-hm-flap" aria-hidden="true" />
        {/* The grip: the hanging strip while wound up, the bottom edge while open. */}
        <div ref={gripRef} className="mq-hm-grip" aria-hidden="true" data-testid="map-grip"
          onPointerDown={onGripDown} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp} />
        <button type="button" className="mq-hm-pull" aria-controls="world-map" aria-expanded={mapOpen} data-testid="map-pull"
          aria-label={mapOpen ? "Roll up the world map" : "Pull down the world map"}
          onPointerDown={onGripDown} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggleMap(); } }}>
          <span className="mq-hm-pull__plate" aria-hidden="true">{mapOpen ? "▴" : "▾"}</span>
        </button>
      </div>

      {/* Gives the page its scroll length: the bulletin. */}
      <div ref={spacerRef} className="mq-hm-spacer" style={{ height: layout.scrollHeight }} aria-hidden="true" />
    </section>
  );
}
