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
});
