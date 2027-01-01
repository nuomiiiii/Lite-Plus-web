import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  SERVER_TAG_COLOR_ORDER,
  SERVER_TAG_TONE,
  parseServerTags,
} from "../src/lib/tagColors.ts";

test("every tag color has its own tone instead of a shared semantic bucket", () => {
  const names = [...SERVER_TAG_COLOR_ORDER, "iris"];
  assert.equal(new Set(names).size, names.length);
  assert.notEqual(SERVER_TAG_TONE.cyan.bg, SERVER_TAG_TONE.blue.bg);
  assert.notEqual(SERVER_TAG_TONE.orange.bg, SERVER_TAG_TONE.amber.bg);
  assert.notEqual(SERVER_TAG_TONE.gray.bg, SERVER_TAG_TONE.purple.bg);
  assert.equal(SERVER_TAG_TONE.iris.bg, "#e6e7ff");
  for (const name of names) {
    const tone = SERVER_TAG_TONE[name as keyof typeof SERVER_TAG_TONE];
    assert.ok(tone.bg && tone.fg && tone.darkBg && tone.darkFg, name);
  }
});

test("server tags parse the color suffix and keep iris", () => {
  const tags = parseServerTags(
    "三网优化<cyan>;Phoenix<orange>;1 Gbps<gray>;Iris<iris>;未知<unknown>",
  );
  assert.deepEqual(
    tags.map((tag) => `${tag.text}:${tag.color}`),
    [
      "三网优化:cyan",
      "Phoenix:orange",
      "1 Gbps:gray",
      "Iris:iris",
      "未知<unknown>:brown",
    ],
  );
});

test("tags without a color keep the rotating fallback palette", () => {
  const tags = parseServerTags("a;b;c");
  assert.deepEqual(
    tags.map((tag) => tag.color),
    [SERVER_TAG_COLOR_ORDER[0], SERVER_TAG_COLOR_ORDER[1], SERVER_TAG_COLOR_ORDER[2]],
  );
});

test("admin server tags render tones directly instead of the five-tone badge", () => {
  const source = readFileSync("src/components/PriceTags.tsx", "utf8");
  assert.match(source, /SERVER_TAG_TONE/);
  assert.match(source, /parseServerTags/);
  assert.match(source, /background-color|backgroundColor/);
});
