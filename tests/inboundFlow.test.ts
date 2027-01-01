import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../src/pages/admin/nodemgt/index.tsx", import.meta.url), "utf8");

test("existing inbound keeps empty flow instead of filling vision", () => {
  assert.match(source, /flow: flowForCore\(str\(row\?\.flow, existing \? "" : defaultInboundFlow\(protocol, transport, security, core\)\), core\)/);
});

test("tls inbound defaults to empty flow, reality still defaults to vision", () => {
  assert.match(source, /return security === "reality" \? "xtls-rprx-vision" : ""/);
  assert.match(
    source,
    /flow: defaultInboundFlow\(sheet\.form\.protocol, value === "reality" \? "tcp" : sheet\.form\.transport, value, sheet\.form\.core\)/,
  );
});

test("xray core hides hysteria2 tuic and anytls from protocol pickers", () => {
  assert.match(source, /function xrayUnsupportedProtocol\(protocol: string\) \{/);
  assert.match(source, /return protocol === "hysteria2" \|\| protocol === "tuic" \|\| protocol === "anytls"/);
  assert.match(source, /function protocolsForCore\(core: string, protocols: readonly string\[\], current = ""\) \{/);
  assert.match(source, /options=\{protocolsForCore\(sheet\.form\.core, PROTOCOLS, sheet\.form\.protocol\)\.map/);
  assert.match(source, /options=\{protocolsForCore\(sheet\.form\.core, OUTBOUND_PROTOCOLS, sheet\.form\.protocol\)\.map/);
});

test("sing-box vless tcp tls/reality can use the same vision flow as xray", () => {
  assert.match(source, /function canUseFlow\(protocol: string, transport: string, security: string, _core = "xray"\) \{/);
  assert.doesNotMatch(source, /if \(core === "sing-box"\) return false;/);
  assert.match(source, /return protocol === "vless" && transport === "tcp" && \(security === "tls" \|\| security === "reality"\);/);
  assert.match(source, /if \(core === "sing-box"\) return \["", "xtls-rprx-vision"\] as const;/);
  assert.match(source, /if \(core === "sing-box" && flow\.toLowerCase\(\)\.includes\("vision"\)\) return "xtls-rprx-vision";/);
  assert.match(source, /options=\{flowsFor\(sheet\.form\.core\)\.map/);
});

test("choosing reality fills a short id instead of leaving the field blank", () => {
  assert.match(source, /value === "reality" \? sheet\.form\.reality_short_id \|\| randomRealityShortID\(\) : ""/);
});

test("choosing reality overwrites leftover tls/hy2 sni with the dest host", () => {
  assert.match(source, /sni: form\.security === "reality" \? shareSNI\(form, "reality"\) : form\.sni/);
  assert.match(source, /sni: destHost\(value\)/);
});

test("custom reality dest clears leftover sni then copies typed dest host", () => {
  assert.match(source, /setForm\(\{ reality_dest: "", reality_server_names: "", sni: "" \}\)/);
  assert.match(source, /onChange=\{\(value\) => setForm\(\{ reality_dest: value, reality_server_names: destHost\(value\), sni: destHost\(value\) \}\)\}/);
});

test("disabled routes outbounds and users still follow the node apply-config chip", () => {
  assert.doesNotMatch(source, /function rowPushedToNode/);
  assert.doesNotMatch(source, /if \(!rowPushedToNode\(row\)\) return "not_started"/);
  assert.match(source, /function inboundDeliveryOf\(row\?: any, cmd\?: any\) \{\s*const status = deliveryStatusOf\(cmd\);/);
  assert.match(source, /if \(!Number\.isFinite\(rowAt\)\) return false;/);
  assert.match(source, /function userDeliveryCmd/);
  assert.match(source, /function chainDeliveryCmd/);
  assert.match(source, /function deliveryCmdFresh/);
  assert.match(source, /freshChainCmd\(row, leftCmds\)/);
});

test("new outbound copies uuid from the inbound's granted user", () => {
  assert.match(source, /const uuid = uuidForInbound\(inbound, users\) \|\| sheet\?\.form\.uuid \|\| ""/);
  assert.match(source, /outboundPasswordFromInbound\(inbound, users\)/);
  assert.match(source, /const secretProtocol = \["shadowsocks", "hysteria2", "tuic", "trojan", "anytls"\]\.includes\(fields\.protocol\)/);
  assert.match(source, /password: secretProtocol \? ssPassword/);
});

test("reuse built-in HTTPS does not copy certificate domain into public host", () => {
  assert.doesNotMatch(source, /certShareDomain/);
  assert.doesNotMatch(source, /reuse && domain \? domain/);
  assert.match(source, /sub_public_host: nextCfg\.sub_public_host/);
});

test("inbound other-share keeps public port on save", () => {
  assert.match(source, /public_port: Number\(row\?\.public_port \|\| 0\) > 0 \? str\(row\?\.public_port\) : ""/);
  assert.match(source, /public_port: Number\(form\.public_port \|\| 0\)/);
  assert.match(source, /label=\{t\("nodemgt\.public_port"\)\}/);
});

test("editing an expired user does not reactivate them", () => {
  assert.match(source, /enabled: row\?\.status === "disabled" \|\| row\?\.status === "expired" \? "false" : "true"/);
  assert.match(
    source,
    /status: form\.enabled === "false" \? \(form\.status === "expired" \? "expired" : "disabled"\) : "active"/,
  );
});

test("new user save does not pop a one-shot credential dialog", () => {
  assert.doesNotMatch(source, /saved\?\.secret/);
  assert.doesNotMatch(source, /nodemgt\.issue_cred/);
  assert.doesNotMatch(source, /admin:nodemgt\.credential\.issue/);
});

test("freedom domain strategy yields to a non-dual node dial stack", () => {
  assert.match(source, /nodemgt\.domain_strategy_node_help/);
  assert.match(source, /nodeDialStackOf\(sheet\.form\.node_uuid\) === "dual"/);
});

test("overview edits per-node outbound dial stack for both cores", () => {
  assert.match(source, /admin:nodemgt\.node\.upsert/);
  assert.match(source, /const DIAL_STACKS = \["dual", "ipv4", "ipv6", "prefer_ipv4", "prefer_ipv6"\] as const;/);
  assert.match(source, /openEdit\("node", row\)/);
  assert.match(source, /applyXrayDialStack|dial_stack/);
});

test("toggling outbound route or user keeps the row index instead of appending", () => {
  assert.match(source, /const idx = rows\.findIndex\(\(item\) => str\(item\?\.id \|\| item\?\.node_uuid\) === id\)/);
  assert.match(source, /created_at: prev\.created_at \|\| row\.created_at/);
  assert.doesNotMatch(source, /\[\.\.\.rows\.filter\(\(item\) => str\(item\?\.id\) !== id\), row\]/);
  assert.match(source, /visibleOutbounds = outbounds\.filter[\s\S]*?\.sort\(byCreatedAt\)/);
  assert.match(source, /orderedAllUsers[\s\S]*?sortUsersByOrder\(users\.filter\(\(row\) => !isRelayAccount\(row\)\)\)/);
});

test("save and delete patch the list before reload so a fetch failure cannot hide the change", () => {
  assert.match(source, /patchNodemgtSnapshot/);
  assert.match(source, /userViewFromUpsert/);
  assert.match(source, /loadAfterChange/);
  assert.match(source, /reload:\s*true/);
  assert.match(source, /DELETE_LIST_KEY/);
  assert.match(source, /commitRows\(key/);
});

test("shadowsocks inbound network is tcp,udp / tcp / udp", () => {
  assert.match(source, /if \(protocol === "shadowsocks"\) return \["tcp,udp", "tcp", "udp"\]/);
  assert.match(source, /if \(protocol === "shadowsocks"\) return "tcp,udp"/);
  assert.match(source, /label=\{sheet\.form\.protocol === "shadowsocks" \? t\("nodemgt\.col_network"\) : t\("nodemgt\.col_transport"\)\}/);
  assert.match(source, /function outboundTransportsFor\(protocol: string\)/);
  assert.match(source, /if \(protocol === "shadowsocks"\) return transportsFor\(protocol\)/);
  assert.match(source, /options=\{outboundTransportsFor\(sheet\.form\.protocol\)\.map/);
});

test("sing-box udp inbounds expose udp_fragment and send it on save", () => {
  assert.match(source, /function inboundShowsUDPFragment\(protocol: string, transport: string, core: string\)/);
  assert.match(source, /return inboundUsesUDP\(protocol, transport\) && core === "sing-box"/);
  assert.match(source, /title=\{t\("nodemgt\.udp_fragment"\)\}/);
  assert.match(source, /udp_fragment: inboundShowsUDPFragment\(form\.protocol, form\.transport, form\.core\) \? form\.udp_fragment === "true" : undefined/);
});

test("delete toasts as soon as the row is gone instead of waiting for the full reload", () => {
  assert.match(
    source,
    /const removeRow = async \(method: string, id: string, firewallGrant\?: string\) => \{[\s\S]*?toast\.success\(t\("nodemgt.saved"\)\);[\s\S]*?void load\(\{ force: true, reload: true \}\)/,
  );
});

test("forwarding chains use a nodemgt table and optional primary/backup form", () => {
  assert.match(source, /"\/forwarding": "chains"/);
  assert.match(source, /admin:nodemgt\.chain\.upsert/);
  assert.match(source, /landing_inbound_ids/);
  assert.match(source, /backup_direct/);
  assert.match(source, /fallback_direct/);
  assert.match(source, /chain_fallback_all/);
  assert.match(source, /strategy === "failover" && form\.backup_id !== "direct"/);
  assert.match(source, /chain_strategy_none/);
  assert.match(source, /chain_strategy_failover/);
  assert.match(source, /backup_id/);
  assert.match(source, /id="chains"/);
  assert.match(source, /tab === "chains" \? \([\s\S]*key: "delivery"[\s\S]*chainDeliveryCmd\(row, delivery\)/);
  assert.match(source, /visibleOutbounds = outbounds\.filter\(\(row\) => !chainManaged\(row\)/);
  assert.match(source, /function isRelayAccount/);
  assert.match(source, /orderedAllUsers[\s\S]*?users\.filter\(\(row\) => !isRelayAccount\(row\)\)/);
  assert.match(source, /nonRelaySubs[\s\S]*?subs\.filter\(\(row\) => !isRelayAccount\(row\)\)/);
  assert.match(source, /chainStrategyOf\(sheet\.form\.strategy\) === "failover" \? "nodemgt\.chain_primary" : "nodemgt\.chain_landings"/);
  assert.match(source, /chain_landings_single_help/);
  assert.doesNotMatch(source, /value: "", label: t\("nodemgt\.chain_landing_required"\)/);
  assert.doesNotMatch(source, /value: "", label: t\("nodemgt\.chain_backup_required"\)/);
  assert.doesNotMatch(source, /ids\[1\] \|\| "direct"/);
  assert.match(source, /function chainStrategyFields/);
  assert.match(source, /current === "urltest"/);
  assert.match(source, /current === "failover"/);
  assert.doesNotMatch(source, /backupLanding/);
  assert.match(source, /function routeStrategyFields/);
  assert.match(source, /nodemgt\.route_primary/);
  assert.match(source, /nodemgt\.route_backup/);
  assert.match(source, /outbound_id: str\(row\?\.outbound_id\),/);
  assert.doesNotMatch(source, /outbound_id: str\(row\?\.outbound_id, "direct"\)/);
  assert.doesNotMatch(source, /value: "", label: t\("nodemgt\.route_all_inbounds"\)/);
  assert.match(source, /backup_outbound_id: strategy === "failover" \? form\.backup_id : ""/);
  assert.match(source, /nodemgt\.chain_fallback_col/);
  assert.match(source, /nodemgt\.chain_in_use/);
  assert.match(source, /nodemgt\.chain_route_in_use/);
  assert.match(source, /nodemgt\.chain_outbound_in_use/);
  assert.match(source, /function chainSourceInboundIDs/);
  assert.match(source, /sourceIDs\.some\(\(id\) => busy\.routeIDs\.has\(id\)\)/);
  assert.doesNotMatch(source, /\[\.\.\.sourceIDs, \.\.\.landingIDs\]\.some\(\(id\) => busy\.routeIDs\.has\(id\)\)/);
  assert.match(source, /function routeUserIDsOf/);
  assert.match(source, /user_ids: csvIDs\(form\.user_ids\)/);
  assert.match(source, /user_ids: routeUserIDsOf\(row\)\.join\(","\)/);
  assert.match(source, /nodemgt\.route_match_users/);
  assert.match(source, /nodemgt\.route_all_users/);
  assert.match(source, /if \(routeUserIDsOf\(row\)\.length\) continue;/);
  assert.match(source, /forwardingSourceInboundIDs\.has\(form\.inbound_id\) && !csvIDs\(form\.user_ids\)\.length/);
});

test("route save toasts this operation not the latest node delivery", () => {
  const toastSource = readFileSync(new URL("../src/pages/admin/nodemgt/routeDeliveryToast.ts", import.meta.url), "utf8");
  assert.match(source, /toastRouteAfterSync\(\{/);
  assert.match(source, /toastAfterSync\(nodeUUID, rows, str\(saved\?\.operation_id\), str\(saved\?\.delivery_status\), str\(saved\?\.last_error\)\)/);
  assert.match(toastSource, /"admin:nodemgt.control.status", \{ operation_id: operationId \}/);
  assert.match(toastSource, /item\.operation_id === operationId/);
  assert.match(toastSource, /deliveryStatus === "enqueue_failed"/);
  assert.match(toastSource, /status === "superseded"/);
  assert.match(toastSource, /nodemgt\.delivery_superseded/);
  assert.match(toastSource, /nodemgt\.delivery_enqueue_failed/);
  assert.doesNotMatch(
    toastSource,
    /rows\.find\(\(item\) => item\.operation_id === operationId\) \|\| rows\.find\(\(item\) => item\.node_uuid === nodeUUID\)/,
  );
});

test("moving a firewall-linked inbound across nodes requires firewall grant", async () => {
  const { inboundNeedsFirewallGrant } = await import("../src/pages/admin/nodemgt/inboundToOutbound.ts");
  const existing = {
    node_uuid: "node-a",
    firewall_linked: true,
    enabled: true,
    port: 443,
    protocol: "vless",
    stack: "dual",
    transport: "tcp",
  };
  const sameNodeForm = {
    node_uuid: "node-a",
    firewall_allow: "true",
    enabled: "true",
    port: "443",
    protocol: "vless",
    stack: "dual",
    transport: "tcp",
  };
  assert.equal(inboundNeedsFirewallGrant(sameNodeForm, existing, true, true), false);
  assert.equal(inboundNeedsFirewallGrant({ ...sameNodeForm, node_uuid: "node-b" }, existing, true, true), true);
  assert.equal(inboundNeedsFirewallGrant({ ...sameNodeForm, node_uuid: "node-b" }, existing, false, true), true);
  assert.equal(inboundNeedsFirewallGrant({ ...sameNodeForm, node_uuid: "node-b", firewall_allow: "false" }, existing, true, true), true);
  assert.equal(inboundNeedsFirewallGrant({ ...sameNodeForm, node_uuid: "node-b", firewall_allow: "false" }, existing, true, false), false);
});
