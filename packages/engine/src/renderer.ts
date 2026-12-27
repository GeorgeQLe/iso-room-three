import {
  AmbientLight, BoxGeometry, Color, DirectionalLight, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, OrthographicCamera, PlaneGeometry, Raycaster, Scene,
  Vector2, Vector3, WebGLRenderer,
} from "three";
import type { GridPoint, LayoutDocument } from "iso-room-schema";

export interface IsometricCameraOptions { yaw: number; elevation: number; zoom: number; transitionMs: number }
export interface ThreeRendererOptions { antialias?: boolean; shadows?: boolean; camera?: Partial<IsometricCameraOptions> }

export class ThreeRoomRenderer {
  readonly scene = new Scene();
  readonly world = new Group();
  readonly camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 1_000);
  readonly raycaster = new Raycaster();
  private renderer?: WebGLRenderer;
  private host?: HTMLElement;
  private frame?: number;
  private options: IsometricCameraOptions = { yaw: 45, elevation: 35.264, zoom: 1, transitionMs: 250 };
  private layout?: LayoutDocument;
  /** Radius of a sphere around the world origin that holds the whole room. */
  private radius = 0;

  mount(host: HTMLElement, options: ThreeRendererOptions = {}): void {
    this.host = host;
    this.renderer = new WebGLRenderer({ antialias: options.antialias ?? true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = options.shadows ?? true;
    host.replaceChildren(this.renderer.domElement);
    this.scene.background = new Color(0x11151b); this.scene.add(this.world);
    this.scene.add(new AmbientLight(0xffffff, 1.5));
    const sun = new DirectionalLight(0xffffff, 2.5); sun.position.set(8, 14, 6); sun.castShadow = true; this.scene.add(sun);
    this.setCamera(options.camera ?? {});
    this.resize();
    this.frame = requestAnimationFrame(this.loop);
  }

  render(layout: LayoutDocument, selection: ReadonlySet<string> = new Set(), route: GridPoint[] = []): void {
    this.layout = layout; this.clearWorld();
    this.world.position.set(-(layout.grid.width - 1) / 2, 0, -(layout.grid.height - 1) / 2);
    const tiles = layout.floors.flatMap((floor) => floor.tiles);
    const floor = new InstancedMesh(new BoxGeometry(0.98, 0.08, 0.98), new MeshStandardMaterial({ color: 0x7891a8, roughness: 0.85 }), tiles.length);
    tiles.forEach((tile, index) => floor.setMatrixAt(index, new Matrix4().makeTranslation(tile.x, -0.04, tile.y)));
    floor.receiveShadow = true; floor.userData.kind = "floor"; this.world.add(floor);
    for (const wall of layout.walls) {
      const horizontal = wall.direction === "north" || wall.direction === "south";
      const geometry = new BoxGeometry(horizontal ? 1 : 0.08, wall.height ?? 1.5, horizontal ? 0.08 : 1);
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: 0xc9d2dc, roughness: 0.7 }));
      mesh.position.set(wall.tile.x, (wall.height ?? 1.5) / 2, wall.tile.y);
      mesh.userData = { id: wall.id, kind: "wall" }; mesh.castShadow = true; this.world.add(mesh);
    }
    for (const entity of layout.entities) {
      const rotated = entity.rotation === 90 || entity.rotation === 270;
      const width = rotated ? entity.footprint.height : entity.footprint.width;
      const depth = rotated ? entity.footprint.width : entity.footprint.height;
      // The mesh is turned below, so its geometry keeps the unrotated footprint.
      const mesh = new Mesh(new BoxGeometry(entity.footprint.width * 0.8, 0.9, entity.footprint.height * 0.8), new MeshStandardMaterial({
        color: selection.has(entity.id) ? 0xffc857 : 0xde7d4a, roughness: 0.55, metalness: 0.05,
      }));
      mesh.position.set(entity.position.x + (width - 1) / 2, 0.45 + entity.elevation, entity.position.y + (depth - 1) / 2);
      mesh.rotation.y = entity.rotation * Math.PI / 180; mesh.castShadow = true;
      mesh.userData = { id: entity.id, kind: "entity", assetId: entity.assetId }; this.world.add(mesh);
    }
    const routeMaterial = new MeshStandardMaterial({ color: 0x51d6ca, emissive: 0x153f3c });
    route.forEach((tile) => {
      const marker = new Mesh(new PlaneGeometry(0.25, 0.25), routeMaterial);
      marker.rotation.x = -Math.PI / 2; marker.position.set(tile.x, 0.055, tile.y); this.world.add(marker);
    });
    const tallest = Math.max(0, ...layout.walls.map((wall) => wall.height ?? 1.5), ...layout.entities.map((entity) => Math.abs(entity.elevation) + 0.9));
    this.radius = Math.hypot(layout.grid.width / 2, layout.grid.height / 2, tallest);
    this.placeCamera();
  }

  setCamera(options: Partial<IsometricCameraOptions>): void {
    this.options = { ...this.options, ...options, zoom: Math.max(0.2, Math.min(6, options.zoom ?? this.options.zoom)) };
    this.placeCamera();
  }
  private placeCamera(): void {
    const yaw = this.options.yaw * Math.PI / 180; const elevation = this.options.elevation * Math.PI / 180;
    // An orthographic view looks the same from any distance, so stand outside the room and keep all of it between the clip planes.
    const distance = Math.max(20, this.radius + 1); this.camera.far = Math.max(1_000, distance * 2);
    this.camera.position.set(Math.sin(yaw) * Math.cos(elevation) * distance, Math.sin(elevation) * distance, Math.cos(yaw) * Math.cos(elevation) * distance);
    this.camera.lookAt(0, 0, 0); this.camera.zoom = this.options.zoom; this.camera.updateProjectionMatrix();
  }
  getCamera(): Readonly<IsometricCameraOptions> { return this.options; }
  pick(clientX: number, clientY: number): string | undefined {
    if (!this.renderer) return undefined;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new Vector2((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1), this.camera);
    return this.raycaster.intersectObjects(this.world.children, true).find((hit) => hit.object.userData.id)?.object.userData.id as string | undefined;
  }
  gridToWorld(point: GridPoint, elevation = 0): Vector3 { return new Vector3(point.x, elevation, point.y); }
  worldToGrid(point: Vector3): GridPoint { return { x: Math.round(point.x), y: Math.round(point.z) }; }
  destroy(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.renderer?.dispose(); this.renderer?.domElement.remove(); this.clearWorld();
  }
  /** Removes the drawn room and frees its GPU resources, which three.js does not do on removal. */
  private clearWorld(): void {
    this.world.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      if (object instanceof InstancedMesh) object.dispose();
    });
    this.world.clear();
  }
  private resize(): void {
    if (!this.host || !this.renderer) return;
    const width = Math.max(1, this.host.clientWidth); const height = Math.max(1, this.host.clientHeight); const span = 12;
    this.camera.left = -span * width / height; this.camera.right = span * width / height; this.camera.top = span; this.camera.bottom = -span;
    this.camera.updateProjectionMatrix(); this.renderer.setSize(width, height, false);
  }
  private loop = () => { this.resize(); this.renderer?.render(this.scene, this.camera); this.frame = requestAnimationFrame(this.loop); };
}
