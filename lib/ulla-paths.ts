import { clamp01 } from "./story-beats.ts";

/** Tiny, authored teaching examples only. Never used to grade or replay a submission. */
export function ullaRoutes(rows: number, position: number): string[] {
  if (!Number.isInteger(rows) || rows < 0 || rows > 6 || !Number.isInteger(position) || position < 0 || position > rows) return [];
  const routes: string[] = [];
  const walk = (route: string, rights: number) => {
    if (route.length === rows) { if (rights === position) routes.push(route); return; }
    walk(route + "L", rights); walk(route + "R", rights + 1);
  };
  walk("", 0);
  return routes;
}
export function ullaRouteNodes(route: string): { row: number; position: number }[] {
  let position = 0;
  return [{ row: 0, position }, ...[...route].map((move, i) => ({ row: i + 1, position: position += move === "R" ? 1 : 0 }))];
}
export function ullaMapPose(action: string, progress: number) {
  const u = clamp01(progress), rows = action === "cave-six" ? 6 : 2, position = rows / 2;
  const routes = ullaRoutes(rows, position);
  const route = action === "route-left" ? "LR" : action === "route-right" || action === "notebook" ? "RL" : action === "cave-six" ? routes[0] : "";
  const nodes = ullaRouteNodes(route);
  const travel = Math.min(1, u / .8) * (nodes.length - 1), segment = Math.min(Math.max(0, nodes.length - 2), Math.floor(travel));
  return { rows, position, route, nodes, count: routes.length, segment, fraction: travel - segment, u };
}
