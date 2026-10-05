"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CompletionMoment } from "../components/completion-moment";
import { RewardToasts, TOAST_STAGGER_MS } from "../components/reward-toasts";
import { BossFinale, BossIntro, LevelUpToast, type Finale } from "../components/big-moments";
import { levelUpBetween, type LevelUp } from "../lib/levels";
import { isNotebookShortcut } from "../lib/shortcuts";
import { buildStairsFrames } from "../lib/stairs-beats";
import { ResultSummary } from "../components/result-summary";
import { PixelSprite } from "../components/medieval/sprites";
import { CharacterSheet } from "../components/hub/character-sheet";
import { QuestBoard } from "../components/hub/quest-board";
import type { HubQuest, HubRegion } from "../components/hub/types";
import { WorldMap } from "../components/hub/world-map";
import type { Attempt, BaseChallenge, Challenge, Pack, ReviewRecord, RewardGrant, RewardWallet, RunResult, TimelineEvent } from "../lib/game-types";
import { SignInControls } from "../components/sign-in-controls";
import { Metric, RewardPanel, StatBar, StatusPill, type StatBarData } from "../components/ui-bits";
import { HintsPanel, ProblemDetails, SolutionGate } from "../components/solve/journal-panels";
import { ActionBar, CodeEditor } from "../components/solve/action-bar";
import { CombatLog } from "../components/solve/combat-log";
import { SolveHud } from "../components/solve/hud";
import { NotesPanel, QuestJournal, StoneTray, type JournalPathNode, type NotesStatus } from "../components/solve/quest-journal";
import { ReplayView, type ReplayPlayback } from "../components/solve/replay-view";
import { LOG_WIDTH_DEFAULT, LOG_WIDTH_MIN, ResizeHandle } from "../components/solve/resize-handle";
import { AttemptHistory, CasesPanel } from "../components/solve/results";
import climbingStairsPack from "../content/public/forest-of-patience-climbing-stairs.json";
import { appendAttempt, attemptFromFailure, attemptFromResult } from "../lib/attempts";
import { mergeRevisionRecord, mergeServerSnapshot, shouldApplyServerSnapshot, validLastChallengeId } from "../lib/client-progress";
import { normalizeNotebookLayout, type NotebookLayout } from "../lib/progress";
import { backspaceEdit, colonEdit, enterEdit, shiftTabEdit, tabEdit, type EditorEdit } from "../lib/python-editing";

/** State only the server can change. Run and action responses return it so the client never computes it. */
type ServerOwned = Pick<ProgressState, "version" | "cleared" | "solutionOpened" | "hintsOpened" | "reviews" | "rewards">;
type RunResponse = RunResult & { reward: RewardGrant | null; progress: ServerOwned };
/** Hint text and solutions the server has released for this player, keyed by challenge id. */
type Revealed = { hints: Record<string, string[]>; solutions: Record<string, string> };

type AppSurface = "hub" | "profile" | "campaigns" | "campaignDetail" | "questions" | "solve";
type QuestionFilter = "All" | "Available" | "Cleared" | "Review" | "Boss";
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
};

