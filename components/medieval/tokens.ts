/**
 * Medieval pixel MMO palette. Dark stone and oak frame the UI; parchment is for reading.
 * Each text colour is only used on the backgrounds listed in MEDIEVAL_TEXT_PAIRS, which a unit
 * test checks against WCAG AA.
 */
export const MEDIEVAL = {
  stone: "#24222B",
  stone2: "#33303C",
  stoneEdge: "#0F0E13",
  stoneLight: "#5A5666",
  oak: "#5A3A22",
  oakLight: "#8A5E37",
  oakEdge: "#2A1A0E",
  parchment: "#F1E2BF",
  parchment2: "#E4CD9C",
  parchmentEdge: "#A8865A",
  text: "#F7EFDD",
  textMuted: "#CFC4AC",
  gold: "#F2C14E",
  goldDark: "#9A6B12",
  emerald: "#5FD383",
  ruby: "#FF7A7F",
  sapphire: "#7FB2F0",
  amethyst: "#C29BF0",
  ember: "#F5A05A",
  ink: "#22180F",
  inkMuted: "#5B4632",
  inkRuby: "#9E1F2A",
  inkEmerald: "#1A5C32",
  inkSapphire: "#1F4F99",
  // Quest Notebook leather and the blue ink for the player's own notes.
  leather: "#5A3218",
  leatherLight: "#744623",
  leatherDark: "#2A160A",
  leatherEdge: "#1E1008",
  inkBlue: "#22305A"
} as const;

export type MedievalToken = keyof typeof MEDIEVAL;

const AA = 4.5;
const pair = (fg: MedievalToken, bg: MedievalToken, min = AA) => ({ label: `${fg} on ${bg}`, fg: MEDIEVAL[fg], bg: MEDIEVAL[bg], min });

export const MEDIEVAL_TEXT_PAIRS = [
  ...(["text", "textMuted", "gold", "emerald", "ruby", "sapphire", "amethyst", "ember"] as const).flatMap((fg) => [pair(fg, "stone"), pair(fg, "stone2")]),
  ...(["text", "textMuted", "gold", "emerald"] as const).map((fg) => pair(fg, "oak")),
  ...(["ink", "inkMuted", "inkRuby", "inkEmerald", "inkSapphire"] as const).flatMap((fg) => [pair(fg, "parchment"), pair(fg, "parchment2")]),
  pair("stone", "gold"), // primary button label
  // Notebook binding text on the lightest leather grain, and notes ink on paper.
  ...(["text", "gold"] as const).flatMap((fg) => [pair(fg, "leather"), pair(fg, "leatherLight")]),
  pair("inkBlue", "parchment"),
  pair("inkBlue", "parchment2"),
  pair("parchment", "inkRuby"), // friends request count badge
  // The Masquerade Ball: letter masks (stone letters on palette colours).
  ...(["emerald", "ruby", "sapphire", "amethyst", "ember"] as const).map((bg) => pair("stone", bg)),
  // Problem playgrounds (components/playground): ink on highlighted boxes, island colours and chips,
  // "0" on scanned water, and the parchment step number on its ink badge.
  ...(["gold", "emerald", "ruby", "sapphire", "amethyst", "ember"] as const).map((bg) => pair("ink", bg)),
  pair("text", "inkSapphire"),
  pair("parchment", "ink")
];

/** Swatches shown on the style tile, with the background each one is checked against. */
export const SWATCHES: { token: MedievalToken; role: string; on: MedievalToken }[] = [
  { token: "stone", role: "Panels", on: "text" },
  { token: "stone2", role: "Raised panels", on: "text" },
  { token: "oak", role: "Wood frames", on: "text" },
  { token: "parchment", role: "Reading", on: "ink" },
  { token: "parchment2", role: "Notices", on: "ink" },
  { token: "gold", role: "XP, focus, primary", on: "stone" },
  { token: "emerald", role: "Passed, uncommon", on: "stone" },
  { token: "sapphire", role: "Links, rare", on: "stone" },
  { token: "amethyst", role: "Epic", on: "stone" },
  { token: "ruby", role: "Failed, boss", on: "stone" },
  { token: "ember", role: "Warnings", on: "stone" }
];
