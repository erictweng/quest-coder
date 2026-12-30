"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EMPTY_QUEST_FILTERS, RETURN_TO_KEY, formatRoute, isNewEntry, parseRoute, resumesOnLoad, safeReturnPath, type Route } from "../lib/route";
import type { QuestFilters } from "../lib/quest-list";
import dynamic from "next/dynamic";
import { CompletionMoment } from "../components/completion-moment";
import { RewardToasts, TOAST_STAGGER_MS } from "../components/reward-toasts";
import { BossFinale, BossIntro, LevelUpToast, type Finale } from "../components/big-moments";
import { levelUpBetween, type LevelUp } from "../lib/levels";
import { isNotebookShortcut } from "../lib/shortcuts";
import { buildStairsFrames } from "../lib/stairs-beats";
import { ResultSummary, YourTurn } from "../components/result-summary";
import { FILL_IN_MARK, unfinishedStarter } from "../lib/unfinished-starter";
import { PixelSprite } from "../components/medieval/sprites";
import { HomeView, type MapIsland, type MapRegion } from "../components/hub/home-view";
import { CampaignsView, type CampaignIsland, type CampaignRegion } from "../components/campaigns/campaigns-view";
import { StartChoiceCard } from "../components/hub/start-choice";
import { TUTORIAL_ISLAND, islandEntries, islandStartQuest, shouldAskStart, splitPacks, visibleIslandPacks, type StartChoice } from "../lib/tutorial-island";
import { QuestsView } from "../components/quests/quests-view";
import { HASHBURY_QUESTS_REGION, PROBLEM_SET_REGION, categoryOf, difficultyOf, hashburyQuestRows, type QuestRow } from "../lib/quest-list";
import { localDayKey, normalizeActiveDays, withAttemptDays } from "../lib/activity";
import { ProfileView, type ProfileSubmission } from "../components/profile/profile-view";
import { FOG_SIGNS } from "../lib/world-map";
import { QuestBoard } from "../components/hub/quest-board";
import type { HubQuest, HubRegion } from "../components/hub/types";
import { isInteractive, type AnyPack, type Attempt, type BaseChallenge, type Challenge, type Pack, type ProblemSetPack, type ReviewRecord, type RewardGrant, type RewardWallet, type RunResult, type TimelineEvent } from "../lib/game-types";
import { SignInControls } from "../components/sign-in-controls";
import { TabBar, TopBar, type NavTarget } from "../components/frame/top-bar";
import { CrewBox } from "../components/frame/crew-box";
import { openingCode } from "../lib/editor-open";
import { ownPartyQuest, partyLock, type PartyLock } from "../lib/party-lock";
import { Friends } from "../components/friends/friends-book";
import { BOSS_SUSPENSE_MS, failedReplayLabel, failureLine, submitAnimates, suspenseMs } from "../lib/submit-moment";
import { PartyNextMoves } from "../components/party/party-next";
import { AssistRowChip, AssistTray } from "../components/party/assist-tray";
import { BossGate } from "../components/party/boss-gate";
import { PartyBossToast, PartyHead, PartyInviteToast, PartyMark, PartyRows, crewSeats, useParty, type BossAction, type PartyQuestInfo } from "../components/party/party";
import { PartyDraft } from "../components/party/party-draft";

// The party boss fight's shared editor (CodeMirror 6 + Yjs) only loads when a party fight opens.
const BossTogether = dynamic(() => import("../components/party/boss-together"), { ssr: false, loading: () => <p className="mq-boss-loading" role="status">Loading the shared editor…</p> });
// Assist: a teammate's quest in the same shared editor (also loaded on demand).
const AssistTogether = dynamic(() => import("../components/party/assist-together"), { ssr: false, loading: () => <p className="mq-boss-loading" role="status">Loading the shared editor…</p> });
import type { StatBarData } from "../components/ui-bits";
import { HintsPanel, ProblemDetails, SolutionGate, type QuestionPage } from "../components/solve/journal-panels";
import { hasPlayground, PLAYGROUNDS } from "../components/playground";
import { ActionBar, CodeEditor } from "../components/solve/action-bar";
import { firstErrorMark, shiftErrorMark, type ErrorMark } from "../lib/error-mark";
import { CombatLog } from "../components/solve/combat-log";
import { SolveHud } from "../components/solve/hud";
import { NotesPanel, QuestJournal, StoneTray, type JournalPathNode, type NotesStatus } from "../components/solve/quest-journal";
import { ReplayView, type ReplayPlayback } from "../components/solve/replay-view";
import { BramblehornWorkedExample } from "../components/solve/bramblehorn-example";
import { TutorialWorkedExample, TutorialRequest } from "../components/solve/tutorial-worked-example";
import { TutorialTeachingScene } from "../components/solve/tutorial-teaching-scene";
import { PhoneQuestionStrip } from "../components/solve/phone-question-strip";
import { questionCardFor } from "../components/solve/question-source";
import { QuestionCard, withCode } from "../components/solve/question-card";
import { LeetCodeStatement } from "../components/solve/leetcode-statement";
import { spunVaultIntro, spunVaultLesson } from "../lib/spun-vault-teaching-content";
import { partyResultPresentation } from "../lib/party-result-presentation";
import { spunVaultPayoff } from "../lib/spun-vault-teaching";
import { SpunVaultScene, SpunVaultWorkedExample, SpunVaultRules } from "../components/solve/spun-vault-teaching";
import { tutorialWorkflow, tutorialIntro, tutorialClearCaption, tutorialOnwardStory } from "../lib/tutorial-workflow-content";
import { BRAMBLEHORN_ID, FOREST_CLEAR_CAPTIONS, workedExampleSeenKey } from "../lib/bramblehorn-example";
import { FestivalPicture } from "../components/solve/island-festival-picture";
import { FestivalCinematic } from "../components/solve/island-festival-cinematic";
import { festivalStory, festivalIntro } from "../lib/island-festival-content";
import { FESTIVAL_FIRST_ID, festivalDepartureEligible } from "../lib/island-festival";
import { IllustratedStatement, StoryStrip, useStoryOverlay } from "../components/solve/story-strip";
import { hasStoryIntro, hasStoryPanels, storySeenKey, STILL_U } from "../lib/story-beats";
import { LOG_WIDTH_DEFAULT, LOG_WIDTH_MIN, ResizeHandle } from "../components/solve/resize-handle";
import { AttemptHistory, CasesPanel } from "../components/solve/results";
import { PROBLEM_SET_PACKS, PUBLIC_PACKS } from "../lib/public-packs";
import { HASHBURY_FINALE_N, errandsFromPacks, hashburyKeys, hashburyStartTarget, hashburyStates, missingRequirements, type HashburyPackLike } from "../lib/hashbury-progress";
import { canPractice, helpCost, practiceClearDetail, practiceNotice, practiceOf, practiceRowReason, type PracticeFields } from "../components/solve/practice";
import { hashburyScene } from "../content/teaching/hashbury";
import { hashburyHandoff, hashburyPayoff } from "../lib/hashbury-scenes";
import { HashburyPayoffPanel, HashburyStoryPicture, HashburyWorkedExample } from "../components/solve/hashbury-scene";
import { HASHBURY_BOSSES } from "../lib/hashbury";
import { VaultRow } from "../components/replay/vault-row";
import { THORN_QUEST_ID } from "../lib/thorn-replay";
import { JoustScroll } from "../components/replay/joust-scroll";
import { buildScrollFrames, scrollPreview } from "../lib/joust-scroll";
import { WobbleDance } from "../components/replay/wobble-dance";
import { buildDanceScene, dancePreview } from "../lib/wobble-dance";
import { DragonQueue } from "../components/replay/dragon-queue";
import { buildQueueFrames, queuePreview } from "../lib/dragon-queue";
import { GoblinCauldron } from "../components/replay/goblin-cauldron";
import { buildCauldronFrames, cauldronKind, cauldronPreview } from "../lib/goblin-cauldron";
import { MasqueradeLine } from "../components/replay/masquerade-line";
import { buildMasqFrames, masqPreview } from "../lib/masquerade-line";
import { discoveredRegions, hashburyFinaleBossId, isSideQuest, regionArt } from "../lib/region-art";
import { appendAttempt, attemptFromFailure, attemptFromResult } from "../lib/attempts";
import { describeBlock, parseSourceBlocked, type SourceBlock } from "../lib/grading";
import { browserRunInputs, browserRunner, type BrowserRunStatus } from "../lib/browser-runner";
import { mergeRevisionRecord, mergeServerSnapshot, shouldApplyServerSnapshot, validLastChallengeId } from "../lib/client-progress";
import { normalizeNotebookLayout, type NotebookLayout } from "../lib/progress";
import { backspaceEdit, colonEdit, enterEdit, shiftTabEdit, tabEdit, type EditorEdit } from "../lib/python-editing";

/** State only the server can change. Run and action responses return it so the client never computes it. */
type ServerOwned = Pick<ProgressState, "version" | "cleared" | "solutionOpened" | "hintsOpened" | "reviews" | "rewards" | "startChoice"> & { activeDays?: Record<string, number> };
/** `practice`/`missing` (addendum 1): the question is locked on the map, so it was graded but nothing was recorded. */
type RunResponse = RunResult & { reward: RewardGrant | null; progress: ServerOwned; practice?: boolean; missing?: string[] };
/** Hint text and solutions the server has released for this player, keyed by challenge id. */
type Revealed = { hints: Record<string, string[]>; solutions: Record<string, string> };

type AppSurface = "hub" | "profile" | "campaigns" | "questions" | "solve";
// The replay lives in the combat log, so the notebook has no Animation tab.
type SolveTab = "Question" | "Notes" | "Hints" | "Solution" | "Log";
const SOLVE_TABS: SolveTab[] = ["Question", "Notes", "Hints", "Solution", "Log"];
const GUEST_NOTES_KEY = "quest-coder:guest-notes";
const GUEST_LAYOUT_KEY = "quest-coder:notebook-layout";
/** Per-browser setting: single-key shortcuts can be switched off (WCAG 2.1.4, e.g. for voice control users). */
const Q_SHORTCUT_KEY = "quest-coder:q-shortcut";
const PHONE_QUERY = "(max-width: 639px)";
type ProgressState = {
  version: number;
  cleared: Record<string, boolean>;
  solutionOpened: Record<string, boolean>;
  hintsOpened: Record<string, number>;
  /** Round 4: help seen free in practice (server-stored; labels only, text comes from `revealed`). */
  practiceRevealed?: { hints: Record<string, number>; solutions: Record<string, boolean> };
  attempts: Record<string, Attempt[]>;
  savedCode: Record<string, string>;
  savedCodeVersions: Record<string, number>;
  reviews: Record<string, ReviewRecord>;
  rewards: RewardWallet;
  friendsEnabled: boolean;
  lastChallengeId?: string;
  lastChallengeVersion: number;
  notes: Record<string, string>;
  notesVersions: Record<string, number>;
  notebookLayout?: NotebookLayout;
  /** Server-owned: runs per local day (streak + training calendar). */
  activeDays: Record<string, number>;
  /** Server-owned: the first-login choice (Tutorial Island or the Forest), asked of new players only. */
  startChoice?: StartChoice;
};

/**
 * UI e2e builds only (NEXT_PUBLIC_QUEST_CODER_E2E_FIXTURES=1 at build time, inlined): the spec injects the server's
 * public projection of its test packs (GET /api/packs/<slug>, served only while QUEST_CODER_TEST_PACKS_DIR is set).
 * In every other build the variable is undefined, so this is always [] (only the global's name ships); nothing of a
 * test pack is ever bundled (a require behind an env check would be: Turbopack keeps it).
 */
const E2E_TEST_PACKS: Pack[] = process.env.NEXT_PUBLIC_QUEST_CODER_E2E_FIXTURES === "1" && typeof window !== "undefined"
  ? (((window as unknown as Record<string, unknown>).__QUEST_CODER_TEST_PACKS__ as Pack[] | undefined) ?? []).filter((pack) => pack.status === "preview" && pack.slug.endsWith("-fixture"))
  : [];
/**
 * Every region, including "preview" ones that can only be opened by a direct link (/?quest=<id>). In a fixture e2e
 * build a test errand stands in for the registered errand with the same n (the server does the same: lib/quests.ts
 * shadowedBy), so the fixture errands keep their own chain. Outside those builds E2E_TEST_PACKS is [] and nothing drops.
 */
const E2E_ERRAND_NS = new Set<number | undefined>(E2E_TEST_PACKS.map((pack) => (pack as Pack & { hashbury?: { n: number } }).hashbury?.n).filter((n) => n !== undefined));
const ALL_PACKS = [...(PUBLIC_PACKS as unknown as Pack[]).filter((pack) => !E2E_ERRAND_NS.has((pack as Pack & { hashbury?: { n: number } }).hashbury?.n)), ...E2E_TEST_PACKS];
/** Campaign regions (the map's region chain) and Tutorial Island's packs, which sit apart from that chain. */
const { campaign: CAMPAIGN_PACKS, island: ISLAND_PACKS } = splitPacks(ALL_PACKS);
/** Hashbury errand packs (`hashbury: { n }`) are Region 1 on the town map, never links in the region chain. */
const hashburyN = (pack: Pack) => (pack as Pack & { hashbury?: { n: number } }).hashbury?.n ?? null;
/** Campaign regions players see on the map, in Campaigns and Quests, and in every count. */
const PACKS = CAMPAIGN_PACKS.filter((pack) => pack.status !== "preview" && hashburyN(pack) === null);
/** Every Hashbury errand, previews included: unlock order is about the chain, not about what is shown. */
const ALL_HB_ERRANDS = errandsFromPacks(ALL_PACKS as unknown as HashburyPackLike[], { includePreview: true });
const RELEASED_HB_ERRANDS = errandsFromPacks(ALL_PACKS as unknown as HashburyPackLike[]);
const HASHBURY_FINALE_BOSS = hashburyFinaleBossId(ALL_PACKS as unknown as HashburyPackLike[]);
const HB_ERRAND_BY_CHALLENGE = new Map(ALL_HB_ERRANDS.flatMap((errand) => errand.steps.map((step) => [step.challengeId, errand] as const)));
/** /?preview=hashbury shows "preview" Hashbury errands as if released, in this tab only (testing and screenshots). */
const PREVIEW_HASHBURY_KEY = "quest-coder:preview-hashbury";
/** /?preview=island shows "preview" island packs as if released, in this tab only (testing and screenshots). */
const PREVIEW_ISLAND_KEY = "quest-coder:preview-island";
/** Fallback when the server can't store the first-login choice yet (e.g. migration not applied): don't ask again here. */
const START_CHOICE_KEY = "quest-coder:start-choice";
const DEFAULT_PACK = PACKS[0];
const PACK_BY_SLUG = Object.fromEntries(ALL_PACKS.map((pack) => [pack.slug, pack]));
/**
 * Problem sets (`problemSet: { category }`): quests only, no boss and no story. Never regions: not on the map, in
 * Campaigns or a party; the Quests page lists the released ones (Region cell "Problem set").
 */
const PROBLEM_SETS = PROBLEM_SET_PACKS as unknown as ProblemSetPack[];
const RELEASED_PROBLEM_SETS = PROBLEM_SETS.filter((pack) => pack.status !== "preview");
const PROBLEM_SET_BY_SLUG: Record<string, ProblemSetPack> = Object.fromEntries(PROBLEM_SETS.map((pack) => [pack.slug, pack]));
const ALL_CHALLENGES: Challenge[] = [...ALL_PACKS.flatMap((pack) => [...pack.quests, pack.boss].map((challenge) => ({
  ...challenge,
  packSlug: pack.slug,
  packTitle: pack.title,
  packSceneType: pack.scene.type,
  packConcepts: pack.concepts,
  isBoss: challenge.id === pack.boss.id
}))), ...PROBLEM_SETS.flatMap((pack) => pack.quests.map((challenge) => ({
  ...challenge,
  packSlug: pack.slug,
  packTitle: pack.title,
  packSceneType: pack.scene.type,
  packConcepts: pack.concepts,
  isBoss: false
})))];
const CHALLENGES = ALL_CHALLENGES.filter((challenge) => PACKS.some((pack) => pack.slug === challenge.packSlug));
const CHALLENGE_BY_ID = Object.fromEntries(ALL_CHALLENGES.map((challenge) => [challenge.id, challenge]));
// Resumable quests: released campaign regions, released island questlines and released Hashbury errands.
const CHALLENGE_IDS = new Set([...CHALLENGES, ...ALL_CHALLENGES.filter((challenge) => visibleIslandPacks(ISLAND_PACKS, false).some((pack) => pack.slug === challenge.packSlug))].map((challenge) => challenge.id)
  .concat(RELEASED_HB_ERRANDS.flatMap((errand) => errand.steps.map((step) => step.challengeId)))
  .concat(RELEASED_PROBLEM_SETS.flatMap((pack) => pack.quests.map((quest) => quest.id))));
const PLAY_SPEEDS = [0.5, 1, 2, 4];
/** Tutorial Island mini quests mark the lines to write with this comment. */
const EMPTY_REWARDS: RewardWallet = { xp: 0, shards: 0, gold: 0, skills: {}, grants: [], shopPreviewUnlocked: false };
const EMPTY_REVEALED: Revealed = { hints: {}, solutions: {} };
const SESSION_NAME_KEY = "quest-coder:session";
const SIGNED_OUT_KEY = "quest-coder:signed-out";
const SAVE_DEBOUNCE_MS = 400;
const LOG_WIDTH_KEY = "quest-coder:log-width";
// Chromium rejects keepalive request bodies somewhere under 64 KiB; stay well below it.
const KEEPALIVE_MAX_BYTES = 48_000;
const LOCKED_REASON = "Clear the previous quest with Submit all first";
const AUTH_ERROR_COPY: Record<string, string> = {
  google_unavailable: "Google sign-in is not available on this server.",
  google_failed: "Could not start Google sign-in. Try again shortly.",
  callback_failed: "Sign-in did not complete. Try again.",
  missing_code: "Sign-in did not complete. Try again.",
  access_denied: "Google sign-in was cancelled.",
  invalid_confirmation: "That sign-in link is invalid. Request a new one.",
  confirmation_failed: "That sign-in link has expired or was already used. Request a new one."
};
const EMPTY_PROGRESS: ProgressState = { version: 0, cleared: {}, solutionOpened: {}, hintsOpened: {}, attempts: {}, savedCode: {}, savedCodeVersions: {}, reviews: {}, rewards: EMPTY_REWARDS, friendsEnabled: false, lastChallengeVersion: 0, notes: {}, notesVersions: {}, activeDays: {} };

