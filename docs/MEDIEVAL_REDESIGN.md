# Medieval Pixel MMO Redesign — Implementation Plan

> Each milestone is its own PR with desktop and mobile screenshots, and stops for review before the next one starts. Status: **M0–M6 done** (§6–§14). The medieval redesign is complete; next work is new features (replay any test case, second region, skills panel, cosmetics).

**Goal:** Reskin Quest Coder as a medieval, pixel-art MMO RPG (town hub, world map, quest board, character sheet, action-bar HUD, loot and level-up moments) without making reading problems or writing code harder.

**Architecture:** First split the 1,051-line `app/page.tsx` into components with no visual change. Then replace the Cyberpunk Bit token layer with a medieval token layer and a small set of pixel primitives (panel, button, bar, tooltip, toast, portrait frame). Then reskin screen by screen. Game logic, the API, the runner, auth and progress are untouched.

**Tech stack:** Next.js 16 App Router, Tailwind, CSS custom properties, original pixel SVG/PNG assets in `public/art/medieval/`, `next/font/google` for OFL pixel fonts, Playwright (+ axe) for behavior, accessibility and screenshots.

---

## 1. Direction

**Mood:** a warm, friendly fantasy MMO, not grim. Think "Saturday morning in a pixel kingdom": stone and oak UI frames, parchment for reading, gold accents, gem-coloured rarity.

**Current state (verified):** the `--qc-*` tokens in `app/globals.css` are Cyberpunk Bit (neon cyan, Pac yellow, ghost pink). Body font is Arial; no pixel font is loaded. Art: `public/art/cyberpunk-bit/*.svg` and older `public/art/sky-island/*.svg`. All UI lives in `app/page.tsx` (+ `components/completion-moment.tsx`, `components/result-summary.tsx`).

**This replaces Cyberpunk Bit** as the visual direction. The UX rules stay: Profile → Campaign → Quest list on the hub; the solve screen is compiler-first with the bottom-right notebook; replay is optional.

### Screen metaphors (MMO framing for existing features only)

| Today | Medieval MMO | Notes |
|---|---|---|
| Profile / stats | **Character sheet**: portrait, name, level, XP bar, shards as gold, cleared-quest count | Data unchanged; level derived from XP client-side for display only |
| Campaign | **World map**: regions as pixel landmarks (Forest of Patience = first region), path between nodes, locked regions fogged | One region exists today; others show as "Coming soon" fog |
| Questions list | **Quest board / quest log**: parchment notices with difficulty pips and reward preview | |
| Boss | **Boss encounter card** with a nameplate and gate | Same unlock rule |
| Solve screen top bar | **HUD**: small portrait + level + XP bar, Home ("Return to town") | Stays one thin bar |
| Run / Submit | **Action bar**: two large slots "Run" and "Submit", with keyboard hints | Keep the plain words; flavour goes in tooltips only |
| Result drawer / console | **Combat log** styling: per-case lines with ✔/✖ icons + text | Status never colour-only |
| Quest Notebook | **Quest journal** (book with tabs: Quest, Path, Hints, Replay, Solution, Attempts) | Same pop-out behaviour |
| Reward toast | **Loot toast** + **Level up!** banner | Brief, respects reduced motion |
| Sign-in | "Enter the realm" panel with the Google button | Google's button rules: keep logo + "Sign in with Google" text |

**Out of scope (MMO feel, not MMO features):** chat, guilds, parties, trading, other players on screen. Leaderboards could come later; the server runner now makes clears trustworthy enough for that.

### Readability boundaries (non-negotiable)

- Code editor: monospace, dark, no pixel font, no textures behind code.
- Problem statement and hints: readable body font, 16px+, ≥1.5 line height, dark ink on parchment or light text on stone at ≥4.5:1 contrast.
- Pixel fonts only for headings, labels, badges, numbers, and one-line dialogue; minimum 16px rendered.
- Every status (pass, fail, locked, cleared) has an icon or text, not just colour.
- Visible focus ring on everything (2px gold + dark outline).
- `prefers-reduced-motion`: no idle sprite animation, toasts fade instead of bounce.
- No horizontal scroll at 1280px or 390px widths.

## 2. Design tokens (target)

