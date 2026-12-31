export type ServerTagColor =
  | "ruby"
  | "gray"
  | "gold"
  | "bronze"
  | "brown"
  | "yellow"
  | "amber"
  | "orange"
  | "tomato"
  | "red"
  | "crimson"
  | "pink"
  | "plum"
  | "purple"
  | "violet"
  | "indigo"
  | "blue"
  | "cyan"
  | "teal"
  | "jade"
  | "green"
  | "grass"
  | "lime"
  | "mint"
  | "sky"
  | "iris";

export interface ServerTagTone {
  bg: string;
  fg: string;
  darkBg: string;
  darkFg: string;
}

export const SERVER_TAG_COLOR_ORDER: ServerTagColor[] = [
  "ruby",
  "gray",
  "gold",
  "bronze",
  "brown",
  "yellow",
  "amber",
  "orange",
  "tomato",
  "red",
  "crimson",
  "pink",
  "plum",
  "purple",
  "violet",
  "indigo",
  "blue",
  "cyan",
  "teal",
  "jade",
  "green",
  "grass",
  "lime",
  "mint",
  "sky",
];

const SERVER_TAG_COLOR_SET = new Set<string>([...SERVER_TAG_COLOR_ORDER, "iris"]);

// Radix accent steps 4 and 11 in light and dark, matching the color names
// public themes use for <cyan>, <orange>, <gray> and the rest of the set.
export const SERVER_TAG_TONE: Record<ServerTagColor, ServerTagTone> = {
  ruby: { bg: "#ffdce1", fg: "#ca244d", darkBg: "#4e1325", darkFg: "#ff949d" },
  gray: { bg: "#e8e8e8", fg: "#646464", darkBg: "#2a2a2a", darkFg: "#b4b4b4" },
  gold: { bg: "#eae6db", fg: "#71624b", darkBg: "#2d2b26", darkFg: "#cbb99f" },
  bronze: { bg: "#efe4df", fg: "#7d5e54", darkBg: "#302a27", darkFg: "#d4b3a5" },
  brown: { bg: "#f0e4d9", fg: "#815e46", darkBg: "#322922", darkFg: "#dbb594" },
  yellow: { bg: "#fff394", fg: "#9e6c00", darkBg: "#362b00", darkFg: "#f5e147" },
  amber: { bg: "#ffee9c", fg: "#ab6400", darkBg: "#3f2700", darkFg: "#ffca16" },
  orange: { bg: "#ffdfb5", fg: "#cc4e00", darkBg: "#462100", darkFg: "#ffa057" },
  tomato: { bg: "#ffdcd3", fg: "#d13415", darkBg: "#4e1511", darkFg: "#ff977d" },
  red: { bg: "#ffdbdc", fg: "#ce2c31", darkBg: "#500f1c", darkFg: "#ff9592" },
  crimson: { bg: "#fedce7", fg: "#cb1d63", darkBg: "#4d122f", darkFg: "#ff92ad" },
  pink: { bg: "#fbdcef", fg: "#c2298a", darkBg: "#4b143d", darkFg: "#ff8dcc" },
  plum: { bg: "#f7def8", fg: "#953ea3", darkBg: "#451d47", darkFg: "#e796f3" },
  purple: { bg: "#f2e2fc", fg: "#8145b5", darkBg: "#3d224e", darkFg: "#d19dff" },
  violet: { bg: "#ebe4ff", fg: "#6550b9", darkBg: "#33255b", darkFg: "#baa7ff" },
  indigo: { bg: "#e1e9ff", fg: "#3a5bc7", darkBg: "#1d2e62", darkFg: "#9eb1ff" },
  blue: { bg: "#d5efff", fg: "#0d74ce", darkBg: "#003362", darkFg: "#70b8ff" },
  cyan: { bg: "#caf1f6", fg: "#107d98", darkBg: "#003848", darkFg: "#4ccce6" },
  teal: { bg: "#ccf3ea", fg: "#008573", darkBg: "#023b37", darkFg: "#0bd8b6" },
  jade: { bg: "#d6f1e3", fg: "#208368", darkBg: "#0b3b2c", darkFg: "#1fd8a4" },
  green: { bg: "#d6f1df", fg: "#218358", darkBg: "#113b29", darkFg: "#3dd68c" },
  grass: { bg: "#daf1db", fg: "#2a7e3b", darkBg: "#1d3a24", darkFg: "#71d083" },
  lime: { bg: "#e2f0bd", fg: "#5c7c2f", darkBg: "#29371d", darkFg: "#bde56c" },
  mint: { bg: "#c8f4e9", fg: "#027864", darkBg: "#003a38", darkFg: "#58d5ba" },
  sky: { bg: "#d1f0fa", fg: "#00749e", darkBg: "#113555", darkFg: "#75c7f0" },
  iris: { bg: "#e6e7ff", fg: "#5753c6", darkBg: "#262a65", darkFg: "#b1a9ff" },
};

export interface ParsedServerTag {
  text: string;
  color: ServerTagColor;
}

export function parseServerTag(tag: string, index: number): ParsedServerTag {
  const match = tag.match(/<(\w+)>$/);
  if (match) {
    const color = match[1].toLowerCase();
    if (SERVER_TAG_COLOR_SET.has(color)) {
      return { text: tag.replace(/<\w+>$/, ""), color: color as ServerTagColor };
    }
  }
  return {
    text: tag,
    color: SERVER_TAG_COLOR_ORDER[index % SERVER_TAG_COLOR_ORDER.length],
  };
}

export function parseServerTags(tags?: string | null): ParsedServerTag[] {
  if (!tags || tags.trim() === "") {
    return [];
  }
  return tags
    .split(";")
    .filter((tag) => tag.trim() !== "")
    .map((tag, index) => parseServerTag(tag, index));
}
