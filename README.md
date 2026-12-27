# iso-room-three

Three.js geometry-native renderer, framework-neutral editing engine, and accessible
React editor for `iso-room-schema`.

The packages `@iso-room/three@1.0.0-rc.1` and `@iso-room/three-editor-react@1.0.0-rc.1`
are not on npm yet. Until then, clone with submodules and build from source:

```sh
git clone --recurse-submodules https://github.com/GeorgeQLe/iso-room-three.git
cd iso-room-three && pnpm install && pnpm build
pnpm dev
```

The default renderer uses an orthographic isometric camera (45° yaw, 35.264° elevation)
with constrained zoom. It generates instanced floor geometry, wall and entity geometry,
PBR materials, lighting, shadows, raycast picking surfaces, and route overlays. Gameplay
collision and deterministic A* remain authoritative in logical grid space.

The default renderer draws every object as a box and does not draw doors or windows.
GLTF/GLB asset definitions live in schema asset catalogs with renderer data under a
namespaced extension; `ThreeModelCatalog` loads them, but the renderer does not use it
yet, so placing loaded models in the scene is up to the application. Offline procedural geometry works without downloads. A build-time
KayKit/Kenney importer should pin archive URLs and SHA-256 checksums, refuse mismatches,
generate thumbnails and footprint metadata, write attribution, and never runtime-hotlink.

Profile the documented 128×128/2,000-object target in a production build. Capture draw
calls, triangles, texture memory, frame phases, shadow cost, and heap. Prefer instancing,
merged static geometry, frustum culling, compressed GLB, and bounded shadow maps; CI
asserts behavior and renderer-local screenshots rather than fragile FPS thresholds.

Layouts round-trip solely through `iso-room-schema`, so canonical Pixi exports load
without semantic loss and vice versa.

Run `pnpm pack:check` before publishing. It builds both packages, verifies their
tarball allowlists, installs the packed schema, engine, and editor into an
isolated consumer, compiles TypeScript imports, and executes runtime imports.
