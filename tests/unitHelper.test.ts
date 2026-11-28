import assert from "node:assert/strict";
import test from "node:test";
import { parseBytesStrict, stringToBytes } from "../src/utils/unitHelper.ts";

test("parseBytesStrict parses valid byte strings and expressions", () => {
  assert.equal(parseBytesStrict(""), 0);
  assert.equal(parseBytesStrict("0"), 0);
  assert.equal(parseBytesStrict("0 B"), 0);
  assert.equal(parseBytesStrict("1024"), 1024);
  assert.equal(parseBytesStrict("1MB"), 1048576);
  assert.equal(parseBytesStrict("1.5 GB"), Math.round(1.5 * 1024 ** 3));
  assert.equal(parseBytesStrict("128*1024gb"), 128 * 1024 * 1024 ** 3);
  assert.equal(parseBytesStrict("1tb"), 1024 ** 4);
  assert.equal(parseBytesStrict("100 G"), 100 * 1024 ** 3);
});

test("parseBytesStrict returns null on invalid inputs instead of silently becoming 0", () => {
  assert.equal(parseBytesStrict("abc"), null);
  assert.equal(parseBytesStrict("abc-gb"), null);
  assert.equal(parseBytesStrict("100..5GB"), null);
  assert.equal(parseBytesStrict("100 GB extra"), null);
  // stringToBytes keeps legacy 0 fallback for backward compatibility
  assert.equal(stringToBytes("abc"), 0);
});
