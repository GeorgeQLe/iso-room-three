# @iso-room/three-editor-react

Accessible React editor bindings for
[`@iso-room/three`](https://github.com/GeorgeQLe/iso-room-three/tree/main/packages/engine).

```tsx
import { IsoRoomThreeEditor } from "@iso-room/three-editor-react";
import type { LayoutDocument } from "iso-room-schema";

export function RoomEditor({ layout }: { layout: LayoutDocument }) {
  return <IsoRoomThreeEditor initialLayout={layout} />;
}
```

React is a peer dependency. The engine and schema are installed as runtime
dependencies.