```
--qc-ink        #1B1410   text on parchment
--qc-parchment  #F3E3C0   reading surfaces
--qc-parchment-2#E6D0A0
--qc-stone      #2B2A33   frames and dark panels
--qc-stone-2    #3C3A47
--qc-iron       #8A8F9C   borders and dividers
--qc-oak        #6B4426   wooden frames
--qc-gold       #F2C14E   accents, focus ring, XP
--qc-text       #F7EFDD   text on stone
--qc-text-muted #C9BFA8
--qc-emerald    #3FBF6A   pass / uncommon
--qc-sapphire   #4A8FE0   rare / links
--qc-amethyst   #A066D8   epic
--qc-ruby       #E0525A   fail / boss
--qc-ember      #F08A3C   warnings
```

Every text/background pair is checked for ≥4.5:1 in M1 (script below), and the table is adjusted if a pair fails.

**Fonts (licenses verified in M1 before use):** Pixelify Sans for all UI text and the system monospace font for code. All loaded with `next/font/google`, so they're self-hosted with no runtime calls to Google.

**Pixel rendering:** 9-slice frames via `border-image` from small PNG/SVG sources at integer scale, `image-rendering: pixelated`, hard stepped shadows (`box-shadow` with zero blur), buttons press 2px down/right.

## 3. Milestones

Each milestone: a branch and PR, lint + unit + build + `test:e2e` + `test:e2e:accessibility` + mobile smoke green, desktop (1440×900) and mobile (390×844) screenshots attached, then a stop for review.

### M0 — Style tile for approval (no app changes)
- Create `app/styleguide/page.tsx` (blocked in production with `notFound()` unless `NODE_ENV !== "production"`), showing palette, fonts, panel/button/bar/toast primitives, one quest card, one combat-log line, the HUD bar.
- Deliverable: screenshots for Eric to approve or redirect *before* any screen is reskinned.
- Test: e2e asserts `/styleguide` returns 404 on the production build.

### M1 — Tokens, fonts, primitives
- Modify `app/globals.css`: replace the `--qc-*` palette with the tokens above; keep the old names as aliases until M5 so nothing breaks mid-way.
- Modify `app/layout.tsx`: load fonts via `next/font/google`, expose them as CSS variables.
- Create `components/ui/pixel.tsx`: `PixelPanel` (variants: stone, parchment, oak), `PixelButton` (primary/secondary, pressed state, focus ring), `StatBar` (XP/progress with text value), `PixelTooltip`, `LootToast`, `PortraitFrame`.
- Create `scripts/contrast_check.mjs` + `npm run test:contrast`: parses token pairs from `globals.css` and fails under 4.5:1 (3:1 for large headings).
- Test: unit test for the contrast parser; axe stays green.

### M2 — Split `app/page.tsx` (no visual change)
- Extract into `components/hub/*` (Profile, Campaign, QuestList), `components/solve/*` (TopBar, Editor, ResultDrawer, Notebook + tabs), `components/replay/*` (scene renderers).
- Pure move; `page.tsx` keeps state and wiring.
- Test: full e2e (14), smoke, axe all green with zero assertion changes. This is the safety net for M3–M5.

### M3 — Town hub
- Character sheet, world map (Forest of Patience node + fogged future regions), quest board.
- Original art in `public/art/medieval/`: portrait frame, forest landmark, boss gate, fog tile, quest notice, gold coin, XP gem.
- Test: e2e hub assertions updated by role/name only (not CSS); add "locked quest shows a lock icon and the text Locked".

### M4 — Solve screen
- HUD top bar, action bar (Run, Submit, with Ctrl+Enter / Ctrl+Shift+Enter hints if those shortcuts exist; otherwise only the labels), combat-log result drawer, quest journal notebook.
- Editor surface untouched except the frame around it.
- Test: existing solve journey e2e; add a check that the editor's computed `font-family` is monospace and its background has no image.

### M5 — Moments + cleanup
- Loot toast, level-up banner, boss encounter intro, campaign-complete scene; replay scenes re-skinned (Fibonacci/stairs scene as a castle staircase).
- Remove Cyberpunk Bit and Sky Island assets and alias tokens; grep test that no `pac-`/`ghost-`/`neon-` tokens remain in active source.
- Test: reduced-motion e2e (emulate `reducedMotion: "reduce"`, assert no running CSS animations on the hub).

### M6 — Release pass
- Cross-browser smoke (Chromium/Firefox/WebKit/mobile), axe, contrast, Lighthouse performance spot-check (fonts and art must not regress LCP noticeably), release-evidence workflow, screenshots of every screen.

