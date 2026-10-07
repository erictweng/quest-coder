/**
 * Story intros: a quest's `story.intro.beats` (pack JSON) is a list of pictures with a caption and a duration.
 * Everything here is pure maths over that list, so the strip can render any time `t` deterministically
 * (`beatAt`), step through stills under reduced motion (`nextBeatStart`), and the pack test can validate shapes.
 */
export type StoryBeatKind = "taunt" | "thought";

export type StoryBeat = {
  /** A scene id drawn by the story strip (lib/story-scenes.ts lists them). */
  picture: string;
  /** Shown under the scene; speech/thought beats also draw it as a bubble in the scene. */
  caption: string;
  /** `taunt` = the boss speaks (ember italic); `thought` = the player thinks (sapphire italic). */
  kind?: StoryBeatKind;
  /** How long the beat stays on screen. */
  ms: number;
};

export type StoryPanel = { picture: string; caption: string };

export type StoryExample = { call: string; result: string; note?: string };

export type Story = {
  intro?: { beats: StoryBeat[] } | null;
  /** The illustrated statement: the combat log's empty state before the first Run. */
  panels?: StoryPanel[] | null;
  /** Example lines under the panels, e.g. climbStairs(3) → 3. */
  example?: StoryExample[] | null;
};

export const STORY_SEEN_PREFIX = "quest-coder:story-seen:";
/** The intro plays by itself once per quest per browser; this key remembers it. */
export const storySeenKey = (challengeId: string) => `${STORY_SEEN_PREFIX}${challengeId}`;

/** Reduced motion shows each beat as one still, late in the beat so the picture is "done" but bubbles are up. */
export const STILL_U = 0.9;

export const MIN_BEATS = 1;
export const MAX_BEATS = 10;
export const MAX_PANELS = 5;
export const MAX_CAPTION = 120;
export const MIN_BEAT_MS = 1_000;
export const MAX_BEAT_MS = 8_000;
export const MIN_TOTAL_MS = 10_000;
export const MAX_TOTAL_MS = 35_000;

export const easeIn = (u: number) => u * u; // gravity: slow start, fast landing
export const easeOut = (u: number) => 1 - (1 - u) * (1 - u);
export const clamp01 = (u: number) => Math.max(0, Math.min(1, u));

export const totalMs = (beats: readonly StoryBeat[]) => beats.reduce((sum, beat) => sum + beat.ms, 0);

/** Start time of beat `index`. */
export function beatStart(beats: readonly StoryBeat[], index: number) {
  let start = 0;
  for (let i = 0; i < Math.min(index, beats.length); i++) start += beats[i].ms;
  return start;
}

export type BeatAt = { index: number; u: number; startMs: number; done: boolean };

/** Which beat is on screen at `t` ms and how far through it (0..1). Past the end: the last beat at u = 1, `done`. */
export function beatAt(beats: readonly StoryBeat[], t: number): BeatAt {
  if (beats.length === 0) return { index: 0, u: 1, startMs: 0, done: true };
  let start = 0;
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if (t < start + beat.ms) return { index: i, u: clamp01(Math.max(0, t - start) / beat.ms), startMs: start, done: false };
    start += beat.ms;
  }
  return { index: beats.length - 1, u: 1, startMs: start - beats[beats.length - 1].ms, done: true };
}

/** Next ▶ under reduced motion (or a tap): the start of the beat after the one showing at `t`; past the last beat = the end. */
export function nextBeatStart(beats: readonly StoryBeat[], t: number) {
  const { index } = beatAt(beats, t);
  return index >= beats.length - 1 ? totalMs(beats) : beatStart(beats, index + 1);
}

/** ◀ Back: the start of the previous beat (or of this one if it's the first). */
export function previousBeatStart(beats: readonly StoryBeat[], t: number) {
  const { index } = beatAt(beats, t);
  return beatStart(beats, Math.max(0, index - 1));
}

/** Skip: the end of the intro. */
export const skipTime = (beats: readonly StoryBeat[]) => totalMs(beats);

export const hasStoryIntro = (story: Story | null | undefined): story is Story & { intro: { beats: StoryBeat[] } } =>
  Boolean(story?.intro?.beats && story.intro.beats.length > 0);
export const hasStoryPanels = (story: Story | null | undefined): story is Story & { panels: StoryPanel[] } =>
  Boolean(story?.panels && story.panels.length > 0);

