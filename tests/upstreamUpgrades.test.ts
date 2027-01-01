import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  matchesRemoteExecNode,
  remoteExecNodeSearchText,
  type RemoteExecNodeSearchItem,
} from "../src/utils/remoteExecNodes.ts";

const readSrc = (rel: string) =>
  readFileSync(new URL(`../src/${rel}`, import.meta.url), "utf8");

test("remote exec node search matches UUIDs as well as name and metadata", () => {
  const node: RemoteExecNodeSearchItem = {
    uuid: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    name: "Edge-SG",
    ipv4: "198.51.100.7",
  };
  assert.equal(matchesRemoteExecNode(node, "9b1deb4d"), true);
  assert.equal(matchesRemoteExecNode(node, "3B7D-4BAD"), true);
  assert.equal(remoteExecNodeSearchText(node).includes("9b1deb4d"), true);
});

test("admin node list supports UUID search and batch operations without agent version switching", () => {
  const indexSrc = readSrc("pages/admin/index.tsx");
  const batchBarSrc = readSrc("components/admin/AdminNodeBatchBar.tsx");
  const execSrc = readSrc("pages/admin/exec.tsx");

  assert.match(indexSrc, /function nodeSearchHaystack[\s\S]*node\.uuid/);
  assert.match(indexSrc, /<AdminNodeBatchBar\b/);
  assert.match(batchBarSrc, /admin\.batch\.edit_info/);
  assert.match(batchBarSrc, /admin\.batch\.edit_billing/);
  assert.match(batchBarSrc, /<Select\.Root[\s\S]*name="billingCycle"[\s\S]*value="1825"[\s\S]*value="-1"/);
  assert.match(batchBarSrc, /\/admin\/exec\?nodes=/);
  assert.doesNotMatch(batchBarSrc, /switchVersion|update\s+--version/i);
  assert.match(execSrc, /searchParams\.get\("nodes"\)/);
});

test("login and account security support OAuth 2FA verification and recovery codes", () => {
  const loginSrc = readSrc("components/admin/shell/AdminLoginPage.tsx");
  const securitySrc = readSrc("pages/admin/settings/account-security.tsx");

  assert.match(loginSrc, /oauth_2fa/);
  assert.match(loginSrc, /\/api\/oauth\/2fa\/status/);
  assert.match(loginSrc, /\/api\/oauth\/2fa\/verify/);
  assert.match(securitySrc, /\/api\/admin\/2fa\/recovery-codes/);
  assert.match(securitySrc, /\/api\/admin\/2fa\/recovery-codes\/regenerate/);
});

test("general settings and terminal support idle retention, startDir, folder upload, and properties", () => {
  const generalSrc = readSrc("pages/admin/settings/general.tsx");
  const remoteSessionSrc = readSrc("pages/terminal/RemoteSession.tsx");
  const fileManagerSrc = readSrc("pages/terminal/FileManager.tsx");

  assert.match(generalSrc, /remote_idle_timeout_minutes/);
  assert.match(remoteSessionSrc, /startDir/);
  assert.match(fileManagerSrc, /webkitdirectory/);
  assert.match(fileManagerSrc, /open_in_terminal/);
  assert.match(fileManagerSrc, /terminal\.files\.properties/);
  assert.match(fileManagerSrc, /application\/x-lite-remote-entry/);
  assert.match(remoteSessionSrc, /application\/x-lite-remote-entry/);
  assert.match(remoteSessionSrc, /writingsuggestions",\s*"false"/);
  assert.match(remoteSessionSrc, /data-ms-editor",\s*"false"/);
});
