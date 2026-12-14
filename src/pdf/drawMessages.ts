/** What the window and the page-drawing worker (`drawWorker.ts`) say to each other. */
export type ToDrawer =
  | { type: "start"; reader: string; cMaps: string; fonts: string }
  | { type: "open"; doc: number; bytes: Uint8Array; password?: string }
  | { type: "draw"; job: number; doc: number; page: number; scale: number; ratio: number; width: number; height: number }
  | { type: "cancel"; job: number };

export type FromDrawer =
  | { type: "ready"; works: boolean }
  | { type: "drawn"; job: number; picture: ImageBitmap }
  | { type: "failed"; job: number; cancelled: boolean; message: string };
