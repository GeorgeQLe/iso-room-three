import type { GridPoint, LayoutDocument } from "iso-room-schema";
import { describe, expect, it } from "vitest";
import { IsoRoomThreeEngine, createEmptyLayout, findPath } from "../packages/engine/src/index.js";

describe("Three engine behavior", () => {
  it("maps logical grid coordinates independently of render meshes", () => {
    const engine = new IsoRoomThreeEngine(createEmptyLayout(4, 4));
    const world = engine.gridToWorld({ x: 2, y: 4 }, 8);
    world.x = 2.1; world.z = 3.9;
    expect(engine.worldToGrid(world)).toEqual({ x: 2, y: 4 });
    expect(engine.gridToWorld({ x: 2, y: 4 }, 1).toArray()).toEqual([2, 1, 4]);
  });
  it("supports command history", () => {
    const engine = new IsoRoomThreeEngine(createEmptyLayout(4, 4));
    engine.execute({ type: "entity.add", entity: {
      id: "crate", name: "Crate", assetId: "procedural.crate", roomId: "room.main",
      position: { x: 2, y: 2 }, footprint: { width: 1, height: 1 }, rotation: 0,
      elevation: 0, collision: true,
    } });
    expect(engine.exportLayout().entities).toHaveLength(1);
    engine.undo(); expect(engine.exportLayout().entities).toHaveLength(0);
    engine.redo(); expect(engine.exportLayout().entities).toHaveLength(1);
  });
  it("clears selections that no longer exist after edits and loads", () => {
    const engine = new IsoRoomThreeEngine(createEmptyLayout(4, 4));
    const entity = {
      id: "crate", name: "Crate", assetId: "procedural.crate", roomId: "room.main",
      position: { x: 2, y: 2 }, footprint: { width: 1, height: 1 }, rotation: 0 as const,
      elevation: 0, collision: true,
    };
    engine.execute({ type: "entity.add", entity }); engine.select([entity.id]);
    engine.execute({ type: "entity.remove", ids: [entity.id] });
    expect(engine.getSelection()).toEqual([]);
    engine.undo(); engine.select([entity.id]);
    expect(engine.loadLayout(createEmptyLayout(4, 4)).valid).toBe(true);
    expect(engine.getSelection()).toEqual([]);
  });
  it("uses deterministic logical-grid navigation", () => {
    expect(findPath(createEmptyLayout(4, 4), { x: 0, y: 0 }, { x: 3, y: 0 }))
      .toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }]);
  });
  it("routes around zones the layout marks as blocked", () => {
    const layout = createEmptyLayout(3, 2);
    const direct = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }];
    const detour = [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 0 }];
    const zone = { id: "zone.middle", name: "Middle", roomId: "room.main", tiles: [{ x: 1, y: 0 }] };
    layout.zones = [zone];
    expect(findPath(layout, direct[0]!, direct[2]!)).toEqual(direct);
    layout.zones = [{ ...zone, accessible: false }];
    expect(findPath(layout, direct[0]!, direct[2]!)).toEqual(detour);
    layout.zones = [{ ...zone, accessible: true }]; layout.navigation.blockedZoneIds = [zone.id];
    expect(findPath(layout, direct[0]!, direct[2]!)).toEqual(detour);
    expect(findPath(layout, direct[0]!, direct[1]!)).toEqual([]);
  });
  it("extends complete floors when a room grows", () => {
    const engine = new IsoRoomThreeEngine(createEmptyLayout(4, 4));
    engine.execute({ type: "room.resize", width: 5, height: 5 });
    expect(engine.exportLayout().floors[0]?.tiles).toHaveLength(25);
    expect(engine.queryPath({ x: 0, y: 0 }, { x: 4, y: 4 }).at(-1)).toEqual({ x: 4, y: 4 });
  });
  it("finds the same routes as an A* that sorts its whole open set", () => {
    let seed = 7;
    const random = () => { seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0; return (seed >>> 8) / 2 ** 24; };
    for (let round = 0; round < 200; round += 1) {
      const size = 4 + Math.floor(random() * 9);
      const layout = createEmptyLayout(size, size);
      layout.navigation = { allowDiagonal: random() < 0.5, preventCornerCutting: random() < 0.5 };
      layout.floors[0]!.tiles = layout.floors[0]!.tiles.filter(() => random() > 0.25);
      const pick = () => ({ x: Math.floor(random() * size), y: Math.floor(random() * size) });
      const start = pick(); const goal = pick();
      expect(findPath(layout, start, goal)).toEqual(sortedAStar(layout, start, goal));
    }
  });
});

/** Straightforward reference: re-sorts the open set by score, then coordinate key. */
function sortedAStar(layout: LayoutDocument, start: GridPoint, goal: GridPoint): GridPoint[] {
  const key = (tile: GridPoint) => `${tile.x},${tile.y}`;
  const floor = new Map(layout.floors.flatMap((region) => region.tiles).map((tile) => [key(tile), { x: tile.x, y: tile.y }]));
  if (!floor.has(key(start)) || !floor.has(key(goal))) return [];
  const offsets = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  if (layout.navigation.allowDiagonal) offsets.push([1, 1], [-1, 1], [-1, -1], [1, -1]);
  const score = (id: string) => cost.get(id)! + Math.abs(floor.get(id)!.x - goal.x) + Math.abs(floor.get(id)!.y - goal.y);
  const cost = new Map([[key(start), 0]]); const came = new Map<string, string>(); const open = [key(start)];
  while (open.length) {
    open.sort((a, b) => score(a) - score(b) || a.localeCompare(b));
    const id = open.shift()!; const tile = floor.get(id)!;
    if (id === key(goal)) {
      const route = [tile];
      for (let previous = came.get(id); previous !== undefined; previous = came.get(previous)) route.unshift(floor.get(previous)!);
      return route;
    }
    for (const [dx = 0, dy = 0] of offsets) {
      const next = `${tile.x + dx},${tile.y + dy}`;
      const total = cost.get(id)! + (dx && dy ? Math.SQRT2 : 1);
      if (!floor.has(next) || total >= (cost.get(next) ?? Infinity)) continue;
      came.set(next, id); cost.set(next, total);
      if (!open.includes(next)) open.push(next);
    }
  }
  return [];
}
