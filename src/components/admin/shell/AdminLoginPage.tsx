import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import {
  AccountProvider,
  useAccount,
  useOptionalAccount,
} from "@/contexts/AccountContext";
import { usePublicInfo } from "@/contexts/PublicInfoContext";
import { localizeLoginError, submitPasswordLogin } from "@/utils/adminAuth";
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
import AuthStandAlonePage, { authFieldSx, authPrimaryButtonSx } from "./AuthStandAlonePage";

function AdminLoginForm() {
  const { account, loading, error, refresh } = useAccount();
  const { t } = useTranslation();
  const { publicInfo, refresh: refreshPublicInfo } = usePublicInfo();
  const [searchParams, setSearchParams] = useSearchParams();
  const compact = useMediaQuery("(max-width:599.95px)");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [twoFac, setTwoFac] = useState("");
  const [needTwoFactor, setNeedTwoFactor] = useState(false);
  const [checkingOAuth2FA, setCheckingOAuth2FA] = useState(
    () => searchParams.get("oauth_2fa") === "1",
  );
  const [oauth2FAPending, setOauth2FAPending] = useState(false);
  const [oauth2FAUsername, setOauth2FAUsername] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const twoFactorFieldRef = useRef<HTMLInputElement>(null);

  const clearOAuth2FAQuery = useCallback(() => {
    setSearchParams(
      (current) => {
        if (!current.has("oauth_2fa")) return current;
        const next = new URLSearchParams(current);
        next.delete("oauth_2fa");
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const passwordLoginEnabled = !publicInfo?.disable_password_login;
  const oauthEnabled = Boolean(publicInfo?.oauth_enable);
  const isFormValid =
    passwordLoginEnabled && username.trim() !== "" && password.trim() !== "";

  useEffect(() => {
    refreshPublicInfo();
    if (searchParams.get("oauth_2fa") === "1") {
      setCheckingOAuth2FA(true);
      fetch(sameOriginApiPath("/api/oauth/2fa/status"), { credentials: "same-origin" })
        .then((res) => res.json())
        .then((payload) => {
          if (payload?.data?.pending) {
            setOauth2FAPending(true);
            setOauth2FAUsername(String(payload.data.username || ""));
          } else {
            clearOAuth2FAQuery();
          }
        })
        .catch(() => {
          clearOAuth2FAQuery();
        })
        .finally(() => {
          setCheckingOAuth2FA(false);
        });
    } else {
      setCheckingOAuth2FA(false);
    }
    // Login needs a fresh passkey_login flag after keys were added in this session.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh is not stable
  }, []);

  useEffect(() => {
    if (!needTwoFactor && !oauth2FAPending) return;
    twoFactorFieldRef.current?.focus();
  }, [needTwoFactor, oauth2FAPending]);

  const handleUsernameChange = (value: string) => {
    setUsername(value);
    if (needTwoFactor) {
      setNeedTwoFactor(false);
      setTwoFac("");
    }
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (needTwoFactor) {
      setNeedTwoFactor(false);
      setTwoFac("");
    }
  };

  const handlePasskeyLogin = async () => {
    setErrorMsg("");
    setIsLoading(true);
    try {
      if (!window.PublicKeyCredential) {
        setErrorMsg(t("account.passkey_unavailable", "当前环境不支持通行密钥。"));
        return;
      }
      if (isIpHost(window.location.hostname)) {
        setErrorMsg(t("account.passkey_ip_host"));
        return;
      }
      const optionsRes = await fetch(sameOriginApiPath("/api/passkeys/login/options"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      const optionsBody = await optionsRes.json().catch(
        () =>
          ({} as {
            message?: string;
            data?: { publicKey?: unknown; ceremony_id?: string };
            publicKey?: unknown;
            ceremony_id?: string;
          }),
      );
      if (!optionsRes.ok) {
        setErrorMsg(localizeLoginError(optionsBody.message, t, "login.passkey_failed"));
        return;
      }
      const assertion = (await navigator.credentials.get({
        publicKey: decodePublicKeyRequestOptions(optionsBody.data?.publicKey || optionsBody.publicKey),
      })) as PublicKeyCredential;
      const verifyRes = await fetch(sameOriginApiPath("/api/passkeys/login/verify"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ceremony_id: optionsBody.data?.ceremony_id || optionsBody.ceremony_id,
          credential: serializeCredential(assertion),
        }),
      });
      const verifyBody = await verifyRes.json().catch(() => ({} as { message?: string }));
      if (!verifyRes.ok) {
        setErrorMsg(localizeLoginError(verifyBody.message, t, "login.passkey_failed"));
        return;
      }
      await refresh();
    } catch (reason) {
      const code = passkeyUnavailableMessage(reason, "failed");
      if (code === "aborted") return;
      setErrorMsg(
        t(`account.passkey_${code}`, t("login.passkey_failed", "通行密钥登录失败")),
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleOAuth2FAVerify = async () => {
    if (twoFac.trim() === "") {
      setErrorMsg(t("login.two_factor_prompt"));
      return;
    }
    setErrorMsg("");
    setIsLoading(true);
    try {
      const response = await fetch(sameOriginApiPath("/api/oauth/2fa/verify"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ "2fa_code": twoFac.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = typeof payload?.message === "string" ? payload.message : "";
        const challengeEnded =
          response.status === 429 ||
          response.status === 403 ||
          response.status === 410 ||
          (response.status === 401 && /expired|missing|binding/i.test(msg));
        if (challengeEnded) {
          clearOAuth2FAQuery();
          setOauth2FAPending(false);
          setTwoFac("");
        }
        setErrorMsg(localizeLoginError(msg, t));
        return;
      }
      clearOAuth2FAQuery();
      setOauth2FAPending(false);
      setTwoFac("");
      await refresh();
    } catch {
      setErrorMsg(t("login.network_error"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!isFormValid) {
      setErrorMsg(t("login.required"));
      return;
    }
    if (needTwoFactor && twoFac.trim() === "") {
      setErrorMsg(t("login.two_factor_prompt"));
      return;
    }
    setErrorMsg("");
    setIsLoading(true);
    try {
      const result = await submitPasswordLogin({
        username,
        password,
        twoFactorCode: twoFac,
        refreshAccount: refresh,
      });
      if (result.ok) {
        setPassword("");
        setTwoFac("");
        setNeedTwoFactor(false);
        return;
      }
      if (result.requiresTwoFactor) {
        setNeedTwoFactor(true);
        setTwoFac("");
        return;
      }
      setErrorMsg(localizeLoginError(result.message, t));
    } catch {
      setErrorMsg(t("login.network_error"));
    } finally {
      setIsLoading(false);
    }
  };

  const oauthProvider =
    publicInfo?.oauth_provider === "generic"
      ? "OAuth"
      : publicInfo?.oauth_provider
        ? publicInfo.oauth_provider.charAt(0).toUpperCase() +
          publicInfo.oauth_provider.slice(1)
        : "OAuth";

  let body;
  if (loading || checkingOAuth2FA) {
    body = (
      <Stack spacing={1.5} sx={{ py: 8, alignItems: "center", justifyContent: "center" }}>
        <CircularProgress size={22} />
        <Typography variant="body2" color="text.secondary">
          {t("loading")}
        </Typography>
      </Stack>
    );
  } else if (error || !account) {
    body = (
      <Stack spacing={2}>
        <Alert severity="error">{t("login.account_status_failed")}</Alert>
        <Button variant="outlined" onClick={() => void refresh()}>
          {t("common.retry")}
        </Button>
      </Stack>
    );
  } else if (oauth2FAPending) {
    body = (
      <Box
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isLoading) void handleOAuth2FAVerify();
        }}
      >
        <Stack spacing={3}>
          <Alert severity="info">
            {t("login.oauth_2fa_hint", {
              username: oauth2FAUsername || "admin",
              defaultValue: "已完成外部账号验证，请输入双重验证码或一次性恢复码继续登录。",
            })}
          </Alert>
          <TextField
            id="admin-oauth-2fa"
            inputRef={twoFactorFieldRef}
            fullWidth
            label={t("login.two_factor")}
            value={twoFac}
            onChange={(event) => setTwoFac(sanitizeTwoFactorInput(event.target.value))}
            autoComplete="one-time-code"
            placeholder={t("login.two_factor_or_recovery_placeholder", "6 位验证码或 XXXX-XXXX 恢复码")}
            disabled={isLoading}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: TWO_FACTOR_OR_RECOVERY_INPUT_PROPS,
            }}
            sx={authFieldSx}
          />
          {errorMsg ? (
            <Typography variant="body2" color="error">
              {errorMsg}
            </Typography>
          ) : null}
          <Button
            type="submit"
            variant="contained"
            size="large"
            fullWidth
            disabled={isLoading}
            sx={authPrimaryButtonSx}
          >
            {isLoading ? t("login.logging_in") : t("common.confirm", "确认")}
          </Button>
          <Button
            type="button"
            variant="outlined"
            size="large"
            fullWidth
            disabled={isLoading}
            onClick={() => {
              void fetch(sameOriginApiPath("/api/oauth/2fa/cancel"), {
                method: "POST",
                credentials: "same-origin",
              }).catch(() => {});
              clearOAuth2FAQuery();
              setOauth2FAPending(false);
              setTwoFac("");
              setErrorMsg("");
            }}
            sx={{ minHeight: 52, color: "text.primary", borderColor: "divider" }}
          >
            {t("common.cancel")}
          </Button>
        </Stack>
      </Box>
    );
  } else {
    body = (
      <Box
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isLoading) void handleLogin();
        }}
      >
        <Stack spacing={3}>
          {passwordLoginEnabled ? (
            <>
              <TextField
                id="admin-login-username"
                fullWidth
                label={t("login.username")}
                value={username}
                onChange={(event) => handleUsernameChange(event.target.value)}
                placeholder={t("login.username_placeholder")}
                disabled={isLoading}
                autoComplete="username"
                autoFocus={!compact}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={authFieldSx}
              />
              <TextField
                id="admin-login-password"
                fullWidth
                label={t("login.password")}
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => handlePasswordChange(event.target.value)}
                placeholder={t("login.password_placeholder")}
                disabled={isLoading}
                autoComplete="current-password"
                slotProps={{
                  inputLabel: { shrink: true },
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label={t("login.password")}
                          onClick={() => setShowPassword((current) => !current)}
                          edge="end"
                          size="small"
                        >
                          {showPassword ? <VisibilityOffOutlined /> : <VisibilityOutlined />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
                sx={authFieldSx}
              />
              {needTwoFactor ? (
                <TextField
                  id="admin-login-2fa"
                  inputRef={twoFactorFieldRef}
                  fullWidth
                  label={t("login.two_factor")}
                  value={twoFac}
                  onChange={(event) => setTwoFac(sanitizeTwoFactorInput(event.target.value))}
                  autoComplete="one-time-code"
                  placeholder={t("login.two_factor_or_recovery_placeholder", "6 位验证码或 XXXX-XXXX 恢复码")}
                  disabled={isLoading}
                  slotProps={{
                    inputLabel: { shrink: true },
                    htmlInput: TWO_FACTOR_OR_RECOVERY_INPUT_PROPS,
                  }}
                  sx={authFieldSx}
                />
              ) : null}
              <Button
                type="submit"
                variant="contained"
                size="large"
                fullWidth
                disabled={isLoading}
                sx={authPrimaryButtonSx}
              >
                {isLoading ? t("login.logging_in") : t("login.title")}
              </Button>
            </>
          ) : null}
          {errorMsg ? (
            <Typography variant="body2" color="error">
              {errorMsg}
            </Typography>
          ) : null}
          {publicInfo?.passkey_login ? (
          <Button
            type="button"
            variant={passwordLoginEnabled ? "outlined" : "contained"}
            size="large"
            fullWidth
            disabled={isLoading}
            onClick={() => void handlePasskeyLogin()}
            sx={
              passwordLoginEnabled
                ? { minHeight: 52, color: "text.primary", borderColor: "divider" }
                : authPrimaryButtonSx
            }
          >
            {t("login.passkey", "使用通行密钥")}
          </Button>
          ) : null}
          {oauthEnabled ? (
            <Stack spacing={2}>
              {passwordLoginEnabled ? (
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                  <Box sx={{ flex: 1, borderTop: "1px solid", borderColor: "divider" }} />
                  <Typography variant="caption" color="text.secondary">
                    {t("login.or_continue", "或使用以下方式继续")}
                  </Typography>
                  <Box sx={{ flex: 1, borderTop: "1px solid", borderColor: "divider" }} />
                </Stack>
              ) : null}
              <Button
                type="button"
                variant="outlined"
                size="large"
                fullWidth
                disabled={isLoading}
                onClick={() => {
                  window.location.assign(sameOriginApiPath("/api/oauth"));
                }}
                sx={{ minHeight: 52, color: "text.primary", borderColor: "divider" }}
              >
                {t("login.login_with", { provider: oauthProvider })}
              </Button>
            </Stack>
          ) : null}
        </Stack>
      </Box>
    );
  }

  return (
    <AuthStandAlonePage title={t("login.heading")} description={t("login.desc")}>
      {body}
    </AuthStandAlonePage>
  );
}

export default function AdminLoginPage() {
  const inheritedAccount = useOptionalAccount();
  if (inheritedAccount) return <AdminLoginForm />;
  return (
    <AccountProvider>
      <AdminLoginForm />
    </AccountProvider>
  );
}
