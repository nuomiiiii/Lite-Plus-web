import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, RefreshCw } from "@/components/admin/muiIcons";
import { startVisibleInterval } from "@/hooks/useVisibleInterval";

import MigrationGuideShell from "@/components/install/MigrationGuideShell";
import {
  localizeLoginError,
  passwordLoginRequiresTwoFactor,
} from "@/utils/adminAuth";
import { isGuidePreview } from "@/utils/guidePreview";
import { sameOriginApiPath } from "@/utils/security";
import {
  sanitizeTwoFactorInput,
  TWO_FACTOR_OR_RECOVERY_INPUT_PROPS,
} from "@/utils/twoFactorInput";
import {
  decodePublicKeyRequestOptions,
  isIpHost,
  passkeyUnavailableMessage,
  serializeCredential,
} from "@/utils/webauthn";
import { useSearchParams } from "react-router-dom";

const API_BASE = "/api/admin/update/storage-v4";
const I18N_PREFIX = "settings.update_storage_v4";

type MigrationSummary = {
  required: boolean;
  layout: string;
  source_rows: number;
  legacy_blocks: number;
  legacy_digest_blocks: number;
  legacy_axis_blocks: number;
};

type MigrationStatus = {
  state: "pending" | "migrating" | "completed" | "failed";
  phase: string;
  current: number;
  total: number;
  preserved: number;
  deferred: number;
  progress: number;
  elapsed_ms: number;
  summary: MigrationSummary;
  error?: string;
};

type AuthConfig = {
  oauth_enabled: boolean;
  oauth_provider: string;
  password_login_enabled: boolean;
};

const defaultAuthConfig: AuthConfig = {
  oauth_enabled: false,
  oauth_provider: "",
  password_login_enabled: true,
};

type APIResponse<T> = { status: "success" | "error"; message: string; data?: T };

class StorageUpdateRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "StorageUpdateRequestError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "same-origin",
    headers: init?.body
      ? { "Content-Type": "application/json", ...init.headers }
      : init?.headers,
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => null)) as APIResponse<T> | null;
  if (!response.ok || !payload || payload.status !== "success" || payload.data === undefined) {
    throw new StorageUpdateRequestError(
      payload?.message || `HTTP ${response.status}`,
      response.status,
    );
  }
  return payload.data;
}