/** Shape errors of a pack's `story` field (empty = valid). `pictures` = the scene ids the strip can draw. */
export function validateStory(story: unknown, pictures?: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  if (story === null || story === undefined) return errors;
  if (typeof story !== "object" || Array.isArray(story)) return ["story must be an object"];
  const s = story as Record<string, unknown>;
  for (const key of Object.keys(s)) if (!["intro", "panels", "example"].includes(key)) errors.push(`story.${key}: unknown key`);
  const checkPicture = (where: string, value: unknown) => {
    if (typeof value !== "string" || !value) errors.push(`${where}.picture must be a non-empty string`);
    else if (pictures && !pictures.has(value)) errors.push(`${where}.picture "${value}" is not a known scene`);
  };
  const checkCaption = (where: string, value: unknown) => {
    if (typeof value !== "string" || !value.trim()) errors.push(`${where}.caption must be a non-empty string`);
    else if (value.length > MAX_CAPTION) errors.push(`${where}.caption is longer than ${MAX_CAPTION} characters`);
  };
  const intro = s.intro;
  if (intro !== undefined && intro !== null) {
    const beats = (intro as { beats?: unknown }).beats;
    if (typeof intro !== "object" || !Array.isArray(beats)) errors.push("story.intro.beats must be an array");
    else {
      if (beats.length < MIN_BEATS || beats.length > MAX_BEATS) errors.push(`story.intro.beats: ${beats.length} beats (want ${MIN_BEATS}..${MAX_BEATS})`);
      beats.forEach((beat, i) => {
        const where = `story.intro.beats[${i}]`;
        if (typeof beat !== "object" || beat === null) { errors.push(`${where} must be an object`); return; }
        const b = beat as Record<string, unknown>;
        for (const key of Object.keys(b)) if (!["picture", "caption", "kind", "ms"].includes(key)) errors.push(`${where}.${key}: unknown key`);
        checkPicture(where, b.picture);
        checkCaption(where, b.caption);
        if (b.kind !== undefined && b.kind !== "taunt" && b.kind !== "thought") errors.push(`${where}.kind must be "taunt" or "thought"`);
        if (typeof b.ms !== "number" || !Number.isInteger(b.ms) || b.ms < MIN_BEAT_MS || b.ms > MAX_BEAT_MS) errors.push(`${where}.ms must be an integer ${MIN_BEAT_MS}..${MAX_BEAT_MS}`);
      });
      const total = beats.reduce((sum: number, beat) => sum + (typeof beat?.ms === "number" ? beat.ms : 0), 0);
      if (beats.length > 0 && (total < MIN_TOTAL_MS || total > MAX_TOTAL_MS)) errors.push(`story.intro: total ${total} ms (want ${MIN_TOTAL_MS}..${MAX_TOTAL_MS})`);
    }
  }
  const panels = s.panels;
  if (panels !== undefined && panels !== null) {
    if (!Array.isArray(panels)) errors.push("story.panels must be an array");
    else {
      if (panels.length > MAX_PANELS) errors.push(`story.panels: ${panels.length} panels (max ${MAX_PANELS})`);
      panels.forEach((panel, i) => {
        const where = `story.panels[${i}]`;
        if (typeof panel !== "object" || panel === null) { errors.push(`${where} must be an object`); return; }
        const p = panel as Record<string, unknown>;
        for (const key of Object.keys(p)) if (!["picture", "caption"].includes(key)) errors.push(`${where}.${key}: unknown key`);
        checkPicture(where, p.picture);
        checkCaption(where, p.caption);
      });
    }
  }
  const example = s.example;
  if (example !== undefined && example !== null) {
    if (!Array.isArray(example)) errors.push("story.example must be an array");
    else example.forEach((line, i) => {
      const where = `story.example[${i}]`;
      if (typeof line !== "object" || line === null) { errors.push(`${where} must be an object`); return; }
      const l = line as Record<string, unknown>;
      for (const key of Object.keys(l)) if (!["call", "result", "note"].includes(key)) errors.push(`${where}.${key}: unknown key`);
      if (typeof l.call !== "string" || !l.call) errors.push(`${where}.call must be a non-empty string`);
      if (typeof l.result !== "string" || !l.result) errors.push(`${where}.result must be a non-empty string`);
      if (l.note !== undefined && typeof l.note !== "string") errors.push(`${where}.note must be a string`);
    });
  }
  return errors;
}
