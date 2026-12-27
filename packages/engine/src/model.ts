import {
  SCHEMA_VERSION,
  type GridPoint, type LayoutDocument, type Opening, type PlacedEntity, type Rotation,
  type Tile, type WallEdge,
} from "iso-room-schema";

export type EditCommand =
  | { type: "entity.add"; entity: PlacedEntity }
  | { type: "entity.remove"; ids: string[] }
  | { type: "entity.move"; ids: string[]; delta: GridPoint }
  | { type: "entity.rotate"; ids: string[]; rotation?: Rotation }
  | { type: "entity.duplicate"; ids: string[] }
  | { type: "entity.layer"; ids: string[]; layer: string }
  | { type: "floor.paint"; floorId: string; tiles: Tile[]; remove?: boolean }
  | { type: "wall.add"; wall: WallEdge }
  | { type: "wall.remove"; ids: string[] }
  | { type: "opening.add"; opening: Opening }
  | { type: "opening.remove"; ids: string[] }
  | { type: "room.resize"; width: number; height: number };

export function createEmptyLayout(width = 16, height = 16): LayoutDocument {
  return {
    schemaVersion: SCHEMA_VERSION,
    metadata: { id: "layout", title: "Untitled isometric room" },
    grid: { width, height, tileWidth: 256, tileHeight: 128 }, theme: "procedural",
    assets: [
      { id: "procedural.crate", name: "Crate", kind: "procedural", footprint: { width: 1, height: 1 }, collision: true },
      { id: "procedural.avatar", name: "Avatar", kind: "procedural", footprint: { width: 1, height: 1 }, collision: false },
    ],
    rooms: [{ id: "room.main", name: "Main room", floorRegionIds: ["floor.main"] }],
    floors: [{ id: "floor.main", roomId: "room.main", material: "checker", tiles:
      Array.from({ length: width * height }, (_, index) => ({ x: index % width, y: Math.floor(index / width) })) }],
    walls: [], openings: [], entities: [], zones: [],
    spawnPoints: [{ id: "spawn.main", name: "Main spawn", roomId: "room.main", position: { x: 0, y: 0 } }],
    navigation: { allowDiagonal: false, preventCornerCutting: true },
  };
}

export function applyCommand(layout: LayoutDocument, command: EditCommand): LayoutDocument {
  const next = structuredClone(layout);
  switch (command.type) {
    case "entity.add": next.entities.push(structuredClone(command.entity)); break;
    case "entity.remove": next.entities = next.entities.filter((item) => !command.ids.includes(item.id)); break;
    case "entity.move": next.entities.filter((item) => command.ids.includes(item.id)).forEach((item) => {
      item.position.x += command.delta.x; item.position.y += command.delta.y;
    }); break;
    case "entity.rotate": next.entities.filter((item) => command.ids.includes(item.id)).forEach((item) => {
      item.rotation = command.rotation ?? ((item.rotation + 90) % 360) as Rotation;
    }); break;
    case "entity.duplicate":
      for (const entity of next.entities.filter((item) => command.ids.includes(item.id))) {
        let index = 1; let id = `${entity.id}.copy`;
        while (next.entities.some((item) => item.id === id)) id = `${entity.id}.copy${++index}`;
        next.entities.push({ ...structuredClone(entity), id, name: `${entity.name} copy`, position: { x: entity.position.x + 1, y: entity.position.y + 1 } });
      } break;
    case "entity.layer":
      next.entities.filter((item) => command.ids.includes(item.id)).forEach((item) => { item.layer = command.layer; });
      break;
    case "floor.paint": {
      const floor = next.floors.find((item) => item.id === command.floorId);
      if (!floor) throw new Error(`Unknown floor '${command.floorId}'`);
      const targets = new Set(command.tiles.map((tile) => `${tile.x},${tile.y}`));
      floor.tiles = command.remove ? floor.tiles.filter((tile) => !targets.has(`${tile.x},${tile.y}`))
        : [...new Map([...floor.tiles, ...command.tiles].map((tile) => [`${tile.x},${tile.y}`, tile])).values()];
      break;
    }
    case "wall.add": next.walls.push(structuredClone(command.wall)); break;
    case "wall.remove":
      next.walls = next.walls.filter((item) => !command.ids.includes(item.id));
      next.openings = next.openings.filter((opening) => next.walls.some((wall) => wall.id === opening.wallId));
      break;
    case "opening.add": next.openings.push(structuredClone(command.opening)); break;
    case "opening.remove": next.openings = next.openings.filter((item) => !command.ids.includes(item.id)); break;
    case "room.resize": {
      const oldWidth = next.grid.width; const oldHeight = next.grid.height;
      const completeFloors = new Set(next.floors.filter((floor) => {
        const tiles = new Set(floor.tiles.map((tile) => `${tile.x},${tile.y}`));
        return tiles.size === oldWidth * oldHeight
          && Array.from({ length: oldWidth * oldHeight }, (_, index) => `${index % oldWidth},${Math.floor(index / oldWidth)}`).every((tile) => tiles.has(tile));
      }).map((floor) => floor.id));
      next.grid.width = command.width; next.grid.height = command.height;
      next.floors.forEach((floor) => {
        floor.tiles = completeFloors.has(floor.id)
          ? Array.from({ length: command.width * command.height }, (_, index) => ({ x: index % command.width, y: Math.floor(index / command.width) }))
          : floor.tiles.filter((tile) => tile.x < command.width && tile.y < command.height);
      });
      break;
    }
  }
  return next;
}