const PACKS = [climbingStairsPack] as Pack[];
const DEFAULT_PACK = climbingStairsPack as Pack;
const PACK_BY_SLUG = Object.fromEntries(PACKS.map((pack) => [pack.slug, pack]));
const CHALLENGES: Challenge[] = PACKS.flatMap((pack) => [...pack.quests, pack.boss].map((challenge) => ({
  ...challenge,
  packSlug: pack.slug,
  packTitle: pack.title,
  packSceneType: pack.scene.type,
  packConcepts: pack.concepts,
  isBoss: challenge.id === pack.boss.id
})));
const CHALLENGE_BY_ID = Object.fromEntries(CHALLENGES.map((challenge) => [challenge.id, challenge]));
const CHALLENGE_IDS = new Set(CHALLENGES.map((challenge) => challenge.id));
const PLAY_SPEEDS = [0.5, 1, 2, 4];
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
const EMPTY_PROGRESS: ProgressState = { version: 0, cleared: {}, solutionOpened: {}, hintsOpened: {}, attempts: {}, savedCode: {}, savedCodeVersions: {}, reviews: {}, rewards: EMPTY_REWARDS, friendsEnabled: false, lastChallengeVersion: 0, notes: {}, notesVersions: {} };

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
  const [authProvider, setAuthProvider] = useState<"local" | "supabase" | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressState>(EMPTY_PROGRESS);
  const [revealed, setRevealed] = useState<Revealed>(EMPTY_REVEALED);
  const [surface, setSurface] = useState<AppSurface>("hub");
  const [selectedPackSlug, setSelectedPackSlug] = useState(DEFAULT_PACK.slug);
  const [questionFilter, setQuestionFilter] = useState<QuestionFilter>("All");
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
  const activeChallenge = useMemo(() => CHALLENGES.find((challenge) => challenge.id === activeId) ?? CHALLENGES[0], [activeId]);
  const [code, setCode] = useState(activeChallenge.starterCode);
  const [result, setResult] = useState<RunResult | null>(null);
  // The source that produced `result`, so the line trace still matches after the editor changes.
  const [ranSource, setRanSource] = useState("");
  const [isRunning, setIsRunning] = useState(false);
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
  const [passMoment, setPassMoment] = useState(false);
  const [completionAssistance, setCompletionAssistance] = useState<"solution" | "hint" | null>(null);

  const replay = result?.replay ?? null;
  const events = replay?.events ?? [];
  // Climbing Stairs packs draw the castle staircase and pace the replay to about 20 seconds.
  const stairsScene = PACK_BY_SLUG[activeChallenge.packSlug]?.scene.smallInputMode === "stairs";
  // The staircase plays a beat plan (four beats per loop step); the cursor walks its frames, each pointing at an event.
  const stairsFrames = useMemo(() => (stairsScene && replay && replay.input.values.length === 0 ? buildStairsFrames(replay, replay.events) : undefined), [stairsScene, replay]);
  const frameCount = stairsFrames?.length ?? events.length;
  const activeFrame = stairsFrames?.[Math.min(cursor, stairsFrames.length - 1)];
  const eventCursor = activeFrame ? activeFrame.event : cursor;
  const activeEvent = events[Math.min(eventCursor, Math.max(events.length - 1, 0))];
  const activeLine = activeEvent?.line;
  const activeReadIndex = activeEvent?.kind === "read" ? activeEvent.ref?.index : undefined;
  const latestVars = useMemo(() => collectVars(events, eventCursor), [events, eventCursor]);
  const sceneMode = replay?.input.structure === "linked_list" ? "portals" : (replay?.input.values.length ?? 0) > 24 ? "skyline" : "doors";
  const activeAttempts = progress.attempts[activeChallenge.id] ?? [];
  const reviewItems = useMemo(() => buildReviewItems(progress), [progress]);
  const dueReviews = reviewItems.filter((item) => item.isDue && !item.isSnoozed);
  const topicStats = useMemo(() => buildTopicStats(progress), [progress]);
  const statBar = useMemo(() => buildStatBar(progress), [progress]);
  const activePack = PACK_BY_SLUG[activeChallenge.packSlug];
  const selectedPack = PACK_BY_SLUG[selectedPackSlug] ?? DEFAULT_PACK;
  const bossUnlocked = activePack.boss.unlock.requiresQuestIds.every((id) => progress.cleared[id]);
  const hubRegions: HubRegion[] = PACKS.map((pack) => {
    const challenges = [...pack.quests, pack.boss];
    return { slug: pack.slug, title: pack.title, cleared: challenges.filter((challenge) => progress.cleared[challenge.id]).length, total: challenges.length, boss: toHubQuest(CHALLENGE_BY_ID[pack.boss.id], progress, dueReviews.some((item) => item.record.bossId === pack.boss.id)) };
  });
  const hubPack = PACK_BY_SLUG[activeChallenge.packSlug] ?? DEFAULT_PACK;
  const hubQuests: HubQuest[] = hubPack.quests.map((quest) => toHubQuest(CHALLENGE_BY_ID[quest.id], progress, false));
  const hubBoss = hubRegions.find((region) => region.slug === hubPack.slug)?.boss ?? toHubQuest(CHALLENGE_BY_ID[hubPack.boss.id], progress, false);
  const isActiveLocked = !isUnlocked(activeChallenge, progress);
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
  const journalPath: JournalPathNode[] = [...activePack.quests, activePack.boss].map((challenge) => {
    const full = CHALLENGE_BY_ID[challenge.id];
    const locked = full ? !isUnlocked(full, progress) : false;
    const isBoss = challenge.id === activePack.boss.id;
    const state = challenge.id === activeChallenge.id ? "current" : locked ? "locked" : progress.cleared[challenge.id] ? "cleared" : "open";
    return { id: challenge.id, label: isBoss ? "Boss" : `Q${challenge.order ?? "?"}`, state, isBoss, lockedReason: locked ? LOCKED_REASON : undefined };
  });
  const activePath = useMemo(() => [...activePack.quests, activePack.boss] as BaseChallenge[], [activePack]);
  const nextChallenge = useMemo(() => {
    const index = activePath.findIndex((challenge) => challenge.id === activeChallenge.id);
    if (index < 0) return null;
    return activePath[index + 1] ? CHALLENGE_BY_ID[activePath[index + 1].id] : null;
  }, [activePath, activeChallenge.id]);
  const resultMatchesCode = result !== null && ranSource === code;
  // The editor highlights the replay line only while it still holds exactly the code that ran.
  // Steps without a line (e.g. the final return) keep the last line that ran highlighted.
  const lastRanLine = useMemo(() => {
    if (activeFrame?.line) return activeFrame.line;
    for (let index = Math.min(eventCursor, events.length - 1); index >= 0; index -= 1) if (events[index]?.line) return events[index].line;
    return undefined;
  }, [activeFrame, eventCursor, events]);
  const editorReplayLine = logView === "animation" && replay && resultMatchesCode ? lastRanLine : undefined;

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
    const restoredId = validLastChallengeId(loaded.lastChallengeId, CHALLENGE_IDS);
    const challenge = restoredId ? CHALLENGE_BY_ID[restoredId] : activeChallengeRef.current;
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

  // /auth/callback and /auth/confirm report the outcome in the URL; show it once, then tidy the URL.
  useEffect(() => {
    const url = new URL(window.location.href);
    const reason = url.searchParams.get("auth_error") ?? (url.searchParams.get("error") === "access_denied" ? "access_denied" : null);
    if (!reason && !url.searchParams.has("signed_in")) return;
    if (reason) setSessionError(AUTH_ERROR_COPY[reason] ?? "Sign-in did not complete. Try again.");
    for (const key of ["auth_error", "signed_in", "error", "error_code", "error_description"]) url.searchParams.delete(key);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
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
  useEffect(() => {
    if (surface !== "solve" || !activeChallenge.isBoss || isActiveLocked || progress.cleared[activeChallenge.id] || sessionLoading) return;
    const key = `quest-coder:boss-intro:${userName ?? "guest"}:${activeChallenge.id}`;
    if (safeLocalStorageGet(key)) return;
    safeLocalStorageSet(key, "seen");
    setBossIntro(true);
  }, [surface, activeChallenge.id, activeChallenge.isBoss, isActiveLocked, progress.cleared, sessionLoading, userName]);

  // A new result (or a new quest) always opens on the case list.
  useEffect(() => { setLogView("cases"); }, [result]);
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
    setCursor(0);
    setPlaying(false);
  }, [activeChallenge.id]);

  useEffect(() => {
    if (!userName) return;
    setProgress((current) => current.savedCode[activeChallenge.id] === code ? current : ({ ...current, savedCode: { ...current.savedCode, [activeChallenge.id]: code } }));
  }, [activeChallenge.id, code, userName]);

  const adoptServerOwned = useCallback((incoming: ServerOwned, released?: Revealed) => {
    if (!shouldApplyServerSnapshot(serverVersionRef.current, incoming.version)) return false;
    serverVersionRef.current = incoming.version;
    setProgress((current) => mergeServerSnapshot(current, incoming) as ProgressState);
    if (released) setRevealed(released);
    return true;
  }, []);

  const submit = useCallback(async (mode: "run" | "submit" = "run") => {
    if (runInFlightRef.current || !userName || sessionLoading) return;
    if (isActiveLocked) {
      setRunError("This challenge is locked. Clear the prerequisite quests first.");
      return;
    }
    runInFlightRef.current = true;
    setIsRunning(true);
    setRunError(null);
    setResult(null);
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
      const response = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: code, challengeId: context.challengeId, packSlug: context.packSlug, mode }),
        signal: controller.signal
      });
      if (handleAuthResponse(response) || !requestIsCurrent(generation)) return;
      const payload = await readApiPayload(response, "The runner returned an unreadable response. Retry in a moment.");
      if (!response.ok) throw new Error(payload.error ?? "Runner request failed");
      const runResult = payload as RunResponse;
      if (!requestIsCurrent(generation)) return;
      adoptServerOwned(runResult.progress);
      if (stillOnThisQuest() && requestIsCurrent(generation)) {
        setResult(runResult);
        setRanSource(code);
        setCursor(0);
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
          if (context.challengeId === activePack.boss.id) {
            // First boss clear: the finale cards announce everything, so no pop-ups or banner.
            const packIds = new Set([...activePack.quests.map((quest) => quest.id), activePack.boss.id]);
            const regionGrants = rewardsAfter.grants.filter((item) => packIds.has(item.challengeId));
            const sum = (pick: (item: RewardGrant) => number | undefined) => regionGrants.reduce((total, item) => total + (pick(item) ?? 0), 0);
            setBossIntro(false);
            // Clear anything still fading from the previous quest so the cards stand alone.
            setToastGrant(null);
            setLevelUp(null);
            setFinale({
              bossTitle: activePack.boss.title.replace(/^Boss:\s*/, ""),
              regionTitle: activePack.title,
              questsCleared: [...packIds].filter((id) => runResult.progress.cleared[id]).length,
              questsTotal: packIds.size,
              xp: sum((item) => item.xp),
              gold: sum((item) => item.gold),
              shards: sum((item) => item.shards),
              skillName: activePack.rewards?.skill?.name,
              skillXp: sum((item) => item.skillXp),
              levelUp: gained
            });
          } else {
            setToastGrant(grant);
            const toastCount = 1 + (grant.skillXp ? 1 : 0) + (grant.gold ? 1 : 0) + (grant.shards ? 1 : 0);
            if (gained) setLevelUp({ info: gained, delayMs: toastCount * TOAST_STAGGER_MS + 300, stackCount: toastCount });
          }
        }
      }
      recordAttempt(attemptFromResult(runResult, context));
    } catch (error) {
      if (isAbortError(error) || !requestIsCurrent(generation)) return;
      const message = error instanceof Error ? error.message : "Unknown run error";
      if (stillOnThisQuest()) {
        setRunError(message);
        setResult(null);
      }
      // A failed bridge call is still an attempt the player made; keep it in the history so the
      // Log tab never silently stays empty after Run basic / Submit all.
      recordAttempt(attemptFromFailure(message, context));
    } finally {
      endRequest(controller);
      if (requestIsCurrent(generation)) {
        runInFlightRef.current = false;
        setIsRunning(false);
      }
    }
  }, [activeChallenge, activePack, adoptServerOwned, beginRequest, code, endRequest, handleAuthResponse, isActiveLocked, progress.hintsOpened, progress.solutionOpened, requestIsCurrent, sessionLoading, userName]);

  // Each frame has its own duration (slow first beats, faster later), so play with a timeout per frame.
  useEffect(() => {
    if (!playing || frameCount === 0) return;
    if (cursor >= frameCount - 1) { setPlaying(false); return; }
    const id = window.setTimeout(() => setCursor((current) => Math.min(current + 1, frameCount - 1)), (stairsFrames?.[cursor]?.ms ?? 450) / speed);
    return () => window.clearTimeout(id);
  }, [cursor, frameCount, playing, speed, stairsFrames]);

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
      const response = await fetch("/api/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, challengeId }), signal: controller.signal });
      if (handleAuthResponse(response) || !requestIsCurrent(generation)) return;
      const payload = await readApiPayload(response, "The server returned an unreadable response. Retry that action.") as { progress?: unknown; revealed?: Revealed; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not save that action.");
      if (!requestIsCurrent(generation)) return;
      const normalized = normalizeProgress(payload.progress);
      adoptServerOwned(normalized, payload.revealed ?? EMPTY_REVEALED);
    } catch (error) {
      if (!isAbortError(error) && requestIsCurrent(generation)) setRunError(error instanceof Error ? error.message : "Could not save that action.");
    } finally {
      endRequest(controller);
    }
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
    setSurface("campaignDetail");
  }

  function selectChallenge(id: string) {
    const challenge = CHALLENGE_BY_ID[id];
    if (!challenge) return;
    setFinale(null);
    setBossIntro(false);
    editorGenerationRef.current += 1;
    setSelectedPackSlug(challenge.packSlug);
    setActiveId(id);
    if (userName) setProgress((current) => current.lastChallengeId === id ? current : ({ ...current, lastChallengeId: id }));
    setSurface("solve");
    setQuestNotebookOpen(false);
    setSolutionConfirmOpen(false);
    setResetConfirmOpen(false);
    setRecentReward(null);
    setPassMoment(false);
    setCompletionAssistance(null);
    setRunError(null);
  }

  function moveToNextQuest() {
    if (!nextChallenge) {
      setSurface("campaignDetail");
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
      <section className={surface === "solve" ? "relative z-10 flex w-full flex-col gap-3 px-2 pb-3 sm:px-3" : "relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-8"}>
        <header inert={questNotebookOpen && notebookDocked ? true : undefined} className={surface === "solve" ? "mq-solve-header relative z-40 sm:sticky sm:top-0 -mx-2 px-2 pb-1 pt-2 sm:-mx-3 sm:px-3" : "pixel-panel rounded-3xl p-6"}>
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
              account={userName ? <button className="mq-btn mq-btn--secondary mq-notch !min-h-[36px] !px-3 !py-1 text-xs" onClick={() => void signOut()}>Log out</button> : <SignInControls compact provider={authProvider} loading={sessionLoading} draft={userNameDraft} onDraft={setUserNameDraft} onSignIn={() => void signIn()} />}
            />
          ) : (
            <>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.35em] text-gold-300">Quest Coder</p>
                  <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-5xl">Choose your next quest</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-stone-300 sm:text-base">Check your character sheet, explore the world map, or take a quest from the board. The code editor opens when your quest begins.</p>
                </div>
                {/* Fixed width and height, so the page doesn't jump when the save finishes loading (CLS). */}
                <div className="flex min-h-[66px] items-center rounded-2xl border border-white/10 bg-white/5 p-3 lg:w-[24rem] lg:flex-none">
                  {sessionLoading && !userName ? (
                    <p className="m-0 text-sm text-gold-200" role="status" data-testid="session-loading">Loading save…</p>
                  ) : userName ? (
                    <div className="flex flex-wrap items-center gap-3"><span className="text-sm text-stone-300">Signed in as <b className="text-gold-200">{userName}</b></span><button className="control" onClick={() => void signOut()}>Log out</button></div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2"><SignInControls provider={authProvider} loading={sessionLoading} draft={userNameDraft} onDraft={setUserNameDraft} onSignIn={() => void signIn()} /></div>
                  )}
                </div>
              </div>
              <nav className="mt-5 flex flex-wrap gap-2 text-sm" aria-label="Quest Coder primary surfaces">
                <button className={surface === "hub" ? "rounded-xl bg-gold-300 px-3 py-2 font-bold text-stone-950" : "control"} onClick={() => setSurface("hub")}>Hub</button>
                <button className={surface === "profile" ? "rounded-xl bg-gold-300 px-3 py-2 font-bold text-stone-950" : "control"} onClick={() => setSurface("profile")}>Profile</button>
                <button className={surface === "campaigns" || surface === "campaignDetail" ? "rounded-xl bg-gold-300 px-3 py-2 font-bold text-stone-950" : "control"} onClick={() => setSurface("campaigns")}>Campaign</button>
                <button className={surface === "questions" ? "rounded-xl bg-gold-300 px-3 py-2 font-bold text-stone-950" : "control"} onClick={() => setSurface("questions")}>Questions</button>
                <button className="control" onClick={() => setSurface("solve")}>Solve</button>
              </nav>
            </>
          )}
          {sessionLoading && surface === "solve" ? <p className="mt-2 text-xs text-gold-200" role="status" data-testid="session-loading">Loading save…</p> : null}
          {sessionError ? <p className="mt-2 text-xs text-ruby-200" role="alert">{sessionError}</p> : null}
        </header>

        {surface === "hub" ? (
          <section className="space-y-5" aria-label="Town hub">
            <div className="pixel-dialogue flex items-center gap-4 p-4">
              <div className="mq-note-card grid h-14 w-14 flex-none place-items-center p-1"><PixelSprite name="knight" scale={3} /></div>
              <div><h2 className="text-lg font-black text-[var(--mq-gold)]">Sir Patience, your guide</h2><p className="mt-1 text-sm text-stone-200">“Pick a quest from the board, brave coder. Your code editor opens when the quest begins.”</p></div>
            </div>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
              <div className="space-y-4">
                <CharacterSheet character={{ name: userName, xp: progress.rewards.xp, shards: progress.rewards.shards, gold: progress.rewards.gold, questsCleared: CHALLENGES.filter((challenge) => progress.cleared[challenge.id]).length, questsTotal: CHALLENGES.length, bossesLabel: statBar.label, rematchesDue: dueReviews.length }} onOpenProfile={() => setSurface("profile")} />
                <button className="pixel-button mq-note-card w-full p-5 text-left" onClick={() => selectChallenge(activeChallenge.id)}><b className="flex items-center gap-2"><PixelSprite name="sword" scale={2} />Continue Last Quest</b><p className="mt-1 text-sm text-emerald-100">{activeChallenge.title} · pick up where you left off</p></button>
              </div>
              <div className="min-w-0 space-y-5">
                <WorldMap regions={hubRegions} onOpenRegion={openCampaign} onOpenBoss={selectChallenge} />
                <QuestBoard regionTitle={hubPack.title} quests={hubQuests} boss={hubBoss} onOpen={selectChallenge} />
              </div>
            </div>
          </section>
        ) : surface === "profile" ? (
          <section className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <div className="lg:col-span-2">
                <div className="mt-4 grid gap-2 text-sm sm:grid-cols-4">
                  <Metric label="Streak/rating" value={`${topicStats[0]?.streak ?? 0}/${topicStats[0]?.rating ?? 1000}`} />
                  <Metric label="Bosses defeated" value={statBar.label} />
                  <Metric label="Active quest" value={activeChallenge.title} />
                  <Metric label="Boss" value={bossUnlocked ? "unlocked" : "locked"} />
                  <Metric label="Reviews due" value={`${dueReviews.length}`} />
                  <Metric label="XP" value={`${progress.rewards.xp}`} />
                  <Metric label="Shards" value={`${progress.rewards.shards}`} />
                </div>
                <StatBar stat={statBar} />
            </div>
            <div className="rounded-3xl border border-gold-300/20 bg-stone-950/80 p-5"><h2 className="text-2xl font-black">Profile save file</h2><p className="mt-2 text-stone-300">{userName ?? "Guest"} · {progress.rewards.xp} XP · {progress.rewards.shards} Shards · {dueReviews.length} reviews due</p><div className="mt-4 grid gap-2 sm:grid-cols-2"><Metric label="Bosses defeated" value={statBar.label} /><Metric label="Attempts logged" value={`${Object.values(progress.attempts).flat().length}`} /></div><div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3"><h3 className="font-bold">Recent attempts</h3><div className="mt-2 space-y-2 text-xs">{Object.values(progress.attempts).flat().slice(0, 4).length ? Object.values(progress.attempts).flat().slice(0, 4).map((attempt) => <p key={attempt.id} className="rounded-xl bg-stone-950/70 p-2">{attempt.challengeId} · {attempt.status} · {attempt.solutionAssisted ? "solution-assisted" : "unassisted"}</p>) : <p className="text-stone-400">No attempts logged yet.</p>}</div></div><div className="mt-4 rounded-2xl border border-amethyst-300/20 bg-amethyst-300/5 p-3"><h3 className="font-bold">Review reminders</h3><p className="mt-1 text-sm text-stone-300">{dueReviews.length ? `${dueReviews.length} rematch queued.` : "No reviews due. Beat a boss to start spaced rematches."}</p></div></div>
            <div className="space-y-4"><RewardPanel rewards={progress.rewards} onSpend={() => void progressAction("unlock_shop_preview")} /></div>
          </section>
        ) : surface === "campaigns" ? (
          <section className="grid gap-4 lg:grid-cols-2">
            {PACKS.map((pack) => { const cleared = [...pack.quests, pack.boss].filter((challenge) => progress.cleared[challenge.id]).length; const total = pack.quests.length + 1; const bossOpen = pack.boss.unlock.requiresQuestIds.every((id) => progress.cleared[id]); const reviewDue = dueReviews.some((item) => item.pack.slug === pack.slug); return <button key={pack.slug} className="mq-legacy-panel rounded-3xl p-5 text-left hover:bg-amethyst-300/10" onClick={() => openCampaign(pack.slug)}><div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.3em] text-amethyst-300">Region</p><h2 className="mt-2 text-2xl font-black">{pack.title}</h2></div><div className="mq-note-card grid h-14 w-14 place-items-center p-1" aria-hidden="true"><PixelSprite name="tree" scale={3} /></div></div><p className="mt-2 text-sm text-stone-300">{pack.metadata.shortDescription}</p><div className="mt-4 flex flex-wrap gap-2 text-xs"><StatusPill label={`${cleared}/${total} cleared`} tone="cyan" /><StatusPill label={bossOpen ? "boss gate open" : "boss gate locked"} tone={bossOpen ? "gold" : "muted"} />{reviewDue ? <StatusPill label="review due" tone="purple" /> : null}</div><p className="mt-3 text-xs text-stone-400">Concepts: {pack.concepts.join(" · ")}</p></button>; })}
          </section>
        ) : surface === "campaignDetail" ? (
          <section className="mq-legacy-panel rounded-3xl p-5"><div className="mb-5 flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-[0.3em] text-amethyst-300">Region route</p><h2 className="mt-2 text-3xl font-black">{selectedPack.title}</h2><p className="mt-2 max-w-3xl text-sm text-stone-300">{selectedPack.metadata.shortDescription}</p><div className="mt-3 flex flex-wrap gap-2 text-xs">{selectedPack.concepts.map((concept) => <StatusPill key={concept} label={concept} tone="purple" />)}</div></div><button className="control" onClick={() => setSurface("campaigns")}>Back to campaigns</button></div><div className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">{[...selectedPack.quests, selectedPack.boss].map((challenge) => { const full = CHALLENGE_BY_ID[challenge.id]; const locked = full ? !isUnlocked(full, progress) : false; const cleared = Boolean(progress.cleared[challenge.id]); const isBoss = challenge.id === selectedPack.boss.id; const reviewDue = dueReviews.some((item) => item.record.bossId === challenge.id); const status = reviewDue ? "review due" : cleared ? "cleared" : locked ? "locked" : isBoss ? "boss" : "available"; return <button key={challenge.id} className={`rounded-2xl border p-4 text-left transition ${locked ? "cursor-not-allowed opacity-60" : "hover:-translate-y-0.5"} ${isBoss ? "firewall-gate" : "mq-note-card"}`} onClick={() => selectChallenge(challenge.id)} disabled={locked} title={locked ? LOCKED_REASON : undefined}><div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[0.25em] text-stone-400">{isBoss ? "Boss gate" : `Quest ${challenge.order ?? ""}`}</p><h3 className="mt-2 font-bold">{challenge.title}</h3></div><div className="grid h-10 w-10 flex-none place-items-center" aria-hidden="true"><PixelSprite name={isBoss ? "castle" : locked ? "lock" : cleared ? "check" : "scroll"} scale={isBoss ? 3 : 3} /></div></div><p className="mt-2 text-xs text-stone-400">{challenge.brief}</p><div className="mt-3 flex flex-wrap gap-2"><StatusPill label={status} tone={reviewDue ? "purple" : cleared ? "green" : locked ? "muted" : isBoss ? "pink" : "cyan"} />{isBoss ? <StatusPill label={locked ? "boss gate locked" : "boss gate open"} tone={locked ? "muted" : "gold"} /> : null}</div></button>; })}</div></section>
        ) : surface === "questions" ? (
          <section className="rounded-3xl border border-white/10 bg-stone-950/80 p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-black">Questions list</h2><p className="text-sm text-stone-400">Select a question to open the focused solve screen.</p></div><div className="flex flex-wrap gap-2 text-xs">{(["All", "Available", "Cleared", "Review", "Boss"] as QuestionFilter[]).map((filter) => <button key={filter} className={questionFilter === filter ? "rounded-xl bg-gold-300 px-3 py-2 font-bold text-stone-950" : "control"} onClick={() => setQuestionFilter(filter)}>{filter}</button>)}</div></div><div className="grid gap-3 md:grid-cols-2">{CHALLENGES.filter((challenge) => { const locked = !isUnlocked(challenge, progress); const cleared = Boolean(progress.cleared[challenge.id]); const reviewDue = dueReviews.some((item) => item.record.bossId === challenge.id); if (questionFilter === "Available") return !locked && !cleared && !challenge.isBoss; if (questionFilter === "Cleared") return cleared; if (questionFilter === "Review") return reviewDue; if (questionFilter === "Boss") return challenge.isBoss; return true; }).map((challenge) => { const locked = !isUnlocked(challenge, progress); const cleared = Boolean(progress.cleared[challenge.id]); const reviewDue = dueReviews.some((item) => item.record.bossId === challenge.id); const status = reviewDue ? "review due" : cleared ? "cleared" : locked ? "locked" : challenge.isBoss ? "boss" : "available"; return <button key={challenge.id} className={`rounded-2xl border border-white/10 bg-white/5 p-4 text-left ${locked ? "cursor-not-allowed opacity-60" : "hover:border-gold-300"}`} onClick={() => selectChallenge(challenge.id)} disabled={locked} title={locked ? LOCKED_REASON : undefined}><b>{challenge.title}</b><p className="mt-1 text-xs text-stone-400">{challenge.packTitle} · {(progress.attempts[challenge.id] ?? []).length} attempts</p><div className="mt-3 flex flex-wrap gap-2"><StatusPill label={status} tone={reviewDue ? "purple" : cleared ? "green" : locked ? "muted" : challenge.isBoss ? "pink" : "cyan"} />{challenge.packConcepts.slice(0, 2).map((concept) => <StatusPill key={concept} label={concept} tone="purple" />)}</div></button>; })}</div></section>
        ) : (
          <section className="one-question-workspace relative min-h-[calc(100vh-4rem)] pb-20 xl:min-h-0 xl:pb-0" aria-label="Full-screen compiler workspace">
            <section ref={solveRowRef} inert={questNotebookOpen && notebookDocked ? true : undefined} className="mq-solve-grid grid grid-cols-1 gap-3" style={{ ["--log-w" as string]: `${logWidth}px` }} aria-label="Code editor">
              <div className="mq-solve-main relative flex min-w-0 flex-col gap-3">
                {bossIntro && activeChallenge.isBoss ? <BossIntro title={activeChallenge.title.replace(/^Boss:\s*/, "")} brief={activeChallenge.brief} onDone={() => setBossIntro(false)} /> : null}
                <ActionBar
                  title={activeChallenge.title}
                  isBoss={activeChallenge.isBoss}
                  disabled={sessionLoading || isRunning || isActiveLocked || !userName}
                  running={isRunning}
                  resetConfirmOpen={resetConfirmOpen}
                  onAskReset={() => setResetConfirmOpen(true)}
                  onReset={() => { setCode(activeChallenge.starterCode); setResetConfirmOpen(false); }}
                  onKeep={() => setResetConfirmOpen(false)}
                  onRun={() => void submit("run")}
                  onSubmit={() => void submit("submit")}
                />
                <CodeEditor gutterRef={gutterRef} textareaRef={textareaRef} lineCount={code.split("\n").length} replayLine={editorReplayLine}>
                  <textarea ref={textareaRef} aria-label="Python solution editor" className="mq-editor-input min-h-[max(16rem,calc(100dvh-15.25rem))] resize-none bg-transparent font-mono text-sm leading-6 outline-none [font-feature-settings:'liga'_0,'calt'_0]" spellCheck={false} wrap="off" value={code} onChange={(event) => { editorGenerationRef.current += 1; setCode(event.target.value); }} onKeyDown={handleEditorKeyDown} onScroll={(event) => { if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop; }} />
                </CodeEditor>
              </div>
              <ResizeHandle rowRef={solveRowRef} width={logWidth} onChange={changeLogWidth} />
              <CombatLog
                statusLabel={result?.execution.mode ? (resultMatchesCode ? `${result.execution.mode} suite` : "previous run") : runError ? "runner message" : "waiting for run"}
                statusGood={Boolean(result?.passed && resultMatchesCode)}
                replayLabel={result?.execution.replayCaseId ? `animation ${result.execution.replayCaseId}` : null}
                attemptsCount={activeAttempts.length}
                onOpenSubmissions={() => { setQuestNotebookOpen(true); setSolveTab("Log"); }}
                headerAction={logView === "animation" ? <button type="button" className="mq-btn mq-btn--wood mq-notch !min-h-[36px] !px-3 !py-1 text-xs" onClick={() => { setPlaying(false); setLogView("cases"); }}>Back to cases</button> : null}
                notices={<>
                  {!userName ? <p className="mq-notice-line mq-notice-line--gold" data-testid="signed-out-prompt"><b>Sign in to run code.</b> {authProvider === "supabase" ? "Use Sign in with Google in the top bar" : "Enter a display name in the top bar"}; your drafts and clears are saved to that account.</p> : isActiveLocked ? <p className="mq-notice-line"><PixelSprite name="lock" scale={2} /> This quest is locked. {LOCKED_REASON}.</p> : null}
                  {runError ? <p className="mq-notice-line mq-notice-line--sapphire" role="alert">{runError}</p> : null}
                  {result && !resultMatchesCode ? <p className="mq-notice-line mq-notice-line--amethyst" role="status"><b>Previous run.</b> The editor has changed; run the current code to refresh this result.</p> : null}
                  {result?.passed && result.execution.mode === "run" && resultMatchesCode ? <p className="mq-notice-line mq-notice-line--emerald" role="status"><b>Basic checks passed.</b> Submit all to clear this quest and unlock the next stage.</p> : null}
                </>}
              >
                {logView === "animation" && replay && !resultMatchesCode ? (
                  <p className="mq-notice-line mq-notice-line--amethyst" role="status" data-testid="replay-paused"><b>Replay paused: code changed.</b> Run again to replay this quest line by line.</p>
                ) : logView === "animation" && replay ? (
                  <ReplayView stacked showTrace={false} stairs={stairsScene} stairsFrames={stairsFrames} events={events} replay={replay} stale={false} caseLabel={replayCaseLabel} playback={playback} activeReadIndex={activeReadIndex} vars={latestVars} mode={sceneMode} ranSource={ranSource} activeLine={activeLine} activeEvent={activeEvent} />
                ) : (
                  <>
                    {result ? <ResultSummary result={result} onHint={() => { setQuestNotebookOpen(true); setSolveTab("Hints"); }} /> : null}
                    {result ? <CasesPanel result={result} /> : <p className="m-0 text-sm text-[var(--mq-textMuted)]">Run basic cases or submit the full suite. Open the Quest Notebook for the prompt, examples, hints, or solution gate.</p>}
                    {result?.replay && resultMatchesCode ? <button type="button" className="mq-btn mq-btn--secondary mq-notch mt-3 !min-h-[40px] text-sm" onClick={() => { setCursor(0); setLogView("animation"); }}>View Animation</button> : null}
                  </>
                )}
              </CombatLog>
            </section>

            <RewardToasts grant={toastGrant} skillName={activePack.rewards?.skill?.name} />
            <LevelUpToast levelUp={levelUp?.info ?? null} delayMs={levelUp?.delayMs ?? 0} stackCount={levelUp?.stackCount ?? 0} />
            {finale ? <BossFinale finale={finale} onDone={() => { setFinale(null); moveToNextQuest(); }} /> : null}
            {result?.passed && result.execution.mode === "submit" && resultMatchesCode && !finale ? <div inert={questNotebookOpen && notebookDocked ? true : undefined} className="fixed bottom-24 left-1/2 z-40 w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2" data-testid="completion-floating-panel"><CompletionMoment showFireworks={passMoment} reward={recentReward} isBoss={activeChallenge.isBoss} assisted={completionAssistance} nextTitle={nextChallenge?.title ?? null} onNext={moveToNextQuest} /></div> : null}

            <button ref={notebookToggleRef} tabIndex={questNotebookOpen && notebookDocked ? -1 : 0} className="quest-notebook-toggle mq-btn mq-btn--primary mq-notch fixed bottom-5 right-3 z-[55] sm:right-5" aria-label={questNotebookOpen ? "Close quest notebook" : "Open quest notebook"} aria-expanded={questNotebookOpen} aria-controls="quest-notebook-dialog" aria-keyshortcuts={qShortcut ? "Q" : undefined} title={qShortcut ? "Quest Notebook (Q)" : "Quest Notebook"} onClick={() => setQuestNotebookOpen((value) => !value)}><span className="inline-flex items-center gap-2"><PixelSprite name="scroll" scale={2} />Quest Notebook{qShortcut ? <kbd className="mq-kbd" aria-hidden="true">Q</kbd> : null}</span></button>

            {questNotebookOpen ? (
              <QuestJournal
                dialogRef={notebookRef}
                onKeyDown={handleNotebookKeyDown}
                title={activeChallenge.title}
                subtitle={`${activePack.title} · ${isActiveLocked ? "locked" : activeChallenge.isBoss ? "boss fight" : "available"}`}
                onClose={closeNotebook}
                path={journalPath}
                onSelect={selectChallenge}
                tabs={SOLVE_TABS}
                activeTab={solveTab}
                tabRefs={tabRefs}
                onTab={(tab) => { if (tab !== "Solution") setSolutionConfirmOpen(false); setSolveTab(tab as SolveTab); }}
                docked={notebookDocked}
                layout={userName ? progress.notebookLayout : guestLayout}
                onLayoutCommit={commitNotebookLayout}
                footer={
                  <label className="mq-switch">
                    <input type="checkbox" checked={qShortcut} onChange={(event) => changeQShortcut(event.target.checked)} />
                    <span>Press <kbd className="mq-kbd mq-kbd--ink">Q</kbd> to open and close this notebook</span>
                    <span className="mq-switch__state" aria-hidden="true">{qShortcut ? "On" : "Off"}</span>
                  </label>
                }
              >
                {solveTab === "Question" ? <ProblemDetails challenge={activeChallenge} attempts={activeAttempts.length} helpUsed={progress.hintsOpened[activeChallenge.id] ?? 0} /> : null}
                {solveTab === "Notes" ? <NotesPanel questTitle={activeChallenge.title} value={(userName ? progress.notes : guestNotes)[activeChallenge.id] ?? ""} status={userName ? saveStatus : "local"} onChange={(value) => updateNote(activeChallenge.id, value)} /> : null}
                {solveTab === "Hints" ? <HintsPanel opened={revealed.hints[activeChallenge.id] ?? []} total={activeChallenge.hints?.length ?? 0} signedIn={userName !== null} xpShare={activePack.rewards?.xp?.hintAssistedMultiplier ?? 1} onReveal={() => void progressAction("open_hint", activeChallenge.id)} /> : null}
                {solveTab === "Solution" ? <SolutionGate solution={revealed.solutions[activeChallenge.id]} signedIn={userName !== null} xpShare={activePack.rewards?.xp?.solutionAssistedMultiplier ?? 0.5} confirming={solutionConfirmOpen} onAskConfirm={() => setSolutionConfirmOpen(true)} onCancel={() => setSolutionConfirmOpen(false)} onReveal={() => { void progressAction("open_solution", activeChallenge.id); setSolutionConfirmOpen(false); }} /> : null}
                {solveTab === "Log" ? <StoneTray><div className="space-y-4">{runError ? <p className="mq-notice-line mq-notice-line--sapphire">{runError}</p> : null}<CasesPanel result={result} /><AttemptHistory attempts={activeAttempts} /></div></StoneTray> : null}
              </QuestJournal>
            ) : null}
          </section>
        )}
      </section>
    </main>
  );
}

