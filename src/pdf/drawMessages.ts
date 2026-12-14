/** What the window and the page-drawing worker (`drawWorker.ts`) say to each other. */
export type ToDrawer =
  | { type: "start"; reader: string; cMaps: string; fonts: string }
  | { type: "open"; doc: number; bytes: Uint8Array; password?: string }
  | { type: "draw"; job: number; doc: number; page: number; scale: number; ratio: number; width: number; height: number }
  | { type: "cancel"; job: number };

export type FromDrawer =
  | { type: "ready"; works: boolean }
  | { type: "drawn"; job: number; picture: ImageBitmap }
  | { type: "failed"; job: number; cancelled: boolean; message: string; notOpen?: boolean }
  /** A version is read and ready to draw, or was let go (only a few are kept). */
  | { type: "opened"; doc: number }
  | { type: "closed"; doc: number };