## 4. Risks and trade-offs

- **Art quality is the biggest risk.** Hand-written pixel SVGs look clean but simple. Options: (a) original simple pixel art made in code (free, consistent, modest); (b) a CC0 pack such as Kenney's (better quality, credit optional, licence must be re-checked per pack); (c) commissioned art later. The token/primitive layer works for all three, so art can be upgraded without rework.
- **Pixel fonts hurt readability** if overused; the boundaries above limit them to short text.
- **Page size:** fonts + sprites add weight; keep total art under ~150 KB and use `next/font` subsetting.
- **Medieval clichés vs. friendliness:** keep the palette warm and copy encouraging ("Quest complete! +40 XP"), no skulls/gore.
- **Scope creep into real MMO features** (chat, guilds): explicitly out of scope for this redesign.

## 5. Decisions (Eric, 2026-10-02)

1. **Art:** original code-drawn pixel art now (`components/medieval/sprites.tsx`), swapped for drawn sprites later at the same sizes.
2. **Look:** dark stone and oak frames, parchment for reading.
3. **Font:** one pixel font everywhere: **Pixelify Sans** (OFL, self-hosted via `next/font`). Code stays monospace. The style tile shows a problem paragraph in both Pixelify Sans and a plain font so the problem-text choice can be confirmed.
4. **M0 first:** the style tile at `/styleguide` (local dev and Vercel previews only; 404 on production).

## 6. Applied (step 2: "apply this design")

Eric approved the style tile and asked to apply it app-wide. Done in one pass:

- **Foundation (M1):** Pixelify Sans and the palette variables load in `app/layout.tsx` from `components/medieval/tokens.ts`. `app/globals.css` remaps Tailwind's stock palettes to the medieval palette (cyan → gold, slate → stone/parchment neutrals, rose → ruby, purple → amethyst, …), squares all corners, raises the small text sizes for the pixel font, and restyles the shared classes (`pixel-panel` stone, `terminal-card` oak, `neon-maze-panel` raised stone, `firewall-gate` boss gate, `control` bevel buttons) with hard bevels and no glows. The medieval stylesheet moved to `app/medieval.css`.
- **Copy and art (parts of M3–M5):** all Cyberpunk Bit copy replaced (hub, guide, cards, regions, boss gate, combat log, completion moment). Neon SVGs replaced with code-drawn sprites; `public/art/cyberpunk-bit` and `public/art/sky-island` deleted. Run is now a stone secondary button and Submit the gold primary, as on the tile. Button and tab names are unchanged.

**Still to do:**
- M2: split `app/page.tsx`.
- Rename the remapped utilities to semantic names (`cyan` currently means gold).
- Problem text on parchment instead of oak.
- Structural pieces not yet in the app: illustrated world map, pinned quest-board notices, HUD XP bar on the solve screen, loot toast and level-up banner, castle-staircase replay.

## 7. M3: Town hub (built)

The hub is now the screen from the style tile, built from real progress data:

- **Character sheet** (`components/hub/character-sheet.tsx`): name, level and title, an XP bar toward the next level, total XP, shards, quests cleared, bosses defeated and rematches due. Levels are display-only, derived from XP in `lib/levels.ts`: reaching level L takes 10·(L−1)·(L+4) XP, so clearing the Forest of Patience (210 XP) reaches Lv 3 Journeyman.
- **World map** (`components/hub/world-map.tsx`): region nodes with progress and a boss gate per region (locked, open, or defeated), and fog for regions that don't exist yet. It has two slots; any further regions are listed below the map.
- **Quest board** (`components/hub/quest-board.tsx`): parchment notices with status (icon and word: Available, Cleared, Locked, Rematch due), brief, XP reward, and the unlock reason when locked. The boss encounter card sits beneath them.
- The header no longer carries the metric grid and stat bar; they moved to the Profile page, so nothing was lost. Nav and button names are unchanged.
- Hub components are presentational (`components/hub/types.ts` view models); the page computes them with `toHubQuest`. This is the first piece of the M2 split.

## 8. M2 + M4: page split and solve screen (built)

**M2 (pure move, no visual change):** types in `lib/game-types.ts`, formatting in `lib/format.ts`, and the problem, hints, solution, results and replay panels in `components/solve/*`, `components/replay/scenes.tsx`, `components/ui-bits.tsx` and `components/sign-in-controls.tsx`. `app/page.tsx` keeps state and wiring.

