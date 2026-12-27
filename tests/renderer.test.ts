import { Box3, InstancedMesh, Matrix4, Mesh, Vector3 } from "three";
import type { PlacedEntity } from "iso-room-schema";
import { describe, expect, it } from "vitest";
import { ThreeRoomRenderer, createEmptyLayout } from "../packages/engine/src/index.js";

const bench: PlacedEntity = {
  id: "bench", name: "Bench", assetId: "procedural.crate", roomId: "room.main",
  position: { x: 1, y: 1 }, footprint: { width: 3, height: 1 }, rotation: 0, elevation: 0, collision: true,
};

/** Depth of every floor tile in clip space; visible depths lie between -1 and 1. */
function floorDepths(renderer: ThreeRoomRenderer): number[] {
  renderer.scene.add(renderer.world); renderer.scene.updateMatrixWorld(true); renderer.camera.updateMatrixWorld(true);
  const floor = renderer.world.children.find((child) => child instanceof InstancedMesh) as InstancedMesh;
  const matrix = new Matrix4();
  return Array.from({ length: floor.count }, (_, index) => {
    floor.getMatrixAt(index, matrix);
    return new Vector3().setFromMatrixPosition(matrix).applyMatrix4(floor.matrixWorld).project(renderer.camera).z;
  });
}

describe("Three renderer", () => {
  it.each([16, 48, 128])("keeps a %i-tile room between the camera clip planes", (size) => {
    const renderer = new ThreeRoomRenderer(); renderer.render(createEmptyLayout(size, size));
    for (const [yaw, elevation] of [[45, 35.264], [0, 10], [200, 80]] as const) {
      renderer.setCamera({ yaw, elevation });
      const depths = floorDepths(renderer);
      expect(Math.min(...depths)).toBeGreaterThan(-1); expect(Math.max(...depths)).toBeLessThan(1);
    }
  });

  it.each([[0, 3, 1], [90, 1, 3], [180, 3, 1], [270, 1, 3]] as const)("draws a 3x1 object turned %i degrees as %ix%i", (rotation, width, depth) => {
    const renderer = new ThreeRoomRenderer(); const layout = createEmptyLayout(8, 8);
    layout.entities.push({ ...bench, rotation }); renderer.render(layout);
    const mesh = renderer.world.children.find((child) => child.userData.id === "bench")!;
    renderer.world.position.set(0, 0, 0); renderer.world.updateMatrixWorld(true);
    const box = new Box3().setFromObject(mesh); const size = box.getSize(new Vector3()); const center = box.getCenter(new Vector3());
    expect(size.x).toBeCloseTo(width * 0.8); expect(size.z).toBeCloseTo(depth * 0.8);
    expect(center.x).toBeCloseTo(1 + (width - 1) / 2); expect(center.z).toBeCloseTo(1 + (depth - 1) / 2);
  });

  it("frees the previous geometry and materials on every render and on destroy", () => {
    const renderer = new ThreeRoomRenderer(); const layout = createEmptyLayout(4, 4); layout.entities.push(bench);
    layout.walls.push({ id: "wall", roomId: "room.main", tile: { x: 0, y: 0 }, direction: "north" });
    let live = 0;
    const track = () => renderer.world.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      live += 2;
      object.geometry.addEventListener("dispose", () => { live -= 1; });
      object.material.addEventListener("dispose", () => { live -= 1; });
    });
    renderer.render(layout); track();
    expect(live).toBe(6);
    renderer.render(layout); expect(live).toBe(0);
    track(); renderer.destroy(); expect(live).toBe(0);
  });
});
