# Archived docs

Kept for history. They describe code, designs or plans that are no longer on `main`; don't follow them. Screenshots they mention stay in `docs/`.

- `CLIMBING_STAIRS_QUEST_DRAFT.md`: original Forest draft, marked superseded when the questline was re-storied. Replaced by `content/server/forest-of-patience-climbing-stairs.json`, `docs/FOREST_QUEST_INTROS.md`, `docs/FOREST_CONTINUITY.md`.
- `CYBERPUNK_BIT_AESTHETIC.md`: Cyberpunk Bit visual direction; no Cyberpunk Bit code remains in `app/`, `components/` or `lib/`. Replaced by `docs/MEDIEVAL_REDESIGN.md`.
- `CYBERPUNK_BIT_MILESTONE_PLAN.md`: roadmap for the same removed theme. Replaced by `docs/MEDIEVAL_REDESIGN.md`.
- `CYBERPUNK_BIT_FINAL_REGRESSION.md`: QA record of the removed theme. Replaced by `docs/MEDIEVAL_REDESIGN.md` and the local checks in `ARCHITECTURE.md`.
- `SPRINT16_FINAL_UI_QA.md`: QA of the Cyberpunk Bit hub (Profile / Campaign / Questions / Continue Last Quest); the app now opens on the medieval world map (`components/hub/home-view.tsx`). Replaced by `docs/MEDIEVAL_REDESIGN.md`.
- `UI_UX_FLOW_AND_AESTHETIC.md`: Cyberpunk Bit flow and colour system. Replaced by `docs/MEDIEVAL_REDESIGN.md`.
- `UI_UX_REDESIGN_BRIEF.md`: Sprint 10 brief for the Cyberpunk Bit redesign. Replaced by `docs/MEDIEVAL_REDESIGN.md`.
- `UI_UX_SPRINT_PLAN.md`: sprint plan for that redesign. Replaced by `docs/MEDIEVAL_REDESIGN.md`.
- `FRONTEND_REDESIGN_PRD.md`: three-choice hub PRD, superseded by the world-map UI. Replaced by `docs/MEDIEVAL_REDESIGN.md`.
- `ONE_QUESTION_FEATURE_AUDIT_PLAN.md`: plan for a single active problem in the Cyberpunk Bit shell; `main` ships seven packs (`lib/public-packs.ts`). Replaced by `ARCHITECTURE.md`, `docs/ADDING_A_REGION.md`.
- `ONE_QUESTION_WORKSPACE_COMPLETION.md`: completion record for that plan; its `smoke:cyberpunk-*` scripts no longer exist in `package.json`. Replaced by `ARCHITECTURE.md`.
- `MILESTONES.md`: original gates around a "Timequake" boss that was never built (no Timequake in the code). Replaced by `ARCHITECTURE.md`, `docs/LATER_FEATURES.md`.
- `SPRINT_PLAN.md`: original sprint 0–8 plan from the PRD. Replaced by `ARCHITECTURE.md`, `docs/LATER_FEATURES.md`.
- `SPRINTS_AND_MILESTONES.md`: sprint 0–9 delivery plan (linked-list scene, etc.), not the current plan. Replaced by `ARCHITECTURE.md`, `docs/LATER_FEATURES.md`.
- `TIMELINE_RETENTION_POLICY.md`: Sprint 7 policy saying saved code lives in localStorage; saves are server-side now (`lib/progress-store.ts`, `docs/DATABASE_SCHEMA.md`). Replaced by `docs/timeline-format.md` and `ARCHITECTURE.md`.
- `TRUSTED_CLIMBING_STAIRS_SLICE.md`: one-campaign slice contract (old quest structure, 210 XP / 1 Shard total, anonymous-only persistence). Replaced by the progression and result contracts in `ARCHITECTURE.md`.