**M4 solve screen** (`components/solve/*`):
- **HUD** (`hud.tsx`): Home (castle), quest and region, run status, portrait with name, level and XP bar, account controls. On phones the region, status chip and bar collapse to one line of text (header 217px → 112px).
- **Action bar** (`action-bar.tsx`): Reset (wood), Run basic (stone), Submit all / Submit Boss (gold). Labels unchanged.
- **Editor** (`CodeEditor`): oak frame around a plain `#15141A` surface, monospace, no background image (asserted by e2e). Height follows the window.
- **Combat log** (`combat-log.tsx`, `results.tsx`): ✔/✖ sprite plus status word on every case. Beside the editor from 1536px wide, below it on smaller screens.
- **Quest Notebook** (`quest-journal.tsx`): oak-bound journal, clickable quest path with icons, ribbon tabs, parchment pages. Problem and hint text is 17px ink on parchment; replays and logs sit in a stone tray.
- Switching screens now starts at the top of the page.

**Decided (Eric, 2026-12-30):** Pixelify Sans is gone; its C read as O and B as G. Nunito for reading text and buttons, Jersey 10 (pixel) for the logo and main titles (h1, h2) only. Mentions of Pixelify elsewhere in this file are history.

## 9. M5a: rewards and reward pop-ups

- **Questline split (Eric):** a region's quests share 30% of its XP and Gold, the boss gets 70%. Harder quests (higher `difficulty`) pay more, and every quest pays a different amount. Shards are boss-only. Each pack sets its own totals and skill, so different bosses and algorithms can pay differently. `tests/unit/rewards.test.ts` enforces these rules for every pack.
- **Forest of Patience:** 300 XP / 100 Gold. Quests 15/30/45 XP and 5/10/15 Gold, boss 210 XP + 70 Gold + 1 Shard.
- **Skill XP:** every first clear also adds its XP to the pack's skill (`rewards.skills["dynamic-programming"]`). The skills panel and per-skill cosmetics come in a later milestone; the data is stored now so nothing is lost.
- **No backfill:** earlier clears keep what they earned. A "solved it a different way" easter-egg reward is a later milestone.
- **Pop-ups:** one per reward (framed icon tile + parchment bar), staggered 350ms, held 4s, fading on their own; bottom-left on desktop, compact at the top on phones. No slide under reduced motion; screen readers hear one summary sentence.
- **Supabase:** `202610040001_quest_coder_rewards_gold_skills.sql` must be applied to production for Gold and skill XP to be saved there.

## 10. M5: big moments (level up, boss intro, boss finale)

- **Level up (Eric, revised):** a pop-up in the same tile + bar style as the rewards, bottom-right above the notebook button, after the reward pop-ups; it holds 4s and fades. On phones it joins the reward stack at the top.
- **Boss intro (Eric):** shown only the first time an account opens an unlocked, uncleared boss on this browser (localStorage). It sits at the bottom of the editor column, never takes focus or blocks typing, and fades after 4.5s or closes with ✕.
- **Boss finale (Eric):** three cards after a first boss clear: **Boss cleared!**, then **Rewards** as one parchment scroll between wooden rollers, "Spoils of <region>", one line per reward with its icon (level up, Gold, Shards, Experience, skill XP, as region totals), then **Next region** (fogged until a second region exists). Next → advances, Escape jumps to the last card, and Return to campaign closes it. It replaces the pop-ups, the banner and the floating panel for that clear; rematches use the normal panel.

## 11. M5: castle-staircase replay and theme cleanup

