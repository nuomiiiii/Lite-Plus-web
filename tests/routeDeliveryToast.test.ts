import assert from "node:assert/strict";
import test from "node:test";

import { toastRouteAfterSync } from "../src/pages/admin/nodemgt/routeDeliveryToast.ts";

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
