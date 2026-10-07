"use client";

import { useEffect, useRef } from "react";
import { PixelSprite } from "../medieval/sprites";
import type { StartChoice } from "../../lib/tutorial-island";

/**
 * First login, new players only: Tutorial Island (recommended for beginners) or jump right in (the Forest).
 * Same parchment card as the boss finale; both paths stay open afterwards (the island is on the map and in Campaigns,
 * the Forest is never locked behind it).
 */
export function StartChoiceCard({ playerName, islandName, islandLabel, forestTitle, busy, onChoose }: {
  playerName: string;
  islandName: string;
  islandLabel: string;
  forestTitle: string;
  busy: boolean;
  onChoose: (choice: StartChoice) => void;
}) {
  const firstRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { firstRef.current?.focus(); }, []);
  return (
    <div className="mq-finale-backdrop" data-testid="start-choice">
      <div className="mq-finale mq-start mq-panel mq-panel--parchment" role="dialog" aria-modal="true" aria-labelledby="start-title" aria-describedby="start-note">
        <p className="mq-finale__step">Welcome, {playerName}</p>
        <h2 id="start-title" className="mq-finale__title">Where do you want to start?</h2>
        <div className="mq-start__opts">
          <button ref={firstRef} type="button" className="mq-start__opt mq-start__opt--island" disabled={busy} onClick={() => onChoose("island")}
            aria-labelledby="start-island-name start-island-chip" aria-describedby="start-island-desc">
            <span className="mq-start__art" aria-hidden="true"><PixelSprite name="banner" scale={5} /></span>
            <span className="mq-start__body">
              <b id="start-island-name">{islandName}</b>
              <span id="start-island-chip" className="mq-start__chip">{islandLabel}</span>
              <span id="start-island-desc">Never written code before? Small quests with most of the code written for you, then a boss you write yourself.</span>
            </span>
          </button>
          <button type="button" className="mq-start__opt" disabled={busy} onClick={() => onChoose("forest")} aria-labelledby="start-forest-name" aria-describedby="start-forest-desc">
            <span className="mq-start__art" aria-hidden="true"><PixelSprite name="tree" scale={5} /></span>
            <span className="mq-start__body">
              <b id="start-forest-name">Jump right in</b>
              <span id="start-forest-desc">Head straight to the {forestTitle.replace(/^[^:]*:\s*/, "")}. The first region, for players who already know a little Python.</span>
            </span>
          </button>
        </div>
        <p id="start-note" className="mq-start__note">You can switch any time: both are on the map and in Campaigns.</p>
      </div>
    </div>
  );
}