- **Staircase (Eric's design):** Climbing Stairs replays draw castle steps 0..n. Each step's route count appears when the code computes it; two ghost knights (+1 hop, +2 jump) carry the counts that add up to it ("8 + 5 = 13"). Recursive code shows every open call as its own knight, with a call counter. Two-slot code shows `a`/`b` in the knight's pouch. The drawing comes only from the recorded run (`lib/stairs-replay.ts`), so it **fails where the code fails**: the first wrong count is marked on its step ("should be 13"), crashes put a ✖ on the step being computed, and endless loops show the knight stuck.
- **Pacing:** about 20 s per replay at 1× (`stairsPace`). The replay case is medium-sized: n = 10 for the boss (a recursive boss solution is 177 calls, still watchable). `runner/tests/test_replay_watchable.py` enforces n ≤ 12 and ≤ 120 events for every pack. Above 12 steps the scene switches to a route scroll. Since *The Bet of Old Bramblehorn* (2026-10-07) the staircase is drawn only for the boss (`stairsScene` requires `isBoss`); the three Forest quests (squirrel chain, Owl's ledger, root rows) teach recursion, memoization and the bottom-up table on other problems and keep the generic replay.
- **Runner:** records `call`/`return` events (with return values) so recursion is drawn from real data. Without them, the scene falls back to following `n`.
- **Numbers** in the staircase use plain monospace digits; the pixel font draws 5 like S.
- **Theme cleanup:** Tailwind colours use medieval names (stone, gold, brass, ember, emerald, ruby, amethyst, sapphire) with the same hex values; the borrowed cyan/slate/purple/... palettes and the cyberpunk class/variable names are gone. Six classes that fell back to stock Tailwind colours (e.g. `amber-500`) now use the theme. `tests/unit/theme-names.test.ts` keeps them out.

## 12. Pocket Quest Notebook

- **Bug:** `.mq-panel { position: relative }` (unlayered) beat Tailwind `fixed`, so the notebook was inserted into the page and pushed everything down (1080 → 1932px). `.mq-notebook.mq-panel` now sets `position: fixed`, and a test checks that the page height and editor position don't change when it opens.
- **Desktop (Eric):** floats over the page and isn't modal, so you can keep coding with it open. Drag it by the leather binding (or the ⠿ grip + arrow keys), resize it from the dog-ear (mouse or arrow keys; Shift for 64px steps). Minimum 320 × 280; at least 48px of the binding always stays on screen.
- **Phones (< 640px):** full screen and modal (focus stays inside, page inert); close it to return to the editor.
- **Synced layout:** saved as fractions of the screen (`lib/notebook-layout.ts`) so it lands in the same relative spot on any device; saved when a drag ends, not while dragging. Guests keep it in localStorage.
- **Tabs:** Question · Notes · Hints · Solution · Submissions. The Animation tab is gone (the replay lives in the combat log).
- **Notes:** one per quest, up to 4,000 characters, saved to the account with per-quest revisions (an old device can't overwrite newer notes). The status is shown in words. Guests: this browser only. Database: `quest_coder_merge_notebook` (migration 202610050001).
- **Leather field journal skin (Eric chose mockup B):** pixel leather drawn in code (`components/medieval/leather.ts`, a 32px seeded-noise tile scaled 4× with `image-rendering: pixelated`). The cover has a stitched spine; the top strip shows a gold "Quest Notebook" label, the title and a brass ✕ clasp, and is the drag handle. Ruled cream pages have a red margin and stacked page edges, plus an elastic strap and a ribbon bookmark. Index tabs run down the right edge when the journal is at least 520px tall; shorter journals and phones get a row pinned to the top of the page. "Submissions" is renamed **Log**. Notes use blue ink (`inkBlue`). New tokens: `leather`, `leatherLight`, `leatherDark`, `leatherEdge`, `inkBlue`, contrast-tested (the first `leatherLight` failed AA against gold at 4.37 and was darkened).

## 13. Replay clarity: crumbling staircase, beats, named recursion

Eric: "it's not clear how the variables move and how it's being stored." Picked: beats (1), stored vs forgotten (2), step controls with change chips (4); scene A, the crumbling staircase; recursion splits clearly named.

- **Beats** (`lib/stairs-beats.ts`): each loop step plays `a, b = b, a + b` as Add → Slide → Forget → Store. Python works out the right side first, so Add comes before anything moves. The first two loop steps play at 1.4 s per beat, then faster; the whole replay is ~40 s at 1×. Only loop steps that land on a drawn stair get beats (a stuck loop doesn't become a 7-minute film).
- **Crumbling staircase:** gold = in the pouch, dashed = not built yet, rubble = forgotten. The step about to be forgotten cracks (Slide) and falls (Forget); the new step is built in green (Forget) and turns solid (Store). A wrong step is never crumbled: it stays standing in red with "should be N".
- **Pouch with coins:** slots use the player's own variable names (`detectPairNames` finds the pair updated like (x, y) → (y, x + y)); a floating row shows the value being worked out; slot captions say what each number means ("routes to step 4").
- **Code strip:** the assignment line with the part each beat acts out lit up.
- **Change chips:** at Store, every variable that changed since the last loop step (`old → new`), unchanged ones dashed.
- **Controls:** Restart, ◀ Back (←), Play/Pause (Space), Step ▶ (→), End, speeds 0.5/1/2/4×. Stepping pauses, so each press is one beat. Keys work while the replay has focus, never while typing.
- **Recursion:** a sideways call tree under the staircase. Calls are listed in the order they happen, indented by depth; every call is named (`count_routes(4)`), ropes run from a caller to its calls (sapphire = first call, amethyst = second, also dashed differently), status in words (▶ running, ⏳ waiting, ✓ with "3 + 2 = 5"), "seen before ×N" on repeated calls, and a coin climbs the rope when a call returns. Sideways rather than top-down because a top-down tree for n = 5 is ~1,300px wide and the combat log is ~450px.
- **Reduced motion:** no movement; every beat still shows its end state and a text caption.

## 14. M6: release pass

- **Plain digits app-wide (Eric):** Pixelify draws 5 like S and 3 like 8. A digits-only face (0–9 from JetBrains Mono, OFL, `app/fonts/`, ~1.6 KB per weight) is first in the UI font stack with `unicode-range: U+0030-0039`, so letters stay pixel and numbers are plain. Checked with Chrome's platform-fonts API (digits → JetBrains Mono, letters → Pixelify) and an e2e in all four browsers.
- **Bug fixed:** the Questions list doubled titles ("Quest 1: Quest 1: The last jump", "Boss: Boss: …"); titles already carry the label. Guarded by the cross-browser smoke.
- **Layout shift fixed:** the hub header grew 51px when the save finished loading (CLS 0.101 on desktop, already on `main`). The account box now has a fixed width and height and shows "Loading save…" inside it. CLS 0.
- **Favicon:** code-drawn pixel helm (`app/icon.svg`); the missing `/favicon.ico` was the only console error.
- **Lighthouse** (local `next start`, signed-out hub): desktop performance 100, accessibility 100, best practices 100, LCP 0.5 s, CLS 0; mobile 98 / 100 / 100, LCP 2.4 s, CLS 0, TBT 30 ms. Page weight 225 KiB (main: 221 KiB; +3 KiB is the digit fonts). LCP unchanged from `main`.
- **Every screen** (hub, profile, campaigns, campaign detail, questions, solve, notebook) on desktop 1440×900 and Pixel 7 with reduced motion: axe WCAG 2.1 A/AA 0 violations, no horizontal overflow, no console errors. Cross-browser smoke: Chromium, Firefox, WebKit, Pixel 7.

## 15. Frame redesign (F1–F4)

Eric (2026-10-05): restructure the product to feel more professional before adding features. Top module (the in-game header) / middle (the home world map) / bottom (a quest bulletin under the map). Mockups: home `home-v3.html`, other pages `pages.html` (scratch). Milestones, one PR each:

1. **F1 · Frame (built).** `components/frame/top-bar.tsx`: brand mark ("Quest Coder home") on every screen; Campaigns / Quests / Co-op "Soon" (aria-disabled); gold **Continue** opens the current quest; profile box (Signed in as, Lv bar, Gold, avatar "Your profile"); fixed size so loading doesn't shift the page. Solve keeps a slim header (`SolveHud`: brand, quest, status, level, avatar; no nav, no Continue). Phones (<640px): slim header (logo, Continue, avatar; name/level kept for screen readers) and a bottom tab bar (Home / Campaigns / Quests / Co-op), hidden on solve; a signed-out sign-in form takes its own row. **Log out** moved to Profile › Settings. Old "Hub / Profile / Campaign / Questions / Solve" buttons and the hub title/blurb removed. e2e: `tests/e2e/frame.spec.ts` (desktop + Pixel 7).
2. **F2 · Home map (built).** `components/hub/home-view.tsx` + pure geometry in `lib/world-map.ts` (unit-tested). Parchment world drawn once into a 330×200 canvas, since widened to 470×200 for Hashbury (see `docs/HASHBURY.md`) (seeded, fog around undiscovered land) and scaled with `image-rendering: pixelated`; quest pins, region signs and fog signs are real buttons in the scaled world layer. Camera in a ref, applied as one CSS transform (drag, Ctrl/⌘+wheel and pinch zoom, +/− buttons and keys, arrow keys, centre on me, click a sign to fly there). The sheet is `position: fixed` under the top bar with a torn `clip-path` edge and dog-ear; page scroll slides it up (transform only) while the paper roll under the top bar thickens; a spacer gives the page its scroll length (roll + bulletin). The bulletin is fixed until the map is rolled, then scrolls. Public player card on the badge (`character-sheet`), questline card on pins/signs (`map-card`), hint until the first roll (localStorage `quest-coder:map-rolled-once`), Skip to Quest Bulletin, phones get a Quest Board button. Layers stay hidden until the save has loaded and the top bar is measured, and the phone sign-in row is reserved while loading: CLS 0. Header Continue's accessible name is "Continue Last Quest". Bulletin content is a placeholder (Up next + quest board).
3. **F3 · Campaigns + Quests (built).** Home answers "what to do now"; these pages hold everything. `components/campaigns/campaigns-view.tsx`: region list (fogged ??? regions are aria-disabled and say how to reveal them) + the selected region's detail: banner sign, description, de-duplicated topic chips, cleared count and region rewards, a primary "Start / Resume / Fight the boss / Rematch" button, and the questline trail (parchment cards, boss card dark, difficulty pips + word, status in words, lock reasons). "View on map" returns home and opens the region's map card (`HomeView focusRegion`). The old campaign-detail surface is merged into Campaigns. `components/quests/quests-view.tsx` + pure `lib/quest-list.ts` (unit-tested): search (title, region, topic, concepts), status Not started / In progress (tries > 0) / Cleared (rematches count as cleared), region and difficulty selects, summary line, table pinned on cork with Start / Resume / Fight / Replay / Rematch, empty state with Clear filters. Phones hide region/topic/difficulty/reward/tries columns. e2e: `tests/e2e/campaigns-quests.spec.ts`.
4. **F4 · Profile (built).** `components/profile/profile-view.tsx`: character sheet (portrait, level, Gold, Shards, "Change look · Later"), stat tiles (streak + best, quests, bosses + rematches, submissions), **Days you trained** calendar (26 weeks desktop / 13 phone, Monday first, 4 shades plus counts in each cell's title and a text summary for screen readers), submissions (result in words, Run basic / Submit all, tests, when, Open), skills preview, reward history + Shard shop preview, Settings (Q shortcut, account, Log out). "See my public card" opens a modal dialog (focus to Close, Esc, focus returns) with the same `PublicCardBody` as the map badge.
   - **Activity data:** server-owned `activeDays` `{ "YYYY-MM-DD": runs }` (`lib/activity.ts`, unit-tested). `/api/run` records one run per request that reached the runner, on the browser's `localDate` if within a day of the server date (otherwise the server's date); `localDate` never reaches the runner. Newest 400 days kept. Client merges can't write it. Supabase: `quest_coder_record_activity(uuid, date)` (migration `202610060001`, row-locked, service-role only, also refuses dates more than 2 days off). If the function is missing, runs still work and the streak just doesn't advance. The profile also fills older days from saved attempt timestamps. Time coding and trophies: `docs/LATER_FEATURES.md`.

## 16. Submit opens on its animation (2026-10-06)

Eric's decisions (1a 2a 3 4a 5a; suspense on every clear; party boss fight next PR):
- **Run** keeps the case list first (View Animation button). **Submit** opens the combat log on the animation, playing by itself; the header has **View test cases** (swaps in place, and back with View Animation) and, while a clear's rewards wait, **Skip**.
- **Pass:** the pack's replay case plays; when it ends the last frame holds (0.8 s, 1.5 s for a boss) and then the clear is announced as before (pop-ups → level up, or the boss finale cards). Skip, View test cases or editing the code show the rewards right away. Reduced motion jumps to the last frame.
- **Fail:** the runner replays the **first failed case** (hidden or not) and returns it unredacted (`execution.replayFailed`, case `revealed: true`); the log names it ("Hidden case 3 of 12 · failed") and, once the animation ends, says what went wrong ("Expected 89, got 55." / the error message). The editor's error mark shows the failing line. A syntax error never ran: no animation, the case list and the mark.
- Pure helpers: `lib/submit-moment.ts` (unit-tested). e2e: `tests/e2e/submit-moment.spec.ts`; older specs press Skip (`skipToRewards`) where they wait for rewards.
- Production: runner change, redeploy (Cloud Shell `git pull`, `ROTATE_PACK=1 scripts/deploy_runner_cloud_run.sh`). Until then a failed Submit animates the pack's usual replay case.
- Next: the party boss fight plays the same animation for every fighter before the victory card.