const key = (point: GridPoint) => `${point.x},${point.y}`;
const parse = (value: string): GridPoint => { const [x = 0, y = 0] = value.split(",").map(Number); return { x, y }; };

interface OpenEntry { key: string; x: number; y: number; g: number; f: number }

/** Same total order as a full sort of the open set: f, then coordinate key. */
const before = (a: OpenEntry, b: OpenEntry): boolean => a.f !== b.f ? a.f < b.f : a.key.localeCompare(b.key) < 0;

function heapPush(heap: OpenEntry[], entry: OpenEntry): void {
  let index = heap.push(entry) - 1;
  while (index > 0) {
    const parent = (index - 1) >> 1;
    if (!before(entry, heap[parent]!)) break;
    heap[index] = heap[parent]!; index = parent;
  }
  heap[index] = entry;
}

function heapPop(heap: OpenEntry[]): OpenEntry | undefined {
  const top = heap[0]; const last = heap.pop();
  if (!heap.length || !last) return top;
  let index = 0;
  for (;;) {
    let child = 2 * index + 1;
    if (child >= heap.length) break;
    if (child + 1 < heap.length && before(heap[child + 1]!, heap[child]!)) child += 1;
    if (!before(heap[child]!, last)) break;
    heap[index] = heap[child]!; index = child;
  }
  heap[index] = last;
  return top;
}

export function findPath(layout: LayoutDocument, start: GridPoint, goal: GridPoint): GridPoint[] {
  const floor = new Set(layout.floors.flatMap((region) => region.tiles.map(key)));
  const blocked = new Set<string>();
  for (const entity of layout.entities.filter((item) => item.collision)) {
    const rotated = entity.rotation === 90 || entity.rotation === 270;
    const width = rotated ? entity.footprint.height : entity.footprint.width;
    const height = rotated ? entity.footprint.width : entity.footprint.height;
    for (let x = 0; x < width; x += 1) for (let y = 0; y < height; y += 1) blocked.add(`${entity.position.x + x},${entity.position.y + y}`);
  }
  for (const zone of layout.zones) {
    if (zone.accessible === false || layout.navigation.blockedZoneIds?.includes(zone.id)) zone.tiles.forEach((tile) => blocked.add(key(tile)));
  }
  if (!floor.has(key(start)) || !floor.has(key(goal)) || blocked.has(key(start)) || blocked.has(key(goal))) return [];
  const offsets = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
  if (layout.navigation.allowDiagonal) offsets.push({ x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 }, { x: 1, y: -1 });
  const goalKey = key(goal); const estimate = (g: number, tile: GridPoint) => g + Math.abs(tile.x - goal.x) + Math.abs(tile.y - goal.y);
  const open: OpenEntry[] = []; const came = new Map<string, string>(); const cost = new Map([[key(start), 0]]);
  heapPush(open, { key: key(start), x: start.x, y: start.y, g: 0, f: estimate(0, start) });
  while (open.length) {
    const current = heapPop(open)!; const currentKey = current.key;
    // Stale entry: a cheaper route to this tile was queued later and already expanded.
    if (current.g !== cost.get(currentKey)) continue;
    if (currentKey === goalKey) {
      const route = [currentKey];
      for (let previous = came.get(goalKey); previous !== undefined; previous = came.get(previous)) route.push(previous);
      return route.reverse().map(parse);
    }
    for (const offset of offsets) {
      const next = { x: current.x + offset.x, y: current.y + offset.y }; const nextKey = key(next);
      if (!floor.has(nextKey) || blocked.has(nextKey)) continue;
      if (offset.x && offset.y && layout.navigation.preventCornerCutting
        && (blocked.has(`${current.x + offset.x},${current.y}`) || blocked.has(`${current.x},${current.y + offset.y}`))) continue;
      const nextCost = current.g + (offset.x && offset.y ? Math.SQRT2 : 1);
      if (nextCost < (cost.get(nextKey) ?? Infinity)) { came.set(nextKey, currentKey); cost.set(nextKey, nextCost); heapPush(open, { key: nextKey, x: next.x, y: next.y, g: nextCost, f: estimate(nextCost, next) }); }
    }
  }
  return [];
}
