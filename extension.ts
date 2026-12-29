import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerDrumroll } from "./src/extension.ts";

export default function drumrollExtension(pi: ExtensionAPI): void {
  registerDrumroll(pi);
}
