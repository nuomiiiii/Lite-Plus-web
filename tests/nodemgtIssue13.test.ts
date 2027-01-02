import assert from "node:assert/strict";
import test from "node:test";

import {
  applyReorderedUserIDs,
  effectiveTrafficMode,
  formatNodemgtTrafficBytes,
  formatQuotaUsageTitle,
  formatTrafficMultiplier,
  normalizePlanTrafficMode,
  normalizeUserTrafficMode,
  parseTrafficMultiplierInput,
  remainingDaysInfo,
  sortSubscriptionsByUsers,
  sortUsersByOrder,
} from "../src/pages/admin/nodemgt/userListHelpers.ts";

test("sortUsersByOrder prioritizes positive sort_index then created_at", () => {
  const rows = [
    { id: "u3", sort_index: 0, created_at: "2026-01-01T00:00:00Z" },
    { id: "u2", sort_index: 2, created_at: "2026-01-03T00:00:00Z" },
    { id: "u1", sort_index: 1, created_at: "2026-01-02T00:00:00Z" },
  ];
  assert.deepEqual(
    sortUsersByOrder(rows).map((r) => r.id),
    ["u1", "u2", "u3"],
  );
});

test("applyReorderedUserIDs and sortSubscriptionsByUsers keep subscription list synced", () => {
  const users = [
    { id: "u1", sort_index: 1, created_at: "2026-01-01T00:00:00Z" },
    { id: "u2", sort_index: 2, created_at: "2026-01-02T00:00:00Z" },
    { id: "u3", sort_index: 3, created_at: "2026-01-03T00:00:00Z" },
  ];
  const reordered = sortUsersByOrder(applyReorderedUserIDs(users, ["u3", "u1", "u2"]));
  assert.deepEqual(
    reordered.map((u) => u.id),
    ["u3", "u1", "u2"],
  );
  const subs = [
    { id: "s1", user_id: "u1", created_at: "2026-01-01T00:00:00Z" },
    { id: "s2", user_id: "u2", created_at: "2026-01-02T00:00:00Z" },
    { id: "s3", user_id: "u3", created_at: "2026-01-03T00:00:00Z" },
  ];
  assert.deepEqual(
    sortSubscriptionsByUsers(subs, reordered).map((s) => s.user_id),
    ["u3", "u1", "u2"],
  );
});

test("traffic multiplier parsing and formatting supports 0x free, fractional, and bounds", () => {
  assert.deepEqual(parseTrafficMultiplierInput(""), { ok: true, value: 1 });
  assert.deepEqual(parseTrafficMultiplierInput("0"), { ok: true, value: 0 });
  assert.deepEqual(parseTrafficMultiplierInput("0.5"), { ok: true, value: 0.5 });
  assert.deepEqual(parseTrafficMultiplierInput(".5"), { ok: true, value: 0.5 });
  assert.deepEqual(parseTrafficMultiplierInput("2.345"), { ok: true, value: 2.35 });
  assert.deepEqual(parseTrafficMultiplierInput("0.004"), { ok: false });
  assert.deepEqual(parseTrafficMultiplierInput("-0"), { ok: false });
  assert.deepEqual(parseTrafficMultiplierInput("0x10"), { ok: false });
  assert.deepEqual(parseTrafficMultiplierInput("-0.1"), { ok: false });
  assert.deepEqual(parseTrafficMultiplierInput("101"), { ok: false });
  assert.deepEqual(parseTrafficMultiplierInput("abc"), { ok: false });

  assert.equal(formatTrafficMultiplier(undefined), "1x");
  assert.equal(formatTrafficMultiplier(null), "1x");
  assert.equal(formatTrafficMultiplier("   "), "1x");
  assert.equal(formatTrafficMultiplier(false), "1x");
  assert.equal(formatTrafficMultiplier(0), "0x");
  assert.equal(formatTrafficMultiplier(0.5), "0.5x");
  assert.equal(formatTrafficMultiplier(1), "1x");
  assert.equal(formatTrafficMultiplier(2.5), "2.5x");
});

test("remainingDaysInfo classifies missing, expired, under one day, 1 day, and multi-day expiries", () => {
  const now = Date.parse("2026-12-31T12:00:00Z");
  assert.deepEqual(remainingDaysInfo(null, now), { kind: "none" });
  assert.deepEqual(remainingDaysInfo("", now), { kind: "none" });
  assert.deepEqual(remainingDaysInfo("2026-12-31T11:59:59Z", now), { kind: "expired" });
  assert.deepEqual(remainingDaysInfo("2026-12-31T12:00:00Z", now), { kind: "expired" });
  assert.deepEqual(remainingDaysInfo("2026-12-31T23:00:00Z", now), { kind: "less_than_one" });
  assert.deepEqual(remainingDaysInfo("2027-01-01T12:00:00Z", now), { kind: "days", days: 1 });
  assert.deepEqual(remainingDaysInfo("2027-01-02T11:59:59Z", now), { kind: "days", days: 1 });
  assert.deepEqual(remainingDaysInfo("2027-01-03T12:00:00Z", now), { kind: "days", days: 3 });
  assert.deepEqual(remainingDaysInfo("2027-01-03T12:00:01Z", now), { kind: "days", days: 3 });
});

