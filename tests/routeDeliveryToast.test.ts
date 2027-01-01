import assert from "node:assert/strict";
import test from "node:test";

import { configDeliveryCommand, deliveryPending, reverseDeliveryCommand, toastRouteAfterSync } from "../src/pages/admin/nodemgt/routeDeliveryToast.ts";

test("configDeliveryCommand prefers latest_config over non-config commands", () => {
  const applied = {
    node_uuid: "n1", kind: "applyConfig", created_at: "2026-12-10T00:00:00Z", status: "applied",
  };
  const cert = {
    node_uuid: "n1", kind: "needCSR", created_at: "2026-12-11T00:00:00Z", status: "failed", last_error: "dns error",
  };
  assert.equal(configDeliveryCommand(applied), applied);
  assert.equal(configDeliveryCommand({ ...cert, latest_config: applied }), applied);
  assert.equal(configDeliveryCommand({ ...applied, status: "superseded", latest_config: applied }), applied);
  assert.equal(configDeliveryCommand(cert), undefined);
  assert.equal(configDeliveryCommand({ ...cert, status: "superseded" }), undefined);
});

test("reverse delivery keeps the snapshot result across other node operations", () => {
  const updated = "2026-12-11T10:00:00Z";
  const failed = {
    node_uuid: "home", kind: "applyConfig", created_at: updated, status: "failed", last_error: "bad config",
  };
  const cert = { node_uuid: "home", kind: "needCSR", created_at: "2026-12-11T10:00:01Z", status: "applied" };
  assert.equal(reverseDeliveryCommand(failed, updated), failed);
  assert.equal(reverseDeliveryCommand(failed, updated, "2026-12-11T10:05:00Z"), undefined);
  assert.equal(reverseDeliveryCommand({ ...cert, latest_config: failed }, updated), failed);
  assert.equal(reverseDeliveryCommand(cert, updated), undefined);
  assert.equal(reverseDeliveryCommand(failed, cert.created_at), undefined);
  assert.equal(reverseDeliveryCommand({ ...cert, node_uuid: "entry", latest_config: failed }, updated), undefined);
  assert.equal(deliveryPending({ ...cert, latest_config: { ...failed, status: "sent" } }), true);
  assert.equal(deliveryPending({ ...cert, latest_config: failed }), false);
});

function harness() {
  const queries: Array<{ method: string; params?: unknown }> = [];
  const toasts: Array<{ kind: "success" | "error"; text: string }> = [];
  let reply: any = null;
  let fail = false;
  const api = {
    queries,
    toasts,
    setReply(value: any) {
      reply = value;
      fail = false;
    },
    setMissing() {
      reply = null;
      fail = true;
    },
    t: (key: string) => key,
    errorMessage: (err: unknown) => String(err || ""),
    call: async (method: string, params?: unknown) => {
      queries.push({ method, params });
      if (fail) throw new Error("not found");
      return reply;
    },
    toast: {
      success: (text: string) => toasts.push({ kind: "success", text }),
      error: (text: string) => toasts.push({ kind: "error", text }),
    },
  };
  return api;
}

const listOnlyB = [{ node_uuid: "node-1", operation_id: "save-B", status: "applied" }];

test("superseded A is queried even when the node list only has applied B", async () => {
  const h = harness();
  h.setReply({ node_uuid: "node-1", operation_id: "save-A", status: "superseded" });
  await toastRouteAfterSync({
    nodeUUID: "node-1",
    rows: listOnlyB,
    operationId: "save-A",
    deliveryStatus: "saved",
    t: h.t,
    call: h.call,
    toast: h.toast,
    errorMessage: h.errorMessage,
  });
  assert.deepEqual(h.queries, [{ method: "admin:nodemgt.control.status", params: { operation_id: "save-A" } }]);
  assert.deepEqual(h.toasts, [{ kind: "success", text: "nodemgt.delivery_superseded" }]);
});

test("missing A stays on this operation's waiting status", async () => {
  const h = harness();
  h.setMissing();
  await toastRouteAfterSync({
    nodeUUID: "node-1",
    rows: listOnlyB,
    operationId: "save-A",
    deliveryStatus: "saved",
    t: h.t,
    call: h.call,
    toast: h.toast,
    errorMessage: h.errorMessage,
  });
  assert.deepEqual(h.queries, [{ method: "admin:nodemgt.control.status", params: { operation_id: "save-A" } }]);
  assert.deepEqual(h.toasts, [{ kind: "success", text: "nodemgt.delivery_saved" }]);
});

test("applied A toasts applied from the exact operation", async () => {
  const h = harness();
  h.setReply({ node_uuid: "node-1", operation_id: "save-A", status: "applied" });
  await toastRouteAfterSync({
    nodeUUID: "node-1",
    rows: listOnlyB,
    operationId: "save-A",
    t: h.t,
    call: h.call,
    toast: h.toast,
    errorMessage: h.errorMessage,
  });
  assert.deepEqual(h.queries, [{ method: "admin:nodemgt.control.status", params: { operation_id: "save-A" } }]);
  assert.deepEqual(h.toasts, [{ kind: "success", text: "nodemgt.delivery_applied" }]);
});

test("legacy fallback without operationId ignores non-config errors like failed cert", async () => {
  const h = harness();
  await toastRouteAfterSync({
    nodeUUID: "node-1",
    rows: [{ node_uuid: "node-1", kind: "needCSR", status: "failed", last_error: "DNS error" }],
    t: h.t,
    call: h.call,
    toast: h.toast,
    errorMessage: h.errorMessage,
  });
  assert.deepEqual(h.toasts, [{ kind: "success", text: "nodemgt.delivery_not_started" }]);
});

test("failed A toasts this operation's failure", async () => {
  const h = harness();
  h.setReply({ node_uuid: "node-1", operation_id: "save-A", status: "failed", last_error: "apply failed" });
  await toastRouteAfterSync({
    nodeUUID: "node-1",
    rows: listOnlyB,
    operationId: "save-A",
    t: h.t,
    call: h.call,
    toast: h.toast,
    errorMessage: h.errorMessage,
  });
  assert.deepEqual(h.queries, [{ method: "admin:nodemgt.control.status", params: { operation_id: "save-A" } }]);
  assert.deepEqual(h.toasts, [{ kind: "error", text: "apply failed" }]);
});
