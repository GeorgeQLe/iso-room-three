import { Vector3 } from "three";
import {
  parseLayout, serializeCanonical, validateLayout,
  type AssetDefinition, type GridPoint, type LayoutDocument, type ValidationResult,
} from "iso-room-schema";
import { applyCommand, createEmptyLayout, findPath, type EditCommand } from "./model.js";
import { ThreeRoomRenderer, type IsometricCameraOptions, type ThreeRendererOptions } from "./renderer.js";

export type EngineMode = "build" | "play";
export type EngineEvent =
  | { type: "layout"; layout: LayoutDocument }
  | { type: "selection"; ids: string[] }
  | { type: "mode"; mode: EngineMode }
  | { type: "validation"; result: ValidationResult };
export type EngineListener = (event: EngineEvent) => void;
export interface CreateEngineOptions extends ThreeRendererOptions { host?: HTMLElement; layout?: LayoutDocument }

export class IsoRoomThreeEngine {
  private layout: LayoutDocument;
  private readonly renderer = new ThreeRoomRenderer();
  private readonly listeners = new Set<EngineListener>();
  private history: LayoutDocument[] = [];
  private future: LayoutDocument[] = [];
  private selection = new Set<string>();
  private route: GridPoint[] = [];
  private catalog = new Map<string, AssetDefinition>();
  private mode: EngineMode = "build";
  private mounted = false;

  constructor(layout: LayoutDocument = createEmptyLayout()) { this.layout = structuredClone(layout); }
  mount(host: HTMLElement, options?: ThreeRendererOptions): void { this.renderer.mount(host, options); this.mounted = true; this.render(); }
  destroy(): void { this.listeners.clear(); this.renderer.destroy(); this.mounted = false; }
  subscribe(listener: EngineListener): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  getLayout(): LayoutDocument { return structuredClone(this.layout); }
  loadLayout(input: string | LayoutDocument): ValidationResult {
    const parsed = parseLayout(input);
    if (!parsed.success || !parsed.document) return parsed.validation;
    this.history = []; this.future = []; this.selection.clear(); this.layout = parsed.document; this.render();
    this.emit({ type: "selection", ids: [] });
    this.emit({ type: "layout", layout: this.getLayout() }); return parsed.validation;
  }
  exportLayout(): LayoutDocument { return this.getLayout(); }
  exportJSON(): string { return serializeCanonical(this.layout); }
  execute(command: EditCommand): ValidationResult {
    if (this.mode !== "build") throw new Error("Editing commands are disabled in play mode");
    this.history.push(this.getLayout()); this.future = []; this.layout = applyCommand(this.layout, command);
    this.reconcileSelection();
    const result = this.validate(); this.render(); this.emit({ type: "layout", layout: this.getLayout() }); return result;
  }
  undo(): boolean {
    const previous = this.history.pop(); if (!previous) return false;
    this.future.push(this.getLayout()); this.layout = previous; this.reconcileSelection(); this.render(); this.emit({ type: "layout", layout: this.getLayout() }); return true;
  }
  redo(): boolean {
    const next = this.future.pop(); if (!next) return false;
    this.history.push(this.getLayout()); this.layout = next; this.reconcileSelection(); this.render(); this.emit({ type: "layout", layout: this.getLayout() }); return true;
  }
  canUndo(): boolean { return this.history.length > 0; }
  canRedo(): boolean { return this.future.length > 0; }
  select(ids: string[], additive = false): void {
    if (!additive) this.selection.clear(); ids.forEach((id) => this.selection.add(id)); this.render();
    this.emit({ type: "selection", ids: [...this.selection] });
  }
  getSelection(): string[] { return [...this.selection]; }
  pick(clientX: number, clientY: number, additive = false): string | undefined {
    const id = this.renderer.pick(clientX, clientY); this.select(id ? [id] : [], additive); return id;
  }
  validate(): ValidationResult { const result = validateLayout(this.layout); this.emit({ type: "validation", result }); return result; }
  registerCatalog(assets: readonly AssetDefinition[]): void { assets.forEach((asset) => this.catalog.set(asset.id, structuredClone(asset))); }
  getCatalog(): AssetDefinition[] { return [...this.catalog.values()].map((item) => structuredClone(item)); }
  queryPath(start: GridPoint, goal: GridPoint): GridPoint[] { this.route = findPath(this.layout, start, goal); this.render(); return [...this.route]; }
  setMode(mode: EngineMode): ValidationResult {
    const result = this.validate(); if (mode === "play" && !result.valid) return result;
    this.mode = mode; this.emit({ type: "mode", mode }); return result;
  }
  getMode(): EngineMode { return this.mode; }
  gridToWorld(point: GridPoint, elevation = 0): Vector3 { return this.renderer.gridToWorld(point, elevation); }
  worldToGrid(point: Vector3): GridPoint { return this.renderer.worldToGrid(point); }
  setCamera(options: Partial<IsometricCameraOptions>): void { this.renderer.setCamera(options); }
  getCamera(): Readonly<IsometricCameraOptions> { return this.renderer.getCamera(); }
  private reconcileSelection(): void {
    const entityIds = new Set(this.layout.entities.map((entity) => entity.id));
    const ids = [...this.selection].filter((id) => entityIds.has(id));
    if (ids.length === this.selection.size) return;
    this.selection = new Set(ids); this.emit({ type: "selection", ids });
  }
  private render(): void { if (this.mounted) this.renderer.render(this.layout, this.selection, this.route); }
  private emit(event: EngineEvent): void { this.listeners.forEach((listener) => listener(event)); }
}

export function createEngine(options: CreateEngineOptions = {}): IsoRoomThreeEngine {
  const engine = new IsoRoomThreeEngine(options.layout); if (options.host) engine.mount(options.host, options); return engine;
}
