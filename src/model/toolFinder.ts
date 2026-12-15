/**
 * "Find a tool": type a few letters, or the word another PDF program uses
 * ("rotate", "crop", "redact"), and the tools that match come first.
 */

export interface FindableTool {
  /** Its name in words, as on its button or list. */
  label: string;
  /** Where it lives (the list or bar it's in), shown beside it. */
  place: string;
  /** Its longer explanation (searched too, but counts for less). */
  title?: string;
  disabled?: boolean;
}

/**
 * Words people use for a tool in other programs, and words of ours they mean.
 * A query word that starts like one on the left also looks for the words on the right.
 */
export const OTHER_WORDS: Record<string, string[]> = {
  rotate: ["turn"],
  marquee: ["zoom into an area"],
  snapshot: ["copy a picture of an area"],
  screenshot: ["copy a picture of an area"],
  capture: ["copy a picture of an area"],
  clip: ["copy a picture of an area"],
  magnify: ["magnifying glass", "zoom into an area", "zoom in"],
  magnifier: ["magnifying glass"],
  loupe: ["magnifying glass"],
  lens: ["magnifying glass"],
  pan: ["zoom into an area"],
  tab: ["open pdf", "close this pdf"],
  switch: ["next open pdf"],
  exit: ["close this pdf"],
  crop: ["trim"],
  redact: ["black out"],
  redaction: ["black out"],
  merge: ["bring in", "join", "many"],
  combine: ["bring in", "join", "many"],
  insert: ["bring in", "add a blank"],
  compress: ["make smaller"],
  shrink: ["make smaller"],
  reduce: ["make smaller"],
  optimize: ["make smaller"],
  ocr: ["read words"],
  recognise: ["read words"],
  recognize: ["read words"],
  annotate: ["note", "highlight", "draw"],
  annotation: ["note", "highlight"],
  comment: ["note"],
  text: ["words"],
  type: ["words"],
  typewriter: ["add words"],
  image: ["picture"],
  photo: ["picture"],
  rectangle: ["box"],
  square: ["box"],
  circle: ["oval"],
  ellipse: ["oval"],
  freehand: ["draw freehand"],
  ink: ["draw freehand"],
  pen: ["draw freehand"],
  signature: ["sign"],
  encrypt: ["password", "lock"],
  protect: ["password", "lock"],
  secure: ["password", "lock"],
  sanitize: ["hidden information"],
  metadata: ["details", "hidden information"],
  properties: ["details"],
  bates: ["headers and footers"],
  numbering: ["page numbering", "headers and footers"],
  extract: ["save pages", "split"],
  organise: ["organize"],
  thumbnails: ["organize", "page list"],
  delete: ["delete", "remove"],
  remove: ["delete", "take out", "remove"],
  erase: ["black out", "empty"],
  replace: ["find and replace"],
  search: ["find"],
  diff: ["compare"],
  difference: ["compare"],
  overlay: ["compare drawings"],
  form: ["form box"],
  field: ["form box"],
  checkbox: ["form box"],
  hyperlink: ["link"],
  url: ["link"],
  ruler: ["measure"],
  distance: ["measure"],
  area: ["measure"],
  dark: ["dark", "night"],
  night: ["night", "dark"],
  zoom: ["zoom", "fit", "real size"],
  fit: ["fit"],
  speak: ["read aloud"],
  speech: ["read aloud"],
  tts: ["read aloud"],
  presentation: ["full screen"],
  autoscroll: ["scroll by itself"],
  automatic: ["scroll by itself"],
  teleprompter: ["scroll by itself"],
  hands: ["scroll by itself"],
  goto: ["go to a page"],
  jump: ["go to a page"],
  export: ["save", "pictures", "text"],
  png: ["pictures"],
  jpg: ["pictures"],
  txt: ["text"],
  scan: ["read words", "fronts and backs"],
  duplex: ["fronts and backs"],
  attach: ["attach", "files"],
  attachment: ["attach", "files"],
  revision: ["revision", "cloud"],
  callout: ["callout"],
  approved: ["stamp"],
  undo: ["undo"],
  watermark: ["watermark", "print"],
  uncontrolled: ["print"],
  rearrange: ["organize", "move"],
  reorder: ["organize", "move", "reverse"],
  resize: ["paper size"],
  a4: ["paper size"],
  letter: ["paper size"],
};

/** Lower case, accents off, only letters, digits and single spaces. */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** How well one query word matches a tool's words (0: not at all). */
function wordScore(word: string, label: string, title: string): number {
  const labelWords = label.split(" ");
  if (labelWords.some((w) => w === word)) return 10;
  if (labelWords.some((w) => w.startsWith(word))) return 8;
  if (word.length >= 4 && label.includes(word)) return 5;
  if (word.length >= 3 && title.split(" ").some((w) => w.startsWith(word))) return 3;
  // A slip of the finger: every letter of the word, in order, at the start of the label's words ("hf" → headers and footers).
  if (word.length >= 2 && initialsMatch(word, labelWords)) return 4;
  return 0;
}

/** Little words left out of initials ("headers and footers" → "hf"). */
const LITTLE = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);

function initialsMatch(word: string, labelWords: string[]): boolean {
  const initials = labelWords
    .filter((w) => !LITTLE.has(w))
    .map((w) => w[0])
    .join("");
  return initials.startsWith(word) || (word.length >= 3 && initials.includes(word));
}

/** Score for a whole query against a tool: every word must match somewhere (its own word or one it stands for). */
export function toolScore(query: string, tool: FindableTool): number {
  const words = fold(query).split(" ").filter(Boolean);
  if (!words.length) return 1;
  const label = fold(tool.label);
  const title = fold(tool.title ?? "");
  let total = 0;
  for (const word of words) {
    let best = wordScore(word, label, title);
    for (const [other, ours] of Object.entries(OTHER_WORDS)) {
      if (other.startsWith(word) && word.length >= Math.min(3, other.length)) {
        for (const phrase of ours) if (label.includes(phrase)) best = Math.max(best, other === word ? 9 : 7);
      }
    }
    if (!best) return 0;
    total += best;
  }
  // The whole query at the very start of the name counts most of all.
  if (label.startsWith(fold(query))) total += 6;
  return total;
}

/**
 * The tools matching the query, best first (ties keep the order they came in).
 * With nothing typed: the tools used lately (by label, most recent first), then the rest.
 */
export function findTools<T extends FindableTool>(query: string, tools: T[], recent: string[] = []): T[] {
  if (!fold(query)) {
    const lately = recent.map((label) => tools.find((t) => t.label === label)).filter((t): t is T => !!t);
    return [...lately, ...tools.filter((t) => !lately.includes(t))];
  }
  return tools
    .map((tool, i) => ({ tool, i, score: toolScore(query, tool) + (recent.includes(tool.label) ? 1 : 0) - (tool.disabled ? 2 : 0) }))
    .filter((t) => t.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((t) => t.tool);
}

/** How many tools used lately are remembered. */
export const RECENT_TOOLS = 6;

/** The tools used lately with this one first. */
export function withRecentTool(recent: string[], label: string): string[] {
  return [label, ...recent.filter((l) => l !== label)].slice(0, RECENT_TOOLS);
}

/** The tools used lately as kept (anything odd is dropped). */
export function cleanRecentTools(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string").slice(0, RECENT_TOOLS) : [];
}
