import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Collapse from "@mui/material/Collapse";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import { alpha, type Theme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/admin/ui";
import { getAdminMenuProps } from "@/components/admin/adminMenu";
import type { NodeDetail } from "@/contexts/NodeDetailsContext";
import { LITE_BLUE } from "@/theme/brand";
import { isAllowRemoteManagementEnabled } from "@/utils/allowRemoteManagement";
import { writeClipboardText } from "@/utils/clipboard";
import { currencyForStorage } from "@/lib/currency";

const BATCH_BTN_BASE_SX = {
  height: 32,
  minHeight: 32,
  px: 1.5,
  borderRadius: "8px",
  fontSize: 13.5,
  fontWeight: 600,
  textTransform: "none" as const,
  boxShadow: "none",
};

const BATCH_PRIMARY_BTN_SX = {
  ...BATCH_BTN_BASE_SX,
  bgcolor: (theme: Theme) =>
    alpha(LITE_BLUE, theme.palette.mode === "dark" ? 0.2 : 0.12),
  color: (theme: Theme) =>
    theme.palette.mode === "dark" ? "#61C2FF" : LITE_BLUE,
  "&:hover": {
    boxShadow: "none",
    bgcolor: (theme: Theme) =>
      alpha(LITE_BLUE, theme.palette.mode === "dark" ? 0.28 : 0.2),
  },
};

const BATCH_NEUTRAL_BTN_SX = {
  ...BATCH_BTN_BASE_SX,
  bgcolor: "background.paper",
  border: "1px solid",
  borderColor: (theme: Theme) =>
    theme.palette.mode === "dark"
      ? "rgba(145, 158, 171, 0.24)"
      : "rgba(145, 158, 171, 0.28)",
  color: "text.primary",
  "&:hover": {
    boxShadow: "none",
    bgcolor: (theme: Theme) =>
      theme.palette.mode === "dark"
        ? "rgba(255, 255, 255, 0.06)"
        : "#F9FAFB",
    borderColor: (theme: Theme) =>
      theme.palette.mode === "dark"
        ? "rgba(145, 158, 171, 0.42)"
        : "rgba(145, 158, 171, 0.48)",
  },
};

const BATCH_DANGER_BTN_SX = {
  ...BATCH_BTN_BASE_SX,
  bgcolor: (theme: Theme) =>
    alpha("#FF5630", theme.palette.mode === "dark" ? 0.18 : 0.1),
  color: "error.main",
  "&:hover": {
    boxShadow: "none",
    bgcolor: (theme: Theme) =>
      alpha("#FF5630", theme.palette.mode === "dark" ? 0.28 : 0.18),
  },
};

const BATCH_FIELD_CHECKBOX_SX = {
  width: 20,
  height: 20,
  p: 0,
} as const;

const BATCH_GHOST_BTN_SX = {
  ...BATCH_BTN_BASE_SX,
  px: 1.25,
  fontWeight: 500,
  color: "text.secondary",
  "&:hover": {
    color: "text.primary",
    bgcolor: "action.hover",
  },
};

type Props = {
  selectedNodes: NodeDetail[];
  totalFilteredCount: number;
  settings: any;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  onDeselectUuids?: (uuids: string[]) => void;
  onCompleted: () => Promise<void> | void;
};

const BATCH_CONCURRENCY = 4;

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
    }
  });
  await Promise.all(runners);
}

async function readResponseError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      const parsed = JSON.parse(text) as { message?: unknown; error?: unknown };
      if (typeof parsed.message === "string" && parsed.message.trim()) {
        return parsed.message.trim();
      }
      if (typeof parsed.error === "string" && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Non-JSON response
    }
  }
  return `HTTP ${res.status}`;
}

