export function deliveryStatusOf(row?: { status?: unknown } | null) {
  const raw = String(row?.status || "").toLowerCase();
  if (raw === "pending") return "saved";
  return raw || "not_started";
}

type DeliveryCommand = {
  node_uuid: string;
  kind: string;
  created_at: string;
  status: string;
  last_error?: string;
};

type NodeDelivery = DeliveryCommand & { latest_config?: DeliveryCommand };

// A later certificate or quota operation says nothing about the snapshot.
// Older servers may have no config result left in the status list.
export function reverseDeliveryCommand(latest: NodeDelivery | undefined, chainUpdatedAt: string) {
  const config = latest?.kind === "applyConfig" ? latest : latest?.latest_config;
  if (config?.kind !== "applyConfig" || config.node_uuid !== latest?.node_uuid) return undefined;
  return Date.parse(config.created_at) >= Date.parse(chainUpdatedAt) ? config : undefined;
}

export function deliveryPending(row: NodeDelivery) {
  return [row, row.latest_config].some((cmd) => {
    const status = deliveryStatusOf(cmd);
    return status === "saved" || status === "sent";
  });
}

type ToastFn = { success: (text: string) => void; error: (text: string) => void };
type Translate = (key: string) => string;
type RPCCall = (method: string, params?: unknown) => Promise<any>;

export async function waitForRouteOperation(
  operationId: string,
  call: RPCCall,
  delay: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  let last: any = null;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      last = await call("admin:nodemgt.control.status", { operation_id: operationId });
      const status = deliveryStatusOf(last);
      if (status === "applied" || status === "failed" || status === "superseded") return last;
    } catch {
      return last;
    }
    await delay(300);
  }
  return last;
}

export async function toastRouteAfterSync(input: {
  nodeUUID?: string;
  rows: any[];
  operationId?: string;
  deliveryStatus?: string;
  lastError?: string;
  t: Translate;
  call: RPCCall;
  toast: ToastFn;
  errorMessage: (err: unknown, t: Translate) => string;
  delay?: (ms: number) => Promise<void>;
}) {
  const { nodeUUID, rows, operationId, deliveryStatus, lastError, t, call, toast, errorMessage, delay } = input;
  if (deliveryStatus === "enqueue_failed") {
    toast.error(errorMessage(lastError, t) || t("nodemgt.delivery_enqueue_failed"));
    return;
  }
  if (operationId) {
    let row = rows.find((item) => item.operation_id === operationId);
    let status = deliveryStatusOf(row);
    if (!row || status === "saved" || status === "sent") {
      const op = await waitForRouteOperation(operationId, call, delay);
      if (op) {
        row = op;
        status = deliveryStatusOf(op);
      }
    }
    if ((!row || status === "not_started") && deliveryStatus) {
      status = deliveryStatusOf({ status: deliveryStatus });
    }
    if (!status || status === "not_started") {
      status = "saved";
    }
    if (status === "failed") {
      toast.error(errorMessage(row?.last_error, t) || t("nodemgt.delivery_failed"));
      return;
    }
    if (status === "superseded") {
      toast.success(t("nodemgt.delivery_superseded"));
      return;
    }
    toast.success(t(`nodemgt.delivery_${status}`));
    return;
  }
  if (!nodeUUID) {
    toast.success(t("nodemgt.saved"));
    return;
  }
  const row = rows.find((item) => item.node_uuid === nodeUUID);
  const status = deliveryStatusOf(row);
  if (status === "failed") {
    toast.error(errorMessage(row?.last_error, t) || t("nodemgt.delivery_failed"));
    return;
  }
  toast.success(t(`nodemgt.delivery_${status}`));
}
