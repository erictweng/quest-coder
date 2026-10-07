"use client";

import { useEffect, useRef, useState } from "react";
import { LOADER_LEAVE_MS, loaderDone } from "../../lib/home-pull";

/**
 * Home loading screen: a courier with a rolled-up map on his back runs on a strip of grass until the save, the fonts
 * and the map are ready (at least 0.6 s, at most 4 s), then dashes off and the screen fades. Only on a full page
 * load: going back to Home inside the app doesn't replay it. Reduced motion: he stands still, then Home appears.
 * Code-drawn like the other sprites (swap for drawn art later at the same size).
 */
let playedThisLoad = false;

const PAL: Record<string, string> = {
  k: "#1A1420", p: "#F3E2B8", P: "#CDB27A", r: "#C0392B", f: "#E0483C", g: "#3E9B5A", G: "#2F7A47", s: "#F0C29A", S: "#D9A57A", e: "#1A1420",
  t: "#3E6FB0", T: "#2C5288", b: "#8A5E37", B: "#5C3A1E", l: "#5A4636", L: "#3B2D22", o: "#2A1A0E", y: "#F2C14E"
};
const TOP = [
  ".kkk............",
  "kPpPk......ff...",
  "kpPpPk...kkfk...",
  ".kppPPk.kgggggk.",
  "..krrPPkgggggggk",
  "...krrPkGGGGGGGGk",
  "....kppkssssseskk",
  ".....kpkssssSssk.",
  ".....kbtttttkk...",
  "....kttbtttTsk...",
  "....kTttbtttk....",
  "....kkByBBBBk....",
];
const LEGS: Record<string, string[]> = {
  A: ["....kLLk.kllk...", "...kLLk...kllk..", "..kook.....kook.", "..kkk.......kkk."],
  B: [".....kLlllk.....", ".....kLLkllk....", ".....kook.kok...", ".....kkk..kkk..."],
  C: ["....kllk.kLLk...", "...kllk...kLLk..", "..kook.....kook.", "..kkk.......kkk."],
};
const FRAMES: Array<[string, number]> = [["A", 0], ["B", 1], ["C", 0], ["B", 1]];
const W = 42, H = 24;

function draw(ctx: CanvasRenderingContext2D, px: number, t: number, still: boolean, dash: number) {
  const dot = (x: number, y: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x * px, y * px, px, px); };
  ctx.clearRect(0, 0, W * px, H * px);
  // rAF timestamps can be a little older than the start time: never index with a negative frame.
  const [legs, bob] = still ? ["B", 0] : FRAMES[Math.floor(Math.max(0, t) * 11) % 4];
  const ox = 13 + dash, oy = 1 + bob, ground = TOP.length + 4 + 1;
  const scroll = still ? 0 : Math.floor(t * 26);
  for (let x = 0; x < W; x += 1) {
    const gx = x + scroll;
    if (gx % 11 === 3) dot(x, ground - 1, "#5FD383");
    dot(x, ground, gx % 7 === 0 ? "#5FD383" : "#3E9B5A");
    dot(x, ground + 1, "#2F7A47");
    dot(x, ground + 2, gx % 5 === 2 ? "#6B4A2E" : "#5C3A1E");
    dot(x, ground + 3, gx % 9 === 4 ? "#4A2F18" : "#3B2614");
  }
  if (!still) for (let i = 0; i < 3; i += 1) {
    const age = (((t * 11) % 4) + i * 1.3) % 4 / 4;
    ctx.globalAlpha = 0.55 * (1 - age);
    dot(ox + 2 - Math.round(age * 9) - i, ground - 1 - Math.round(age * 3), "#CDB27A");
    dot(ox + 1 - Math.round(age * 9) - i, ground - 2 - Math.round(age * 4), "#A79E8C");
    ctx.globalAlpha = 1;
  }
  [...TOP, ...LEGS[legs]].forEach((row, y) => [...row].forEach((ch, x) => { if (PAL[ch]) dot(ox + x, oy + y - (y >= TOP.length ? bob : 0), PAL[ch]); }));
}

export function HomeLoader({ loaded }: { loaded: boolean }) {
  const [phase, setPhase] = useState<"run" | "leave" | "gone">(() => (playedThisLoad ? "gone" : "run"));
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const [reduced, setReduced] = useState(false);
  const [px, setPx] = useState(6);

  useEffect(() => {
    if (phase === "gone") return;
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setPx(window.matchMedia("(max-width: 639px)").matches ? 5 : 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
  }, []);

  // Wait for the save (loaded), the fonts and two frames (the map's terrain is drawn by then).
  useEffect(() => {
    if (phase !== "run") return;
    const start = performance.now();
    let fonts = false, painted = false, timer = 0;
    void document.fonts?.ready.then(() => { fonts = true; });
    requestAnimationFrame(() => requestAnimationFrame(() => { painted = true; }));
    const check = () => {
      const elapsed = performance.now() - start;
      if (loaderDone(elapsed, loadedRef.current && (fonts || !document.fonts) && painted)) {
        playedThisLoad = true;
        setPhase(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "gone" : "leave");
      } else timer = window.setTimeout(check, 50);
    };
    check();
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "leave") return;
    const t = window.setTimeout(() => setPhase("gone"), LOADER_LEAVE_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  // The run cycle (and the dash off to the right once loaded).
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || phase === "gone") return;
    if (reduced) { draw(ctx, px, 0, true, 0); return; }
    const start = performance.now();
    const leaveAt = phase === "leave" ? start : Infinity;
    let raf = 0;
    const tick = (now: number) => {
      const dash = now < leaveAt ? 0 : Math.round(Math.min(1, (now - leaveAt) / 250) ** 2 * 40);
      draw(ctx, px, Math.max(0, now - start) / 1000, false, dash);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, reduced, px]);

  if (phase === "gone") return null;
  return (
    <div className={phase === "leave" ? "mq-loader is-leaving" : "mq-loader"} data-testid="home-loader">
      <div className="mq-loader__inner" role="status">
        <canvas ref={canvas} width={W * px} height={H * px} aria-hidden="true" data-testid="courier" />
        <p>{reduced ? "Loading…" : "Loading the map…"}</p>
      </div>
    </div>
  );
}
