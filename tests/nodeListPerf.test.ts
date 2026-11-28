import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const contextSource = readFileSync("src/contexts/NodeDetailsContext.tsx", "utf8");
const liveHookSource = readFileSync("src/hooks/use-admin-node-live-data.ts", "utf8");
const serverPageSource = readFileSync("src/pages/admin/index.tsx", "utf8");

test("NodeDetailsContext deduplicates background polls and refreshes cached mount without wiping data", () => {
  assert.match(contextSource, /refreshedAccountRef/);
  assert.match(contextSource, /if \(refreshedAccountRef\.current !== accountKey\)/);
  assert.match(contextSource, /skipIfInFlight:\s*true,\s*background:\s*true/);
  assert.match(contextSource, /if \(\s*options\?\.background &&\s*cachedNodeDetails\?\.accountKey === targetAccount\s*\)/);
  assert.match(contextSource, /export function clearNodeDetailsCache/);
});

test("node list uses lightweight online_only status polling while preserving compact full metrics", () => {
  assert.match(liveHookSource, /export function useAdminNodeOnlineStatus/);
  assert.match(liveHookSource, /"common:getNodesLatestStatus",\s*\{\s*online_only:\s*true\s*\}/);
  assert.match(liveHookSource, /"common:getNodesLatestStatus",\s*\{\s*compact:\s*true\s*\}/);
  assert.match(serverPageSource, /useAdminNodeOnlineStatus/);
});