export default function AdminNodeBatchBar({
  selectedNodes,
  totalFilteredCount,
  settings,
  onSelectAllFiltered,
  onClearSelection,
  onDeselectUuids,
  onCompleted,
}: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  // Batch edit info modal state
  const [editOpen, setEditOpen] = useState(false);
  const [applyGroup, setApplyGroup] = useState(false);
  const [groupVal, setGroupVal] = useState("");
  const [applyTags, setApplyTags] = useState(false);
  const [tagsVal, setTagsVal] = useState("");
  const [applyRemark, setApplyRemark] = useState(false);
  const [remarkVal, setRemarkVal] = useState("");
  const [applyPublicRemark, setApplyPublicRemark] = useState(false);
  const [publicRemarkVal, setPublicRemarkVal] = useState("");

  // Batch billing modal state
  const [billingOpen, setBillingOpen] = useState(false);
  const [applyPrice, setApplyPrice] = useState(false);
  const [priceVal, setPriceVal] = useState("");
  const [applyCurrency, setApplyCurrency] = useState(false);
  const [currencyVal, setCurrencyVal] = useState("$");
  const [applyBillingCycle, setApplyBillingCycle] = useState(false);
  const [billingCycleVal, setBillingCycleVal] = useState("30");
  const [applyAutoRenewal, setApplyAutoRenewal] = useState(false);
  const [autoRenewalVal, setAutoRenewalVal] = useState(false);

  // Copy menu & delete dialog
  const [copyAnchor, setCopyAnchor] = useState<HTMLElement | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const count = selectedNodes.length;

  const remoteEnabled = isAllowRemoteManagementEnabled(settings);

  const runBatchEdit = async (payload: Record<string, unknown>, successMsg: string) => {
    setBusy(true);
    let okCount = 0;
    let failCount = 0;
    let firstError = "";
    try {
      await runWithConcurrency(selectedNodes, BATCH_CONCURRENCY, async (node) => {
        try {
          const res = await fetch(`/api/admin/client/${encodeURIComponent(node.uuid)}/edit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (res.ok) {
            okCount++;
          } else {
            failCount++;
            if (!firstError) firstError = await readResponseError(res);
          }
        } catch (err) {
          failCount++;
          if (!firstError && err instanceof Error) firstError = err.message;
        }
      });
      await onCompleted();
      if (failCount === 0) {
        toast.success(successMsg);
      } else {
        const base = t("admin.batch.partial_result", "成功 {{ok}} 台，失败 {{fail}} 台", {
          ok: okCount,
          fail: failCount,
        });
        toast.warning(firstError ? `${base} (${firstError})` : base);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBatchInfoSave = async () => {
    const payload: Record<string, unknown> = {};
    if (applyGroup) payload.group = groupVal.trim();
    if (applyTags) payload.tags = tagsVal.trim();
    if (applyRemark) payload.remark = remarkVal.trim();
    if (applyPublicRemark) payload.public_remark = publicRemarkVal.trim();
    if (Object.keys(payload).length === 0) {
      toast.info(t("admin.batch.select_at_least_one_field", "请至少勾选一项要修改的字段"));
      return;
    }
    setEditOpen(false);
    await runBatchEdit(
      payload,
      t("admin.batch.updated_count", "已批量更新 {{count}} 台服务器", { count }),
    );
  };

  const handleBatchBillingSave = async () => {
    const payload: Record<string, unknown> = {};
    if (applyPrice) {
      const trimmedPrice = priceVal.trim();
      if (trimmedPrice === "") {
        toast.error(t("admin.batch.invalid_number", "请输入有效数字"));
        return;
      }
      const n = Number(trimmedPrice);
      if (!Number.isFinite(n) || (n < 0 && n !== -1)) {
        toast.error(t("admin.batch.invalid_number", "请输入有效数字"));
        return;
      }
      payload.price = n;
    }
    if (applyCurrency) payload.currency = currencyForStorage(currencyVal.trim() || "$");
    if (applyBillingCycle) {
      const trimmedCycle = billingCycleVal.trim();
      if (trimmedCycle === "") {
        toast.error(t("admin.batch.invalid_number", "请输入有效数字"));
        return;
      }
      const n = Number(trimmedCycle);
      if (!Number.isInteger(n) || (n < 0 && n !== -1)) {
        toast.error(t("admin.batch.invalid_number", "请输入有效数字"));
        return;
      }
      payload.billing_cycle = n;
    }
    if (applyAutoRenewal) payload.auto_renewal = autoRenewalVal;
    if (Object.keys(payload).length === 0) {
      toast.info(t("admin.batch.select_at_least_one_field", "请至少勾选一项要修改的字段"));
      return;
    }
    setBillingOpen(false);
    await runBatchEdit(
      payload,
      t("admin.batch.updated_count", "已批量更新 {{count}} 台服务器", { count }),
    );
  };

  const handleBatchDelete = async () => {
    setDeleteOpen(false);
    setBusy(true);
    const deletedUuids: string[] = [];
    let failCount = 0;
    let firstError = "";
    try {
      await runWithConcurrency(selectedNodes, BATCH_CONCURRENCY, async (node) => {
        try {
          const res = await fetch(`/api/admin/client/${encodeURIComponent(node.uuid)}/remove`, {
            method: "POST",
          });
          if (res.ok) {
            deletedUuids.push(node.uuid);
          } else {
            failCount++;
            if (!firstError) firstError = await readResponseError(res);
          }
        } catch (err) {
          failCount++;
          if (!firstError && err instanceof Error) firstError = err.message;
        }
      });
      if (failCount === 0) {
        onClearSelection();
      } else if (deletedUuids.length > 0 && onDeselectUuids) {
        onDeselectUuids(deletedUuids);
      }
      await onCompleted();
      if (failCount === 0) {
        toast.success(t("admin.batch.deleted_count", "已删除 {{count}} 台服务器", { count: deletedUuids.length }));
      } else {
        const base = t("admin.batch.partial_result", "成功 {{ok}} 台，失败 {{fail}} 台", {
          ok: deletedUuids.length,
          fail: failCount,
        });
        toast.warning(firstError ? `${base} (${firstError})` : base);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyIPs = async () => {
    setCopyAnchor(null);
    const lines = selectedNodes
      .flatMap((n) => [n.ipv4, n.ipv6].filter(Boolean))
      .map((s) => String(s).trim())
      .filter(Boolean);
    if (lines.length === 0) {
      toast.info(t("admin.batch.no_ip_to_copy", "所选服务器没有可复制的 IP 地址"));
      return;
    }
    try {
      await writeClipboardText(lines.join("\n"));
      toast.success(t("copy_success"));
    } catch {
      toast.error(t("copy_failed", "复制失败"));
    }
  };

  const handleCopyUUIDs = async () => {
    setCopyAnchor(null);
    const lines = selectedNodes.map((n) => n.uuid).filter(Boolean);
    try {
      await writeClipboardText(lines.join("\n"));
      toast.success(t("copy_success"));
    } catch {
      toast.error(t("copy_failed", "复制失败"));
    }
  };

  return (
    <>
      <Collapse
        in={count > 0}
        timeout={{ enter: 220, exit: 160 }}
        easing={{
          enter: "cubic-bezier(0.22, 1, 0.36, 1)",
          exit: "cubic-bezier(0.4, 0, 1, 1)",
        }}
        unmountOnExit
      >
        <Box
          className="km-admin-node-batch-bar"
          sx={{
            px: { xs: 1.5, md: 2 },
            py: 1.25,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1.25,
            bgcolor: (theme) =>
              alpha(LITE_BLUE, theme.palette.mode === "dark" ? 0.12 : 0.06),
            borderBottom: "1px solid",
            borderColor: (theme) =>
              theme.palette.mode === "dark"
                ? "rgba(255, 255, 255, 0.1)"
                : "rgba(145, 158, 171, 0.16)",
          }}
        >
          <Stack
            direction="row"
            spacing={1.25}
            useFlexGap
            sx={{ alignItems: "center", flexWrap: "wrap" }}
          >
            <Box
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 1,
                fontSize: 13.5,
                fontWeight: 600,
                color: "text.primary",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <Box
                component="span"
                sx={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  bgcolor: LITE_BLUE,
                  flexShrink: 0,
                }}
              />
              <span>
                {t("admin.batch.selected_count", "已选 {{count}} 台服务器", { count })}
              </span>
            </Box>
            {count < totalFilteredCount && (
              <Button
                size="small"
                variant="text"
                disabled={busy}
                onClick={onSelectAllFiltered}
                sx={{
                  height: 28,
                  minHeight: 28,
                  px: 1,
                  borderRadius: "6px",
                  fontSize: 13,
                  fontWeight: 600,
                  textTransform: "none",
                  color: (theme) =>
                    theme.palette.mode === "dark" ? "#61C2FF" : LITE_BLUE,
                  "&:hover": {
                    bgcolor: (theme) =>
                      alpha(LITE_BLUE, theme.palette.mode === "dark" ? 0.18 : 0.1),
                  },
                }}
              >
                {t("admin.batch.select_all_filtered", "全选筛选结果 ({{count}})", {
                  count: totalFilteredCount,
                })}
              </Button>
            )}
          </Stack>

          <Stack
            direction="row"
            spacing={0.75}
            useFlexGap
            sx={{ alignItems: "center", flexWrap: "wrap" }}
          >
            <Button
              size="small"
              disabled={busy}
              sx={BATCH_PRIMARY_BTN_SX}
              onClick={() => {
                setApplyGroup(false);
                setGroupVal("");
                setApplyTags(false);
                setTagsVal("");
                setApplyRemark(false);
                setRemarkVal("");
                setApplyPublicRemark(false);
                setPublicRemarkVal("");
                setEditOpen(true);
              }}
            >
              {t("admin.batch.edit_info", "批量修改")}
            </Button>
            <Button
              size="small"
              disabled={busy}
              sx={BATCH_NEUTRAL_BTN_SX}
              onClick={() => {
                setApplyPrice(false);
                setPriceVal("");
                setApplyCurrency(false);
                setCurrencyVal("$");
                setApplyBillingCycle(false);
                setBillingCycleVal("30");
                setApplyAutoRenewal(false);
                setAutoRenewalVal(false);
                setBillingOpen(true);
              }}
            >
              {t("admin.batch.edit_billing", "批量账单")}
            </Button>
            <Button
              size="small"
              disabled={busy}
              sx={BATCH_NEUTRAL_BTN_SX}
              onClick={() =>
                void runBatchEdit(
                  { hidden: false },
                  t("admin.batch.shown_count", "已将 {{count}} 台服务器设为显示", { count }),
                )
              }
            >
              {t("admin.batch.show", "显示")}
            </Button>
            <Button
              size="small"
              disabled={busy}
              sx={BATCH_NEUTRAL_BTN_SX}
              onClick={() =>
                void runBatchEdit(
                  { hidden: true },
                  t("admin.batch.hidden_count", "已将 {{count}} 台服务器设为隐藏", { count }),
                )
              }
            >
              {t("admin.batch.hide", "隐藏")}
            </Button>
            {remoteEnabled && (
              <Button
                size="small"
                disabled={busy}
                sx={BATCH_NEUTRAL_BTN_SX}
                onClick={() => {
                  const uuids = selectedNodes.map((n) => n.uuid).join(",");
                  navigate(`/admin/exec?nodes=${encodeURIComponent(uuids)}`);
                }}
              >
                {t("admin.batch.exec_command", "执行命令")}
              </Button>
            )}
            <Button
              size="small"
              disabled={busy}
              sx={BATCH_NEUTRAL_BTN_SX}
              onClick={(e) => setCopyAnchor(e.currentTarget)}
            >
              {t("common.copy", "复制")}
            </Button>
            <Menu
              anchorEl={copyAnchor}
              open={Boolean(copyAnchor)}
              onClose={() => setCopyAnchor(null)}
              {...getAdminMenuProps()}
            >
              <MenuItem onClick={() => void handleCopyIPs()}>
                {t("admin.batch.copy_ips", "复制所选 IP")}
              </MenuItem>
              <MenuItem onClick={() => void handleCopyUUIDs()}>
                {t("admin.batch.copy_uuids", "复制所选 UUID")}
              </MenuItem>
            </Menu>
            <Divider
              orientation="vertical"
              flexItem
              sx={{
                mx: 0.25,
                my: 0.5,
                display: { xs: "none", sm: "block" },
              }}
            />
            <Button
              size="small"
              disabled={busy}
              sx={BATCH_DANGER_BTN_SX}
              onClick={() => setDeleteOpen(true)}
            >
              {t("common.delete", "删除")}
            </Button>
            <Button
              size="small"
              variant="text"
              disabled={busy}
              sx={BATCH_GHOST_BTN_SX}
              onClick={onClearSelection}
            >
              {t("common.cancel", "取消")}
            </Button>
          </Stack>
        </Box>
      </Collapse>

      <Dialog open={editOpen} onClose={() => setEditOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>
          {t("admin.batch.edit_info_title", "批量修改信息 ({{count}} 台)", { count })}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Box>
              <label className="mb-1.5 inline-flex cursor-pointer select-none items-center gap-2 text-sm font-medium">
                <Checkbox sx={BATCH_FIELD_CHECKBOX_SX} checked={applyGroup} onCheckedChange={(v) => setApplyGroup(v === true)} />
                {t("common.group", "分组")}
              </label>
              <TextField
                size="small"
                fullWidth
                disabled={!applyGroup}
                value={groupVal}
                onChange={(e) => setGroupVal(e.target.value)}
                placeholder={t("admin.batch.leave_empty_clear", "留空将清除原值")}
              />
            </Box>
            <Box>
              <label className="mb-1.5 inline-flex cursor-pointer select-none items-center gap-2 text-sm font-medium">
                <Checkbox sx={BATCH_FIELD_CHECKBOX_SX} checked={applyTags} onCheckedChange={(v) => setApplyTags(v === true)} />
                {t("admin.nodeTable.tags", "标签")}
              </label>
              <TextField
                size="small"
                fullWidth
                disabled={!applyTags}
                value={tagsVal}
                onChange={(e) => setTagsVal(e.target.value)}
                placeholder={t("admin.batch.tags_placeholder", "多个标签用分号 ; 分隔")}
              />
            </Box>
            <Box>
              <label className="mb-1.5 inline-flex cursor-pointer select-none items-center gap-2 text-sm font-medium">
                <Checkbox sx={BATCH_FIELD_CHECKBOX_SX} checked={applyRemark} onCheckedChange={(v) => setApplyRemark(v === true)} />
                {t("common.remark", "备注")}
              </label>
              <TextField
                size="small"
                fullWidth
                disabled={!applyRemark}
                value={remarkVal}
                onChange={(e) => setRemarkVal(e.target.value)}
                placeholder={t("admin.batch.leave_empty_clear", "留空将清除原值")}
              />
            </Box>
            <Box>
              <label className="mb-1.5 inline-flex cursor-pointer select-none items-center gap-2 text-sm font-medium">
                <Checkbox sx={BATCH_FIELD_CHECKBOX_SX} checked={applyPublicRemark} onCheckedChange={(v) => setApplyPublicRemark(v === true)} />
                {t("admin.nodeEdit.publicRemark", "公开备注")}
              </label>
              <TextField
                size="small"
                fullWidth
                disabled={!applyPublicRemark}
                value={publicRemarkVal}
                onChange={(e) => setPublicRemarkVal(e.target.value)}
                placeholder={t("admin.batch.leave_empty_clear", "留空将清除原值")}
              />
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOpen(false)}>{t("common.cancel", "取消")}</Button>
          <Button variant="contained" disabled={busy} onClick={() => void handleBatchInfoSave()}>
            {t("common.save", "保存")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={billingOpen} onClose={() => setBillingOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>
          {t("admin.batch.edit_billing_title", "批量修改账单 ({{count}} 台)", { count })}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Box>
              <label className="mb-1.5 inline-flex cursor-pointer select-none items-center gap-2 text-sm font-medium">
                <Checkbox sx={BATCH_FIELD_CHECKBOX_SX} checked={applyPrice} onCheckedChange={(v) => setApplyPrice(v === true)} />
                {t("admin.nodeTable.price", "价格")}
              </label>
              <TextField
                size="small"
                fullWidth
                type="number"
                disabled={!applyPrice}
                value={priceVal}
                onChange={(e) => setPriceVal(e.target.value)}
              />
            </Box>
            <Box>
              <label className="mb-1.5 inline-flex cursor-pointer select-none items-center gap-2 text-sm font-medium">
                <Checkbox sx={BATCH_FIELD_CHECKBOX_SX} checked={applyCurrency} onCheckedChange={(v) => setApplyCurrency(v === true)} />
                {t("admin.nodeTable.currency", "货币")}
              </label>
              <TextField
                size="small"
                fullWidth
                disabled={!applyCurrency}
                value={currencyVal}
                onChange={(e) => setCurrencyVal(e.target.value)}
                placeholder="$"
              />
            </Box>
            <Box>
              <label className="mb-1.5 inline-flex cursor-pointer select-none items-center gap-2 text-sm font-medium">
                <Checkbox sx={BATCH_FIELD_CHECKBOX_SX} checked={applyBillingCycle} onCheckedChange={(v) => setApplyBillingCycle(v === true)} />
                {t("admin.nodeTable.billingCycle", "计费周期")}
              </label>
              <Select.Root
                name="billingCycle"
                className="w-full"
                disabled={!applyBillingCycle}
                value={billingCycleVal}
                onValueChange={setBillingCycleVal}
              >
                <Select.Trigger
                  className="w-full"
                  placeholder={t("admin.nodeTable.selectBillingCycle", "选择计费周期")}
                />
                <Select.Content>
                  <Select.Item value="30">{t("common.monthly")}</Select.Item>
                  <Select.Item value="92">{t("common.quarterly")}</Select.Item>
                  <Select.Item value="184">{t("common.semi_annual")}</Select.Item>
                  <Select.Item value="365">{t("common.annual")}</Select.Item>
                  <Select.Item value="730">{t("common.biennial")}</Select.Item>
                  <Select.Item value="1095">{t("common.triennial")}</Select.Item>
                  <Select.Item value="1825">{t("common.quinquennial")}</Select.Item>
                  <Select.Item value="-1">{t("common.once")}</Select.Item>
                </Select.Content>
              </Select.Root>
            </Box>
            <Box>
              <label className="mb-1.5 inline-flex cursor-pointer select-none items-center gap-2 text-sm font-medium">
                <Checkbox sx={BATCH_FIELD_CHECKBOX_SX} checked={applyAutoRenewal} onCheckedChange={(v) => setApplyAutoRenewal(v === true)} />
                {t("admin.nodeTable.autoRenewal", "自动续费")}
              </label>
              <Box sx={{ pt: 0.5 }}>
                <FormControlLabel
                  disabled={!applyAutoRenewal}
                  sx={{
                    m: 0,
                    gap: 1.25,
                    alignItems: "center",
                    "& .MuiFormControlLabel-label": {
                      fontSize: 14,
                    },
                  }}
                  control={
                    <Switch
                      disabled={!applyAutoRenewal}
                      checked={autoRenewalVal}
                      onChange={(e) => setAutoRenewalVal(e.target.checked)}
                    />
                  }
                  label={autoRenewalVal ? t("common.enabled", "开启") : t("common.disabled", "关闭")}
                />
              </Box>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBillingOpen(false)}>{t("common.cancel", "取消")}</Button>
          <Button variant="contained" disabled={busy} onClick={() => void handleBatchBillingSave()}>
            {t("common.save", "保存")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{t("admin.batch.delete_confirm_title", "确认批量删除")}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t(
              "admin.batch.delete_confirm_desc",
              "确定要删除已选中的 {{count}} 台服务器吗？该操作不可恢复。",
              { count },
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteOpen(false)}>{t("common.cancel", "取消")}</Button>
          <Button variant="contained" color="error" disabled={busy} onClick={() => void handleBatchDelete()}>
            {t("common.delete", "删除")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
