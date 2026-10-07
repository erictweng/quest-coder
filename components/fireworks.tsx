"use client";

import { useEffect, useRef, useState } from "react";
import { FIREWORKS_MS, fireworkFrame, type FireworkTheme } from "../lib/fireworks";

/** Subtle themed fireworks behind a big moment. Plays once; nothing at all under reduced motion. */
export function Fireworks({ theme }: { theme: FireworkTheme }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [show, setShow] = useState(false);
  useEffect(() => { setShow(!window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  useEffect(() => {
    const canvas = ref.current;
    if (!show || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    const start = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of fireworkFrame(t, canvas.width, canvas.height, theme)) {
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;
      if (now - start < FIREWORKS_MS) frame = requestAnimationFrame(draw);
      else setShow(false);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [show, theme]);
  if (!show) return null;
  return <canvas ref={ref} className="mq-fireworks" aria-hidden="true" data-testid="fireworks" data-theme={theme} />;
}
