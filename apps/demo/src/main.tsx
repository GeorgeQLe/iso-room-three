import React from "react";
import { createRoot } from "react-dom/client";
import { IsoRoomThreeEditor } from "@iso-room/three-editor-react";
import { createEmptyLayout } from "@iso-room/three";
import "./style.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<IsoRoomThreeEditor initialLayout={createEmptyLayout(12, 12)} />);