export default function Home() {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLPreElement | null>(null);
  const notebookRef = useRef<HTMLElement | null>(null);
  const notebookToggleRef = useRef<HTMLButtonElement | null>(null);
  const notebookReturnFocusRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const requestControllersRef = useRef(new Set<AbortController>());
  const sessionGenerationRef = useRef(0);
  const editorGenerationRef = useRef(0);
  const serverVersionRef = useRef(0);
  // A ref, not state: the keyboard shortcut can fire twice before a re-render.
  const runInFlightRef = useRef(false);
  const [userNameDraft, setUserNameDraft] = useState("");
  const [userName, setUserName] = useState<string | null>(null);
  const party = useParty(Boolean(userName));
  const regionTitle = useCallback((slug: string | null) => (slug ? PACK_BY_SLUG[slug]?.title ?? null : null), []);
  const partyQuestsOf = useCallback((slug: string): PartyQuestInfo[] => {
    const pack = PACK_BY_SLUG[slug];
    if (!pack) return [];
    // The label already says Q1 / Boss, so drop "Quest 1: " / "Boss: " from the titles.
    const short = (title: string) => title.replace(/^(Quest \d+|Boss):\s*/, "");
    return [...pack.quests.map((q) => ({
      id: q.id, label: `Q${CHALLENGE_BY_ID[q.id]?.order ?? "?"}`, title: short(q.title), isBoss: false,
      brief: (q as { brief?: string }).brief, xp: (q as { rewards?: { xp?: number } }).rewards?.xp, gold: (q as { rewards?: { gold?: number } }).rewards?.gold
    })), { id: pack.boss.id, label: "Boss", title: short(pack.boss.title), isBoss: true }];
  }, []);
  const partyLabelOf = useCallback((quest: string) => `Q${CHALLENGE_BY_ID[quest]?.order ?? "?"}`, []);
  const partyTitleOf = useCallback((quest: string) => (CHALLENGE_BY_ID[quest]?.title ?? quest).replace(/^(Quest \d+|Boss):\s*/, ""), []);
  const bossTitle = useCallback((id: string) => (CHALLENGE_BY_ID[id]?.title ?? "the boss").replace(/^Boss:\s*/, ""), []);
  /**
   * Party lock (lib/party-lock.ts): during a party questline a member opens only their own party quest, their run
   * clears, an Assist room they're in or the live boss. `peek()` sees a state set by `act`/`refresh` a moment ago,
   * so a pick / claim / Assist / boss join opens the quest by the rule, not by a bypass flag.
   */
  const lockOf = (questId: string): PartyLock => partyLock(party.peek() ?? party.state, questId, undefined, partyLabelOf);
  const partyLocked = Boolean(userName && party.state?.party?.run);
  // Hub rows (QuestBoard, map pins, Campaigns, Quests) render the lock from the rendered state.
  const rowLock = (questId: string): PartyLock | undefined => (partyLocked ? partyLock(party.state, questId, undefined, partyLabelOf) : undefined);
  const selectChallengeRefForBoss = useRef<(id: string) => void>(() => undefined);
  const onBoss = useCallback(async (action: BossAction, bossId: string) => {
    if (action !== "open") {
      const response = await fetch("/api/party/boss", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const data = await response.json().catch(() => null) as { result?: string; message?: string | null } | null;
      await party.refresh();
      if (!response.ok || data?.result !== "ok") return;
    }
    selectChallengeRefForBoss.current(bossId);
  }, [party]);
  /** Assist: join a teammate's unfinished quest, then open it (the shared editor takes over). */
  const onAssist = useCallback(async (quest: string) => {
    try {
      const response = await fetch("/api/party/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "join", quest }) });
      const data = await response.json().catch(() => null) as { result?: string; message?: string | null } | null;
      await party.refresh();
      if (!response.ok || data?.result !== "ok") return data?.message ?? "That didn't work. Try again.";
      selectChallengeRefForBoss.current(quest);
      return null;
    } catch {
      return "Can't reach the server. Check your connection.";
    }
  }, [party]);
  const [authProvider, setAuthProvider] = useState<"local" | "supabase" | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressState>(EMPTY_PROGRESS);
  const [revealed, setRevealed] = useState<Revealed>(EMPTY_REVEALED);
  // Round 4: the server stores practice help too, so every `revealed` it sends already holds it (reload, autosave and
  // unlock included). `helpPractice` only keeps the server's last answer per question, for the cost wording.
  const [helpPractice, setHelpPractice] = useState<Record<string, boolean>>({});
  const [surface, setSurface] = useState<AppSurface>("hub");
  const [friendsSignal, setFriendsSignal] = useState(0);
  // Co-op: the map, with the friends book open (parties start from your friends).
  const navigate = (target: NavTarget) => {
    if (target === "coop") { setSurface("hub"); setFriendsSignal((n) => n + 1); return; }
    if (target === "questions") setQuestFilters(EMPTY_QUEST_FILTERS);
    setSurface(target);
  };
  const [questFilters, setQuestFilters] = useState<QuestFilters>(EMPTY_QUEST_FILTERS);

  const [selectedPackSlug, setSelectedPackSlug] = useState(DEFAULT_PACK.slug);
  const [mapFocus, setMapFocus] = useState<string | null>(null);
  const [solveTab, setSolveTab] = useState<SolveTab>("Question");
  const [questNotebookOpen, setQuestNotebookOpen] = useState(false);
  // Phones show the notebook full screen as a modal; wider screens float it over the page.
  const [notebookDocked, setNotebookDocked] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(PHONE_QUERY);
    const sync = () => setNotebookDocked(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const [saveStatus, setSaveStatus] = useState<NotesStatus>("idle");
  const [guestNotes, setGuestNotes] = useState<Record<string, string>>({});
  const [guestLayout, setGuestLayout] = useState<NotebookLayout | undefined>(undefined);
  useEffect(() => {
    try { setGuestNotes(JSON.parse(safeLocalStorageGet(GUEST_NOTES_KEY) ?? "{}") ?? {}); } catch { setGuestNotes({}); }
    try { setGuestLayout(normalizeNotebookLayout(JSON.parse(safeLocalStorageGet(GUEST_LAYOUT_KEY) ?? "null"))); } catch { setGuestLayout(undefined); }
  }, []);
  const [solutionConfirmOpen, setSolutionConfirmOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [activeId, setActiveId] = useState(DEFAULT_PACK.quests[0]?.id ?? DEFAULT_PACK.boss.id);
  const activeChallenge = useMemo(() => CHALLENGE_BY_ID[activeId] ?? CHALLENGES[0], [activeId]);
  const [code, setCode] = useState(activeChallenge.starterCode);
  const [result, setResult] = useState<RunResult | null>(null);
  // The source that produced `result`, so the line trace still matches after the editor changes.
  const [ranSource, setRanSource] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  // Run basic runs in the browser once Python has loaded; Submit always goes to the runner.
  const [browserRunStatus, setBrowserRunStatus] = useState<BrowserRunStatus>("idle");
  const [runError, setRunError] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  // The combat log shows either the per-case results or the step-through replay, in place.
  const [logView, setLogView] = useState<"cases" | "animation">("cases");
  const [logWidth, setLogWidth] = useState(LOG_WIDTH_DEFAULT);
  const solveRowRef = useRef<HTMLElement | null>(null);
  const [speed, setSpeed] = useState(1);
  const [recentReward, setRecentReward] = useState<RewardGrant | null>(null);
  // Big moments: small pop-ups for quest clears, a quiet level-up banner, and the three-card finale for a first boss clear.
  const [toastGrant, setToastGrant] = useState<RewardGrant | null>(null);
  const [levelUp, setLevelUp] = useState<{ info: LevelUp; delayMs: number; stackCount: number } | null>(null);
  const [finale, setFinale] = useState<Finale | null>(null);
  const [bossIntro, setBossIntro] = useState(false);
  // Story intro (pack `story.intro`): plays in the combat log once per quest per browser; ▶ Story replays it.
  const [storyOpen, setStoryOpen] = useState(false);
  const [festivalCinema, setFestivalCinema] = useState<"arrival" | "departure" | null>(null);
  const departureNextRef = useRef<(() => void) | null>(null);
  const [workedOpen, setWorkedOpen] = useState(false);
  const [workedSeen, setWorkedSeen] = useState(false);
  // Phone Notebook, Question tab of a quest with a playground: which page is showing.
  const [questionPage, setQuestionPage] = useState<QuestionPage>("problem");
  const workedButton = useRef<HTMLButtonElement>(null);
  const closeWorkedExample = () => {
    safeLocalStorageSet(workedExampleSeenKey(activeChallenge.id), "seen");
    setWorkedSeen(true); setWorkedOpen(false);
    window.requestAnimationFrame(() => workedButton.current?.focus());
  };
  // Under 640px the strip is a card over the editor, so the combat log keeps its own contents behind it.
  const storyOverlay = useStoryOverlay();
  const [passMoment, setPassMoment] = useState(false);
  // The result whose Quest passed panel the player closed with ✕ (a new result shows the panel again).
  const [closedCompletion, setClosedCompletion] = useState<RunResult | null>(null);
  const [completionAssistance, setCompletionAssistance] = useState<"solution" | "hint" | null>(null);
  // Submit's moment: the rewards of a clear wait here until its animation ends (+ a suspense hold) or Skip.
  const pendingRevealRef = useRef<{ run: () => void; holdMs: number } | null>(null);
  const [revealPending, setRevealPending] = useState(false);
  // Reduced motion: jump the animation to its last frame once the frames are known.
  const jumpToEndRef = useRef(false);

  const replay = result?.replay ?? null;
  const events = replay?.events ?? [];
  // Climbing Stairs packs draw the castle staircase for the BOSS and pace the replay to about 20 seconds; the Forest's
  // quests teach recursion, memoization and root rows on other problems, so they keep the generic replay.
  const stairsScene = PACK_BY_SLUG[activeChallenge.packSlug]?.scene.smallInputMode === "stairs" && activeChallenge.isBoss;
  // Binary-search packs draw the Spun Vault as a row of chests: the example vault before running, the replay after.
  const vaultScene = PACK_BY_SLUG[activeChallenge.packSlug]?.scene.smallInputMode === "row";
  // Forest · Mallow's thorn steps (LC 746): the replay draws the player's own dp/memo marks on the steps.
  const thornScene = activeChallenge.id === THORN_QUEST_ID;
  const vaultPreview = useMemo(() => {
    if (!vaultScene) return null;
    const runs = activeChallenge.tests?.run ?? [];
    const example = runs.find((item) => item.id === activeChallenge.tests?.replayCaseId) ?? runs[runs.length - 1];
    const nums = example?.input.nums;
    if (!Array.isArray(nums) || !nums.every((value) => typeof value === "number")) return null;
    // Same lockpick rule as the runner (array_open): absoluteLimit, else 2·⌈log2(n+1)⌉+2.
    const budget = activeChallenge.budget;
    const limit = budget?.enabled && budget.unit === "array_open" ? budget.absoluteLimit ?? 2 * Math.ceil(Math.log2(nums.length + 1)) + 2 : undefined;
    return { values: nums as number[], target: example.input.target, limit };
  }, [vaultScene, activeChallenge]);
  // The staircase plays a beat plan (four beats per loop step); the cursor walks its frames, each pointing at an event.
  const stairsFrames = useMemo(() => (stairsScene && replay && replay.input.values.length === 0 ? buildStairsFrames(replay, replay.events) : undefined), [stairsScene, replay]);
  // Tutorial Island · the Royal Joust: Herald Pip's scroll, one frame per call (plus the blank scroll and sunset).
  const scrollScene = PACK_BY_SLUG[activeChallenge.packSlug]?.scene.smallInputMode === "scroll";
  const scrollFrames = useMemo(() => (scrollScene && replay ? buildScrollFrames(replay) ?? undefined : undefined), [scrollScene, replay]);
  const scrollExample = useMemo(() => {
    if (!scrollScene) return null;
    const runs = activeChallenge.tests?.run ?? [];
    const example = runs.find((item) => item.id === activeChallenge.tests?.replayCaseId) ?? runs[runs.length - 1];
    return scrollPreview(example?.input);
  }, [scrollScene, activeChallenge]);
  // Tutorial Island · Sir Wobblesworth: the Dance Card over his village grid, one frame per step (quests 1-4 + the boss).
  const danceSceneOn = PACK_BY_SLUG[activeChallenge.packSlug]?.scene.smallInputMode === "dance";
  const danceScene = useMemo(() => (danceSceneOn && replay ? buildDanceScene(replay) ?? undefined : undefined), [danceSceneOn, replay]);
  const danceExample = useMemo(() => {
    if (!danceSceneOn) return null;
    const runs = activeChallenge.tests?.run ?? [];
    const example = runs.find((item) => item.id === activeChallenge.tests?.replayCaseId) ?? runs[runs.length - 1];
    return dancePreview(example?.input);
  }, [danceSceneOn, activeChallenge]);
  // Tutorial Island · the Picky Dragon: Marigold's Queue, one frame per pouch and one compare per chest.
  const queueScene = PACK_BY_SLUG[activeChallenge.packSlug]?.scene.smallInputMode === "queue";
  const queueFrames = useMemo(() => (queueScene && replay ? buildQueueFrames(replay) ?? undefined : undefined), [queueScene, replay]);
  const queueExample = useMemo(() => {
    if (!queueScene) return null;
    const runs = activeChallenge.tests?.run ?? [];
    const example = runs.find((item) => item.id === activeChallenge.tests?.replayCaseId) ?? runs[runs.length - 1];
    const found = queuePreview(example?.input);
    return found ? { ...found, mode: found.mode === "pick" && Array.isArray(example?.expected) ? "list" as const : found.mode } : null;
  }, [queueScene, activeChallenge]);
  // Tutorial Island · the Numerology Goblin: Grizzle's Cauldron, one frame per digit and pour (Quest 4 keeps the generic replay).
  const cauldronScene = PACK_BY_SLUG[activeChallenge.packSlug]?.scene.smallInputMode === "cauldron";
  const cauldron = useMemo(() => {
    const kind = cauldronScene ? cauldronKind(activeChallenge.entrypoint) : null;
    const frames = kind && replay ? buildCauldronFrames(replay) : null;
    return kind && frames ? { kind, frames } : undefined;
  }, [cauldronScene, activeChallenge, replay]);
  const cauldronExample = useMemo(() => {
    if (!cauldronScene) return null;
    const runs = activeChallenge.tests?.run ?? [];
    const example = runs.find((item) => item.id === activeChallenge.tests?.replayCaseId) ?? runs[runs.length - 1];
    return cauldronPreview(activeChallenge.entrypoint, example?.input);
  }, [cauldronScene, activeChallenge]);
  // Tutorial Island · the Masquerade Ball: the line of guests and the tally book (pass 1 fast, pass 2 slower).
  const masqScene = PACK_BY_SLUG[activeChallenge.packSlug]?.scene.smallInputMode === "tally";
  const masqFrames = useMemo(() => (masqScene && replay ? buildMasqFrames(replay) ?? undefined : undefined), [masqScene, replay]);
  const masqExample = useMemo(() => {
    if (!masqScene) return null;
    const runs = activeChallenge.tests?.run ?? [];
    const example = runs.find((item) => item.id === activeChallenge.tests?.replayCaseId) ?? runs[runs.length - 1];
    return masqPreview(example?.input, example?.expected);
  }, [masqScene, activeChallenge]);
  const sceneFrames: Array<{ event: number; ms: number; line?: number }> | undefined = stairsFrames ?? scrollFrames ?? danceScene?.frames ?? queueFrames ?? cauldron?.frames ?? masqFrames;
  const frameCount = sceneFrames?.length ?? events.length;
  const activeFrame = sceneFrames?.[Math.min(cursor, sceneFrames.length - 1)];
  const eventCursor = activeFrame ? activeFrame.event : cursor;
  const activeEvent = events[Math.min(eventCursor, Math.max(events.length - 1, 0))];
  const activeLine = activeEvent?.line;
  const activeReadIndex = activeEvent?.kind === "read" ? activeEvent.ref?.index : undefined;
  const latestVars = useMemo(() => collectVars(events, eventCursor), [events, eventCursor]);
  const sceneMode = replay?.input.structure === "linked_list" ? "portals" : (replay?.input.values.length ?? 0) > 24 ? "skyline" : "doors";
  const activeAttempts = progress.attempts[activeChallenge.id] ?? [];
  const reviewItems = useMemo(() => buildReviewItems(progress), [progress]);
  const dueReviews = reviewItems.filter((item) => item.isDue && !item.isSnoozed);
  // Regions beyond the next undefeated boss stay under the fog: off the map, Campaigns, Quests and every count.
  // PACKS holds no errand packs, so the finale (the Spun Vault switch) is looked up in every pack.
  const discovered = useMemo(() => discoveredRegions(PACKS, progress.cleared, HASHBURY_FINALE_BOSS), [progress.cleared]);
  // Tutorial Island: hidden until an island questline is released (or previewed with /?preview=island).
  const [previewIsland, setPreviewIsland] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("preview") === "island") {
      try { window.sessionStorage.setItem(PREVIEW_ISLAND_KEY, "1"); } catch { /* storage blocked: this page view only */ }
      url.searchParams.delete("preview");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      setPreviewIsland(true);
      return;
    }
    try { if (window.sessionStorage.getItem(PREVIEW_ISLAND_KEY) === "1") setPreviewIsland(true); } catch { /* storage blocked */ }
  }, []);
  const islandModel = useMemo(() => islandEntries(visibleIslandPacks(ISLAND_PACKS, previewIsland), progress.cleared), [previewIsland, progress.cleared]);
  // Hashbury (Region 1): errands from released packs (+ previews with /?preview=hashbury), states from real progress.
  const [previewHashbury, setPreviewHashbury] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("preview") === "hashbury") {
      try { window.sessionStorage.setItem(PREVIEW_HASHBURY_KEY, "1"); } catch { /* storage blocked: this page view only */ }
      url.searchParams.delete("preview");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      setPreviewHashbury(true);
      return;
    }
    try { if (window.sessionStorage.getItem(PREVIEW_HASHBURY_KEY) === "1") setPreviewHashbury(true); } catch { /* storage blocked */ }
  }, []);
  const hbErrands = previewHashbury ? ALL_HB_ERRANDS : RELEASED_HB_ERRANDS;
  // Hashbury's bosses count too (Eric, 2026-10-12): one per errand on show, beside the discovered regions' bosses.
  const statBar = useMemo(() => buildStatBar(progress, [...hbErrands.map((e) => e.steps[e.steps.length - 1].challengeId), ...discovered.map((pack) => pack.boss.id)]), [progress, discovered, hbErrands]);
  const hbStates = useMemo(() => hashburyStates(hbErrands, progress.cleared), [hbErrands, progress.cleared]);
  const hbKeys = useMemo(() => hashburyKeys(hbErrands, progress.cleared), [hbErrands, progress.cleared]);
  const hbLockStates = useMemo(() => hashburyStates(ALL_HB_ERRANDS, progress.cleared), [progress.cleared]);
  /** Errand n is locked until errand n − 1's boss is cleared (the server refuses it too). */
  const hbErrandLocked = (id: string) => { const errand = HB_ERRAND_BY_CHALLENGE.get(id); return Boolean(errand && hbLockStates[errand.n]?.state === "locked"); };
  const hbVisible = (id: string) => CHALLENGE_IDS.has(id) || (previewHashbury && HB_ERRAND_BY_CHALLENGE.has(id));
  // A region's pack, or a problem set (quests only: no boss, no next region, no Hashbury/island rules).
  const activePack = (PACK_BY_SLUG[activeChallenge.packSlug] as Pack | undefined ?? PROBLEM_SET_BY_SLUG[activeChallenge.packSlug]) as AnyPack;
  const activeBossId = activePack.boss?.id ?? null;

  // Load Python for Run basic in the background as soon as a signed-in player opens a quest, so it's
  // usually ready before the first Run (several MB, cached by the browser after the first visit).
  useEffect(() => browserRunner().subscribe(setBrowserRunStatus), []);
  useEffect(() => {
    if (surface === "solve" && userName) browserRunner().preload();
  }, [surface, userName]);
  const hubRegions: HubRegion[] = discovered.map((pack) => {
    const challenges = [...pack.quests, pack.boss];
    return { slug: pack.slug, title: pack.title, cleared: challenges.filter((challenge) => progress.cleared[challenge.id]).length, total: challenges.length, boss: toHubQuest(CHALLENGE_BY_ID[pack.boss.id], progress, dueReviews.some((item) => item.record.bossId === pack.boss.id), rowLock(pack.boss.id)) };
  });
  const mapRegions: MapRegion[] = discovered.map((pack, index) => {
    const quests = [...pack.quests.map((quest) => toHubQuest(CHALLENGE_BY_ID[quest.id], progress, false, rowLock(quest.id))), hubRegions[index].boss];
    return { slug: pack.slug, title: pack.title, topic: pack.metadata.topic ?? pack.concepts[0] ?? "", cleared: hubRegions[index].cleared, total: hubRegions[index].total, quests, art: regionArt(pack.slug) };
  });
  const questRowsByPack = discovered.map((pack) => [...pack.quests, pack.boss].map((item): QuestRow => {
    const challenge = CHALLENGE_BY_ID[item.id];
    const hub = toHubQuest(challenge, progress, dueReviews.some((review) => review.record.bossId === item.id), rowLock(item.id));
    return { id: hub.id, title: hub.title, brief: hub.brief, regionSlug: pack.slug, regionTitle: pack.title, topic: pack.metadata.topic ?? pack.concepts[0] ?? "", category: categoryOf(pack), concepts: pack.concepts, difficulty: difficultyOf(challenge.difficulty, challenge.isBoss), isBoss: challenge.isBoss, xp: hub.xp, gold: hub.gold, shards: hub.shards, tries: (progress.attempts[item.id] ?? []).length, state: hub.state, lockedReason: hub.lockedReason };
  }));
  // Quests page: Hashbury is Region 1, in campaign order (errand n, its quests, then its boss): lib/quest-list.ts rows.
  const hashburyRows: QuestRow[] = hashburyQuestRows(hbErrands, (id) => {
    const challenge = CHALLENGE_BY_ID[id], errand = HB_ERRAND_BY_CHALLENGE.get(id);
    const step = errand?.steps.find((item) => item.challengeId === id);
    const hub = toHubQuest(challenge, progress, false, rowLock(id));
    const chain = hub.state === "locked" && !rowLock(id) && hbErrandLocked(id);
    return { id: hub.id, title: hub.title, brief: hub.brief, regionSlug: HASHBURY_QUESTS_REGION.slug, regionTitle: HASHBURY_QUESTS_REGION.title, topic: HASHBURY_QUESTS_REGION.topic, category: categoryOf(PACK_BY_SLUG[challenge.packSlug] ?? {}), concepts: challenge.packConcepts, difficulty: difficultyOf(challenge.difficulty, challenge.isBoss), isBoss: challenge.isBoss, xp: step?.xp ?? hub.xp, gold: step?.gold ?? hub.gold, shards: step?.shards ?? hub.shards, tries: (progress.attempts[id] ?? []).length, state: hub.state, lockedReason: chain && errand ? `Clear Boss ${errand.n - 1} (${HASHBURY_BOSSES[errand.n - 2]?.title ?? "the previous errand"}) first` : hub.lockedReason };
  });
  // Quests page = practice mode (addendum 1): every released region is listed (the fog is the map's and Campaigns'),
  // and a locked row opens as practice. `practiceReasons` says why it is locked, in words.
  const questsPageRows: QuestRow[] = [...hashburyRows, ...PACKS.flatMap((pack) => {
    const at = discovered.findIndex((item) => item.slug === pack.slug);
    if (at >= 0) return questRowsByPack[at];
    return [...pack.quests, pack.boss].map((item): QuestRow => {
      const challenge = CHALLENGE_BY_ID[item.id];
      const hub = toHubQuest(challenge, progress, false, rowLock(item.id));
      return { id: hub.id, title: hub.title, brief: hub.brief, regionSlug: pack.slug, regionTitle: pack.title, topic: pack.metadata.topic ?? pack.concepts[0] ?? "", category: categoryOf(pack), concepts: pack.concepts, difficulty: difficultyOf(challenge.difficulty, challenge.isBoss), isBoss: challenge.isBoss, xp: hub.xp, gold: hub.gold, shards: hub.shards, tries: (progress.attempts[item.id] ?? []).length, state: hub.state, lockedReason: hub.lockedReason };
    });
  })];
  // Problem sets: open from the start, Region cell "Problem set", category from the pack.
  const problemSetRows: QuestRow[] = RELEASED_PROBLEM_SETS.flatMap((pack) => pack.quests.map((item): QuestRow => {
    const challenge = CHALLENGE_BY_ID[item.id];
    const hub = toHubQuest(challenge, progress, false, rowLock(item.id));
    return { id: hub.id, title: hub.title, brief: hub.brief, regionSlug: PROBLEM_SET_REGION.slug, regionTitle: PROBLEM_SET_REGION.title, topic: pack.metadata.topic ?? pack.concepts[0] ?? "", category: categoryOf(pack), concepts: pack.concepts, difficulty: difficultyOf(challenge.difficulty, false), isBoss: false, xp: hub.xp, gold: hub.gold, shards: hub.shards, tries: (progress.attempts[item.id] ?? []).length, state: hub.state, lockedReason: hub.lockedReason };
  }));
  const campaignRegions: CampaignRegion[] = discovered.map((pack, index) => {
    const quests = questRowsByPack[index];
    return { slug: pack.slug, title: pack.title, topic: pack.metadata.topic ?? "", description: pack.metadata.shortDescription, concepts: pack.concepts, art: regionArt(pack.slug).tile, cleared: hubRegions[index].cleared, total: hubRegions[index].total, rewards: quests.reduce((sum, q) => ({ xp: sum.xp + q.xp, gold: sum.gold + q.gold, shards: sum.shards + q.shards }), { xp: 0, gold: 0, shards: 0 }), quests };
  });
  const islandQuestRow = (pack: Pack, item: BaseChallenge): QuestRow => {
    const challenge = CHALLENGE_BY_ID[item.id];
    const hub = toHubQuest(challenge, progress, false, rowLock(item.id));
    return { id: hub.id, title: hub.title, brief: hub.brief, regionSlug: pack.slug, regionTitle: `${TUTORIAL_ISLAND.name} · ${pack.title}`, topic: pack.metadata.topic ?? pack.concepts[0] ?? "", category: categoryOf(pack), concepts: pack.concepts, difficulty: difficultyOf(challenge.difficulty, challenge.isBoss), isBoss: challenge.isBoss, xp: hub.xp, gold: hub.gold, shards: hub.shards, tries: (progress.attempts[item.id] ?? []).length, state: hub.state, lockedReason: hub.lockedReason };
  };
  const bossName = (id: string) => (CHALLENGE_BY_ID[id]?.title ?? "the previous boss").replace(/^Boss:\s*/, "");
  const islandRows = islandModel.map((entry) => [...entry.pack.quests, entry.pack.boss].map((item) => islandQuestRow(entry.pack, item)));
  const questsRowsAll = [...questsPageRows, ...islandRows.flat(), ...problemSetRows];
  const practiceReasons: Record<string, string> = Object.fromEntries(questsRowsAll
    .filter((row) => CHALLENGE_BY_ID[row.id] && canPractice(row, Boolean(rowLock(row.id) && !rowLock(row.id)!.allowed)))
    .map((row) => [row.id, practiceRowReason(missingOf(CHALLENGE_BY_ID[row.id], progress), titleOfId)]));
  const mapIsland: MapIsland | null = islandModel.length ? {
    name: TUTORIAL_ISLAND.name,
    label: TUTORIAL_ISLAND.label,
    blurb: TUTORIAL_ISLAND.blurb,
    entries: islandModel.map((entry, index) => {
      const rows = islandRows[index];
      return {
        slug: entry.pack.slug, title: entry.pack.title, label: entry.label, side: entry.side, state: entry.state,
        lockedReason: entry.lockedBy ? `Beat ${bossName(entry.lockedBy)} first` : undefined,
        cleared: rows.filter((row) => row.state === "cleared").length, total: rows.length, questIds: rows.map((row) => row.id),
        next: (() => { const row = rows.find((r) => r.state === "available" || r.state === "review"); return row ? toHubQuest(CHALLENGE_BY_ID[row.id], progress, false, rowLock(row.id)) : null; })()
      };
    })
  } : null;
  const campaignIsland: CampaignIsland | null = mapIsland ? {
    name: TUTORIAL_ISLAND.name,
    label: TUTORIAL_ISLAND.label,
    blurb: TUTORIAL_ISLAND.blurb,
    regions: islandModel.map((entry, index) => {
      const quests = islandRows[index];
      return {
        slug: entry.pack.slug, title: entry.pack.title, topic: entry.pack.metadata.topic ?? "", description: entry.pack.metadata.shortDescription, concepts: entry.pack.concepts, art: "island",
        cleared: quests.filter((q) => q.state === "cleared").length, total: quests.length,
        rewards: quests.reduce((sum, q) => ({ xp: sum.xp + q.xp, gold: sum.gold + q.gold, shards: sum.shards + q.shards }), { xp: 0, gold: 0, shards: 0 }), quests,
        island: { label: entry.label, side: entry.side, locked: entry.state === "locked", lockedReason: mapIsland.entries[index].lockedReason }
      };
    })
  } : null;
  const publicPlayer = { name: userName, xp: progress.rewards.xp, shards: progress.rewards.shards, questsCleared: CHALLENGES.filter((challenge) => progress.cleared[challenge.id]).length, bossesLabel: statBar.label, bestSkill: bestSkillName(progress.rewards.skills) };
  /** The signed-in box (top bar, and compact in the solve HUD): profile, party heads and the account/party menu. */
  const crewBox = (compact: boolean) => userName ? (
    <CrewBox
      compact={compact}
      playerName={userName}
      xp={progress.rewards.xp}
      gold={progress.rewards.gold}
      player={publicPlayer}
      current={surface === "profile"}
      seats={crewSeats(party.state)}
      pending={party.state?.party?.invites.length ?? 0}
      onProfile={() => setSurface("profile")}
      onSettings={openSettings}
      onLogOut={() => void signOut()}
      onInvite={() => navigate("coop")}
      party={party.state?.party ? (
        <>
          <PartyHead party={party} regionTitle={regionTitle} />
          <PartyRows party={party} onInvite={() => navigate("coop")} labelOf={partyLabelOf}
            assist={(memberId) => <AssistRowChip party={party} memberId={memberId} labelOf={partyLabelOf} titleOf={partyTitleOf} onAssist={onAssist} onOpenQuest={selectChallenge} />} />
        </>
      ) : null}
    />
  ) : null;
  const allAttempts = Object.values(progress.attempts).flat();
  const submissions: ProfileSubmission[] = allAttempts
    .filter((attempt) => attempt && typeof attempt.at === "string" && CHALLENGE_BY_ID[attempt.challengeId])
    .map((attempt) => ({ ...attempt, questTitle: CHALLENGE_BY_ID[attempt.challengeId].title }))
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const firstBossName = DEFAULT_PACK.boss.title.replace(/^Boss:\s*/, "");
  const hubPack = PACK_BY_SLUG[activeChallenge.packSlug] ?? DEFAULT_PACK;
  const hubQuests: HubQuest[] = hubPack.quests.map((quest) => toHubQuest(CHALLENGE_BY_ID[quest.id], progress, false, rowLock(quest.id)));
  const hubBoss = hubRegions.find((region) => region.slug === hubPack.slug)?.boss ?? toHubQuest(CHALLENGE_BY_ID[hubPack.boss.id], progress, false, rowLock(hubPack.boss.id));
  // Continue / "Up next" while party-locked: your own party quest (resume), else your last run clear (Replay).
  const continueChallenge = partyLocked && !lockOf(activeChallenge.id).allowed ? CHALLENGE_BY_ID[ownPartyQuest(party.state) ?? ""] ?? activeChallenge : activeChallenge;
  const continuePack = PACK_BY_SLUG[continueChallenge.packSlug] ?? hubPack;
  // Party questline (C3): a quest you claimed is playable in the leader's world even if it's locked in yours.
  const partyRun = party.state?.party?.run ?? null;
  // C4: this boss is the party's fight and you're in it (or walked away and may rejoin).
  const partyBoss = party.state?.party?.boss ?? null;
  // The boss ready room (centred card once the party cleared the questline): the run's boss.
  const gateRun = party.state?.party?.run?.region ?? null;
  const gateQuests = gateRun ? partyQuestsOf(gateRun) : [];
  const gateBoss = gateQuests.find((q) => q.isBoss) ?? null;
  const gateQuestCount = gateQuests.filter((q) => !q.isBoss).length;
  const onEnterBoss = useCallback((id: string) => void onBoss("open", id), [onBoss]);
  const inPartyFight = Boolean(userName && partyBoss && partyBoss.bossId === activeChallenge.id && partyBoss.you !== "out");
  // C4b: the shared Submit in the action bar follows the fight's state.
  const [bossView, setBossView] = useState<import("../lib/party-boss").BossView | null>(null);
  const bossFightRef = useRef<import("../components/party/shared-editor").BossFight | null>(null);
  const bossMe = bossView?.fighters.find((f) => f.you);
  const bossNeed = bossView ? bossView.fighters.filter((f) => f.state === "joined").length : 0;
  const bossDone = bossView ? bossView.fighters.filter((f) => f.state === "joined" && f.submitted).length : 0;
  const partyClaim = partyRun && partyRun.region === activeChallenge.packSlug ? partyRun.claims.find((c) => c.you && c.quest === activeChallenge.id) ?? null : null;
  const partyLeaderName = party.state?.party?.members.find((m) => m.leader)?.name ?? null;
  const partyIsLeader = Boolean(party.state?.party?.members.find((m) => m.you)?.leader);
  // Assist: a live room on this quest that you're in (as its owner or a helper).
  const assistRoom = userName ? (party.state?.party?.assists ?? []).find((a) => a.quest === activeChallenge.id && a.you) ?? null : null;
  const assistRole = assistRoom?.you ?? null;
  const assistHelper = assistRole === "helper";
  // Helpers see the room's text but never save it as their own draft.
  const sharedGuest = inPartyFight || assistHelper;
  const [assistNote, setAssistNote] = useState<string | null>(null);
  /** Locked on the map: the quest is practice (graded for real, earns nothing until it unlocks; the server decides). */
  const isActiveLocked = !partyClaim && !inPartyFight && !assistHelper && !isUnlocked(activeChallenge, progress);
  const activeMissing = isActiveLocked ? missingOf(activeChallenge, progress) : [];
  // Party questline: this quest belongs to the running run (bosses excluded), so "what next" moves apply here.
  const inPartyRun = Boolean(userName && partyRun && partyRun.region === activeChallenge.packSlug && !activeChallenge.isBoss);
  const solvingOwn = Boolean(partyClaim && !partyClaim.cleared);
  const partyMoves = (title: string, current: string) => (
    <PartyNextMoves party={party} quests={partyQuestsOf(activeChallenge.packSlug)} current={current} onOpenQuest={selectChallenge} onResumeQuest={(id) => selectChallenge(id, true)} onAssist={onAssist} title={title} />
  );
  const playback: ReplayPlayback = {
    cursor,
    total: frameCount,
    playing,
    speed,
    speeds: PLAY_SPEEDS,
    // Stepping pauses, so each press moves exactly one beat.
    onBack: () => { setPlaying(false); setCursor((value) => Math.max(0, value - 1)); },
    onStep: () => { setPlaying(false); setCursor((value) => Math.min(frameCount - 1, value + 1)); },
    onSkipStart: () => setCursor(0),
    onSkipEnd: () => { setPlaying(false); setCursor(Math.max(frameCount - 1, 0)); },
    onToggle: () => {
      // Play from the end starts over.
      if (!playing && cursor >= frameCount - 1) setCursor(0);
      setPlaying((value) => !value);
    },
    onSpeedSet: (value) => setSpeed(value)
  };
  const replayCaseLabel = result?.execution.replayCaseId ?? result?.replay?.caseId ?? "run code first";
  const journalPath: JournalPathNode[] = [...activePack.quests, ...(activePack.boss ? [activePack.boss] : [])].map((challenge) => {
    const full = CHALLENGE_BY_ID[challenge.id];
    const isBoss = challenge.id === activeBossId;
    // In a running party questline every quest of the region can be opened (claim, assist or replay from there).
    const partyOpen = Boolean(userName && partyRun && partyRun.region === activePack.slug && !isBoss);
    const locked = full && !partyOpen ? !isUnlocked(full, progress) : false;
    const state = challenge.id === activeChallenge.id ? "current" : locked ? "locked" : progress.cleared[challenge.id] ? "cleared" : "open";
    return { id: challenge.id, label: isBoss ? "Boss" : `Q${challenge.order ?? "?"}`, state, isBoss, lockedReason: locked ? LOCKED_REASON : undefined };
  });
  const activePath = useMemo(() => [...activePack.quests, ...(activePack.boss ? [activePack.boss] : [])] as BaseChallenge[], [activePack]);
  const nextChallenge = useMemo(() => {
    const index = activePath.findIndex((challenge) => challenge.id === activeChallenge.id);
    if (index < 0) return null;
    return activePath[index + 1] ? CHALLENGE_BY_ID[activePath[index + 1].id] : null;
  }, [activePath, activeChallenge.id]);
  const resultMatchesCode = result !== null && ranSource === code;
  // Ran before writing the quest's line: "Your turn", not a syntax error (lib/unfinished-starter.ts).
  const unfinished = useMemo(() => unfinishedStarter(result, ranSource, activeChallenge.starterCode), [result, ranSource, activeChallenge]);
  // Error marks: set from each Run / Submit result, then moved or cleared by edits (see lib/error-mark.ts).
  const [errorMark, setErrorMark] = useState<ErrorMark | null>(null);
  const markedCodeRef = useRef(code);
  // Code that broke the quest's source rule (e.g. no dividing): nothing ran, no attempt; the editor marks the spot.
  const [sourceBlock, setSourceBlock] = useState<{ block: SourceBlock; source: string } | null>(null);
  useEffect(() => {
    // A new result marks its first error, mapped onto whatever was typed while it ran.
    setErrorMark(result && !unfinished ? shiftErrorMark(firstErrorMark(result.cases), ranSource, markedCodeRef.current) : null);
  }, [result, ranSource, unfinished]);
  // Where the results sit under the editor (phones, narrow windows) a run ends off screen: bring them into view.
  useEffect(() => {
    if (!result && !runError && !sourceBlock) return;
    const log = document.querySelector<HTMLElement>('[data-testid="combat-log"]');
    if (!log || log.getBoundingClientRect().top < window.innerHeight * 0.6) return;
    log.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [result, runError, sourceBlock]);
  useEffect(() => {
    if (!sourceBlock) return;
    const { block, source } = sourceBlock;
    const sameLine = block.endLine === undefined || block.endLine === block.line;
    setErrorMark(shiftErrorMark({ line: block.line, col: block.col, endCol: sameLine ? block.endCol : undefined }, source, markedCodeRef.current));
  }, [sourceBlock]);
  useEffect(() => {
    // Capture the previous text now: the updater runs later, after the ref has moved on.
    const before = markedCodeRef.current;
    markedCodeRef.current = code;
    setErrorMark((mark) => shiftErrorMark(mark, before, code));
  }, [code]);
  // The editor highlights the replay line only while it still holds exactly the code that ran.
  // Steps without a line (e.g. the final return) keep the last line that ran highlighted.
  const lastRanLine = useMemo(() => {
    if (activeFrame?.line) return activeFrame.line;
    for (let index = Math.min(eventCursor, events.length - 1); index >= 0; index -= 1) if (events[index]?.line) return events[index].line;
    return undefined;
  }, [activeFrame, eventCursor, events]);
  const editorReplayLine = logView === "animation" && replay && resultMatchesCode ? lastRanLine : undefined;
  // Fill-in quests: the lines the player still has to write (blue bars in the editor).
  const todoLines = useMemo(() => code.split("\n").flatMap((line, index) => (line.includes(FILL_IN_MARK) ? [index + 1] : [])), [code]);

  const activeChallengeRef = useRef(activeChallenge);
  activeChallengeRef.current = activeChallenge;

  const unsavedRef = useRef<string | null>(null);
  const abortRequests = useCallback(() => {
    sessionGenerationRef.current += 1;
    for (const controller of requestControllersRef.current) controller.abort();
    requestControllersRef.current.clear();
  }, []);
  const beginRequest = useCallback(() => {
    const controller = new AbortController();
    requestControllersRef.current.add(controller);
    return { controller, generation: sessionGenerationRef.current };
  }, []);
  const requestIsCurrent = useCallback((generation: number) => generation === sessionGenerationRef.current, []);
  const endRequest = useCallback((controller: AbortController) => requestControllersRef.current.delete(controller), []);

  const clearSignedInState = useCallback((message?: string) => {
    abortRequests();
    unsavedRef.current = null;
    runInFlightRef.current = false;
    serverVersionRef.current = 0;
    setUserName(null);
    setProgress(EMPTY_PROGRESS);
    setRevealed(EMPTY_REVEALED);
    const first = CHALLENGES[0];
    setActiveId(first.id);
    setSelectedPackSlug(first.packSlug);
    setSurface("hub");
    setCode(first.starterCode);
    setResult(null);
    setRanSource("");
    setRunError(null);
    setRecentReward(null);
    setPassMoment(false);
    setCompletionAssistance(null);
    setIsRunning(false);
    setPlaying(false);
    setCursor(0);
    setQuestNotebookOpen(false);
    setSolutionConfirmOpen(false);
    setResetConfirmOpen(false);
    if (message) setSessionError(message);
  }, [abortRequests]);

  const handleAuthResponse = useCallback((response: Response) => {
    if (response.status !== 401) return false;
    clearSignedInState("Your session ended. Sign in again to keep going.");
    return true;
  }, [clearSignedInState]);

  /** Adopts a save without letting a delayed initial load replace live editor work. */
  const applySave = useCallback((displayName: string, saved: unknown, released: Revealed | undefined, preserveEditor = false) => {
    const loaded = normalizeProgress(saved);
    const requested = parseRoute(window.location.pathname, window.location.search);
    const restoredId = requested.view === "solve" && CHALLENGE_BY_ID[requested.quest]
      ? requested.quest : validLastChallengeId(loaded.lastChallengeId, CHALLENGE_IDS);
    // Chose Tutorial Island but hasn't opened a quest yet: Continue and "Up next" start there, not in the Forest.
    const islandId = restoredId ? null : islandStartQuest(loaded.startChoice ?? safeLocalStorageGet(`${START_CHOICE_KEY}:${displayName}`), visibleIslandPacks(ALL_PACKS, false), loaded.cleared);
    const challenge = CHALLENGE_BY_ID[restoredId ?? islandId ?? ""] ?? activeChallengeRef.current;
    serverVersionRef.current = Math.max(serverVersionRef.current, loaded.version);
    setUserName(displayName);
    setUserNameDraft(displayName);
    setProgress(loaded);
    setRevealed(released ?? EMPTY_REVEALED);
    if (!preserveEditor) {
      setActiveId(challenge.id);
      setSelectedPackSlug(challenge.packSlug);
      setCode(loaded.savedCode[challenge.id] ?? challenge.starterCode);
    }
  }, []);

  useEffect(() => {
    const { controller, generation } = beginRequest();
    const editorAtStart = editorGenerationRef.current;
    const lastName = safeLocalStorageGet(SESSION_NAME_KEY);
    if (lastName) setUserNameDraft(lastName);
    void (async () => {
      try {
        const sessionResponse = await fetch("/api/session", { cache: "no-store", signal: controller.signal });
        const session = await readApiPayload(sessionResponse, "Could not load your session. Retry or sign in again.") as { authenticated?: boolean; displayName?: string; provider?: "local" | "supabase" };
        if (!requestIsCurrent(generation)) return;
        if (session.provider) setAuthProvider(session.provider);
        if (session.provider === "local" && safeLocalStorageGet(SIGNED_OUT_KEY)) return;
        if (!session.authenticated || !session.displayName) return;
        const response = await fetch("/api/progress", { cache: "no-store", signal: controller.signal });
        if (handleAuthResponse(response) || !requestIsCurrent(generation)) return;
        const saved = await readApiPayload(response, "Could not load your save. Retry shortly.") as { progress?: unknown; revealed?: Revealed };
        if (requestIsCurrent(generation)) applySave(session.displayName, saved.progress, saved.revealed, editorGenerationRef.current !== editorAtStart);
      } catch (error) {
        if (!isAbortError(error) && requestIsCurrent(generation)) setSessionError(error instanceof Error ? error.message : "Could not reach the server. Sign in to retry.");
      } finally {
        endRequest(controller);
        if (requestIsCurrent(generation)) setSessionLoading(false);
      }
    })();
    return () => controller.abort();
  }, [applySave, beginRequest, endRequest, handleAuthResponse, requestIsCurrent]);

  // The address opens its screen once the save has loaded (see "Addresses" below). Signed in, it also waits for the
  // party state: a party-locked quest must land on the map with the notice.
  const partyKnown = !userName || party.state !== null;
  const returnedFromSignInRef = useRef(false);

  // /auth/callback and /auth/confirm report the outcome in the URL; show it once, then tidy the URL.
  useEffect(() => {
    const url = new URL(window.location.href);
    const reason = url.searchParams.get("auth_error") ?? (url.searchParams.get("error") === "access_denied" ? "access_denied" : null);
    if (!reason && !url.searchParams.has("signed_in")) return;
    if (reason) setSessionError(AUTH_ERROR_COPY[reason] ?? "Sign-in did not complete. Try again.");
    for (const key of ["auth_error", "signed_in", "error", "error_code", "error_description"]) url.searchParams.delete(key);
    // Back to the screen the player signed in from (Google always returns to /).
    let back: string | null = null;
    try { back = safeReturnPath(window.sessionStorage.getItem(RETURN_TO_KEY)); window.sessionStorage.removeItem(RETURN_TO_KEY); } catch { /* storage blocked */ }
    if (back && url.pathname === "/") returnedFromSignInRef.current = true;
    window.history.replaceState(null, "", back && url.pathname === "/" ? back : `${url.pathname}${url.search}${url.hash}`);
  }, []);

  // Drafts, attempts, resume position and preferences are the only client-owned fields.
  const { attempts, savedCode, savedCodeVersions, friendsEnabled, lastChallengeId, lastChallengeVersion, notes, notesVersions, notebookLayout } = progress;
  const flushSave = useCallback((closing = false) => {
    const body = unsavedRef.current;
    if (body === null || !userName) return;
    unsavedRef.current = null;
    const keepalive = closing && new Blob([body]).size <= KEEPALIVE_MAX_BYTES;
    const keepForRetry = () => { if (unsavedRef.current === null && userName) unsavedRef.current = body; };
    const { controller, generation } = beginRequest();
    fetch("/api/progress", { method: "PUT", headers: { "content-type": "application/json" }, body, keepalive, signal: controller.signal })
      .then(async (response) => {
        if (handleAuthResponse(response) || !requestIsCurrent(generation)) return;
        if (!response.ok) { keepForRetry(); setSaveStatus("retry"); return; }
        const saved = await readApiPayload(response, "Could not save your latest changes. They will retry automatically.") as { progress?: unknown; revealed?: Revealed };
        if (!requestIsCurrent(generation)) return;
        const normalized = normalizeProgress(saved.progress);
        const appliesServerState = shouldApplyServerSnapshot(serverVersionRef.current, normalized.version);
        if (appliesServerState) serverVersionRef.current = normalized.version;
        setProgress((current) => {
          const base = appliesServerState ? mergeServerSnapshot(current, normalized) as ProgressState : current;
          return {
            ...base,
            version: Math.max(base.version, normalized.version),
            savedCodeVersions: mergeRevisionRecord(base.savedCodeVersions, normalized.savedCodeVersions),
            notesVersions: mergeRevisionRecord(base.notesVersions, normalized.notesVersions),
            lastChallengeVersion: Math.max(base.lastChallengeVersion, normalized.lastChallengeVersion)
          };
        });
        if (appliesServerState && saved.revealed) setRevealed(saved.revealed);
        if (unsavedRef.current === null) setSaveStatus((status) => (status === "idle" ? status : "saved"));
      })
      .catch((error) => { if (!isAbortError(error) && requestIsCurrent(generation)) { keepForRetry(); setSaveStatus("retry"); } })
      .finally(() => endRequest(controller));
  }, [beginRequest, endRequest, handleAuthResponse, requestIsCurrent, userName]);
  useEffect(() => {
    if (!userName) return;
    unsavedRef.current = JSON.stringify({ progress: { attempts, savedCode, savedCodeVersions, friendsEnabled, lastChallengeId, lastChallengeVersion, notes, notesVersions, ...(notebookLayout ? { notebookLayout } : {}) } });
    const timer = window.setTimeout(() => flushSave(), SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [attempts, savedCode, savedCodeVersions, friendsEnabled, lastChallengeId, lastChallengeVersion, notes, notesVersions, notebookLayout, userName, flushSave]);
  useEffect(() => {
    const onPageHide = () => flushSave(true);
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [flushSave]);

  // The boss intro plays the first time this account opens an unlocked, uncleared boss on this browser.
  // A quest with a story intro plays it in the combat log instead (once per quest per browser, see storyOpen).
  const activeTeaching = tutorialWorkflow(activeChallenge.id);
  const activeVaultTeaching = spunVaultLesson(activeChallenge.id);
  const activeQuestionCard = useMemo(() => questionCardFor(activeChallenge), [activeChallenge]);
  const activeFestival = festivalStory(activeChallenge.id);
  const activeHashbury = hashburyScene(activeChallenge.id);
  const hashburyIntro = useMemo(() => activeHashbury ? activeHashbury.story.map((frame, i) => ({ picture: `hashbury:${activeHashbury.id}:${i}`, caption: frame.caption, ms: frame.ms })) : null, [activeHashbury]);
  // presentation "interactive": LeetCode's statement word for word replaces the story intro, the story/question card
  // and the boss intro card (grading, rewards and the boss finale stay).
  const activeLeetCode = isInteractive(activeChallenge) ? activeChallenge.leetcode : null;
  // Interactive problems with a playground (components/playground): compact under the statement in the combat log,
  // full size on the Notebook's right page. It replaces the Worked example for these quests.
  const ActivePlayground = activeLeetCode && hasPlayground(activeChallenge.id) ? PLAYGROUNDS[activeChallenge.id] : null;
  const storyIntro = activeLeetCode ? null : hashburyIntro ?? spunVaultIntro(activeChallenge.id) ?? festivalIntro(activeChallenge.id) ?? (hasStoryIntro(activeChallenge.story) ? activeChallenge.story.intro.beats : tutorialIntro(activeChallenge.id));
  const teachingClear = spunVaultPayoff(result) ?? tutorialClearCaption(result);
  // Practice is the server's verdict on the result (never trusted from the browser); before a result, the local lock.
  const resultPractice = practiceOf(result as (RunResult & PracticeFields) | null);
  // Cost wording for NEW help (text always comes from the server's `revealed`): the server's last practice answer for
  // this question while it is still locked here or the last result said practice; otherwise its last "recorded" answer.
  const helpContextPractice = isActiveLocked || resultPractice.practice;
  const activeHelpCost = helpCost(helpContextPractice ? helpPractice[activeChallenge.id] ?? (resultPractice.practice ? true : undefined) : helpPractice[activeChallenge.id] === false ? false : undefined, isActiveLocked);
  // What the server stored as seen free in practice (labels only): stays free after the unlock.
  const practiceSeen = { hints: progress.practiceRevealed?.hints?.[activeChallenge.id] ?? 0, solution: Boolean(progress.practiceRevealed?.solutions?.[activeChallenge.id]) };
  const practiceMissing = resultPractice.missing.length ? resultPractice.missing : activeMissing;
  const onwardStory = resultPractice.practice ? undefined : tutorialOnwardStory(result);
  // Hashbury payoff: only the real passing Submit of this quest (keys are read from progress after the clear).
  const hbPayoff = hashburyPayoff(activeHashbury, result as (RunResult & PracticeFields) | null, {
    isBoss: activeChallenge.isBoss, errand: HB_ERRAND_BY_CHALLENGE.get(activeChallenge.id)?.n ?? null, keys: hbKeys, finaleN: HASHBURY_FINALE_N,
    keysWithout: hashburyKeys(hbErrands, { ...progress.cleared, [activeChallenge.id]: false })
  });
  const hbNextTitle = hbPayoff && CHALLENGE_BY_ID[hbPayoff.nextId] && hashburyHandoff(hbPayoff.nextId, (id) => hbVisible(id) && isUnlocked(CHALLENGE_BY_ID[id], progress)).to === "quest" ? CHALLENGE_BY_ID[hbPayoff.nextId].title : null;
  useEffect(() => {
    if (surface !== "solve" || !activeChallenge.isBoss || isActiveLocked || progress.cleared[activeChallenge.id] || sessionLoading || storyIntro || activeLeetCode) return;
    const key = `quest-coder:boss-intro:${userName ?? "guest"}:${activeChallenge.id}`;
    if (safeLocalStorageGet(key)) return;
    safeLocalStorageSet(key, "seen");
    setBossIntro(true);
  }, [surface, activeChallenge.id, activeChallenge.isBoss, isActiveLocked, progress.cleared, sessionLoading, userName, storyIntro, activeLeetCode]);
  // Another quest or a result (Run/Submit) ends the story; the combat log goes back to its usual contents.
  // (Declared before the first-open effect so that, on the render that opens a new quest, the open wins.)
  useEffect(() => {
    setStoryOpen(false); setWorkedOpen(false);
    setFestivalCinema(null);
    departureNextRef.current = null;
    setWorkedSeen(Boolean(safeLocalStorageGet(workedExampleSeenKey(activeChallenge.id))));
  }, [activeChallenge.id]);
  useEffect(() => { if (result) { setStoryOpen(false); setWorkedOpen(false); } }, [result]);
  useEffect(() => {
    if (surface !== "solve" || !storyIntro || isActiveLocked || sessionLoading) return;
    const key = storySeenKey(activeChallenge.id);
    if (activeChallenge.id === FESTIVAL_FIRST_ID && !safeLocalStorageGet("quest-coder:festival-arrival")) {
      safeLocalStorageSet("quest-coder:festival-arrival", "seen");
      setFestivalCinema("arrival");
    }
    if (safeLocalStorageGet(key)) return;
    safeLocalStorageSet(key, "seen");
    setStoryOpen(true);
  }, [surface, activeChallenge.id, storyIntro, isActiveLocked, sessionLoading]);

  // A new result (or a new quest) always opens on the case list.
  // A new result opens on the case list, except Submit, which opens on its animation (playing by itself).
  useEffect(() => {
    if (!submitAnimates(result)) { setLogView("cases"); return; }
    setLogView("animation");
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    jumpToEndRef.current = Boolean(reduced);
    setPlaying(!reduced);
  }, [result]);
  useEffect(() => {
    if (!jumpToEndRef.current || frameCount === 0) return;
    jumpToEndRef.current = false;
    setCursor(frameCount - 1);
  }, [frameCount, result]);
  /** Show the clear's rewards now (Skip, leaving the animation, or after the hold). */
  const revealNow = useCallback(() => {
    const pending = pendingRevealRef.current;
    pendingRevealRef.current = null;
    setRevealPending(false);
    pending?.run();
  }, []);
  const animationEnded = frameCount > 0 && cursor >= frameCount - 1 && !playing;
  useEffect(() => {
    if (!revealPending) return;
    // Edited the code: no reason to keep the rewards waiting. (Leaving for the case list reveals in its click.)
    if (!resultMatchesCode) { revealNow(); return; }
    if (!animationEnded) return;
    const id = window.setTimeout(revealNow, pendingRevealRef.current?.holdMs ?? 0);
    return () => window.clearTimeout(id);
  }, [revealPending, animationEnded, resultMatchesCode, revealNow]);
  // Another quest: a waiting celebration belongs to the old one.
  useEffect(() => { pendingRevealRef.current = null; setRevealPending(false); }, [activeChallenge.id]);
  const skipAnimation = () => { setPlaying(false); setCursor(Math.max(frameCount - 1, 0)); revealNow(); };
  // Editing pauses the replay; it can't play again until the code is run (or undone back exactly).
  useEffect(() => { if (!resultMatchesCode) setPlaying(false); }, [resultMatchesCode]);
  useEffect(() => {
    const stored = Number(safeLocalStorageGet(LOG_WIDTH_KEY));
    if (Number.isFinite(stored) && stored >= LOG_WIDTH_MIN) setLogWidth(stored);
  }, []);
  const changeLogWidth = useCallback((width: number) => { setLogWidth(width); safeLocalStorageSet(LOG_WIDTH_KEY, String(width)); }, []);

  useEffect(() => {
    setCode(progress.savedCode[activeChallenge.id] ?? activeChallenge.starterCode);
    setResult(null);
    setSourceBlock(null);
    setCursor(0);
    setPlaying(false);
  }, [activeChallenge.id]);

  // Leaving a party fight or a teammate's editor: back to your own draft (the shared code never overwrites it).
  // The owner of an Assist room keeps the shared code: it's their quest.
  const wasInFight = useRef(false);
  useEffect(() => {
    if (wasInFight.current && !sharedGuest) setCode(progress.savedCode[activeChallenge.id] ?? activeChallenge.starterCode);
    wasInFight.current = sharedGuest;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedGuest]);
  // A helper's room closed under them (cleared, stopped sharing, party changed): say so once.
  const lastAssist = useRef<{ quest: string; owner: string } | null>(null);
  useEffect(() => {
    if (assistHelper && assistRoom) { lastAssist.current = { quest: assistRoom.quest, owner: assistRoom.ownerName }; setAssistNote(null); return; }
    const before = lastAssist.current;
    lastAssist.current = null;
    if (before && before.quest === activeChallenge.id && surface === "solve") setAssistNote(`${before.owner}'s shared editor closed. You're back on your own copy of this quest.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assistHelper, assistRoom?.quest]);
  useEffect(() => { setAssistNote(null); }, [activeChallenge.id]);

  useEffect(() => {
    if (!userName || sharedGuest) return;
    setProgress((current) => current.savedCode[activeChallenge.id] === code ? current : ({ ...current, savedCode: { ...current.savedCode, [activeChallenge.id]: code } }));
  }, [activeChallenge.id, code, userName, sharedGuest]);

  const adoptServerOwned = useCallback((incoming: ServerOwned, released?: Revealed) => {
    if (!shouldApplyServerSnapshot(serverVersionRef.current, incoming.version)) return false;
    serverVersionRef.current = incoming.version;
    setProgress((current) => mergeServerSnapshot(current, incoming) as ProgressState);
    if (released) setRevealed(released);
    return true;
  }, []);

  /** After a party boss win: the server changed our rewards and clears. */
  // Party boss won: the same three finale cards as a solo clear (your region spoils + who in the party got what).
  const xpRef = useRef(progress.rewards.xp);
  useEffect(() => { xpRef.current = progress.rewards.xp; }, [progress.rewards.xp]);
  // Party boss Submit (decision B): every fighter's browser fetches the graded run once per result and plays it
  // like a solo Submit (autoplay, Skip only on this screen); a win shows the finale after the end + the boss hold.
  // Once per result per browser: a reload after watching goes straight on (the finale keeps its own once-key).
  const partyResultAt = bossView?.result?.at ?? null;
  const partyResultSeen = useRef<string | null>(null);
  useEffect(() => {
    const view = bossView;
    if (!inPartyFight || !view?.result || !partyResultAt || partyResultSeen.current === partyResultAt) return;
    const won = view.status === "won" && view.result.passed;
    if (view.status === "grading" || (!won && view.result.passed)) return;
    partyResultSeen.current = partyResultAt;
    const key = `quest-coder:party-replay:${view.bossId}:${partyResultAt}`;
    let watched = false;
    try { watched = Boolean(window.localStorage.getItem(key)); window.localStorage.setItem(key, "1"); } catch { /* private mode: play it */ }
    const finish = (graded?: RunResult) => { if (won) void onPartyWon(view, graded); };
    // Fetch the stored grade even when replay was watched or has no animatable events.
    void (async () => {
      let run: (RunResult & { source?: string }) | null = null;
      try {
        const response = await fetch("/api/party/boss", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "run" }) });
        const body = response.ok ? await response.json() as { at?: string | null; run?: (RunResult & { source?: string }) | null } : null;
        if (body?.at === partyResultAt) run = body.run ?? null;
      } catch { run = null; }
      const { graded, source, animate } = partyResultPresentation(run, watched, Boolean(view.result?.replay));
      if (!animate || !graded) { finish(graded ?? undefined); return; }
      setResult(graded);
      setRanSource(source ?? "");
      setCursor(0);
      if (won) { pendingRevealRef.current = { run: () => finish(graded as RunResult), holdMs: BOSS_SUSPENSE_MS }; setRevealPending(true); }
      else { pendingRevealRef.current = null; setRevealPending(false); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inPartyFight, partyResultAt, bossView?.status]);

  const onPartyWon = useCallback(async (view: import("../lib/party-boss").BossView, graded?: RunResult) => {
    // Once per win on this browser (a reload of the won fight doesn't replay it).
    const key = `quest-coder:party-finale:${view.bossId}:${view.result?.at ?? ""}`;
    try { if (window.localStorage.getItem(key)) return; window.localStorage.setItem(key, "1"); } catch { /* private mode: show it */ }
    const before = xpRef.current;
    let after: ServerOwned | null = null;
    try {
      const response = await fetch("/api/progress", { cache: "no-store" });
      const saved = response.ok ? await response.json() as { progress?: ServerOwned; revealed?: Revealed } : null;
      if (saved?.progress) { adoptServerOwned(saved.progress, saved.revealed); after = saved.progress; }
    } catch { /* the cards still show the party lines */ }
    const pack = ALL_PACKS.find((item) => item.slug === view.region);
    if (!pack) return;
    const packIds = new Set([...pack.quests.map((quest) => quest.id), pack.boss.id]);
    const grants = (after?.rewards.grants ?? []).filter((item) => packIds.has(item.challengeId));
    const sum = (pick: (item: RewardGrant) => number | undefined) => grants.reduce((total, item) => total + (pick(item) ?? 0), 0);
    const lines = view.result?.rewards ?? [];
    const me = view.fighters.find((f) => f.you);
    const leader = view.fighters.find((f) => f.leader);
    const mine = lines.find((line) => line.name === me?.name)?.text ?? "";
    const amountsOf = (text: string) => text.match(/\+\d+ XP(?: · \+\d+ gold)?(?: · \+\d+ Shards?)?/)?.[0] ?? "";
    const next = PACKS[PACKS.findIndex((item) => item.slug === pack.slug) + 1];
    setBossIntro(false);
    setToastGrant(null);
    setLevelUp(null);
    setFinale({
      challengeId: pack.boss.id,
      storyCaption: graded?.questId === pack.boss.id ? spunVaultPayoff(graded) : undefined,
      bossTitle: pack.boss.title.replace(/^Boss:\s*/, ""),
      regionTitle: pack.title,
      questsCleared: packIds.size,
      questsTotal: packIds.size,
      xp: sum((item) => item.xp),
      gold: sum((item) => item.gold),
      shards: sum((item) => item.shards),
      skillName: pack.rewards?.skill?.name,
      skillXp: sum((item) => item.skillXp),
      levelUp: after ? levelUpBetween(before, after.rewards.xp) : null,
      nextRegion: me?.leader && next ? { slug: next.slug, title: next.title, blurb: next.metadata.shortDescription, art: regionArt(next.slug).prop } : undefined,
      leaderWorld: me?.leader ? undefined : leader?.name ?? "the leader",
      fireworks: regionArt(pack.slug).fireworks,
      alreadyEarned: !amountsOf(mine),
      party: view.fighters.filter((f) => lines.some((line) => line.name === f.name)).map((f) => {
        const text = lines.find((line) => line.name === f.name)?.text ?? "";
        const earned = amountsOf(text);
        return { name: f.name, color: f.color, you: f.you, leader: f.leader, amounts: earned, label: !earned ? "Already earned" : f.leader ? "Cleared in their world" : "Rewards paid" };
      })
    });
  }, [adoptServerOwned]);


  const submit = useCallback(async (mode: "run" | "submit" = "run") => {
    if (runInFlightRef.current || !userName || sessionLoading) return;
    // Locked on the map = practice: still graded for real; the server returns `practice` and records nothing.
    const practiceNow = isActiveLocked;
    runInFlightRef.current = true;
    setStoryOpen(false);
    setWorkedOpen(false);
    setIsRunning(true);
    setRunError(null);
    setResult(null);
    setSourceBlock(null);
    setRecentReward(null);
    setPassMoment(false);
    setCompletionAssistance(null);
    setPlaying(false);
    const context = {
      challengeId: activeChallenge.id,
      packSlug: activeChallenge.packSlug,
      mode,
      solutionAssisted: Boolean(progress.solutionOpened[activeChallenge.id]),
      hintCount: progress.hintsOpened[activeChallenge.id] ?? 0
    };
    // The player may switch quests while this runs; only show the outcome on the quest it belongs to.
    const stillOnThisQuest = () => activeChallengeRef.current.id === context.challengeId;
    const { controller, generation } = beginRequest();
    try {
      // Run basic: grade the public cases in this browser (no rewards, no streak). If Python can't
      // load here, fall through to the server runner so Run never breaks.
      const local = mode === "run" ? browserRunInputs(activeChallenge, activePack.runtime) : null;
      if (local) {
        const outcome = await browserRunner().run(code, local.challenge, local.runtime);
        if (!requestIsCurrent(generation)) return;
        if (outcome.kind === "timed_out") {
          throw new Error("The training dummy stopped your code: it didn't finish in time. Look for a loop that never ends or one very large calculation.");
        }
        if (outcome.kind === "source_blocked") {
          // Nothing ran: show where, and record no attempt.
          if (stillOnThisQuest()) setSourceBlock({ block: outcome.block, source: code });
          return;
        }
        if (outcome.kind === "result") {
          if (stillOnThisQuest()) {
            setResult(outcome.result);
            setRanSource(code);
            setCursor(0);
          }
          if (!practiceNow) recordAttempt(attemptFromResult(outcome.result, context));
          return;
        }
      }
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: code, challengeId: context.challengeId, packSlug: context.packSlug, mode, localDate: localDayKey(new Date()) }),
        signal: controller.signal
      });
      if (handleAuthResponse(response) || !requestIsCurrent(generation)) return;
      const payload = await readApiPayload(response, "The runner returned an unreadable response. Retry in a moment.");
      if (!response.ok) throw new Error(payload.error ?? "Runner request failed");
      if (!requestIsCurrent(generation)) return;
      // Blocked by the quest's source rule: nothing ran on the runner either. No attempt, no clear, no reward.
      const blocked = (() => { try { return parseSourceBlocked(payload); } catch { return null; } })();
      if (blocked) {
        if (stillOnThisQuest()) setSourceBlock({ block: blocked.block, source: code });
        return;
      }
      const runResult = payload as RunResponse;
      adoptServerOwned(runResult.progress);
      if (stillOnThisQuest() && requestIsCurrent(generation)) {
        setResult(runResult);
        setRanSource(code);
        setCursor(0);
        // The clear's moment: pop-ups, level up, boss finale. After a Submit animation it waits for the end + a hold.
        const celebrate = () => {
        // Practice: the verdict shows, but no clear moment, rewards, toasts, finale or payoff.
        if (runResult.practice) return;
        if (runResult.passed && mode === "submit") {
          setPassMoment(true);
          setCompletionAssistance(runResult.progress.solutionOpened[context.challengeId]
            ? "solution"
            : (runResult.progress.hintsOpened[context.challengeId] ?? 0) > 0 && (activePack.rewards?.xp?.hintAssistedMultiplier ?? 1) < 1 ? "hint" : null);
          window.setTimeout(() => { if (requestIsCurrent(generation)) setPassMoment(false); }, 1800);
        }
        setRecentReward(runResult.reward);
        const grant = runResult.reward;
        if (grant && mode === "submit" && runResult.passed) {
          const rewardsAfter = runResult.progress.rewards;
          const gained = levelUpBetween(rewardsAfter.xp - grant.xp, rewardsAfter.xp);
          // A problem set has no boss: its clears always take the pop-ups below.
          const regionPack = activePack.boss ? activePack as Pack : null;
          if (regionPack && context.challengeId === regionPack.boss.id) {
            // First boss clear: the finale cards announce everything, so no pop-ups or banner.
            const packIds = new Set([...regionPack.quests.map((quest) => quest.id), regionPack.boss.id]);
            const regionGrants = rewardsAfter.grants.filter((item) => packIds.has(item.challengeId));
            const sum = (pick: (item: RewardGrant) => number | undefined) => regionGrants.reduce((total, item) => total + (pick(item) ?? 0), 0);
            setBossIntro(false);
            // Clear anything still fading from the previous quest so the cards stand alone.
            setToastGrant(null);
            setLevelUp(null);
            setFinale({
              challengeId: regionPack.boss.id,
              storyCaption: spunVaultPayoff(runResult) ?? tutorialClearCaption(runResult),
              bossTitle: regionPack.boss.title.replace(/^Boss:\s*/, ""),
              regionTitle: regionPack.title,
              questsCleared: [...packIds].filter((id) => runResult.progress.cleared[id]).length,
              questsTotal: packIds.size,
              xp: sum((item) => item.xp),
              gold: sum((item) => item.gold),
              shards: sum((item) => item.shards),
              skillName: regionPack.rewards?.skill?.name,
              skillXp: sum((item) => item.skillXp),
              nextRegion: (() => {
                // Tutorial Island: the next questline on the island; after the island's last one, the Forest.
                if (regionPack.island) {
                  const line = islandModel.filter((entry) => !entry.side);
                  const at = line.findIndex((entry) => entry.pack.slug === regionPack.slug);
                  const nextLine = at >= 0 ? line[at + 1]?.pack : undefined;
                  const target = regionPack.island.kind === "side" ? undefined : nextLine ?? PACKS[0];
                  return target ? { slug: target.slug, title: target.title, blurb: target.metadata.shortDescription, art: target.island ? "banner" as const : regionArt(target.slug).prop } : undefined;
                }
                if (hashburyN(regionPack) !== null) return undefined;
                // Once Hashbury's finale is released, a side quest (the Forest) opens no region: the Vault waits on Old Ned.
                if (HASHBURY_FINALE_BOSS && isSideQuest(regionPack.slug)) return undefined;
                const next = PACKS[PACKS.findIndex((pack) => pack.slug === regionPack.slug) + 1];
                return next ? { slug: next.slug, title: next.title, blurb: next.metadata.shortDescription, art: regionArt(next.slug).prop } : undefined;
              })(),
              levelUp: gained,
              fireworks: regionArt(regionPack.slug).fireworks,
              ...(HASHBURY_FINALE_BOSS && isSideQuest(regionPack.slug) && CHALLENGE_BY_ID[HASHBURY_FINALE_BOSS] ? { sideQuest: { opensAfter: `the Spun Vault opens after ${CHALLENGE_BY_ID[HASHBURY_FINALE_BOSS].title.replace(/^(Quest \d+|Boss):\s*/, "")}.` } } : {}),
              ...(hashburyN(regionPack) !== null ? { hashbury: (() => {
                const keysAfter = hashburyKeys(hbErrands, runResult.progress.cleared);
                const keysBefore = hashburyKeys(hbErrands, { ...runResult.progress.cleared, [regionPack.boss.id]: false });
                const next = hashburyScene(regionPack.boss.id)?.handoff.nextId;
                // Same rule as the handoff button: name the next quest only when this player can actually open it.
                const open = next && CHALLENGE_BY_ID[next] && hbVisible(next) && isUnlocked(CHALLENGE_BY_ID[next], { ...progress, cleared: runResult.progress.cleared }) ? CHALLENGE_BY_ID[next].title.replace(/^(Quest \d+|Boss):\s*/, "") : null;
                // The Town Key is named on the clear that earns it (errand 8), like the payoff, not on every later boss.
                return { plate: Math.max(1, keysAfter.plates), townKey: keysAfter.townKey && !keysBefore.townKey, next: open };
              })() } : {})
            });
          } else {
            setToastGrant(grant);
            const toastCount = 1 + (grant.skillXp ? 1 : 0) + (grant.gold ? 1 : 0) + (grant.shards ? 1 : 0);
            if (gained) setLevelUp({ info: gained, delayMs: toastCount * TOAST_STAGGER_MS + 300, stackCount: toastCount });
          }
        }
        };
        if (mode === "submit" && runResult.passed && (runResult as { party?: unknown }).party) void party.refresh();
        if (runResult.passed && submitAnimates(runResult)) {
          pendingRevealRef.current = { run: () => { if (requestIsCurrent(generation)) celebrate(); }, holdMs: suspenseMs(activeChallenge.isBoss) };
          setRevealPending(true);
        } else {
          pendingRevealRef.current = null;
          setRevealPending(false);
          celebrate();
        }
      }
      // Practice runs leave no attempt (attempts feed tries, streak and activity): addendum 1.
      if (!practiceNow && !runResult.practice) recordAttempt(attemptFromResult(runResult, context));
    } catch (error) {
      if (isAbortError(error) || !requestIsCurrent(generation)) return;
      const message = error instanceof Error ? error.message : "Unknown run error";
      if (stillOnThisQuest()) {
        setRunError(message);
        setResult(null);
      }
      // A failed bridge call is still an attempt the player made; keep it in the history so the
      // Log tab never silently stays empty after Run basic / Submit all.
      if (!practiceNow) recordAttempt(attemptFromFailure(message, context));
    } finally {
      endRequest(controller);
      if (requestIsCurrent(generation)) {
        runInFlightRef.current = false;
        setIsRunning(false);
      }
    }
  }, [activeChallenge, activePack, adoptServerOwned, beginRequest, code, endRequest, handleAuthResponse, hbErrands, hbVisible, isActiveLocked, islandModel, progress.hintsOpened, progress.solutionOpened, requestIsCurrent, sessionLoading, userName]);

  // Each frame has its own duration (slow first beats, faster later), so play with a timeout per frame.
  useEffect(() => {
    if (!playing || frameCount === 0) return;
    if (cursor >= frameCount - 1) { setPlaying(false); return; }
    const id = window.setTimeout(() => setCursor((current) => Math.min(current + 1, frameCount - 1)), (sceneFrames?.[cursor]?.ms ?? 450) / speed);
    return () => window.clearTimeout(id);
  }, [cursor, frameCount, playing, speed, sceneFrames]);

  async function signIn() {
    const identifier = userNameDraft.trim();
    if (!identifier) {
      setSessionError(authProvider === "supabase" ? "Enter your email to sign in." : "Enter a display name to sign in.");
      return;
    }
    if (sessionLoading) return;
    setSessionError(null);
    const { controller, generation } = beginRequest();
    try {
      const body = authProvider === "supabase" ? { email: identifier } : { displayName: identifier };
      const response = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: controller.signal });
      const session = await readApiPayload(response, "The sign-in service returned an unreadable response. Retry shortly.") as { displayName?: string; progress?: unknown; revealed?: Revealed; error?: string; pending?: boolean; message?: string };
      if (!response.ok) throw new Error(session.error ?? "Sign-in failed.");
      if (!requestIsCurrent(generation)) return;
      if (session.pending) {
        setSessionError(session.message ?? "Check your email for a sign-in link.");
        return;
      }
      abortRequests();
      safeLocalStorageSet(SESSION_NAME_KEY, identifier);
      safeLocalStorageRemove(SIGNED_OUT_KEY);
      applySave(session.displayName ?? identifier, session.progress, session.revealed);
    } catch (error) {
      if (!isAbortError(error) && requestIsCurrent(generation)) setSessionError(error instanceof Error ? error.message : "Could not reach the server. Try again.");
    } finally {
      endRequest(controller);
    }
  }

  /** Profile › Settings, from the crew menu. */
  function openSettings() {
    setSurface("profile");
    window.setTimeout(() => document.querySelector<HTMLElement>('[data-testid="profile-settings"]')?.scrollIntoView({ block: "start" }), 60);
  }

  /** Hides the profile on this browser. The save stays on the server and resumes at the next sign-in. */
  async function signOut() {
    clearSignedInState();
    if (authProvider === "local") safeLocalStorageSet(SIGNED_OUT_KEY, "1");
    else safeLocalStorageRemove(SIGNED_OUT_KEY);
    await fetch("/api/session", { method: "DELETE" }).catch(() => undefined);
  }

  function recordAttempt(attempt: Attempt) {
    setProgress((current) => ({ ...current, attempts: appendAttempt(current.attempts, attempt) }));
  }

  /** Asks the server to change server-owned state, then adopts only a monotonic response. */
  async function progressAction(action: "open_hint" | "open_solution" | "unlock_shop_preview", challengeId?: string) {
    if (!userName || sessionLoading) return;
    const { controller, generation } = beginRequest();
    try {
      // One hint per call: the server picks the next one (max(recorded, practice) + 1) from its stored counts.
      const response = await fetch("/api/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, challengeId }), signal: controller.signal });
      if (handleAuthResponse(response) || !requestIsCurrent(generation)) return;
      const payload = await readApiPayload(response, "The server returned an unreadable response. Retry that action.") as { progress?: unknown; revealed?: Revealed; error?: string; practice?: boolean };
      if (!response.ok) throw new Error(payload.error ?? "Could not save that action.");
      if (!requestIsCurrent(generation)) return;
      if (challengeId && action !== "unlock_shop_preview") setHelpPractice((current) => ({ ...current, [challengeId]: payload.practice === true }));
      const normalized = normalizeProgress(payload.progress);
      adoptServerOwned(normalized, payload.revealed ?? EMPTY_REVEALED);
    } catch (error) {
      if (!isAbortError(error) && requestIsCurrent(generation)) setRunError(error instanceof Error ? error.message : "Could not save that action.");
    } finally {
      endRequest(controller);
    }
  }

  // First login (new players only): Tutorial Island or jump right in. Asked once per account; the server keeps the answer.
  const [startBusy, setStartBusy] = useState(false);
  const [startAnswered, setStartAnswered] = useState(false);
  const islandOpenLine = islandModel.find((entry) => !entry.side && entry.state === "open") ?? null;
  const askStart = Boolean(userName) && !sessionLoading && !startAnswered && surface === "hub" && !finale
    && shouldAskStart(progress, Boolean(islandOpenLine)) && safeLocalStorageGet(`${START_CHOICE_KEY}:${userName}`) === null;
  async function chooseStart(choice: StartChoice) {
    if (!userName || startBusy) return;
    setStartBusy(true);
    const { controller, generation } = beginRequest();
    try {
      const response = await fetch("/api/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "choose_start", choice }), signal: controller.signal });
      if (handleAuthResponse(response) || !requestIsCurrent(generation)) return;
      const payload = await readApiPayload(response, "Could not save your choice.") as { progress?: unknown };
      if (!response.ok) throw new Error("choice not saved");
      adoptServerOwned(normalizeProgress(payload.progress));
    } catch (error) {
      // The server couldn't keep it (e.g. its database is behind): remember it on this browser instead of asking again.
      if (!isAbortError(error)) safeLocalStorageSet(`${START_CHOICE_KEY}:${userName}`, choice);
    } finally {
      endRequest(controller);
      setStartBusy(false);
      setStartAnswered(true);
    }
    if (choice === "island" && islandOpenLine) openCampaign(islandOpenLine.pack.slug);
  }

  function applyEditorEdit(edit: EditorEdit) {
    editorGenerationRef.current += 1;
    setCode(edit.value);
    window.requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    });
  }

  function openCampaign(packSlug: string) {
    const pack = PACK_BY_SLUG[packSlug] ?? DEFAULT_PACK;
    setSelectedPackSlug(pack.slug);
    setActiveId(pack.quests[0]?.id ?? pack.boss.id);
    setSurface("campaigns");
  }


  // ---- Addresses: the URL mirrors the screen, so Refresh and Back keep the player where they were (lib/route.ts).
  const routeNow: Route = surface === "solve" ? { view: "solve", quest: activeChallenge.id }
    : surface === "campaigns" ? { view: "campaigns", region: selectedPackSlug }
    : surface === "questions" ? { view: "questions", filters: questFilters }
    : surface === "profile" ? { view: "profile" } : { view: "hub" };
  const pathNow = formatRoute(routeNow);
  const pathNowRef = useRef(pathNow);
  pathNowRef.current = pathNow;
  const routeReadyRef = useRef(false);
  const applyingUrlRef = useRef(false);
  const [urlRevision, setUrlRevision] = useState(0);
  const restoreScrollRef = useRef(false);
  const scrollMemoryRef = useRef(new Map<string, number>());

  /** Shows the screen the address names. Refresh/Back resume the quest's attempt; a link starts fresh. */
  function applyUrl(resume: boolean, fromHistory: boolean) {
    const route = parseRoute(window.location.pathname, window.location.search);
    applyingUrlRef.current = true;
    restoreScrollRef.current = fromHistory;
    if (route.view === "solve") {
      if (!CHALLENGE_BY_ID[route.quest]) {
        setSessionError("That quest could not be found. Choose a quest from Home.");
        setSurface("hub");
      }
      else if (!fromHistory || surface !== "solve" || activeId !== route.quest) selectChallenge(route.quest, resume && !route.legacyLink);
    } else if (route.view === "campaigns") {
      if (route.region && PACK_BY_SLUG[route.region]) setSelectedPackSlug(route.region);
      setSurface("campaigns");
    } else if (route.view === "questions") {
      setQuestFilters(route.filters);
      setSurface("questions");
    } else setSurface(route.view);
    // Force a commit even for Back to another entry of the same screen. URL reconciliation happens after that
    // commit, not after a guessed timeout (a busy browser may defer React work beyond any timer).
    setUrlRevision(n => n + 1);
  }
  const applyUrlRef = useRef(applyUrl);
  applyUrlRef.current = applyUrl;

  // Before the save loads, draw the screen the address names (no flash of Home on Refresh); the quest opens properly below.
  useLayoutEffect(() => {
    const route = parseRoute(window.location.pathname, window.location.search);
    if (route.view === "solve") {
      const challenge = CHALLENGE_BY_ID[route.quest];
      if (!challenge) return;
      setActiveId(challenge.id);
      setSelectedPackSlug(challenge.packSlug);
      setCode(challenge.starterCode);
      setSurface("solve");
    } else if (route.view === "campaigns") {
      if (route.region && PACK_BY_SLUG[route.region]) setSelectedPackSlug(route.region);
      setSurface("campaigns");
    } else if (route.view === "questions") {
      setQuestFilters(route.filters);
      setSurface("questions");
    } else if (route.view === "profile") setSurface("profile");
  }, []);

  // Once the save (and party) are known, open what the address names.
  useEffect(() => {
    if (routeReadyRef.current || sessionLoading || !partyKnown) return;
    routeReadyRef.current = true;
    // The player may have opened Continue or typed while the initial save was loading. That live action wins
    // over the initial URL, just as applySave(preserveEditor) protects it from the delayed server response.
    if (editorGenerationRef.current > 0) {
      applyingUrlRef.current = true;
      setUrlRevision(n => n + 1);
      return;
    }
    const navigation = (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    applyUrlRef.current(resumesOnLoad(navigation) || returnedFromSignInRef.current, false);
  }, [sessionLoading, partyKnown]);

  useLayoutEffect(() => {
    if (!applyingUrlRef.current) return;
    const want = pathNowRef.current;
    if (window.location.pathname + window.location.search !== want) window.history.replaceState(null, "", want);
    applyingUrlRef.current = false;
    // The existing surface effect resets scroll first. Restore on the next paint, using an explicit zero too.
    if (restoreScrollRef.current) {
      const y = scrollMemoryRef.current.get(want) ?? 0;
      window.requestAnimationFrame(() => window.scrollTo(0, y));
    }
  }, [urlRevision]);

  // Every screen change writes the address: a new screen or quest is a Back step, filters/region picks replace.
  useEffect(() => {
    if (!routeReadyRef.current || applyingUrlRef.current) return;
    const here = window.location.pathname + window.location.search;
    if (here === pathNow) return;
    if (isNewEntry(here, pathNow)) window.history.pushState(null, "", pathNow);
    else window.history.replaceState(null, "", pathNow);
  }, [pathNow]);

  useEffect(() => {
    const priorRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    const onPop = () => applyUrlRef.current(true, true);
    let frame = 0;
    const onScroll = () => {
      if (frame || applyingUrlRef.current) return;
      const path = pathNowRef.current, y = window.scrollY;
      frame = window.requestAnimationFrame(() => { frame = 0; scrollMemoryRef.current.set(path, y); });
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.history.scrollRestoration = priorRestoration; window.removeEventListener("popstate", onPop); window.removeEventListener("scroll", onScroll); window.cancelAnimationFrame(frame); };
  }, []);
  selectChallengeRefForBoss.current = (id: string) => selectChallenge(id);
  /**
   * Opens a quest. Every open starts a fresh attempt from the starter code (map, Campaigns, Quests, Replay, Next quest,
   * links, party picks); only `resume` (Continue, or going back to your own unfinished party quest) brings back the
   * code you left. Past attempts stay in the Log. The draft is overwritten so a later Continue resumes THIS attempt.
   */
  function selectChallenge(id: string, resume = false) {
    const challenge = CHALLENGE_BY_ID[id];
    if (!challenge) return;
    // Party lock: a locked quest doesn't open; the questline card on the map says why (Eric's rule: once co-op
    // starts you're in it until you leave). Solo players never get here with a run.
    const lock = userName ? lockOf(id) : { allowed: true };
    if (!lock.allowed) {
      party.notify(lock.reason ?? "Party questline in progress", "warn");
      setSurface("hub");
      return;
    }
    party.clearMessage();
    setFinale(null);
    setBossIntro(false);
    editorGenerationRef.current += 1;
    setSelectedPackSlug(challenge.packSlug);
    setActiveId(id);
    const opening = openingCode(challenge.starterCode, progress.savedCode[id], resume);
    setCode(opening);
    setProgress((current) => {
      const draftSame = current.savedCode[id] === opening;
      const lastSame = !userName || current.lastChallengeId === id;
      if (draftSame && lastSame) return current;
      return { ...current, ...(draftSame ? {} : { savedCode: { ...current.savedCode, [id]: opening } }), ...(lastSame ? {} : { lastChallengeId: id }) };
    });
    setSurface("solve");
    setQuestNotebookOpen(false);
    setSolutionConfirmOpen(false);
    setResetConfirmOpen(false);
    setRecentReward(null);
    setPassMoment(false);
    setCompletionAssistance(null);
    setRunError(null);
  }

  /** Map → errand: the first uncleared step of an open errand (hashburyStartTarget); a cleared errand replays from step 1. */
  function startHashbury(n: number) {
    const target = hashburyStartTarget(n, hbErrands, progress.cleared);
    if (target) { selectChallenge(target.challengeId, true); return; }
    const errand = hbErrands.find((item) => item.n === n);
    if (errand && hbStates[n]?.state === "cleared") selectChallenge(errand.steps[0].challengeId);
  }
  /** Hashbury handoff: Continue opens `nextId` when it is released and open for this player, else back to the hub. */
  function hashburyContinue(nextId: string) {
    const go = hashburyHandoff(nextId, (id) => Boolean(CHALLENGE_BY_ID[id]) && hbVisible(id) && isUnlocked(CHALLENGE_BY_ID[id], progress));
    if (go.to === "quest") { selectChallenge(go.id); return; }
    setResult(null);
    setSurface("hub");
  }

  function moveToNextQuest() {
    if (!nextChallenge) {
      // A problem set isn't a campaign: its last quest goes back to the Quests list.
      setSurface(activePack.boss ? "campaigns" : "questions");
      setResult(null);
      return;
    }
    selectChallenge(nextChallenge.id);
  }

  function handleEditorKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      void submit("run");
      return;
    }
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    // Read the live textarea value rather than React state so a keystroke that lands before the
    // previous onChange re-render still sees the latest text (for example the ':' just typed).
    const { value, selectionStart, selectionEnd } = event.currentTarget;
    if (event.key === "Tab") {
      event.preventDefault();
      applyEditorEdit(event.shiftKey ? shiftTabEdit(value, selectionStart, selectionEnd) : tabEdit(value, selectionStart, selectionEnd));
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      applyEditorEdit(enterEdit(value, selectionStart, selectionEnd));
      return;
    }
    if (event.key === "Backspace") {
      const edit = backspaceEdit(value, selectionStart, selectionEnd);
      if (edit) {
        event.preventDefault();
        applyEditorEdit(edit);
      }
      return;
    }
    if (event.key === ":") {
      const edit = colonEdit(value, selectionStart, selectionEnd);
      if (edit) {
        event.preventDefault();
        applyEditorEdit(edit);
      }
    }
  }

  const closeNotebook = useCallback(() => setQuestNotebookOpen(false), []);
  const [qShortcut, setQShortcut] = useState(true);
  useEffect(() => {
    try { if (window.localStorage.getItem(Q_SHORTCUT_KEY) === "off") setQShortcut(false); } catch { /* storage blocked: keep default */ }
  }, []);
  const changeQShortcut = useCallback((on: boolean) => {
    setQShortcut(on);
    try { window.localStorage.setItem(Q_SHORTCUT_KEY, on ? "on" : "off"); } catch { /* storage blocked: applies this visit only */ }
  }, []);
  // Q opens and closes the Quest Notebook on the solve screen, except while typing (code, notes, name)
  // or while a boss-cleared card is up.
  useEffect(() => {
    if (surface !== "solve" || finale || !qShortcut) return;
    const onKey = (event: KeyboardEvent) => {
      if (!isNotebookShortcut(event, event.target as HTMLElement | null)) return;
      event.preventDefault();
      setQuestNotebookOpen((open) => !open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [surface, finale, qShortcut]);
  function updateNote(challengeId: string, value: string) {
    if (userName) {
      setSaveStatus("saving");
      setProgress((current) => ({ ...current, notes: { ...current.notes, [challengeId]: value } }));
      return;
    }
    setGuestNotes((current) => {
      const next = { ...current, [challengeId]: value };
      safeLocalStorageSet(GUEST_NOTES_KEY, JSON.stringify(next));
      return next;
    });
  }
  const commitNotebookLayout = useCallback((layout: NotebookLayout) => {
    if (userName) {
      setProgress((current) => (JSON.stringify(current.notebookLayout) === JSON.stringify(layout) ? current : { ...current, notebookLayout: layout }));
      return;
    }
    setGuestLayout(layout);
    safeLocalStorageSet(GUEST_LAYOUT_KEY, JSON.stringify(layout));
  }, [userName]);
  // Each surface is its own screen: start it at the top instead of keeping the previous screen's scroll.
  useEffect(() => { window.scrollTo(0, 0); }, [surface]);
  useEffect(() => {
    if (!questNotebookOpen) return;
    notebookReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : notebookToggleRef.current;
    window.requestAnimationFrame(() => tabRefs.current[SOLVE_TABS.indexOf(solveTab)]?.focus());
    return () => {
      const target = notebookReturnFocusRef.current;
      window.requestAnimationFrame(() => target?.focus());
    };
  }, [questNotebookOpen]);

  function handleNotebookKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeNotebook();
      return;
    }
    const tabIndex = tabRefs.current.indexOf(event.target as HTMLButtonElement);
    if (tabIndex >= 0 && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const next = (tabIndex + direction + SOLVE_TABS.length) % SOLVE_TABS.length;
      setSolveTab(SOLVE_TABS[next]);
      tabRefs.current[next]?.focus();
      return;
    }
    // Only the full-screen phone notebook keeps Tab inside; on desktop the page stays reachable.
    if (event.key !== "Tab" || !notebookRef.current || !notebookDocked) return;
    const focusable = [...notebookRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  return (
    <main className="mq-world mq-world-grid pixel-console min-h-screen text-[var(--mq-text)]">
      <section className={surface === "solve" ? "relative z-10 flex w-full flex-col gap-3 px-2 pb-3 sm:px-3" : "mq-page relative z-10 flex w-full flex-col gap-6"}>
        <header inert={questNotebookOpen && notebookDocked ? true : undefined} className={surface === "solve" ? "mq-solve-header relative z-40 sm:sticky sm:top-0 -mx-2 px-2 pb-1 pt-2 sm:-mx-3 sm:px-3" : "mq-topbar-wrap"}>
          {surface === "solve" ? (
            <SolveHud
              playerName={userName}
              xp={progress.rewards.xp}
              questTitle={activeChallenge.title}
              regionTitle={activePack.title}
              isBoss={activeChallenge.isBoss}
              statusLabel={result?.execution.mode ? (resultMatchesCode ? `${result.execution.mode} · ${result.cases.length} cases` : "previous run") : "compiler ready"}
              statusGood={Boolean(result?.passed && resultMatchesCode)}
              onHome={() => setSurface("hub")}
              party={userName ? <AssistTray party={party} labelOf={partyLabelOf} titleOf={partyTitleOf} onAssist={onAssist} onOpenQuest={selectChallenge} /> : null}
              account={userName ? crewBox(true) : <SignInControls compact provider={authProvider} loading={sessionLoading} draft={userNameDraft} onDraft={setUserNameDraft} onSignIn={() => void signIn()} />}
            />
          ) : (
            <TopBar
              surface={surface}
              onNavigate={navigate}
              onContinue={() => selectChallenge(continueChallenge.id, true)}
              playerName={userName}
              sessionLoading={sessionLoading}
              signIn={<SignInControls provider={authProvider} loading={sessionLoading} draft={userNameDraft} onDraft={setUserNameDraft} onSignIn={() => void signIn()} />}
              crew={crewBox(false)}
            />
          )}
          {sessionLoading && surface === "solve" ? <p className="mt-2 text-xs text-gold-200" role="status" data-testid="session-loading">Loading save…</p> : null}
          {sessionError ? <p className="mt-2 text-xs text-ruby-200" role="alert">{sessionError}</p> : null}
        </header>

        {surface === "hub" ? (
          <HomeView
            regions={mapRegions}
            island={mapIsland}
            hashbury={hbStates}
            hashburyErrands={hbErrands}
            hashburyKeys={hbKeys}
            onStartHashbury={startHashbury}
            currentQuestId={activeChallenge.id}
            ready={!sessionLoading}
            focusRegion={mapFocus}
            onFocused={() => setMapFocus(null)}
            autoOpen={Boolean(party.state?.party)}
            player={publicPlayer}
            onOpenQuest={selectChallenge}
            onOpenRegion={openCampaign}
            partyMark={<PartyMark party={party} regionTitle={regionTitle} questsOf={partyQuestsOf} onOpenQuest={selectChallenge} onBoss={(a, id) => void onBoss(a, id)} onAssist={onAssist} />}
            partyRegion={party.state?.party ? {
              leader: Boolean(party.state.party.members.find((m) => m.you)?.leader),
              current: party.state.party.region,
              onPick: (slug) => void party.act({ action: "region", region: slug })
            } : undefined}
          >
            <div className="grid gap-5">
              <button className="pixel-button mq-note-card w-full p-5 text-left" onClick={() => selectChallenge(continueChallenge.id, true)}><span className="block text-xs uppercase tracking-[0.25em] text-[var(--mq-gold)]">Up next · {continuePack.title}</span><b className="mt-1 flex items-center gap-2 text-lg"><PixelSprite name="sword" scale={2} />{continueChallenge.title}</b><p className="mt-1 text-sm text-emerald-100">Pick up where you left off.</p></button>
              <QuestBoard regionTitle={hubPack.title} quests={hubQuests} boss={hubBoss} onOpen={selectChallenge} />
            </div>
          </HomeView>
        ) : surface === "profile" ? (
          <ProfileView
            player={publicPlayer}
            gold={progress.rewards.gold}
            questsTotal={discovered.reduce((sum, pack) => sum + pack.quests.length + 1, 0)}
            bossesBeaten={discovered.filter((pack) => progress.cleared[pack.boss.id]).length}
            activeDays={withAttemptDays(progress.activeDays, allAttempts.map((attempt) => attempt.at))}
            submissions={submissions}
            skills={[
              ...discovered.flatMap((pack) => pack.rewards?.skill ? [{ name: pack.rewards.skill.name, xp: progress.rewards.skills[pack.rewards.skill.id] ?? 0, locked: false }] : []),
              { name: "??? skill", xp: 0, locked: true }
            ]}
            grants={progress.rewards.grants.map((grant) => ({ id: grant.id, at: grant.at, xp: grant.xp, gold: grant.gold ?? 0, shards: grant.shards, reason: CHALLENGE_BY_ID[grant.challengeId] ? `${CHALLENGE_BY_ID[grant.challengeId].isBoss ? "Defeated" : "Cleared"} ${CHALLENGE_BY_ID[grant.challengeId].title}` : grant.reason }))}
            rematchesDue={dueReviews.length}
            shopPreviewUnlocked={progress.rewards.shopPreviewUnlocked}
            onSpendShard={() => void progressAction("unlock_shop_preview")}
            onOpenQuest={selectChallenge}
            settings={
              <>
                <label className="mq-setting mq-setting--toggle">
                  <span>Press <b className="text-gold-200">Q</b> to open the Quest Notebook</span>
                  <span className="mq-toggle"><input type="checkbox" checked={qShortcut} onChange={(event) => changeQShortcut(event.target.checked)} /><b>{qShortcut ? "On" : "Off"}</b></span>
                </label>
                <div className="mq-setting">
                  {userName ? (
                    <><span>Account: <b className="text-gold-200">{userName}</b>{authProvider === "supabase" ? " (Google)" : null}</span><button type="button" className="mq-btn mq-btn--secondary mq-notch" onClick={() => void signOut()}>Log out</button></>
                  ) : (
                    <span>You&apos;re playing as a guest. Sign in at the top of the page to save your progress to an account.</span>
                  )}
                </div>
              </>
            }
          />
        ) : surface === "campaigns" ? (
          <CampaignsView
            regions={campaignRegions}
            island={campaignIsland}
            selected={selectedPackSlug}
            fogNames={FOG_SIGNS.slice(discovered.length - 1).map((sign) => sign.name)}
            revealHint={`Beat ${firstBossName} to reveal new regions.`}
            onSelect={setSelectedPackSlug}
            onOpenQuest={selectChallenge}
            onViewOnMap={(slug) => { setMapFocus(slug); setSurface("hub"); }}
          />
        ) : surface === "questions" ? (
          <QuestsView rows={questsRowsAll} practice={practiceReasons} regions={[...(hashburyRows.length ? [{ slug: HASHBURY_QUESTS_REGION.slug, title: `${HASHBURY_QUESTS_REGION.label} · ${HASHBURY_QUESTS_REGION.title}` }] : []), ...PACKS.map((pack) => ({ slug: pack.slug, title: pack.title })), ...islandModel.map((entry) => ({ slug: entry.pack.slug, title: `${TUTORIAL_ISLAND.name} · ${entry.pack.title}` })), ...(problemSetRows.length ? [{ slug: PROBLEM_SET_REGION.slug, title: PROBLEM_SET_REGION.title }] : [])]} onOpenQuest={selectChallenge} filters={questFilters} onFilters={setQuestFilters} />
        ) : (
          <section className="one-question-workspace relative min-h-[calc(100vh-4rem)] pb-20 xl:min-h-0 xl:pb-0" aria-label="Full-screen compiler workspace">
            <section ref={solveRowRef} inert={questNotebookOpen && notebookDocked ? true : undefined} className="mq-solve-grid grid grid-cols-1 gap-3" style={{ ["--log-w" as string]: `${logWidth}px` }} aria-label="Code editor">
              <div className="mq-solve-main relative flex min-w-0 flex-col gap-3">
                {bossIntro && activeChallenge.isBoss ? <BossIntro title={activeChallenge.title.replace(/^Boss:\s*/, "")} brief={activeChallenge.brief} onDone={() => setBossIntro(false)} /> : null}
                <ActionBar
                  title={activeChallenge.title}
                  isBoss={activeChallenge.isBoss}
                  disabled={sessionLoading || isRunning || !userName}
                  running={isRunning}
                  readying={isRunning && browserRunStatus === "loading"}
                  resetConfirmOpen={resetConfirmOpen}
                  onAskReset={() => setResetConfirmOpen(true)}
                  onReset={() => { setCode(activeChallenge.starterCode); setResetConfirmOpen(false); }}
                  onKeep={() => setResetConfirmOpen(false)}
                  onRun={() => void submit("run")}
                  onSubmit={() => void submit("submit")}
                  onSubmitParty={() => void bossFightRef.current?.submit(!bossMe?.submitted)}
                  shared={!inPartyFight && assistRoom ? (assistHelper
                    ? { note: `Assisting ${assistRoom.ownerName} · only ${assistRoom.ownerName} can submit`, submitLock: `Only ${assistRoom.ownerName} can submit` }
                    : { note: `Shared editor · ${assistRoom.helpers.map((h) => h.name).join(" & ") || "your party"} helping. Your Submit counts.` }) : undefined}
                  party={inPartyFight ? {
                    submitLabel: bossView?.status === "grading" ? "Grading…" : bossView?.status === "won" ? "Boss defeated" : `${bossMe?.submitted ? "Submitted" : "Submit Boss"} · ${bossDone} of ${bossNeed}`,
                    submitDisabled: !bossView || bossView.status !== "fighting" || bossMe?.state !== "joined",
                    submitPressed: Boolean(bossMe?.submitted),
                    note: bossView?.status === "won" ? "The boss fell. Rewards are on the victory card." : bossMe?.submitted ? "You submitted. Press again to take it back; any edit resets every Submit." : "Party Submit: everyone presses Submit on the same code."
                  } : undefined}
                />
                {/* Phones: the combat log (with its notice) is below the editor, so practice is also said up here. */}
                {userName && (isActiveLocked || resultPractice.practice) ? <p className="mq-notice-line mq-notice-line--gold mq-practice-phone" role="note" data-testid="practice-notice-phone"><PixelSprite name="lock" scale={2} /> <b>Practice:</b> {practiceNotice(practiceMissing, titleOfId).replace(/^Practice: /, "")}</p> : null}
                {activeQuestionCard || activeLeetCode ? <PhoneQuestionStrip key={activeChallenge.id} card={activeQuestionCard} leetcode={activeLeetCode ?? undefined} onOpenPlayground={ActivePlayground ? () => { setQuestionPage("playground"); setSolveTab("Question"); setQuestNotebookOpen(true); } : undefined} /> : null}
                {inPartyFight && party.state?.party ? (
                  <BossTogether partyId={party.state.party.id} myName={userName ?? "You"} onText={setCode} onLeft={() => { void party.refresh(); setSurface("hub"); }}
                    onView={(view, fight) => { setBossView(view); bossFightRef.current = fight; }} onWon={() => { void party.refresh(); }} />
                ) : assistRoom && party.state?.party ? (
                  <AssistTogether partyId={party.state.party.id} myName={userName ?? "You"} onText={setCode}
                    onClosed={() => { void party.refresh(); }} />
                ) : (
                  <CodeEditor gutterRef={gutterRef} textareaRef={textareaRef} lineCount={code.split("\n").length} replayLine={editorReplayLine} todoLines={todoLines} errorMark={errorMark} errorLineText={errorMark ? code.split("\n")[errorMark.line - 1] ?? "" : ""}>
                    <textarea ref={textareaRef} aria-label="Python solution editor" className="mq-editor-input min-h-[max(16rem,calc(100dvh-15.25rem))] resize-none bg-transparent font-mono text-sm leading-6 outline-none [font-feature-settings:'liga'_0,'calt'_0]" spellCheck={false} wrap="off" value={code} onChange={(event) => { editorGenerationRef.current += 1; setCode(event.target.value); }} onKeyDown={handleEditorKeyDown} onScroll={(event) => { if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop; }} />
                  </CodeEditor>
                )}
              </div>
              <ResizeHandle rowRef={solveRowRef} width={logWidth} onChange={changeLogWidth} />
              <CombatLog
                statusLabel={result?.execution.mode ? (resultMatchesCode ? `${result.execution.mode} suite` : "previous run") : sourceBlock ? "blocked · nothing ran" : runError ? "runner message" : "waiting for run"}
                statusGood={Boolean(result?.passed && resultMatchesCode)}
                replayLabel={result?.execution.replayCaseId ? `animation ${result.execution.replayCaseId}` : null}
                attemptsCount={activeAttempts.length}
                onOpenSubmissions={() => { setQuestNotebookOpen(true); setSolveTab("Log"); }}
                headerAction={storyOpen && storyIntro ? null : logView === "animation" ? (
                  <span className="flex flex-wrap gap-2">
                    {storyIntro ? <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[36px] !px-3 !py-1 text-xs" onClick={() => { setWorkedOpen(false); setPlaying(false); setStoryOpen(true); }}>▶ Story</button> : null}
                    {revealPending ? <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[36px] !px-3 !py-1 text-xs" onClick={skipAnimation}>Skip</button> : null}
                    <button type="button" className="mq-btn mq-btn--wood mq-notch !min-h-[36px] !px-3 !py-1 text-xs" onClick={() => { setPlaying(false); setLogView("cases"); if (pendingRevealRef.current) revealNow(); }}>View test cases</button>
                  </span>
                ) : storyIntro ? (
                  <button type="button" className="mq-btn mq-btn--secondary mq-notch !min-h-[36px] !px-3 !py-1 text-xs" onClick={() => { setWorkedOpen(false); setPlaying(false); setStoryOpen(true); }}>▶ Story</button>
                ) : null}
                notices={<>
                  {/* Interactive problems (LeetCode text + playground) have no Worked example: the playground replaces it. */}
                  {(activeChallenge.id === BRAMBLEHORN_ID || activeTeaching || activeVaultTeaching || activeHashbury) && !activeLeetCode && !storyOpen && !workedOpen ? <button ref={workedButton} type="button" className="mq-btn mq-btn--secondary mq-story__btn" data-testid="open-worked-example" onClick={() => { setPlaying(false); setWorkedOpen(true); }}>{workedSeen ? "Replay worked example" : "Worked example"}</button> : null}
                  {!userName ? <p className="mq-notice-line mq-notice-line--gold" data-testid="signed-out-prompt"><b>Sign in to run code.</b> {authProvider === "supabase" ? "Use Sign in with Google in the top bar" : "Enter a display name in the top bar"}; your drafts and clears are saved to that account.</p> : isActiveLocked || resultPractice.practice ? <p className="mq-notice-line mq-notice-line--gold" role="note" data-testid="practice-notice"><PixelSprite name="lock" scale={2} /> <b>Practice:</b> {practiceNotice(practiceMissing, titleOfId).replace(/^Practice: /, "")}</p> : null}
                  {partyClaim ? <p className="mq-notice-line mq-notice-line--gold mq-party-quest-note" data-testid="party-quest-note"><b>⚔ Party quest.</b> {partyIsLeader ? "Your clear counts for the whole party." : `Your clear counts in ${partyLeaderName ?? "the leader"}'s world. You get the rewards if you haven't earned them for this quest yet.`}</p> : null}
                  {assistHelper && assistRoom ? <p className="mq-notice-line mq-notice-line--gold" data-testid="assist-note-solve"><b>✚ Assisting {assistRoom.ownerName}.</b> Only {assistRoom.ownerName} can submit; they get the rewards. Run basic runs the shared code in your browser.</p> : null}
                  {assistRole === "owner" && assistRoom?.helpers.length ? <p className="mq-notice-line mq-notice-line--gold" data-testid="assist-owner-note"><b>✚ {assistRoom.helpers.map((h) => h.name).join(" & ")} {assistRoom.helpers.length === 1 ? "is" : "are"} helping.</b> Your Submit sends the shared code; the clear and the rewards are yours.</p> : null}
                  {assistNote ? <p className="mq-notice-line mq-notice-line--amethyst" role="status">{assistNote}</p> : null}
                  {inPartyRun && !solvingOwn && !assistRoom && !(result?.passed && result.execution.mode === "submit" && resultMatchesCode) ? (
                    <div className="mq-notice-line mq-notice-line--gold mq-party-moves" data-testid="party-moves-solve">
                      {partyClaim?.cleared ? <p className="m-0"><b>↺ Replaying {partyLabelOf(activeChallenge.id)}.</b> You cleared it for the party; a replay pays no rewards again.</p>
                        : partyRun?.claims.find((c) => c.quest === activeChallenge.id && !c.cleared) ? <p className="m-0"><b>⚔ {partyRun.claims.find((c) => c.quest === activeChallenge.id)!.name}&apos;s party quest.</b> Assist them to work on it together.</p>
                        : <p className="m-0"><b>⚔ Party quest.</b> Claim it to solve it for the party.</p>}
                      {partyMoves("Party quests", partyClaim?.cleared ? activeChallenge.id : "")}
                    </div>
                  ) : null}
                  {runError ? <p className="mq-notice-line mq-notice-line--sapphire" role="alert">{runError}</p> : null}
                  {sourceBlock ? <p className="mq-notice-line mq-notice-line--sapphire" role="alert" data-testid="source-blocked" data-line={sourceBlock.block.line} data-col={sourceBlock.block.col}>{describeBlock(sourceBlock.block)}</p> : null}
                  {result && !resultMatchesCode ? <p className="mq-notice-line mq-notice-line--amethyst" role="status"><b>Previous run.</b> The editor has changed; run the current code to refresh this result.</p> : null}
                  {result?.passed && result.execution.mode === "run" && resultMatchesCode ? <p className="mq-notice-line mq-notice-line--emerald" role="status"><b>Basic checks passed.</b> {isActiveLocked ? "Submit grades every test as practice; nothing is earned until it unlocks." : "Submit all to clear this quest and unlock the next stage."}</p> : null}
                </>}
              >
                {storyOpen && storyIntro && !festivalCinema ? <StoryStrip key={activeChallenge.id} sceneControls={Boolean(activeHashbury) || Boolean(activeVaultTeaching) || Boolean(activeFestival) || activeChallenge.packSlug === "forest-of-patience-climbing-stairs"} title={activeChallenge.title.replace(/^Boss:\s*/, "")} beats={storyIntro} onDone={() => setStoryOpen(false)} formatCaption={activeHashbury ? withCode : undefined} renderPicture={activeHashbury ? (index, u) => <HashburyStoryPicture frame={activeHashbury.story[index]} index={index} u={u} /> : activeVaultTeaching ? (index, u) => <SpunVaultScene frame={activeVaultTeaching.opening[index]} previous={activeVaultTeaching.opening[Math.max(0, index - 1)]} u={Math.min(1, u / STILL_U)} /> : activeFestival ? (index, u) => <FestivalPicture id={activeFestival.id} index={index} scene={activeFestival.openingScenes[index]} u={u} /> : activeTeaching ? (index, u) => <TutorialTeachingScene visual={activeTeaching.story[index].visual} caption={activeTeaching.story[index].caption} u={u} /> : undefined} /> : null}
                {workedOpen ? activeHashbury ? <HashburyWorkedExample key={activeHashbury.id} scene={activeHashbury} onDone={closeWorkedExample} /> : activeVaultTeaching ? <SpunVaultWorkedExample key={activeVaultTeaching.id} lesson={activeVaultTeaching} onDone={closeWorkedExample} /> : activeTeaching ? <TutorialWorkedExample key={activeTeaching.id} lesson={activeTeaching} onDone={closeWorkedExample} /> : <BramblehornWorkedExample onDone={closeWorkedExample} /> : null}
                {activeVaultTeaching && activeQuestionCard && !workedOpen && !storyOpen && (!result || !resultMatchesCode) ? <><QuestionCard {...activeQuestionCard} tone="stone" /><SpunVaultRules lesson={activeVaultTeaching} /></> : null}
                {activeLeetCode ? (() => {
                  // LeetCode's statement + the compact playground: before the first Run, and back ABOVE the (stale)
                  // results once the code changes. The playground stays mounted (hidden) while results show, so the
                  // player's input, guess and step survive Run/Submit.
                  const lcVisible = !workedOpen && !(storyOpen && storyIntro && !storyOverlay) && (!result || !resultMatchesCode);
                  return <>
                    {lcVisible && logView === "animation" && replay ? <p className="mq-notice-line mq-notice-line--amethyst" role="status" data-testid="replay-paused"><b>Replay paused: code changed.</b> Run again to replay this quest line by line.</p> : null}
                    {lcVisible ? <LeetCodeStatement text={activeLeetCode} tone="stone" /> : null}
                    {ActivePlayground ? <div key={activeChallenge.id} className="mq-log-playground" data-testid="log-playground" hidden={!lcVisible}><ActivePlayground compact /></div> : null}
                  </>;
                })() : null}
                {workedOpen ? null : storyOpen && storyIntro && !storyOverlay ? null : logView === "animation" && replay && !resultMatchesCode ? (
                  <>
                    {activeLeetCode ? null : <p className="mq-notice-line mq-notice-line--amethyst" role="status" data-testid="replay-paused"><b>Replay paused: code changed.</b> Run again to replay this quest line by line.</p>}
                    {activeVaultTeaching && result ? <><ResultSummary result={result} onHint={() => { setQuestNotebookOpen(true); setSolveTab("Hints"); }} /><CasesPanel result={result} /></> : null}
                  </>
                ) : logView === "animation" && replay ? (
                  <>
                    {result?.execution.mode === "submit" ? (
                      <p className={`mq-notice-line ${result.passed ? "mq-notice-line--emerald" : "mq-notice-line--ruby"}`} role="status" data-testid="submit-moment">
                        {result.passed
                          ? (animationEnded ? <><b>✓ Every test passed.</b>{revealPending ? " …" : null}</> : <><b>▶ Submitted.</b> Watch your code run.</>)
                          : animationEnded ? <><b>✕ {failedReplayLabel(result) ?? "Failed"}.</b> {failureLine(result) ?? "This is where it went wrong."}</>
                          : <><b>▶ Submitted.</b> Watch where it goes wrong.</>}
                      </p>
                    ) : null}
                    <ReplayView stacked showTrace={false} stairs={stairsScene} vault={vaultScene} thorns={thornScene} stairsFrames={stairsFrames} scrollFrames={scrollFrames} danceScene={danceScene} queueFrames={queueFrames} cauldron={cauldron} masqFrames={masqFrames} events={events} replay={replay} stale={false} caseLabel={failedReplayLabel(result) ?? replayCaseLabel} playback={playback} activeReadIndex={activeReadIndex} vars={latestVars} mode={sceneMode} ranSource={ranSource} activeLine={activeLine} activeEvent={activeEvent} />
                  </>
                ) : (
                  <>
                    {activeTeaching && result && !resultMatchesCode ? <TutorialRequest lesson={activeTeaching} challenge={activeChallenge} /> : null}
                    {/* (LeetCode's statement + playground render above this branch.) */}
                    {result ? unfinished ? <YourTurn kind={unfinished} onHint={() => { setQuestNotebookOpen(true); setSolveTab("Hints"); }} /> : <ResultSummary result={result} onHint={() => { setQuestNotebookOpen(true); setSolveTab("Hints"); }} /> : null}
                    {!result && !activeVaultTeaching && !activeHashbury && vaultPreview ? <VaultRow values={vaultPreview.values} target={vaultPreview.target} state={null} limit={vaultPreview.limit} caption="example vault" /> : null}
                    {!result && !activeTeaching && !activeHashbury && scrollExample ? <JoustScroll calls={scrollExample.calls} frame={null} previewLines={scrollExample.lines} /> : null}
                    {!result && !activeTeaching && !activeHashbury && danceExample ? <WobbleDance mode={danceExample.mode} card={danceExample.card} letter={danceExample.letter} frame={null} previewStart={danceExample.start} previewCaption={danceExample.caption} /> : null}
                    {!result && !activeTeaching && !activeHashbury && queueExample ? <DragonQueue mode={queueExample.mode} rows={queueExample.rows} given={queueExample.given} frame={null} previewCaption={queueExample.caption} /> : null}
                    {!result && !activeTeaching && !activeHashbury && cauldronExample ? <GoblinCauldron kind={cauldronExample.kind} frame={null} preview={cauldronExample} /> : null}
                    {!result && !activeTeaching && !activeHashbury && masqExample ? <MasqueradeLine kase={masqExample} frame={null} /> : null}
                    {result ? unfinished ? null : <CasesPanel result={result} /> : activeLeetCode || activeVaultTeaching ? null : activeHashbury && activeQuestionCard ? <QuestionCard {...activeQuestionCard} tone="stone" /> : activeTeaching ? <TutorialRequest lesson={activeTeaching} challenge={activeChallenge} /> : hasStoryPanels(activeChallenge.story) ? <IllustratedStatement panels={activeChallenge.story.panels} example={activeChallenge.story.example} submitLabel={activeChallenge.isBoss ? "Submit Boss" : "Submit all"} /> : <p className="m-0 text-sm text-[var(--mq-textMuted)]">Run basic cases or submit the full suite. Open the Quest Notebook for the prompt, examples, hints, or solution gate.</p>}
                    {result?.replay && resultMatchesCode && !unfinished ? <button type="button" className="mq-btn mq-btn--secondary mq-notch mt-3 !min-h-[40px] text-sm" onClick={() => { setCursor(0); setLogView("animation"); }}>View Animation</button> : null}
                  </>
                )}
              </CombatLog>
            </section>

            {activeFestival && !storyOpen && !workedOpen ? <div className="flex flex-wrap gap-2">
              {activeChallenge.id === FESTIVAL_FIRST_ID ? <button className="mq-btn mq-btn--secondary" onClick={() => setFestivalCinema("arrival")}>Replay island arrival</button> : null}
              {festivalDepartureEligible(result) && !resultPractice.practice && !revealPending && !finale ? <button className="mq-btn mq-btn--secondary" onClick={() => { departureNextRef.current = null; setFestivalCinema("departure"); }}>Replay departure</button> : null}
            </div> : null}
            {festivalCinema ? <FestivalCinematic key={festivalCinema} mode={festivalCinema} onDone={() => { const next = departureNextRef.current; departureNextRef.current = null; setFestivalCinema(null); next?.(); }} /> : null}
            {onwardStory && resultMatchesCode && !revealPending && !finale ? <aside className="mq-notice-line" data-testid="tutorial-onward-story"><b>Story · after the result</b><p>{onwardStory}</p><p>Computed result remains {'""'}.</p></aside> : null}
            <RewardToasts grant={toastGrant} skillName={activePack.rewards?.skill?.name} />
            <LevelUpToast levelUp={levelUp?.info ?? null} delayMs={levelUp?.delayMs ?? 0} stackCount={levelUp?.stackCount ?? 0} />
            {finale ? <BossFinale finale={finale} onDone={() => {
              const next = finale.nextRegion;
              setFinale(null);
              if (festivalDepartureEligible(result)) {
                departureNextRef.current = () => { moveToNextQuest(); if (next) setSelectedPackSlug(next.slug); };
                setFestivalCinema("departure");
                return;
              }
              // Hashbury boss: stay on the clear so its payoff (stamp, brass plate, Town Key) and handoff show next.
              if (activeHashbury && !finale.party) return;
              // Party fight: back to the map (the questline card shows the boss as defeated).
              if (finale.party) { void party.refresh(); setSurface("hub"); if (next) setSelectedPackSlug(next.slug); return; }
              moveToNextQuest();
              if (next) setSelectedPackSlug(next.slug);
            }} /> : null}
            {result?.passed && result.execution.mode === "submit" && resultMatchesCode && resultPractice.practice && !revealPending ? (
              <div className="fixed bottom-24 left-1/2 z-40 w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2" data-testid="practice-result">
                <div className="mq-practice-result" role="status" aria-live="polite">
                  <p className="mq-practice-result__kicker">Practice · not counted</p>
                  <p><b>✓ Every test passed.</b> {practiceClearDetail(practiceMissing, titleOfId)}</p>
                  <button type="button" className="mq-btn mq-btn--secondary mq-notch" onClick={() => { setResult(null); setSurface("questions"); }}>Back to Quests</button>
                </div>
              </div>
            ) : null}
            {result?.passed && result.execution.mode === "submit" && resultMatchesCode && !resultPractice.practice && closedCompletion !== result && !finale && !festivalCinema && !revealPending && !inPartyFight ? <div inert={questNotebookOpen && notebookDocked ? true : undefined} className={`fixed bottom-24 left-1/2 z-40 w-[min(42rem,calc(100vw-2rem))] ${FOREST_CLEAR_CAPTIONS[activeChallenge.id] || activeTeaching || activeVaultTeaching || activeHashbury ? "mq-forest-completion" : "-translate-x-1/2"}`} data-testid="completion-floating-panel">{hbPayoff && activeHashbury
              ? <CompletionMoment onClose={() => setClosedCompletion(result)} showFireworks={passMoment} reward={recentReward} isBoss={activeChallenge.isBoss} assisted={completionAssistance} nextTitle={hbNextTitle} nextLabel={hbNextTitle ? `Continue: ${hbNextTitle.replace(/^(Quest \d+|Boss):\s*/, "")}` : "Back to the map"} onNext={() => hashburyContinue(hbPayoff.nextId)} party={inPartyRun ? partyMoves("What next?", activeChallenge.id) : undefined}><HashburyPayoffPanel scene={activeHashbury} payoff={hbPayoff} /></CompletionMoment>
              : <CompletionMoment onClose={() => setClosedCompletion(result)} storyCaption={teachingClear ?? FOREST_CLEAR_CAPTIONS[activeChallenge.id]} showFireworks={passMoment} reward={recentReward} isBoss={activeChallenge.isBoss} assisted={completionAssistance} nextTitle={nextChallenge?.title ?? null} nextLabel={!activePack.boss && !nextChallenge ? "Back to Quests" : undefined} onNext={moveToNextQuest} party={inPartyRun ? partyMoves("What next?", activeChallenge.id) : undefined} />}</div> : null}

            <button ref={notebookToggleRef} tabIndex={questNotebookOpen && notebookDocked ? -1 : 0} className="quest-notebook-toggle mq-btn mq-btn--primary mq-notch fixed bottom-5 right-3 z-[55] sm:right-5" aria-label={questNotebookOpen ? "Close quest notebook" : "Open quest notebook"} aria-expanded={questNotebookOpen} aria-controls="quest-notebook-dialog" aria-keyshortcuts={qShortcut ? "Q" : undefined} title={qShortcut ? "Quest Notebook (Q)" : "Quest Notebook"} onClick={() => setQuestNotebookOpen((value) => !value)}><span className="inline-flex items-center gap-2"><PixelSprite name="scroll" scale={2} />Quest Notebook{qShortcut ? <kbd className="mq-kbd" aria-hidden="true">Q</kbd> : null}</span></button>

            {questNotebookOpen ? (
              <QuestJournal
                dialogRef={notebookRef}
                onKeyDown={handleNotebookKeyDown}
                title={activeChallenge.title}
                subtitle={`${activePack.title} · ${isActiveLocked ? "practice (locked on the map)" : activeChallenge.isBoss ? "boss fight" : "available"}`}
                onClose={closeNotebook}
                path={journalPath}
                onSelect={selectChallenge}
                tabs={SOLVE_TABS}
                activeTab={solveTab}
                tabRefs={tabRefs}
                onTab={(tab) => { if (tab !== "Solution") setSolutionConfirmOpen(false); setSolveTab(tab as SolveTab); }}
                docked={notebookDocked}
                layout={userName ? progress.notebookLayout : guestLayout}
                wide={Boolean(ActivePlayground)}
                onLayoutCommit={commitNotebookLayout}
                lockedTabs={assistHelper && assistRoom ? { Hints: helperLock(assistRoom.ownerName, "hints"), Solution: helperLock(assistRoom.ownerName, "the solution") } : undefined}
                footer={
                  <label className="mq-switch">
                    <input type="checkbox" checked={qShortcut} onChange={(event) => changeQShortcut(event.target.checked)} />
                    <span>Press <kbd className="mq-kbd mq-kbd--ink">Q</kbd> to open and close this notebook</span>
                    <span className="mq-switch__state" aria-hidden="true">{qShortcut ? "On" : "Off"}</span>
                  </label>
                }
              >
                {solveTab === "Question" ? <ProblemDetails challenge={activeChallenge} attempts={activeAttempts.length} helpUsed={progress.hintsOpened[activeChallenge.id] ?? 0} docked={notebookDocked} page={questionPage} onPage={setQuestionPage} /> : null}
                {solveTab === "Notes" ? <NotesPanel questTitle={activeChallenge.title} value={(userName ? progress.notes : guestNotes)[activeChallenge.id] ?? ""} status={userName ? saveStatus : "local"} onChange={(value) => updateNote(activeChallenge.id, value)} /> : null}
                {assistHelper && assistRoom && (solveTab === "Hints" || solveTab === "Solution") ? <p className="mq-notice-line" data-testid="assist-locked-tab"><PixelSprite name="lock" scale={2} /> {helperLock(assistRoom.ownerName, solveTab === "Hints" ? "hints" : "the solution")}</p> : null}
                {solveTab === "Hints" && !assistHelper ? <HintsPanel cost={activeHelpCost} practiceSeen={practiceSeen.hints} recordedCount={progress.hintsOpened[activeChallenge.id] ?? 0} opened={revealed.hints[activeChallenge.id] ?? []} total={activeChallenge.hints?.length ?? 0} signedIn={userName !== null} xpShare={activePack.rewards?.xp?.hintAssistedMultiplier ?? 1} onReveal={() => void progressAction("open_hint", activeChallenge.id)} /> : null}
                {solveTab === "Solution" && !assistHelper ? <SolutionGate cost={activeHelpCost} seenInPractice={practiceSeen.solution && !progress.solutionOpened[activeChallenge.id]} solution={revealed.solutions[activeChallenge.id]} signedIn={userName !== null} xpShare={activePack.rewards?.xp?.solutionAssistedMultiplier ?? 0.5} confirming={solutionConfirmOpen} onAskConfirm={() => setSolutionConfirmOpen(true)} onCancel={() => setSolutionConfirmOpen(false)} onReveal={() => { void progressAction("open_solution", activeChallenge.id); setSolutionConfirmOpen(false); }} /> : null}
                {solveTab === "Log" ? <StoneTray><div className="space-y-4">{runError ? <p className="mq-notice-line mq-notice-line--sapphire">{runError}</p> : null}{sourceBlock ? <p className="mq-notice-line mq-notice-line--sapphire" data-testid="source-blocked-log">{describeBlock(sourceBlock.block)}</p> : null}<CasesPanel result={result} /><AttemptHistory attempts={activeAttempts} /></div></StoneTray> : null}
              </QuestJournal>
            ) : null}
          </section>
        )}
      </section>
      <Friends visible={surface === "hub" && !finale} signedIn={Boolean(userName)} docked={notebookDocked} party={party} openSignal={friendsSignal} />
      {userName && !finale ? <PartyInviteToast party={party} regionTitle={regionTitle} /> : null}
      {userName ? <PartyDraft party={party} questsOf={partyQuestsOf} onOpenQuest={selectChallenge} /> : null}
      {userName && !finale && !inPartyFight ? <PartyBossToast party={party} bossTitle={bossTitle} onBoss={(a, id) => void onBoss(a, id)} /> : null}
      {userName ? <BossGate party={party} bossId={gateBoss?.id ?? null} bossTitle={gateBoss ? bossTitle(gateBoss.id) : ""} questCount={gateQuestCount} onEnter={onEnterBoss} /> : null}
      {surface !== "solve" ? <TabBar surface={surface} onNavigate={navigate} /> : null}
      {askStart && userName ? <StartChoiceCard playerName={userName} islandName={TUTORIAL_ISLAND.name} islandLabel={TUTORIAL_ISLAND.label} forestTitle={DEFAULT_PACK.title} busy={startBusy} onChoose={(choice) => void chooseStart(choice)} /> : null}
    </main>
  );
}

type ReviewItem = { pack: Pack; record: ReviewRecord; isDue: boolean; isSnoozed: boolean };
/** `partyLock`: during a party questline (lib/party-lock.ts) a refused quest renders as locked with the party's reason. */
function toHubQuest(challenge: Challenge, progress: ProgressState, reviewDue: boolean, partyLock?: PartyLock): HubQuest {
  const locked = !isUnlocked(challenge, progress);
  const cleared = Boolean(progress.cleared[challenge.id]);
  const required = challenge.unlock.requiresQuestIds.length;
  const base = { id: challenge.id, title: challenge.title, brief: challenge.brief, xp: challenge.rewards?.xp ?? 0, gold: challenge.rewards?.gold ?? 0, shards: challenge.rewards?.shards ?? 0, isBoss: challenge.isBoss };
  if (partyLock && !partyLock.allowed) return { ...base, state: "locked", lockedReason: partyLock.reason };
  const state = reviewDue ? "review" : cleared ? "cleared" : locked ? "locked" : "available";
  const lockedReason = challenge.isBoss ? `Clear all ${required} quests to open the gate` : LOCKED_REASON;
  return { ...base, state, lockedReason: locked ? lockedReason : undefined };
}
function bestSkillName(skills: Record<string, number>) {
  const best = Object.entries(skills).sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] <= 0) return null;
  const words = best[0].replace(/[-_]+/g, " ").trim();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} · ${best[1]} XP`;
}
/** Why a helper can't open hints or the solution: they'd cost the owner XP. */
function helperLock(owner: string, what: string) { return `Only ${owner} can open ${what} while you assist, so nothing you open costs them XP.`; }
/**
 * The server's exact unlock rule (lib/hashbury-errands.ts missingRequirements): the quest's own requirements, the
 * Hashbury errand chain (errand n's first quest needs errand n − 1's boss) and the Spun Vault switch once the finale
 * is released. With no Hashbury pack released it is the old rule (requiresQuestIds), except that a quest already
 * cleared stays open.
 */
function missingOf(challenge: Challenge, progress: ProgressState): string[] {
  const pack = PACK_BY_SLUG[challenge.packSlug];
  if (!pack) return challenge.unlock.requiresQuestIds.filter((id) => !progress.cleared[id]);
  return missingRequirements(pack as unknown as HashburyPackLike, challenge, ALL_PACKS as unknown as HashburyPackLike[], progress.cleared);
}
function isUnlocked(challenge: Challenge, progress: ProgressState) { return missingOf(challenge, progress).length === 0; }
/** A requirement ID's title for practice wording (components/solve/practice.ts). */
const titleOfId = (id: string) => CHALLENGE_BY_ID[id]?.title ?? null;
function collectVars(events: TimelineEvent[], cursor: number) { const vars: Record<string, unknown> = {}; for (let i = 0; i <= cursor && i < events.length; i += 1) Object.assign(vars, events[i].vars ?? {}); return vars; }
function normalizeProgress(value: unknown): ProgressState {
  if (!value || typeof value !== "object") return EMPTY_PROGRESS;
  const raw = value as Partial<ProgressState>;
  return {
    ...EMPTY_PROGRESS,
    ...raw,
    version: Number.isFinite(raw.version) ? Math.max(0, Math.floor(raw.version ?? 0)) : 0,
    cleared: raw.cleared && typeof raw.cleared === "object" ? raw.cleared : {},
    solutionOpened: raw.solutionOpened && typeof raw.solutionOpened === "object" ? raw.solutionOpened : {},
    hintsOpened: raw.hintsOpened && typeof raw.hintsOpened === "object" ? raw.hintsOpened : {},
    attempts: raw.attempts && typeof raw.attempts === "object" ? raw.attempts : {},
    savedCode: raw.savedCode && typeof raw.savedCode === "object" ? raw.savedCode : {},
    savedCodeVersions: raw.savedCodeVersions && typeof raw.savedCodeVersions === "object" ? raw.savedCodeVersions : {},
    reviews: raw.reviews && typeof raw.reviews === "object" ? raw.reviews : {},
    rewards: { ...EMPTY_REWARDS, ...(raw.rewards ?? {}) },
    activeDays: normalizeActiveDays(raw.activeDays),
    friendsEnabled: Boolean(raw.friendsEnabled),
    lastChallengeId: validLastChallengeId(raw.lastChallengeId, CHALLENGE_IDS),
    lastChallengeVersion: Number.isFinite(raw.lastChallengeVersion) ? Math.max(0, Math.floor(raw.lastChallengeVersion ?? 0)) : 0
  };
}
async function readApiPayload(response: Response, fallback: string): Promise<Record<string, any>> {
  const text = await response.text();
  if (!text.trim()) throw new Error(fallback);
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, any>;
  } catch {
    throw new Error(fallback);
  }
}
function isAbortError(error: unknown) { return error instanceof DOMException && error.name === "AbortError"; }
function safeLocalStorageGet(key: string) { try { return window.localStorage.getItem(key); } catch { return null; } }
function safeLocalStorageSet(key: string, value: string) { try { window.localStorage.setItem(key, value); } catch {} }
function safeLocalStorageRemove(key: string) { try { window.localStorage.removeItem(key); } catch {} }
function buildReviewItems(progress: ProgressState): ReviewItem[] {
  const now = Date.now();
  return Object.values(progress.reviews).map((record) => {
    const pack: Pack | undefined = PACK_BY_SLUG[record.packSlug];
    const snoozedUntil = record.snoozedUntil ? new Date(record.snoozedUntil).getTime() : 0;
    return { pack, record, isDue: new Date(record.nextDueAt).getTime() <= now, isSnoozed: snoozedUntil > now };
  }).filter((item): item is ReviewItem => item.pack !== undefined);
}
/** Boss ids: every Hashbury errand's boss and every discovered region's boss. */
function buildStatBar(progress: ProgressState, bossIds: string[]): StatBarData {
  const totalBosses = bossIds.length;
  const defeated = bossIds.filter((id) => progress.cleared[id]).length;
  const percent = Math.round((defeated / Math.max(1, totalBosses)) * 100);
  return { label: `${defeated}/${totalBosses} bosses defeated`, percent, detail: `${progress.rewards.xp} XP · ${progress.rewards.shards} Shards · ${Object.values(progress.attempts).flat().length} attempts logged` };
}