test("formatNodemgtTrafficBytes keeps small traffic readable instead of rounding to 0.00 GB", () => {
  assert.equal(formatNodemgtTrafficBytes(0), "0 GB");
  assert.equal(formatNodemgtTrafficBytes(-10), "0 GB");
  assert.equal(formatNodemgtTrafficBytes(512), "512 B");
  assert.equal(formatNodemgtTrafficBytes(2048), "2.00 KB");
  assert.equal(formatNodemgtTrafficBytes(5 * 1024 * 1024), "5.00 MB");
  assert.equal(formatNodemgtTrafficBytes(500 * 1024 * 1024), "500.0 MB");
  assert.equal(formatNodemgtTrafficBytes(1.5 * 1024 ** 3), "1.50 GB");
  assert.equal(formatNodemgtTrafficBytes(50 * 1024 ** 3), "50.0 GB");
  assert.equal(formatNodemgtTrafficBytes(2.5 * 1024 ** 4), "2.50 TB");
});

test("traffic mode helpers prioritize user override over plan setting and default to both", () => {
  assert.equal(normalizePlanTrafficMode(""), "both");
  assert.equal(normalizePlanTrafficMode("DOWN"), "down");
  assert.equal(normalizePlanTrafficMode("up"), "up");
  assert.equal(normalizePlanTrafficMode("unknown"), "both");

  assert.equal(normalizeUserTrafficMode(""), "");
  assert.equal(normalizeUserTrafficMode(null), "");
  assert.equal(normalizeUserTrafficMode("both"), "both");
  assert.equal(normalizeUserTrafficMode("down"), "down");
  assert.equal(normalizeUserTrafficMode("up"), "up");
  assert.equal(normalizeUserTrafficMode("unknown"), "");

  // User inherits plan when unset.
  assert.equal(effectiveTrafficMode("", "down"), "down");
  assert.equal(effectiveTrafficMode("", "up"), "up");
  assert.equal(effectiveTrafficMode("", ""), "both");
  // User explicit setting overrides plan setting (even explicit "both" over plan "down").
  assert.equal(effectiveTrafficMode("both", "down"), "both");
  assert.equal(effectiveTrafficMode("up", "down"), "up");
  assert.equal(effectiveTrafficMode("down", "both"), "down");
});

test("formatQuotaUsageTitle includes directional breakdown only when split counters exist", () => {
  assert.equal(formatQuotaUsageTitle("71.9 GB / 1000.0 GB", 0, 0, 0), "71.9 GB / 1000.0 GB");
  assert.equal(formatQuotaUsageTitle("71.9 GB / 1000.0 GB", undefined, null), "71.9 GB / 1000.0 GB");
  assert.equal(
    formatQuotaUsageTitle("71.9 GB / 1000.0 GB", 10 * 1024 ** 3, 60 * 1024 ** 3, 0),
    "71.9 GB / 1000.0 GB\n↑ 10.0 GB · ↓ 60.0 GB",
  );
  assert.equal(
    formatQuotaUsageTitle("80.0 GB / 1000.0 GB", 10 * 1024 ** 3, 20 * 1024 ** 3, 50 * 1024 ** 3),
    "80.0 GB / 1000.0 GB\n↑ 10.0 GB · ↓ 20.0 GB · + 50.0 GB",
  );
  assert.equal(
    formatQuotaUsageTitle("0 GB / 100.0 GB", 0, 0, 0, {
      modeLabel: "双向（服务器出站 + 入站）",
      upLabel: "服务器出站",
      downLabel: "服务器入站",
    }),
    "0 GB / 100.0 GB · 双向（服务器出站 + 入站）",
  );
  assert.equal(
    formatQuotaUsageTitle("1.40 GB / 100.0 GB", 714 * 1024 ** 2, 714 * 1024 ** 2, 0, {
      modeLabel: "双向（服务器出站 + 入站）",
      upLabel: "服务器出站",
      downLabel: "服务器入站",
      legacyLabel: "历史",
    }),
    "1.40 GB / 100.0 GB · 双向（服务器出站 + 入站）\n服务器出站 ↑ 714.0 MB · 服务器入站 ↓ 714.0 MB",
  );
  assert.equal(
    formatQuotaUsageTitle("50.7 GB / 100.0 GB", 714 * 1024 ** 2, 714 * 1024 ** 2, 50 * 1024 ** 3, {
      modeLabel: "单向（仅服务器出站）",
      upLabel: "服务器出站",
      downLabel: "服务器入站",
      legacyLabel: "历史",
    }),
    "50.7 GB / 100.0 GB · 单向（仅服务器出站）\n服务器出站 ↑ 714.0 MB · 服务器入站 ↓ 714.0 MB · 历史 + 50.0 GB",
  );
});
