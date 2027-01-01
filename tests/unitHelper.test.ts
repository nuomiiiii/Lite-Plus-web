import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  autocompleteByteUnitInput,
  formatBytes,
  formatTrafficLimitBytes,
  isNegativeByteInput,
  normalizeByteUnitShorthand,
  parseBytesStrict,
  parseTrafficCalibrationInput,
  parseTrafficLimitBytes,
  stringToBytes,
} from "../src/utils/unitHelper.ts";

test("reset traffic rejects a negative amount and still accepts zero", () => {
  assert.equal(isNegativeByteInput("-1"), true);
  assert.equal(isNegativeByteInput("-1 GB"), true);
  assert.equal(isNegativeByteInput(" -10GB"), true);
  assert.equal(isNegativeByteInput("5*-1gb"), true);
  assert.equal(stringToBytes("-1GB") < 0, true);
  assert.equal(isNegativeByteInput("0"), false);
  assert.equal(isNegativeByteInput("0 B"), false);
  assert.equal(isNegativeByteInput("100 GB"), false);
  assert.equal(isNegativeByteInput(""), false);
});

test("parseBytesStrict parses valid byte strings and expressions without eval", () => {
  const unitHelperSource = readFileSync(path.resolve("src/utils/unitHelper.ts"), "utf8");
  assert.doesNotMatch(unitHelperSource, /\bnew\s+Function\b/);
  assert.doesNotMatch(unitHelperSource, /\beval\s*\(/);

  assert.equal(parseBytesStrict(""), 0);
  assert.equal(parseBytesStrict("0"), 0);
  assert.equal(parseBytesStrict("0 B"), 0);
  assert.equal(parseBytesStrict("1024"), 1024);
  assert.equal(parseBytesStrict("1MB"), 1048576);
  assert.equal(parseBytesStrict("1.5 GB"), Math.round(1.5 * 1024 ** 3));
  assert.equal(parseBytesStrict("128*1024gb"), 128 * 1024 * 1024 ** 3);
  assert.equal(parseBytesStrict("1tb"), 1024 ** 4);
  assert.equal(parseBytesStrict("100 G"), 100 * 1024 ** 3);
  assert.equal(parseBytesStrict("2GB"), 2 * 1024 ** 3);
  assert.equal(parseBytesStrict("1e3kb"), 1000 * 1024);
  assert.equal(parseBytesStrict("0.2gb"), Math.round(0.2 * 1024 ** 3));
  assert.equal(parseBytesStrict("6,222,765 MB"), 6222765 * 1024 ** 2);
  // Leading zeros must be parsed as base-10, never octal.
  assert.equal(parseBytesStrict("010 GB"), 10 * 1024 ** 3);
  assert.equal(parseBytesStrict("08 GB"), 8 * 1024 ** 3);
  assert.equal(parseBytesStrict("10/2 GB"), 5 * 1024 ** 3);
  assert.equal(parseBytesStrict("10+5*2 GB"), 20 * 1024 ** 3);
});

test("parseBytesStrict returns null on invalid inputs instead of silently becoming 0", () => {
  assert.equal(parseBytesStrict("abc"), null);
  assert.equal(parseBytesStrict("abc-gb"), null);
  assert.equal(parseBytesStrict("100..5GB"), null);
  assert.equal(parseBytesStrict("100 GB extra"), null);
  assert.equal(parseBytesStrict("2GB0 B"), null);
  assert.equal(parseBytesStrict("0 B2GB"), null);
  assert.equal(parseBytesStrict("1Gbps"), null);
  assert.equal(parseBytesStrict("1/0 GB"), null);
  assert.equal(parseBytesStrict("1e GB"), null);
  // Bare unit strings without a numeric value must be rejected rather than becoming 1 * unit.
  assert.equal(parseBytesStrict("GB"), null);
  assert.equal(parseBytesStrict(" GB"), null);
  assert.equal(parseBytesStrict("B"), null);
  assert.equal(parseBytesStrict("MB"), null);
  // stringToBytes keeps legacy 0 fallback for backward compatibility
  assert.equal(stringToBytes("abc"), 0);
  assert.equal(stringToBytes(" GB"), 0);
});

test("autocompleteByteUnitInput expands shorthand units without breaking backspace or fast gb/tb typing", () => {
  assert.equal(autocompleteByteUnitInput("100g", "100"), "100 GB");
  assert.equal(autocompleteByteUnitInput("100G", "100"), "100 GB");
  assert.equal(autocompleteByteUnitInput("100 G", "100 "), "100 GB");
  assert.equal(autocompleteByteUnitInput("1.5t", "1.5"), "1.5 TB");
  assert.equal(autocompleteByteUnitInput("1.5T", "1.5"), "1.5 TB");
  assert.equal(autocompleteByteUnitInput("1.5 T", "1.5 "), "1.5 TB");
  assert.equal(autocompleteByteUnitInput("512m", "512"), "512 MB");
  assert.equal(autocompleteByteUnitInput("64k", "64"), "64 KB");
  assert.equal(autocompleteByteUnitInput("2p", "2"), "2 PB");
  // Selecting all and pasting a shorter shorthand string (e.g. replacing "1.36 TB" with "500G") expands immediately.
  assert.equal(autocompleteByteUnitInput("500G", "1.36 TB"), "500 GB");
  assert.equal(autocompleteByteUnitInput("2t", "480.06 GB"), "2 TB");
  // Fast typing "100gb" or "1.5TB": swallow the trailing b/B right after auto-expansion.
  assert.equal(autocompleteByteUnitInput("100 GBb", "100 GB"), "100 GB");
  assert.equal(autocompleteByteUnitInput("1.5 TBB", "1.5 TB"), "1.5 TB");
  // Backspace from "100 GB" -> "100 G" must not re-expand and trap the user.
  assert.equal(autocompleteByteUnitInput("100 G", "100 GB"), "100 G");
  assert.equal(autocompleteByteUnitInput("1.5 T", "1.5 TB"), "1.5 T");
  assert.equal(autocompleteByteUnitInput("10 G", "100 G"), "10 G");
  // Typing a new unit after deleting the old one expands cleanly.
  assert.equal(autocompleteByteUnitInput("100 t", "100 "), "100 TB");
  // Incomplete or non-shorthand inputs stay untouched.
  assert.equal(autocompleteByteUnitInput("100.", "100"), "100.");
  assert.equal(autocompleteByteUnitInput("100 B", "100 "), "100 B");
});

test("normalizeByteUnitShorthand and parseTrafficCalibrationInput support shorthand units", () => {
  assert.equal(normalizeByteUnitShorthand("500g"), "500 GB");
  assert.equal(normalizeByteUnitShorthand("1.5T"), "1.5 TB");
  assert.equal(normalizeByteUnitShorthand("256 m"), "256 MB");
  assert.equal(normalizeByteUnitShorthand("100 gb"), "100 GB");
  assert.equal(normalizeByteUnitShorthand("42"), "42");

  assert.equal(parseTrafficCalibrationInput("500g"), 500 * 1024 ** 3);
  assert.equal(parseTrafficCalibrationInput("500 G"), 500 * 1024 ** 3);
  assert.equal(parseTrafficCalibrationInput("1.5t"), Math.round(1.5 * 1024 ** 4));
  assert.equal(parseTrafficCalibrationInput("1.5 TB"), Math.round(1.5 * 1024 ** 4));
  assert.equal(parseTrafficCalibrationInput("256m"), 256 * 1024 ** 2);
  assert.equal(parseTrafficCalibrationInput("10k"), 10 * 1024);
  assert.equal(parseTrafficCalibrationInput("0 B"), 0);
  assert.equal(parseTrafficCalibrationInput("0"), 0);
  assert.equal(parseTrafficCalibrationInput(""), null);
  assert.equal(parseTrafficCalibrationInput("-10 GB"), null);
  assert.equal(parseTrafficCalibrationInput("10 GB extra"), null);
  assert.equal(parseTrafficCalibrationInput("99999999 PB"), null);
});

test("formatTrafficLimitBytes and parseTrafficLimitBytes default to GB safely while keeping formatBytes and parseBytesStrict unchanged", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(parseBytesStrict("1024"), 1024);

  assert.equal(formatTrafficLimitBytes(0), "0 GB");
  assert.equal(formatTrafficLimitBytes(-1), "0 GB");
  assert.equal(formatTrafficLimitBytes(Number.NaN), "0 GB");
  assert.equal(formatTrafficLimitBytes(500), "500 B");
  assert.equal(formatTrafficLimitBytes(1024 ** 3), "1.00 GB");

  assert.equal(parseTrafficLimitBytes(""), 0);
  assert.equal(parseTrafficLimitBytes("0"), 0);
  assert.equal(parseTrafficLimitBytes("0 GB"), 0);
  assert.equal(parseTrafficLimitBytes("0 B"), 0);
  assert.equal(parseTrafficLimitBytes("500"), 500 * 1024 ** 3);
  assert.equal(parseTrafficLimitBytes("1.5"), Math.round(1.5 * 1024 ** 3));
  assert.equal(parseTrafficLimitBytes("10+5"), 15 * 1024 ** 3);
  assert.equal(parseTrafficLimitBytes("500 B"), 500);
  assert.equal(parseTrafficLimitBytes("512 MB"), 512 * 1024 ** 2);
  assert.equal(parseTrafficLimitBytes("1 TB"), 1024 ** 4);
  assert.equal(parseTrafficLimitBytes(" GB"), null);
  assert.equal(parseTrafficLimitBytes("GB"), null);
  assert.equal(parseTrafficLimitBytes("-5"), null);
  assert.equal(parseTrafficLimitBytes("99999999"), null);
  assert.equal(parseTrafficLimitBytes("99999999 PB"), null);
  assert.equal(isNegativeByteInput("0 GB"), false);
  assert.equal(isNegativeByteInput(" GB"), false);
});