type ReviewItem = { pack: Pack; record: ReviewRecord; isDue: boolean; isSnoozed: boolean };
function toHubQuest(challenge: Challenge, progress: ProgressState, reviewDue: boolean): HubQuest {
  const locked = !isUnlocked(challenge, progress);
  const cleared = Boolean(progress.cleared[challenge.id]);
  const state = reviewDue ? "review" : cleared ? "cleared" : locked ? "locked" : "available";
  const required = challenge.unlock.requiresQuestIds.length;
  const lockedReason = challenge.isBoss ? `Clear all ${required} quests to open the gate` : LOCKED_REASON;
  return { id: challenge.id, title: challenge.title, brief: challenge.brief, xp: challenge.rewards?.xp ?? 0, gold: challenge.rewards?.gold ?? 0, shards: challenge.rewards?.shards ?? 0, isBoss: challenge.isBoss, state, lockedReason: locked ? lockedReason : undefined };
}
function isUnlocked(challenge: Challenge, progress: ProgressState) { return challenge.unlock.requiresQuestIds.every((id) => progress.cleared[id]); }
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
type TopicStat = { topic: string; defeated: number; attempts: number; hints: number; solutions: number; streak: number; rating: number };
function buildTopicStats(progress: ProgressState): TopicStat[] {
  const byTopic: Record<string, TopicStat> = {};
  for (const pack of PACKS) {
    const topic = pack.concepts[0] ?? pack.title;
    byTopic[topic] ??= { topic, defeated: 0, attempts: 0, hints: 0, solutions: 0, streak: 0, rating: 1000 };
    if (progress.cleared[pack.boss.id]) byTopic[topic].defeated += 1;
    const review = progress.reviews[pack.slug];
    if (review) { byTopic[topic].streak += review.streak; byTopic[topic].rating = Math.max(byTopic[topic].rating, review.rating); }
  }
  for (const attempts of Object.values(progress.attempts)) for (const attempt of attempts) {
    const challenge = CHALLENGE_BY_ID[attempt.challengeId];
    const topic = challenge?.packConcepts[0] ?? "mixed";
    byTopic[topic] ??= { topic, defeated: 0, attempts: 0, hints: 0, solutions: 0, streak: 0, rating: 1000 };
    byTopic[topic].attempts += 1;
    byTopic[topic].hints += attempt.hintCount;
    if (attempt.solutionAssisted) byTopic[topic].solutions += 1;
  }
  return Object.values(byTopic);
}


function buildStatBar(progress: ProgressState): StatBarData {
  const totalBosses = PACKS.length;
  const defeated = PACKS.filter((pack) => progress.cleared[pack.boss.id]).length;
  const percent = Math.round((defeated / Math.max(1, totalBosses)) * 100);
  return { label: `${defeated}/${totalBosses} bosses defeated`, percent, detail: `${progress.rewards.xp} XP · ${progress.rewards.shards} Shards · ${Object.values(progress.attempts).flat().length} attempts logged` };
}
