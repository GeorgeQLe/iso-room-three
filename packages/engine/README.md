# @iso-room/three

Framework-neutral Three.js isometric renderer and command engine for
[`iso-room-schema`](https://github.com/GeorgeQLe/iso-room-schema).

```ts
import { IsoRoomThreeEngine } from "@iso-room/three";

const engine = new IsoRoomThreeEngine();
engine.setMode("build");
```

Three.js is a peer dependency so applications control the renderer instance and
version. See the [project repository](https://github.com/GeorgeQLe/iso-room-three)
for editor examples, API scope, and performance targets.
