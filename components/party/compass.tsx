"use client";

/**
 * The party compass: the READY / START button on the map, drawn as a brass compass (Eric's pick over the pirate-map
 * word). `idle` = nothing to do yet (needle wanders), `ready` = you pressed READY (needle north, rim lit),
 * `start` = the leader can START (gold rim, needle points at the party's region). The needle only moves with
 * motion allowed (app/medieval.css); under reduced motion it rests.
 */
export type CompassState = "idle" | "ready" | "start";

export function Compass({ state }: { state: CompassState }) {
  return (
    <span className={`mq-compass is-${state}`} aria-hidden="true" data-testid="party-compass" data-state={state}>
      <svg viewBox="0 0 128 128" shapeRendering="crispEdges">
        <circle className="mq-compass__glow" cx="64" cy="64" r="60" fill="none" stroke="#F1C85A" strokeWidth="10" />
        <circle className="mq-compass__rim" cx="64" cy="64" r="56" fill="#8A6A2B" stroke="#5C4418" strokeWidth="6" />
        <circle cx="64" cy="64" r="48" fill="#B98F3C" />
        <circle className="mq-compass__face" cx="64" cy="64" r="42" fill="#E4CD9C" stroke="#5C4418" strokeWidth="3" />
        <g fill="#5C4418">
          <rect x="62" y="24" width="4" height="10" /><rect x="62" y="94" width="4" height="10" />
          <rect x="24" y="62" width="10" height="4" /><rect x="94" y="62" width="10" height="4" />
          <rect x="36" y="36" width="4" height="4" /><rect x="88" y="36" width="4" height="4" />
          <rect x="36" y="88" width="4" height="4" /><rect x="88" y="88" width="4" height="4" />
        </g>
        <text x="64" y="22" textAnchor="middle" fontFamily="var(--mq-font)" fontWeight="700" fontSize="13" fill="#9E1F2A">N</text>
        <text x="64" y="115" textAnchor="middle" fontFamily="var(--mq-font)" fontWeight="700" fontSize="12" fill="#5C4418">S</text>
        <text x="16" y="68" textAnchor="middle" fontFamily="var(--mq-font)" fontWeight="700" fontSize="12" fill="#5C4418">W</text>
        <text x="113" y="68" textAnchor="middle" fontFamily="var(--mq-font)" fontWeight="700" fontSize="12" fill="#5C4418">E</text>
        <g className="mq-compass__needle">
          <polygon points="64,30 70,64 58,64" fill="#C21E29" />
          <polygon points="64,98 70,64 58,64" fill="#F7F1E1" stroke="#5C4418" strokeWidth="2" />
        </g>
        <circle cx="64" cy="64" r="6" fill="#5C4418" /><circle cx="64" cy="64" r="3" fill="#F1C85A" />
      </svg>
    </span>
  );
}