function formatOAuthProvider(provider?: string): string {
  const raw = (provider || "").trim();
  if (!raw || raw.toLowerCase() === "generic") return "OAuth";
  if (raw.toLowerCase() === "github") return "GitHub";
  if (raw.toLowerCase() === "qq") return "QQ";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export default function StorageV4Upgrade() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || "en-US";
  const formatNumber = useCallback(
    (value: number) => new Intl.NumberFormat(locale).format(value),
    [locale],
  );
  const [searchParams] = useSearchParams();
  const preview = searchParams.get("preview") === "1" || isGuidePreview();
  const [status, setStatus] = useState<MigrationStatus | null>(() =>
    isGuidePreview() ? previewStatus() : null,
  );
  const [pageError, setPageError] = useState("");
  const [retrying, setRetrying] = useState(false);

  const [authOpen, setAuthOpen] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authConfig, setAuthConfig] = useState<AuthConfig>(defaultAuthConfig);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [needTwoFactor, setNeedTwoFactor] = useState(false);
  const [oauth2FAPending, setOauth2FAPending] = useState(false);
  const [oauth2FAUsername, setOauth2FAUsername] = useState("");

  const mountedRef = useRef(true);
  const authSeqRef = useRef(0);
  const retryingRef = useRef(false);
  const authSubmittingRef = useRef(false);
  const checkedOAuth2FARef = useRef(false);
  const passkeyAbortRef = useRef<AbortController | null>(null);
  const twoFactorFieldRef = useRef<HTMLInputElement>(null);

  const webAuthnAvailable =
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.credentials?.get);

  const abortPasskeyCeremony = useCallback(() => {
    passkeyAbortRef.current?.abort();
    passkeyAbortRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortPasskeyCeremony();
    };
  }, [abortPasskeyCeremony]);

  useEffect(() => {
    if (!authOpen || (!needTwoFactor && !oauth2FAPending)) return;
    twoFactorFieldRef.current?.focus();
  }, [authOpen, needTwoFactor, oauth2FAPending]);

  const closeAuthForm = useCallback(() => {
    authSeqRef.current += 1;
    abortPasskeyCeremony();
    authSubmittingRef.current = false;
    setAuthOpen(false);
    setAuthLoading(false);
    setAuthSubmitting(false);
    setAuthError("");
    setPassword("");
    setShowPassword(false);
    setTwoFactorCode("");
    setNeedTwoFactor(false);
    setOauth2FAPending(false);
    setOauth2FAUsername("");
  }, [abortPasskeyCeremony]);

  const openAuthForm = useCallback(
    async (initialError = "") => {
      const seq = ++authSeqRef.current;
      abortPasskeyCeremony();
      authSubmittingRef.current = false;
      setAuthOpen(true);
      setAuthLoading(true);
      setAuthSubmitting(false);
      setAuthError(initialError);
      setPassword("");
      setShowPassword(false);
      setTwoFactorCode("");
      setNeedTwoFactor(false);
      setOauth2FAPending(false);
      setOauth2FAUsername("");

      const [authResult, oauth2faResult] = await Promise.allSettled([
        request<AuthConfig>("/auth"),
        fetch(sameOriginApiPath("/api/oauth/2fa/status"), {
          credentials: "same-origin",
          cache: "no-store",
        }).then((res) => res.json().catch(() => null)),
      ]);
      if (!mountedRef.current || seq !== authSeqRef.current) return;

      if (authResult.status === "fulfilled") {
        setAuthConfig({
          oauth_enabled: Boolean(authResult.value.oauth_enabled),
          oauth_provider: String(authResult.value.oauth_provider || ""),
          password_login_enabled: authResult.value.password_login_enabled !== false,
        });
      } else {
        setAuthConfig(defaultAuthConfig);
        if (!initialError) {
          setAuthError(
            authResult.reason instanceof Error
              ? authResult.reason.message
              : t("login.network_error"),
          );
        }
      }

      if (
        oauth2faResult.status === "fulfilled" &&
        oauth2faResult.value?.data?.pending
      ) {
        setOauth2FAPending(true);
        setOauth2FAUsername(String(oauth2faResult.value.data.username || ""));
      }

      setAuthLoading(false);
    },
    [abortPasskeyCeremony, t],
  );

  const refreshStatus = useCallback(async () => {
    if (preview) {
      const next = previewStatus();
      setStatus(next);
      setPageError("");
      return next;
    }
    try {
      const next = await request<MigrationStatus>("/status");
      if (!mountedRef.current) return next;
      setStatus(next);
      setPageError("");
      if (next.state !== "failed") {
        closeAuthForm();
      }
      return next;
    } catch (error) {
      if (!mountedRef.current) return null;
      setPageError(error instanceof Error ? error.message : t(`${I18N_PREFIX}.network_error`));
      return null;
    }
  }, [closeAuthForm, preview, t]);

  useEffect(() => {
    if (preview) {
      setPageError("");
      setStatus(previewStatus());
      return;
    }
    void refreshStatus();
  }, [preview, refreshStatus]);

  useEffect(() => {
    if (preview) return;
    if (status?.state === "completed" || status?.state === "failed") return;
    return startVisibleInterval(() => void refreshStatus(), 500);
  }, [preview, refreshStatus, status?.state]);

  useEffect(() => {
    if (preview || status?.state !== "completed") return;
    const timer = window.setTimeout(() => window.location.replace("/"), 2400);
    return () => window.clearTimeout(timer);
  }, [preview, status?.state]);

  useEffect(() => {
    if (preview || status?.state !== "failed") {
      checkedOAuth2FARef.current = false;
      return;
    }
    if (checkedOAuth2FARef.current) return;
    checkedOAuth2FARef.current = true;
    let active = true;
    let settled = false;
    void fetch(sameOriginApiPath("/api/oauth/2fa/status"), {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((res) => res.json().catch(() => null))
      .then((payload) => {
        settled = true;
        if (!active || !mountedRef.current) return;
        if (payload?.data?.pending) {
          void openAuthForm();
        }
      })
      .catch(() => {
        settled = true;
      });
    return () => {
      active = false;
      if (!settled) {
        checkedOAuth2FARef.current = false;
      }
    };
  }, [openAuthForm, preview, status?.state]);

  const phaseText = useMemo(() => {
    const key = status?.phase || "preparing";
    return t(`${I18N_PREFIX}.phase_${key}`, {
      defaultValue: t(`${I18N_PREFIX}.phase_preparing`),
    });
  }, [status?.phase, t]);

  const retry = useCallback(
    async (fromSignIn = false) => {
      if (retryingRef.current || authSubmittingRef.current) return;
      retryingRef.current = true;
      setRetrying(true);
      setPageError("");
      try {
        await request<Record<string, never>>("/retry", { method: "POST" });
        if (!mountedRef.current) return;
        closeAuthForm();
        await refreshStatus();
      } catch (error) {
        if (!mountedRef.current) return;
        if (error instanceof StorageUpdateRequestError && error.status === 401) {
          void openAuthForm(fromSignIn ? t(`${I18N_PREFIX}.login_failed`) : "");
          return;
        }
        if (error instanceof StorageUpdateRequestError && error.status === 409) {
          closeAuthForm();
          await refreshStatus();
          return;
        }
        setPageError(error instanceof Error ? error.message : t(`${I18N_PREFIX}.retry_failed`));
      } finally {
        retryingRef.current = false;
        if (mountedRef.current) {
          setRetrying(false);
        }
      }
    },
    [closeAuthForm, openAuthForm, refreshStatus, t],
  );

  const completeSignInAndRetry = useCallback(async () => {
    closeAuthForm();
    await retry(true);
  }, [closeAuthForm, retry]);

  const handlePasswordLogin = async () => {
    if (authSubmitting || authSubmittingRef.current || retrying || retryingRef.current) return;
    if (username.trim() === "" || password.trim() === "") {
      setAuthError(t("login.required"));
      return;
    }
    if (needTwoFactor && twoFactorCode.trim() === "") {
      setAuthError(t("login.two_factor_prompt"));
      return;
    }
    setAuthError("");
    authSubmittingRef.current = true;
    setAuthSubmitting(true);
    let succeeded = false;
    try {
      const code = twoFactorCode.trim();
      const response = await fetch(sameOriginApiPath("/api/login"), {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          ...(code ? { "2fa_code": code } : {}),
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        message?: string;
      } | null;
      if (!mountedRef.current) return;
      if (!response.ok) {
        if (passwordLoginRequiresTwoFactor(payload?.message)) {
          setNeedTwoFactor(true);
          setTwoFactorCode("");
          setAuthError("");
          return;
        }
        setAuthError(localizeLoginError(payload?.message, t, `${I18N_PREFIX}.login_failed`));
        return;
      }
      succeeded = true;
    } catch {
      if (!mountedRef.current) return;
      setAuthError(t("login.network_error"));
    } finally {
      authSubmittingRef.current = false;
      if (mountedRef.current) {
        setAuthSubmitting(false);
      }
    }
    if (succeeded && mountedRef.current) {
      await completeSignInAndRetry();
    }
  };

  const handlePasskeyLogin = async () => {
    if (authSubmitting || authSubmittingRef.current || retrying || retryingRef.current) return;
    setAuthError("");
    if (!webAuthnAvailable) {
      setAuthError(t("account.passkey_unavailable"));
      return;
    }
    if (isIpHost(window.location.hostname)) {
      setAuthError(t("account.passkey_ip_host"));
      return;
    }
    abortPasskeyCeremony();
    const controller = new AbortController();
    passkeyAbortRef.current = controller;
    authSubmittingRef.current = true;
    setAuthSubmitting(true);
    let succeeded = false;
    try {
      const optionsRes = await fetch(sameOriginApiPath("/api/passkeys/login/options"), {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
      });
      const optionsBody = (await optionsRes.json().catch(() => null)) as {
        message?: string;
        data?: { publicKey?: unknown; ceremony_id?: string };
        publicKey?: unknown;
        ceremony_id?: string;
      } | null;
      if (!mountedRef.current || controller.signal.aborted) return;
      if (!optionsRes.ok) {
        setAuthError(localizeLoginError(optionsBody?.message, t, "login.passkey_failed"));
        return;
      }
      const assertion = (await navigator.credentials.get({
        publicKey: decodePublicKeyRequestOptions(
          optionsBody?.data?.publicKey || optionsBody?.publicKey,
        ),
        signal: controller.signal,
      })) as PublicKeyCredential | null;
      if (!mountedRef.current || controller.signal.aborted) return;
      if (!assertion) {
        setAuthError(t("login.passkey_failed"));
        return;
      }
      const verifyRes = await fetch(sameOriginApiPath("/api/passkeys/login/verify"), {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          ceremony_id: optionsBody?.data?.ceremony_id || optionsBody?.ceremony_id,
          credential: serializeCredential(assertion),
        }),
      });
      const verifyBody = (await verifyRes.json().catch(() => null)) as {
        message?: string;
      } | null;
      if (!mountedRef.current || controller.signal.aborted) return;
      if (!verifyRes.ok) {
        setAuthError(localizeLoginError(verifyBody?.message, t, "login.passkey_failed"));
        return;
      }
      succeeded = true;
    } catch (reason) {
      if (!mountedRef.current || controller.signal.aborted) return;
      const code = passkeyUnavailableMessage(reason, "failed");
      if (code === "aborted") return;
      setAuthError(t(`account.passkey_${code}`, t("login.passkey_failed")));
    } finally {
      if (passkeyAbortRef.current === controller) {
        passkeyAbortRef.current = null;
        authSubmittingRef.current = false;
        if (mountedRef.current) {
          setAuthSubmitting(false);
        }
      }
    }
    if (succeeded && mountedRef.current) {
      await completeSignInAndRetry();
    }
  };

  const handleOAuth2FAVerify = async () => {
    if (authSubmitting || authSubmittingRef.current || retrying || retryingRef.current) return;
    if (twoFactorCode.trim() === "") {
      setAuthError(t("login.two_factor_prompt"));
      return;
    }
    setAuthError("");
    authSubmittingRef.current = true;
    setAuthSubmitting(true);
    let succeeded = false;
    try {
      const response = await fetch(sameOriginApiPath("/api/oauth/2fa/verify"), {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ "2fa_code": twoFactorCode.trim() }),
      });
      const payload = (await response.json().catch(() => null)) as {
        message?: string;
      } | null;
      if (!mountedRef.current) return;
      if (!response.ok) {
        const msg = typeof payload?.message === "string" ? payload.message : "";
        const challengeEnded =
          response.status === 429 ||
          response.status === 403 ||
          response.status === 410 ||
          (response.status === 401 && /expired|missing|binding/i.test(msg));
        if (challengeEnded) {
          setOauth2FAPending(false);
          setTwoFactorCode("");
        }
        setAuthError(localizeLoginError(msg, t));
        return;
      }
      succeeded = true;
    } catch {
      if (!mountedRef.current) return;
      setAuthError(t("login.network_error"));
    } finally {
      authSubmittingRef.current = false;
      if (mountedRef.current) {
        setAuthSubmitting(false);
      }
    }
    if (succeeded && mountedRef.current) {
      await completeSignInAndRetry();
    }
  };

  const authBusy = authSubmitting || retrying;
  const operating = status?.state === "migrating" || status?.state === "pending";
  const progress =
    operating && status
      ? {
          value: status.progress ?? 0,
          label: phaseText,
          detail: t(`${I18N_PREFIX}.progress_detail`, {
            done: formatNumber(status.current ?? 0),
            total: formatNumber(status.total ?? status.summary.source_rows ?? 0),
          }),
          determinate: (status.total ?? 0) > 0,
        }
      : null;

  return (
    <MigrationGuideShell
      title={t(`${I18N_PREFIX}.title`)}
      subtitle={t(`${I18N_PREFIX}.subtitle`)}
      progress={progress}
    >
      <Stack spacing={2}>
          {pageError && !preview ? <Alert severity="error">{pageError}</Alert> : null}

          {status?.state === "completed" ? (
            <Alert
              severity="success"
              icon={<CheckCircle2 size={22} />}
              sx={{ alignItems: "flex-start" }}
            >
              <Typography variant="subtitle2">{t(`${I18N_PREFIX}.completed_title`)}</Typography>
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                {t(`${I18N_PREFIX}.completed_description`)}
              </Typography>
            </Alert>
          ) : null}

          {status && status.state !== "completed" ? (
            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(4, minmax(0, 1fr))" },
              }}
            >
              <Metric label={t(`${I18N_PREFIX}.preserved`)} value={formatNumber(status.preserved ?? 0)} />
              <Metric label={t(`${I18N_PREFIX}.deferred`)} value={formatNumber(status.deferred ?? 0)} />
              <Metric
                label={t(`${I18N_PREFIX}.source_rows`)}
                value={formatNumber(status.summary.source_rows ?? 0)}
              />
              <Metric label={t(`${I18N_PREFIX}.elapsed`)} value={formatElapsed(status.elapsed_ms ?? 0)} />
            </Box>
          ) : null}

          {(status?.deferred ?? 0) > 0 && status?.state !== "failed" ? (
            <Alert severity="warning">
              {t(`${I18N_PREFIX}.deferred_hint`, { count: status?.deferred ?? 0 })}
            </Alert>
          ) : null}

          {status?.state === "failed" ? (
            <Alert severity="error" sx={{ alignItems: "flex-start" }}>
              <Typography variant="subtitle2">{t(`${I18N_PREFIX}.failed_title`)}</Typography>
              <Typography variant="body2" sx={{ mt: 0.5, overflowWrap: "anywhere" }}>
                {status.error}
              </Typography>
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                {t(`${I18N_PREFIX}.failed_hint`)}
              </Typography>
              <Button
                sx={{ mt: 1.5 }}
                color="error"
                variant="outlined"
                disabled={retrying || authSubmitting}
                startIcon={
                  retrying ? <CircularProgress size={16} /> : <RefreshCw size={16} />
                }
                onClick={() => void retry()}
              >
                {t(`${I18N_PREFIX}.retry`)}
              </Button>
            </Alert>
          ) : null}

          {status?.state === "failed" && authOpen ? (
            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Stack spacing={2}>
                <Stack
                  direction="row"
                  spacing={1.5}
                  sx={{ alignItems: "center", justifyContent: "space-between" }}
                >
                  <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                    {t("login.heading")}
                  </Typography>
                  <Button
                    type="button"
                    size="small"
                    color="inherit"
                    disabled={authBusy}
                    onClick={closeAuthForm}
                  >
                    {t("common.cancel")}
                  </Button>
                </Stack>

                {authLoading ? (
                  <Stack
                    direction="row"
                    spacing={1.25}
                    sx={{ py: 2, justifyContent: "center", alignItems: "center" }}
                  >
                    <CircularProgress size={18} />
                    <Typography variant="body2" color="text.secondary">
                      {t("common.loading")}
                    </Typography>
                  </Stack>
                ) : oauth2FAPending ? (
                  <Box
                    component="form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!authBusy) void handleOAuth2FAVerify();
                    }}
                  >
                    <Stack spacing={2}>
                      <Alert severity="info">
                        {t("login.oauth_2fa_hint", {
                          username: oauth2FAUsername || "admin",
                        })}
                      </Alert>
                      {authError ? <Alert severity="error">{authError}</Alert> : null}
                      <TextField
                        id="storage-v4-oauth-2fa"
                        inputRef={twoFactorFieldRef}
                        size="small"
                        fullWidth
                        label={t("login.two_factor")}
                        placeholder={t("login.two_factor_or_recovery_placeholder")}
                        value={twoFactorCode}
                        onChange={(event) =>
                          setTwoFactorCode(sanitizeTwoFactorInput(event.target.value))
                        }
                        autoComplete="one-time-code"
                        disabled={authBusy}
                        slotProps={{ htmlInput: TWO_FACTOR_OR_RECOVERY_INPUT_PROPS }}
                      />
                      <Stack direction="row" spacing={1.25}>
                        <Button
                          type="submit"
                          variant="contained"
                          disabled={authBusy}
                        >
                          {authSubmitting ? t("login.logging_in") : t("common.confirm")}
                        </Button>
                        <Button
                          type="button"
                          variant="outlined"
                          disabled={authBusy}
                          onClick={() => {
                            void fetch(sameOriginApiPath("/api/oauth/2fa/cancel"), {
                              method: "POST",
                              credentials: "same-origin",
                            }).catch(() => {});
                            setOauth2FAPending(false);
                            setOauth2FAUsername("");
                            setTwoFactorCode("");
                            setAuthError("");
                          }}
                        >
                          {t("common.cancel")}
                        </Button>
                      </Stack>
                    </Stack>
                  </Box>
                ) : (
                  <Box
                    component="form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!authBusy) void handlePasswordLogin();
                    }}
                  >
                    <Stack spacing={2}>
                      {authError ? <Alert severity="error">{authError}</Alert> : null}

                      {authConfig.password_login_enabled ? (
                        <>
                          <TextField
                            id="storage-v4-login-username"
                            size="small"
                            fullWidth
                            label={t("login.username")}
                            placeholder={t("login.username_placeholder")}
                            value={username}
                            onChange={(event) => {
                              setUsername(event.target.value);
                              if (needTwoFactor) {
                                setNeedTwoFactor(false);
                                setTwoFactorCode("");
                              }
                            }}
                            autoComplete="username"
                            autoFocus
                            disabled={authBusy}
                          />
                          <TextField
                            id="storage-v4-login-password"
                            size="small"
                            fullWidth
                            label={t("login.password")}
                            type={showPassword ? "text" : "password"}
                            placeholder={t("login.password_placeholder")}
                            value={password}
                            onChange={(event) => {
                              setPassword(event.target.value);
                              if (needTwoFactor) {
                                setNeedTwoFactor(false);
                                setTwoFactorCode("");
                              }
                            }}
                            autoComplete="current-password"
                            disabled={authBusy}
                            slotProps={{
                              input: {
                                endAdornment: (
                                  <InputAdornment position="end">
                                    <IconButton
                                      aria-label={t("login.password")}
                                      onClick={() => setShowPassword((current) => !current)}
                                      edge="end"
                                      size="small"
                                    >
                                      {showPassword ? (
                                        <VisibilityOffOutlined />
                                      ) : (
                                        <VisibilityOutlined />
                                      )}
                                    </IconButton>
                                  </InputAdornment>
                                ),
                              },
                            }}
                          />
                          {needTwoFactor ? (
                            <TextField
                              id="storage-v4-login-2fa"
                              inputRef={twoFactorFieldRef}
                              size="small"
                              fullWidth
                              label={t("login.two_factor")}
                              placeholder={t("login.two_factor_or_recovery_placeholder")}
                              value={twoFactorCode}
                              onChange={(event) =>
                                setTwoFactorCode(sanitizeTwoFactorInput(event.target.value))
                              }
                              autoComplete="one-time-code"
                              disabled={authBusy}
                              slotProps={{ htmlInput: TWO_FACTOR_OR_RECOVERY_INPUT_PROPS }}
                            />
                          ) : null}
                          <Button
                            type="submit"
                            variant="contained"
                            fullWidth
                            disabled={authBusy}
                          >
                            {authSubmitting ? t("login.logging_in") : t("login.title")}
                          </Button>
                        </>
                      ) : null}

                      {!authConfig.password_login_enabled &&
                      !webAuthnAvailable &&
                      !authConfig.oauth_enabled ? (
                        <Alert severity="warning">{t("login.password_login_disabled")}</Alert>
                      ) : null}

                      {webAuthnAvailable ? (
                        <Button
                          type="button"
                          variant={authConfig.password_login_enabled ? "outlined" : "contained"}
                          fullWidth
                          disabled={authBusy}
                          onClick={() => void handlePasskeyLogin()}
                        >
                          {t("login.passkey")}
                        </Button>
                      ) : null}

                      {authConfig.oauth_enabled ? (
                        <Button
                          component="a"
                          href={sameOriginApiPath("/api/oauth")}
                          variant="outlined"
                          fullWidth
                          disabled={authBusy}
                          onClick={(event) => {
                            if (authBusy) event.preventDefault();
                          }}
                        >
                          {t("login.login_with", {
                            provider: formatOAuthProvider(authConfig.oauth_provider),
                          })}
                        </Button>
                      ) : null}
                    </Stack>
                  </Box>
                )}
              </Stack>
            </Paper>
          ) : null}

          {!status && !pageError ? (
            <Stack direction="row" spacing={1.25} sx={{ py: 4, justifyContent: "center", alignItems: "center" }}>
              <CircularProgress size={18} />
              <Typography color="text.secondary">{t(`${I18N_PREFIX}.loading`)}</Typography>
            </Stack>
          ) : null}
      </Stack>
    </MigrationGuideShell>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography
        variant="h6"
        sx={{ mt: 0.5, fontWeight: 700, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums" }}
      >
        {value}
      </Typography>
    </Box>
  );
}

function previewStatus(): MigrationStatus {
  return {
    state: "migrating",
    phase: "encoding_points",
    current: 12840,
    total: 20000,
    preserved: 12600,
    deferred: 12,
    progress: 64,
    elapsed_ms: 185000,
    summary: {
      required: true,
      layout: "normalized",
      source_rows: 20000,
      legacy_blocks: 0,
      legacy_digest_blocks: 0,
      legacy_axis_blocks: 0,
    },
  };
}

function formatElapsed(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0 ? `${minutes}:${String(rest).padStart(2, "0")}` : `${rest}s`;
}
