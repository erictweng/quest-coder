"use client";
import { useMemo } from "react";
import { StoryStrip } from "./story-strip";
import { FestivalPicture } from "./island-festival-picture";
import { FESTIVAL_ARRIVAL, FESTIVAL_DEPARTURE } from "../../lib/island-festival";
import "./island-festival.css";
export function FestivalCinematic({ mode, onDone }: { mode: "arrival" | "departure"; onDone: () => void }) {
  const scenes = mode === "arrival" ? FESTIVAL_ARRIVAL : FESTIVAL_DEPARTURE;
  const beats = useMemo(() => scenes.map((scene,i) => ({ picture: `dock:${i}`, caption: scene.caption, ms: scene.ms })), [scenes]);
  return <div className="mq-festival-cinematic" data-testid={`festival-${mode}`}><StoryStrip forceOverlay title={mode === "arrival" ? "Island arrival" : "Setting sail"} beats={beats} sceneControls onDone={onDone} renderPicture={(index,u)=><FestivalPicture id="dock" index={index} scene={scenes[index]} u={u}/>} /></div>;
}
