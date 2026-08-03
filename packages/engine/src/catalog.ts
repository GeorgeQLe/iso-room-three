import { AnimationMixer, Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AssetDefinition } from "iso-room-schema";

export interface ThreeAssetExtension {
  gltf?: string;
  materialVariant?: string;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/** Local GLTF/GLB catalog loader with cloneable scenes and animation mixers. */
export class ThreeModelCatalog {
  private readonly definitions = new Map<string, AssetDefinition>();
  private readonly scenes = new Map<string, Object3D>();
  private readonly animations = new Map<string, Awaited<ReturnType<GLTFLoader["loadAsync"]>>["animations"]>();
  private readonly loader = new GLTFLoader();
  register(definitions: readonly AssetDefinition[]): void {
    definitions.forEach((definition) => this.definitions.set(definition.id, structuredClone(definition)));
  }
  async preload(ids: readonly string[] = [...this.definitions.keys()]): Promise<void> {
    for (const id of ids) {
      const definition = this.definitions.get(id);
      const extension = definition?.extensions?.["three.iso-room"] as ThreeAssetExtension | undefined;
      const source = extension?.gltf ?? definition?.source;
      if (!source || definition?.kind !== "model") continue;
      const gltf = await this.loader.loadAsync(source);
      gltf.scene.traverse((object) => {
        object.castShadow = extension?.castShadow ?? true;
        object.receiveShadow = extension?.receiveShadow ?? true;
      });
      this.scenes.set(id, gltf.scene); this.animations.set(id, gltf.animations);
    }
  }
  createInstance(id: string): { object: Object3D; mixer?: AnimationMixer } {
    const source = this.scenes.get(id);
    if (!source) throw new Error(`Model asset '${id}' has not been loaded`);
    const object = source.clone(true); const clips = this.animations.get(id) ?? [];
    if (!clips.length) return { object };
    const mixer = new AnimationMixer(object); clips.forEach((clip) => mixer.clipAction(clip).play());
    return { object, mixer };
  }
}
