import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const nodemgtSource = readFileSync("src/pages/admin/nodemgt/index.tsx", "utf8");
const locales = ["en", "ja_JP", "zh_CN", "zh_TW"].map((name) => ({
  name,
  data: JSON.parse(readFileSync(`src/i18n/locales/${name}.json`, "utf8")),
}));

test("nodemgt chains and outbounds expose connectivity test actions and status chips", () => {
  assert.match(nodemgtSource, /admin:nodemgt\.outbound\.test/);
  assert.match(nodemgtSource, /admin:nodemgt\.chain\.test/);
  assert.match(nodemgtSource, /function ConnectivityChip/);
  assert.match(nodemgtSource, /key:\s*"connectivity"[\s\S]*chainProbes\[row\.id\]/);
  assert.match(nodemgtSource, /key:\s*"connectivity"[\s\S]*outboundProbes\[row\.id\]/);
  assert.match(nodemgtSource, /testChainConnectivity\(row\)/);
  assert.match(nodemgtSource, /testOutboundConnectivity\(row\)/);
  assert.match(nodemgtSource, /function connectivityErrorText/);
  assert.match(nodemgtSource, /clearProbeState\(/);
});

test("nodemgt connectivity test i18n keys exist in all locales", () => {
  const keys = [
    "col_connectivity",
    "test_connectivity",
    "connectivity_testing",
    "connectivity_failed",
    "connectivity_ok",
    "connectivity_probe_target",
    "connectivity_chain_ok",
    "connectivity_err",
    "connectivity_err_busy",
    "connectivity_err_core_stopped",
    "connectivity_err_disabled",
    "connectivity_err_offline",
    "connectivity_err_timeout",
  ];
  for (const { name, data } of locales) {
    for (const key of keys) {
      assert.equal(
        typeof data.nodemgt?.[key],
        "string",
        `missing nodemgt.${key} in ${name}`,
      );
      assert.ok(
        data.nodemgt[key].length > 0,
        `empty nodemgt.${key} in ${name}`,
      );
    }
  }
});
