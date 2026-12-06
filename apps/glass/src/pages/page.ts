import type { LiveView } from "../ui/liveView.js";

export interface PhonePreviewHandoff {
  deviceId: string;
  view: LiveView;
  from: Pick<DOMRect, "left" | "top" | "width" | "height">;
}

/** Every page is an element plus a teardown. The shell mounts one page at a time. */
export interface GlassPage {
  element: HTMLElement;
  destroy(): void;
  /** Only the gallery may release a matching live view to the next page. */
  takePhonePreview?(deviceId: string): PhonePreviewHandoff | null;
  /** Pages with live local state (a connect in progress) take new device lists instead of being re-mounted. */
  update?(ctx: import("../app.js").GlassContext): void;
}
