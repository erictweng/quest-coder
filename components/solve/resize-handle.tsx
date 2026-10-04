import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

export const LOG_WIDTH_DEFAULT = 448;
export const LOG_WIDTH_MIN = 288;
const KEY_STEP = 32;

/** Largest log width that still leaves the editor at least 45% of the row. */
export function maxLogWidth(rowWidth: number) {
  return Math.max(LOG_WIDTH_MIN, Math.floor(rowWidth * 0.55));
}

export function clampLogWidth(width: number, rowWidth: number) {
  return Math.round(Math.min(maxLogWidth(rowWidth), Math.max(LOG_WIDTH_MIN, width)));
}

/**
 * Vertical drag bar between the editor and the combat log. Horizontal only: drag, or focus it and use
 * the arrow keys (Home/End jump to the limits, Enter resets). Double-click also resets.
 */
export function ResizeHandle({ rowRef, width, onChange }: { rowRef: RefObject<HTMLElement | null>; width: number; onChange: (width: number) => void }) {
  const dragging = useRef(false);
  const rowWidth = () => rowRef.current?.getBoundingClientRect().width ?? 1280;
  const fromPointer = (clientX: number) => {
    const row = rowRef.current?.getBoundingClientRect();
    if (!row) return;
    onChange(clampLogWidth(row.right - clientX - 6, row.width));
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    document.body.classList.add("mq-resizing");
    event.preventDefault();
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => { if (dragging.current) fromPointer(event.clientX); };
  const stop = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    document.body.classList.remove("mq-resizing");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const total = rowWidth();
    const next = {
      ArrowLeft: width + KEY_STEP,
      ArrowRight: width - KEY_STEP,
      Home: maxLogWidth(total),
      End: LOG_WIDTH_MIN,
      Enter: LOG_WIDTH_DEFAULT
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(clampLogWidth(next, total));
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize editor and combat log"
      aria-valuemin={LOG_WIDTH_MIN}
      aria-valuemax={maxLogWidth(rowWidth())}
      aria-valuenow={width}
      aria-valuetext={`Combat log ${width} pixels wide`}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      className="mq-resize-handle"
      data-testid="log-resize-handle"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={() => onChange(clampLogWidth(LOG_WIDTH_DEFAULT, rowWidth()))}
      onKeyDown={onKeyDown}
    >
      <span aria-hidden="true" className="mq-resize-handle__grip" />
    </div>
  );
}
