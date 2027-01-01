import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { avatarCropSourceRect, avatarPreviewTransform, clampAvatarPreviewOffset } from "../src/utils/avatarCrop.ts";
import { formatSessionAge, remainingSessionLabel, sessionLastActivityMs, sessionLogoutAtMs } from "../src/utils/sessionTtl.ts";
import { ssoExternalId, ssoProviderKey, ssoProviderLabel } from "../src/utils/ssoIdentity.ts";
import {
  clearAccountPasskeysSnapshot,
  getAccountPasskeySnapshot,
  isWindowsHelloPasskey,
  prefetchAccountPasskeys,
  rememberAccountPasskeys,
} from "../src/lib/accountPasskeys.ts";
import {
  formatPasskeyCeremonyError,
  localizeSensitive2FAError,
} from "../src/utils/adminAuth.ts";
import {
  buildSensitive2FARequestInit,
  sanitizeTwoFactorInput,
  TWO_FACTOR_CODE_MAX_LENGTH,
  TWO_FACTOR_OR_RECOVERY_INPUT_PROPS,
} from "../src/utils/twoFactorInput.ts";
import { isIpHost, withPasskeyCreatePreference } from "../src/utils/webauthn.ts";

test("dragging the avatar preview right samples more of the left side of the source", () => {
  const centered = avatarCropSourceRect(1000, 500, 2, 0, 0);
  const draggedRight = avatarCropSourceRect(1000, 500, 2, 48, 0);
  assert.equal(centered.size, 250);
  assert.ok(draggedRight.sx < centered.sx);
  const unclamped = clampAvatarPreviewOffset(1, 80, 40);
  assert.equal(unclamped.x, 0);
  assert.equal(unclamped.y, 0);
  assert.equal(
    avatarPreviewTransform(2, 40, 0, 48),
    "scale(2) translate(4px, 0px)",
  );
  assert.equal(
    avatarPreviewTransform(2, 40, 0),
    "scale(2) translate(20px, 0px)",
  );
});

test("session age uses last activity for logout and does not stay at just now after a few minutes", () => {
  const t = (key: string) =>
    ({
      just_now: "刚刚",
      "nodeCard.time_day": "天",
      "nodeCard.time_hour": "时",
      "nodeCard.time_minute": "分钟",
      "time.ago": "前",
    }[key] || key);
  assert.equal(formatSessionAge(12_000, t), "刚刚");
  assert.equal(formatSessionAge(5 * 60_000, t), "5分钟前");
  assert.equal(formatSessionAge(11 * 24 * 60 * 60_000 + 9 * 60 * 60_000, t), "11天9时前");
  const remainT = (key: string, options?: Record<string, unknown>) =>
    ({
      "sessions.expired": "已过期",
      "sessions.remain_d": `${options?.count}天`,
      "sessions.remain_h": `${options?.count}时`,
      "sessions.remain_m": `${options?.count}分`,
    }[key] || key);
  const now = Date.parse("2026-09-20T12:00:00.000Z");
  assert.equal(
    remainingSessionLabel(now + 23 * 60 * 60_000 + 59 * 60_000, now, now, remainT).text,
    "23时59分",
  );
  assert.equal(remainingSessionLabel(now - 1_000, now, now, remainT).text, "已过期");
  const last = "2026-09-17T09:12:55.000Z";
  const created = "2026-09-10T09:12:55.000Z";
  assert.equal(sessionLastActivityMs({ latest_online: last, created_at: created }), Date.parse(last));
  assert.equal(sessionLastActivityMs({ latest_online: "0001-01-01T00:00:00Z", created_at: created }), Date.parse(created));
  assert.equal(
    sessionLogoutAtMs(
      { latest_online: last, created_at: created, expires: "2026-10-20T09:12:55.000Z" },
      86_400,
      now,
    ),
    Date.parse(last) + 86_400_000,
  );
  const sessions = readFileSync("src/pages/admin/sessions.tsx", "utf8");
  assert.match(sessions, /sessionLastActivityMs/);
  assert.match(sessions, /sessionLogoutAtMs/);
  assert.match(sessions, /formatLastOnline\(lastMs/);
  assert.match(sessions, /formatLogoutAt\(logoutMs/);
  assert.match(sessions, /remainingSessionLabel\(logoutMs, serverNowMs, nowMs, t\)/);
  assert.match(sessions, /sessions\.ip_latest/);
  assert.doesNotMatch(sessions, /Latest IP/);
  assert.doesNotMatch(sessions, /User Agent/);
  const account = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  assert.match(account, /UserAgentHelper\.shortDevice/);
  assert.match(account, /onCount=\{setSessionCount\}/);
  assert.match(account, /ttlSeconds=\{Number\(settings\.session_ttl_seconds\)/);
  assert.doesNotMatch(account, /\/Mac\/i/);
});

test("SSO ids keep the provider prefix and the rest of the external id", () => {
  assert.equal(ssoProviderKey("generic_user_id_extra", "github"), "generic");
  assert.equal(ssoExternalId("generic_user_id_extra"), "user_id_extra");
  assert.equal(ssoProviderLabel("github"), "GitHub");
  assert.equal(ssoProviderLabel("qq"), "QQ");
  assert.equal(ssoProviderKey("", "qq"), "qq");
  const accountSource = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  assert.match(accountSource, /settings\.o_auth_provider/);
  assert.doesNotMatch(accountSource, /settings\.oauth_provider/);
});

test("session touch logs out on 401 and coalesces inflight activity", () => {
  const source = readFileSync("src/hooks/useSessionActivity.ts", "utf8");
  assert.match(source, /expired: true/);
  assert.match(source, /pendingAfter/);
  const sync = readFileSync("src/components/SessionActivitySync.tsx", "utf8");
  assert.match(sync, /payload\.expired/);
});

test("passkeys can be deleted from the account sheet", () => {
  const source = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  assert.match(source, /method: "DELETE"/);
  assert.match(source, /LastSignInMethodDialog/);
  assert.match(source, /onCount=\{setPasskeyCount\}/);
  assert.match(source, /getAccountPasskeySnapshot/);
  assert.match(source, /prefetchAccountPasskeys/);
  assert.match(source, /passkeyCount === null/);
  assert.match(source, /current\.filter\(\(row\) => row\.id !== item\.id\)/);
  assert.match(source, /created\?\.id/);
  assert.match(source, /onCount\?\.\(count\)/);
  const signIn = source.slice(source.indexOf("function SignInMethodsPanel"), source.indexOf("function GithubPanel"));
  assert.match(signIn, /passkeyCount: number/);
  assert.doesNotMatch(signIn, /\/api\/admin\/account\/passkeys/);
});

test("API key is not a password field and passkey confirm does not keep identity draft", () => {
  const source = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  assert.match(source, /data-bwignore/);
  assert.match(source, /name="lite-site-api-key"/);
  assert.match(source, /toPasskeyCreateOptions/);
  assert.match(source, /saveTarget === "platform"/);
  assert.match(source, /saveTarget === "password-manager"/);
  assert.match(source, /windowsHelloAvailable/);
  assert.match(source, /UserAgentHelper\.isWindows/);
  assert.match(source, /name="one-time-code"/);
  assert.match(source, /autoComplete="one-time-code"/);
  assert.match(source, /autoComplete="current-password"/);
  const passkeys = source.slice(source.indexOf("function PasskeysPanel"));
  assert.doesNotMatch(passkeys, /AutofillUsernameAnchor/);
  assert.doesNotMatch(passkeys, /autoComplete="username"/);
  assert.match(passkeys, /setPassword\(""\)/);
  assert.match(passkeys, /setTwoFa\(""\)/);
  assert.match(passkeys, /setConfirmKey/);
  assert.match(passkeys, /name=\{isMobile \? undefined : "one-time-code"\}/);
  assert.match(passkeys, /autoComplete=\{isMobile \? "off" : "one-time-code"\}/);
  assert.match(passkeys, /htmlInput: isMobile/);
  assert.doesNotMatch(source, /password_mismatch_error[\s\S]{0,80}: " "/);
});

test("Windows Hello passkeys use the computer icon and other passkeys use the key", () => {
  assert.equal(isWindowsHelloPasskey("08987058-cadc-4b81-b6e1-30de50dcbe96"), true);
  assert.equal(isWindowsHelloPasskey("9DDD1817-AF5A-4672-A2B9-3E3DD95000A9"), true);
  assert.equal(isWindowsHelloPasskey("6028b017-b1d4-4c02-b4b3-afcdafc96bb2"), true);
  assert.equal(isWindowsHelloPasskey("d548826e-79b4-db40-a3d8-11116f7e8349"), false);
  assert.equal(isWindowsHelloPasskey(""), false);
  const source = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  const passkeys = source.slice(source.indexOf("function PasskeysPanel"));
  assert.match(passkeys, /isWindowsHelloPasskey\(item\.aaguid\)/);
  assert.doesNotMatch(passkeys, /index === 0 \? <Devices/);
});

test("Hello stays a Windows platform request and password managers are not hybrid", () => {
  const hello = withPasskeyCreatePreference({ challenge: "x", hints: ["hybrid"] }, "platform");
  assert.deepEqual(hello.hints, ["client-device"]);
  assert.equal(hello.authenticatorSelection.authenticatorAttachment, "platform");
  const manager = withPasskeyCreatePreference(
    {
      challenge: "x",
      hints: ["hybrid"],
      authenticatorSelection: { authenticatorAttachment: "cross-platform" },
    },
    "password-manager",
  );
  assert.equal(manager.hints, undefined);
  assert.equal(manager.authenticatorSelection.authenticatorAttachment, undefined);
  assert.equal(manager.authenticatorSelection.residentKey, "required");
  const webauthn = readFileSync("src/utils/webauthn.ts", "utf8");
  assert.doesNotMatch(webauthn, /authenticatorAttachment: "cross-platform"/);
});

test("API key drafts are discarded if the sheet closes without saving", () => {
  const source = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  const panel = source.slice(source.indexOf("function ApiKeyPanel"));
  assert.match(panel, /const savedKey = String\(settings\.api_key \|\| ""\)/);
  assert.match(panel, /if \(open\) return;/);
  assert.match(panel, /setValue\(savedKey\)/);
  assert.match(panel, /const close = \(\) => \{\s*discardDraft\(\);\s*onClose\(\);/s);
  assert.match(panel, /onCancel=\{close\}/);
  assert.match(panel, /onClose=\{close\}/);
  assert.match(panel, /confirm !== "clear"/);
  assert.doesNotMatch(panel.slice(0, panel.indexOf("function PasskeysPanel")), /onCancel=\{onClose\}/);
});

test("password and passkey drafts are discarded if the sheet closes without saving", () => {
  const source = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  const password = source.slice(
    source.indexOf("function PasswordPanel"),
    source.indexOf("function AvatarPanel"),
  );
  assert.match(password, /const discardDraft = \(\) => \{/);
  assert.match(password, /if \(open\) return;/);
  assert.match(
    password,
    /const close = \(\) => \{\s*if \(saving \|\| savingRef\.current\) return;\s*discardDraft\(\);\s*onClose\(\);/s,
  );
  assert.match(password, /onCancel=\{close\}/);
  assert.match(password, /onClose=\{close\}/);
  assert.doesNotMatch(password, /onCancel=\{onClose\}/);
  const passkeys = source.slice(source.indexOf("function PasskeysPanel"));
  assert.match(passkeys, /if \(open\) return;\s*abortCeremony\(\);\s*setName\(""\);\s*setPassword\(""\);\s*setTwoFa\(""\);/s);
  assert.match(passkeys, /signal: controller\.signal/);
  assert.match(passkeys, /onClose=\{close\}/);
  assert.match(passkeys, /toPasskeyCreateOptions\(\s*optionsBody\.data\?\.publicKey \|\| optionsBody\.publicKey,\s*prefer,\s*\)/s);
  assert.doesNotMatch(passkeys, /authenticatorAttachment:\s*"cross-platform"/);
});

test("account security passkey count is prefetched like other settings pages", () => {
  const routes = readFileSync("src/routes.ts", "utf8");
  assert.match(routes, /prefetchAccountPasskeys/);
  const topbar = readFileSync("src/components/admin/shell/AdminTopbar.tsx", "utf8");
  assert.match(topbar, /preloadAdminRoute\("\/admin\/settings\/account-security"\)/);
  const cache = readFileSync("src/lib/accountPasskeys.ts", "utf8");
  assert.match(cache, /accountPasskeysSnapshot/);
  const zh = JSON.parse(readFileSync("src/i18n/locales/zh_CN.json", "utf8"));
  assert.equal(zh.account.passkey_name, "备注");
});

test("site feature cards do not wrap icons in a filled tile", () => {
  const source = readFileSync("src/components/admin/SettingsFeatureCard.tsx", "utf8");
  assert.match(source, /layout === "site"/);
  assert.doesNotMatch(source, /accent=\{layout === "site"/);
});

test("buildSensitive2FARequestInit standardizes passkey and 2FA headers/bodies", () => {
  assert.deepEqual(buildSensitive2FARequestInit(), {
    usingPasskey: false,
    headers: {},
  });

  const withCode = buildSensitive2FARequestInit({ code: " 123456! " });
  assert.equal(withCode.usingPasskey, false);
  assert.deepEqual(withCode.headers, {
    "Content-Type": "application/json",
    "X-2FA-Code": "123456",
  });
  assert.equal(withCode.body, JSON.stringify({ "2fa_code": "123456" }));

  const headerOnly = buildSensitive2FARequestInit(
    { twoFactorCode: "ABCD-EFGH" },
    { includeCodeInBody: false },
  );
  assert.equal(headerOnly.usingPasskey, false);
  assert.deepEqual(headerOnly.headers, { "X-2FA-Code": "ABCD-EFGH" });
  assert.equal(headerOnly.body, undefined);

  const extraWithCode = buildSensitive2FARequestInit(
    { twoFactorCode: "123456" },
    { extraBody: { uuid: "node-1" }, includeCodeInBody: false },
  );
  assert.deepEqual(extraWithCode.headers, {
    "Content-Type": "application/json",
    "X-2FA-Code": "123456",
  });
  assert.equal(extraWithCode.body, JSON.stringify({ uuid: "node-1" }));

  const withPasskey = buildSensitive2FARequestInit(
    {
      twoFactorCode: "123456",
      ceremony_id: "cer-1",
      credential: { id: "cred-1" },
    },
    { extraBody: { purpose: "backup" } },
  );
  assert.equal(withPasskey.usingPasskey, true);
  assert.deepEqual(withPasskey.headers, { "Content-Type": "application/json" });
  assert.deepEqual(withPasskey.bodyObject, {
    purpose: "backup",
    ceremony_id: "cer-1",
    credential: { id: "cred-1" },
  });
  assert.equal(TWO_FACTOR_OR_RECOVERY_INPUT_PROPS.maxLength, TWO_FACTOR_CODE_MAX_LENGTH);
  assert.equal(TWO_FACTOR_OR_RECOVERY_INPUT_PROPS.autoComplete, "one-time-code");
  assert.equal(sanitizeTwoFactorInput("ab-12!@#34567890"), "ab-123456789");
});

test("localizeSensitive2FAError maps backend auth errors and preserves specific messages", () => {
  const t = (key: string) => `[${key}]`;
  assert.equal(localizeSensitive2FAError("2FA code is required", t, "fb"), "[login.two_factor_prompt]");
  assert.equal(localizeSensitive2FAError("Invalid 2FA code", t, "fb"), "[account.tfa_code_wrong]");
  assert.equal(
    localizeSensitive2FAError("Too many failed 2FA attempts; please try again later", t, "fb"),
    "[login.busy]",
  );
  assert.equal(
    localizeSensitive2FAError("Too many failed attempts; please try again later", t, "fb"),
    "[login.busy]",
  );
  assert.equal(localizeSensitive2FAError("Invalid credentials", t, "fb"), "[login.invalid_credentials]");
  assert.equal(
    localizeSensitive2FAError("SSO confirmation expired", t, "fb"),
    "[account.passkey_confirm_failed]",
  );
  assert.equal(localizeSensitive2FAError("Passkey registration expired", t, "fb"), "Passkey registration expired");
  assert.equal(localizeSensitive2FAError("failed", t, "fb"), "fb");
  assert.equal(localizeSensitive2FAError("", t, "fb"), "fb");
});

test("isIpHost detects IPv4 and IPv6 hosts and is shared across login and account security", () => {
  assert.equal(isIpHost("127.0.0.1"), true);
  assert.equal(isIpHost("::1"), true);
  assert.equal(isIpHost("[2001:db8::1]"), true);
  assert.equal(isIpHost("localhost"), false);
  assert.equal(isIpHost("panel.example.com"), false);

  const security = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  const login = readFileSync("src/components/admin/shell/AdminLoginPage.tsx", "utf8");
  assert.match(security, /isIpHost\(window\.location\.hostname\)/);
  assert.doesNotMatch(security, /function netIsIpHost/);
  assert.match(login, /isIpHost\(window\.location\.hostname\)/);
  assert.doesNotMatch(login, /\/\\\^\\d\{1,3\}/);
});

test("account security panels clear redirect params via React Router and guard unbind/delete flows", () => {
  const source = readFileSync("src/pages/admin/settings/account-security.tsx", "utf8");
  assert.doesNotMatch(source, /window\.history\.replaceState/);
  assert.doesNotMatch(source, /lite-account-return/);
  assert.match(source, /useSearchParams/);
  assert.match(source, /clearQueryParams\("oauth_error"\)/);
  assert.match(source, /clearQueryParams\("passkey_confirm"\)/);

  const github = source.slice(
    source.indexOf("function GithubPanel"),
    source.indexOf("function TwoFactorPanel"),
  );
  assert.match(github, /disableClose=\{unbinding\}/);
  assert.match(github, /if \(unbinding \|\| unbindingRef\.current\) return;/);
  assert.match(github, /confirmAdminPasskey\(controller\.signal\)/);
  assert.match(github, /formatPasskeyCeremonyError\(/);
  assert.doesNotMatch(github, /passkeyUnavailableMessage\(/);
  assert.match(
    github,
    /useEffect\(\(\) => \{\s*mountedRef\.current = true;\s*return \(\) => \{\s*mountedRef\.current = false;\s*abortUnbindCeremony\(\);\s*\};\s*\}, \[\]\);/s,
  );
  assert.match(github, /if \(openRef\.current\) onClose\(\)/);
  assert.match(github, /if \(!hasRemainingMethodsAfterUnbind\(\)\)/);
  assert.match(github, /buildSensitive2FARequestInit/);
  assert.match(github, /TWO_FACTOR_OR_RECOVERY_INPUT_PROPS/);

  const password = source.slice(
    source.indexOf("function PasswordPanel"),
    source.indexOf("function AvatarPanel"),
  );
  assert.match(password, /buildSensitive2FARequestInit/);
  assert.match(password, /localizeSensitive2FAError/);
  assert.match(password, /TWO_FACTOR_OR_RECOVERY_INPUT_PROPS/);
  assert.match(password, /login\.two_factor_or_recovery_placeholder/);
  assert.match(password, /response\.json\(\)\.catch/);
  assert.match(password, /disableClose=\{saving\}/);
  assert.match(password, /cancelDisabled=\{saving\}/);
  assert.match(password, /openRef\.current = open/);
  assert.match(
    password,
    /useEffect\(\(\) => \{\s*mountedRef\.current = true;\s*return \(\) => \{\s*mountedRef\.current = false;\s*\};\s*\}, \[\]\);/s,
  );
  assert.match(password, /onConfirm=\{async \(\) => \{\s*if \(saving \|\| savingRef\.current\) return;/s);
  assert.match(password, /if \(!mountedRef\.current \|\| !openRef\.current \|\| seq !== requestSeqRef\.current\) return;/);
  assert.match(password, /if \(mountedRef\.current && openRef\.current\) \{\s*setSaving\(false\);\s*\}/s);

  const twoFactor = source.slice(
    source.indexOf("function TwoFactorPanel"),
    source.indexOf("function AutoLogoutPanel"),
  );
  assert.match(twoFactor, /TWO_FACTOR_OR_RECOVERY_INPUT_PROPS/);
  assert.match(twoFactor, /autoComplete="one-time-code"/);
  assert.match(twoFactor, /buildSensitive2FARequestInit\(\{ code \}\)[\s\S]{0,200}\/api\/admin\/2fa\/recovery-codes\/regenerate/);
  assert.match(twoFactor, /buildSensitive2FARequestInit\(\{ code \}\)[\s\S]{0,200}\/api\/admin\/2fa\/disable/);

  const passkeys = source.slice(source.indexOf("function PasskeysPanel"));
  assert.match(passkeys, /disableClose=\{deleting\}/);
  assert.match(passkeys, /if \(deleting \|\| deletingRef\.current\) return;/);
  assert.match(passkeys, /formatPasskeyCeremonyError\(/);
  assert.doesNotMatch(passkeys, /passkeyUnavailableMessage\(/);
  assert.match(passkeys, /mountedRef\.current = true/);
  assert.match(passkeys, /openRef\.current = open/);
  assert.match(
    passkeys,
    /const controller = new AbortController\(\);[\s\S]{0,400}\/api\/admin\/account\/passkeys\/register\/options[\s\S]{0,200}signal: controller\.signal/s,
  );
  assert.match(passkeys, /optionsRes\.json\(\)\.catch/);
  assert.match(passkeys, /verifyRes\.json\(\)\.catch/);
  assert.match(passkeys, /cancelDisabled=\{deleting\}/);
  assert.doesNotMatch(passkeys, /onCancel=\{onClose\}/);
  assert.doesNotMatch(passkeys, /setItems\(\(current\) =>[\s\S]{0,400}(?:rememberAccountPasskeys|onCount)/);
  assert.match(passkeys, /needsConfirm2FA && !twoFa\.trim\(\)/);
  assert.match(passkeys, /method === "password"[\s\S]{0,120}setRequireConfirm2FA\(true\)/);
  assert.match(passkeys, /buildSensitive2FARequestInit/);
  assert.match(passkeys, /TWO_FACTOR_OR_RECOVERY_INPUT_PROPS/);
  assert.match(passkeys, /const loadSeqRef = useRef\(0\);/);
  assert.match(
    passkeys,
    /const applyPasskeys = \([\s\S]{0,80}\) => \{\s*loadSeqRef\.current \+= 1;\s*const list = rememberAccountPasskeys\(next\);\s*syncPasskeys\(list/s,
  );
  const loadFn = passkeys.slice(
    passkeys.indexOf("const load = async () =>"),
    passkeys.indexOf("const abortCeremony = () =>"),
  );
  assert.match(loadFn, /const seq = \+\+loadSeqRef\.current;/);
  assert.match(loadFn, /prefetchAccountPasskeys\(true\)/);
  assert.match(loadFn, /if \(!mountedRef\.current \|\| seq !== loadSeqRef\.current\) return;/);
  assert.match(loadFn, /syncPasskeys\(latest\);/);
  assert.doesNotMatch(loadFn, /rememberAccountPasskeys|applyPasskeys/);
  assert.match(
    passkeys,
    /useEffect\(\(\) => \{\s*mountedRef\.current = true;\s*return \(\) => \{\s*mountedRef\.current = false;\s*abortCeremony\(\);\s*\};\s*\}, \[\]\);/s,
  );
  const renameHandler = passkeys.slice(
    passkeys.indexOf("renamingId === item.id ? ("),
    passkeys.indexOf("{t(\"common.save\")}"),
  );
  assert.match(renameHandler, /try \{/);
  assert.match(renameHandler, /method: "PATCH"/);
  assert.match(renameHandler, /credentials: "same-origin"/);
  assert.match(renameHandler, /\.json\(\)\.catch\(\(\) => \(\{\}/);
  assert.match(renameHandler, /if \(!mountedRef\.current \|\| !openRef\.current\) return;/);
  assert.match(renameHandler, /catch \(reason\) \{\s*if \(!mountedRef\.current \|\| !openRef\.current\) return;/s);

  const rootSettings = source.slice(0, source.indexOf("function AccountHomeSkeleton"));
  assert.match(rootSettings, /urlPanel === "account"/);
  assert.match(rootSettings, /setNestFrom\(null\)/);
});

test("formatPasskeyCeremonyError maps WebAuthn DOMExceptions and backend 2FA errors", () => {
  const t = (key: string, defaultValue?: string) =>
    key.startsWith("account.passkey_") ? `[${key}]` : defaultValue ? `[${key}:${defaultValue}]` : `[${key}]`;
  const domErr = (name: string) => ({ name });
  assert.equal(formatPasskeyCeremonyError(domErr("AbortError"), t, "fb"), null);
  assert.equal(formatPasskeyCeremonyError(domErr("NotAllowedError"), t, "fb"), "[account.passkey_cancelled]");
  assert.equal(formatPasskeyCeremonyError(domErr("InvalidStateError"), t, "fb"), "[account.passkey_already_registered]");
  assert.equal(formatPasskeyCeremonyError(domErr("NotSupportedError"), t, "fb"), "[account.passkey_unsupported]");
  assert.equal(formatPasskeyCeremonyError(new Error("Invalid 2FA code"), t, "fb"), "[account.tfa_code_wrong]");
  assert.equal(
    formatPasskeyCeremonyError(new Error("Too many failed attempts; please try again later"), t, "fb"),
    "[login.busy]",
  );
  assert.equal(formatPasskeyCeremonyError(new Error("failed"), t, "fb"), "fb");
  assert.equal(formatPasskeyCeremonyError(new Error("Passkey expired"), t, "fb"), "Passkey expired");
  assert.equal(formatPasskeyCeremonyError({ unexpected: true }, t, "fb"), "fb");
});

test("accountPasskeys versions snapshots so stale in-flight GETs cannot overwrite mutations or forced fetches", async () => {
  const originalFetch = globalThis.fetch;
  type Deferred = {
    resolve: (res: Response) => void;
    reject: (reason?: unknown) => void;
  };
  const pendingFetches: Deferred[] = [];
  const makeResponse = (items: Array<{ id: string; name: string }>) =>
    new Response(JSON.stringify({ data: items }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  globalThis.fetch = (() =>
    new Promise<Response>((resolve, reject) => {
      pendingFetches.push({ resolve, reject });
    })) as unknown as typeof fetch;

  try {
    clearAccountPasskeysSnapshot();
    assert.equal(getAccountPasskeySnapshot(), null);

    // 1. Start an initial GET that stays in flight.
    const stalePromise = prefetchAccountPasskeys(false);
    assert.equal(pendingFetches.length, 1);

    // 2. Local delete commits [] and then forces a refresh while GET #1 is still pending.
    rememberAccountPasskeys([]);
    assert.deepEqual(getAccountPasskeySnapshot(), []);

    const forcedPromise = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 2, "forced prefetch must start a fresh GET instead of joining stale pending");

    // 3. Forced GET #2 resolves with [] first; stale GET #1 resolves later with old passkey.
    pendingFetches[1].resolve(makeResponse([]));
    assert.deepEqual(await forcedPromise, []);
    assert.deepEqual(getAccountPasskeySnapshot(), []);

    pendingFetches[0].resolve(makeResponse([{ id: "stale-1", name: "Old Key" }]));
    const staleResult = await stalePromise;
    assert.deepEqual(staleResult, []);
    assert.deepEqual(
      getAccountPasskeySnapshot(),
      [],
      "older in-flight GET must not overwrite snapshot after rememberAccountPasskeys([]) + forced refresh",
    );

    // 4. clearAccountPasskeysSnapshot resets snapshot and invalidates an in-flight GET
    // without leaking pre-logout keys to callers.
    const preLogoutPromise = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 3);
    clearAccountPasskeysSnapshot();
    assert.equal(getAccountPasskeySnapshot(), null);

    pendingFetches[2].resolve(makeResponse([{ id: "leaked", name: "Leaked Key" }]));
    const preLogoutResult = await preLogoutPromise;
    assert.deepEqual(
      preLogoutResult,
      [],
      "GET started before clearAccountPasskeysSnapshot must resolve to [] instead of leaking pre-logout keys",
    );
    assert.equal(
      getAccountPasskeySnapshot(),
      null,
      "GET started before clearAccountPasskeysSnapshot must not repopulate snapshot",
    );

    // 5. Stale in-flight GET superseded by a newer forced fetch while snapshot is null
    // resolves to the newer list instead of returning its stale pre-supersede list.
    const supersededPromise = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 4);
    const newerForcedPromise = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 5);

    pendingFetches[3].resolve(makeResponse([{ id: "older-stale", name: "Older Stale" }]));
    pendingFetches[4].resolve(makeResponse([{ id: "newer-fresh", name: "Newer Fresh" }]));
    assert.deepEqual(
      await supersededPromise,
      [{ id: "newer-fresh", name: "Newer Fresh" }],
      "superseded GET must resolve to the newer forced fetch list when snapshot was null",
    );
    assert.deepEqual(await newerForcedPromise, [{ id: "newer-fresh", name: "Newer Fresh" }]);
    assert.deepEqual(getAccountPasskeySnapshot(), [{ id: "newer-fresh", name: "Newer Fresh" }]);

    // 6. Older read-only load() settling before a newer load() awaits the newer load
    // instead of returning a stale warm snapshot, and never clobbers or invalidates it.
    rememberAccountPasskeys([{ id: "v0", name: "Initial" }]);
    let loadSeq = 0;
    let renderedItems = getAccountPasskeySnapshot() ?? [];
    let olderSettled = false;
    const runReadOnlyLoad = async () => {
      const seq = ++loadSeq;
      const latest = await prefetchAccountPasskeys(true);
      if (seq !== loadSeq) return;
      renderedItems = latest;
    };

    const olderLoad = runReadOnlyLoad().finally(() => {
      olderSettled = true;
    });
    assert.equal(pendingFetches.length, 6);
    const newerLoad = runReadOnlyLoad();
    assert.equal(pendingFetches.length, 7);

    // Older load's HTTP response arrives FIRST while newer load is still in flight.
    pendingFetches[5].resolve(makeResponse([{ id: "stale-read", name: "Stale Read" }]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(
      olderSettled,
      false,
      "older load must await the superseding in-flight fetch instead of resolving early with stale snapshot",
    );
    assert.deepEqual(renderedItems, [{ id: "v0", name: "Initial" }]);
    assert.deepEqual(getAccountPasskeySnapshot(), [{ id: "v0", name: "Initial" }]);

    // Newer load settles SECOND and must still match snapshotVersion and win.
    pendingFetches[6].resolve(makeResponse([{ id: "fresh-read", name: "Fresh Read" }]));
    await Promise.all([olderLoad, newerLoad]);
    assert.deepEqual(
      renderedItems,
      [{ id: "fresh-read", name: "Fresh Read" }],
      "older load settling first must not clobber newer load's rendered items",
    );
    assert.deepEqual(
      getAccountPasskeySnapshot(),
      [{ id: "fresh-read", name: "Fresh Read" }],
      "older load settling first must not bump snapshotVersion and invalidate newer load",
    );

    // 7. Trace A: warm snapshot + req1 finishes before req2 -> req1 resolves to req2's fresh list.
    rememberAccountPasskeys([{ id: "warm-stale", name: "Warm Pre-Refresh" }]);
    const warmReq1 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 8);
    const warmReq2 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 9);

    pendingFetches[7].resolve(makeResponse([{ id: "req1-older", name: "Req1 Older" }]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(
      getAccountPasskeySnapshot(),
      [{ id: "warm-stale", name: "Warm Pre-Refresh" }],
      "req1 finishing before req2 must not overwrite warm snapshot with stale req1 data",
    );

    pendingFetches[8].resolve(makeResponse([{ id: "req2-fresh", name: "Req2 Fresh" }]));
    const [warmResult1, warmResult2] = await Promise.all([warmReq1, warmReq2]);
    assert.deepEqual(
      warmResult1,
      [{ id: "req2-fresh", name: "Req2 Fresh" }],
      "Trace A: req1 on warm snapshot must await and resolve to req2's fresh list",
    );
    assert.deepEqual(warmResult2, [{ id: "req2-fresh", name: "Req2 Fresh" }]);
    assert.deepEqual(getAccountPasskeySnapshot(), [{ id: "req2-fresh", name: "Req2 Fresh" }]);

    // 8. Trace B: cold start + req2 rejects before req1 -> req1 commits its real list instead of [].
    clearAccountPasskeysSnapshot();
    assert.equal(getAccountPasskeySnapshot(), null);
    const coldReq1 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 10);
    const coldReq2 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 11);

    pendingFetches[10].reject(new Error("transient network error"));
    await assert.rejects(coldReq2, /transient network error/);
    assert.equal(getAccountPasskeySnapshot(), null);

    pendingFetches[9].resolve(makeResponse([{ id: "real-key", name: "Real Key" }]));
    const coldResult1 = await coldReq1;
    assert.deepEqual(
      coldResult1,
      [{ id: "real-key", name: "Real Key" }],
      "Trace B: req1 finishing after req2 rejected without any clear/mutation must return its real list, not []",
    );
    assert.deepEqual(
      getAccountPasskeySnapshot(),
      [{ id: "real-key", name: "Real Key" }],
      "Trace B: req1 must commit its real list to the snapshot",
    );

    // 9. Trace C: req1 finishes BEFORE req2 rejects -> req1 falls back and commits its real list.
    clearAccountPasskeysSnapshot();
    const dualReq1 = prefetchAccountPasskeys(false);
    assert.equal(pendingFetches.length, 12);
    const dualReq2 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 13);

    pendingFetches[11].resolve(makeResponse([{ id: "dual-key", name: "Dual Key" }]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    pendingFetches[12].reject(new Error("req2 failed"));
    await assert.rejects(dualReq2, /req2 failed/);
    assert.deepEqual(
      await dualReq1,
      [{ id: "dual-key", name: "Dual Key" }],
      "Trace C: req1 awaiting req2 must fall back to committing its real list if req2 rejects",
    );
    assert.deepEqual(getAccountPasskeySnapshot(), [{ id: "dual-key", name: "Dual Key" }]);

    // 10. Trace D: chained req1 -> req2 -> req3 where req2 rejects -> req1 chains onto req3.
    clearAccountPasskeysSnapshot();
    const chainReq1 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 14);
    const chainReq2 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 15);

    pendingFetches[13].resolve(makeResponse([{ id: "chain-1", name: "Chain 1" }]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const chainReq3 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 16);

    pendingFetches[14].reject(new Error("req2 failed"));
    await assert.rejects(chainReq2, /req2 failed/);
    pendingFetches[15].resolve(makeResponse([{ id: "chain-3", name: "Chain 3" }]));
    assert.deepEqual(
      await chainReq1,
      [{ id: "chain-3", name: "Chain 3" }],
      "Trace D: req1 must chain onto req3 when intermediate req2 rejects",
    );
    assert.deepEqual(await chainReq3, [{ id: "chain-3", name: "Chain 3" }]);
    assert.deepEqual(getAccountPasskeySnapshot(), [{ id: "chain-3", name: "Chain 3" }]);

    // 11. Trace E: req1 awaits req2, logout clears mid-wait, req2 rejects -> req1 returns [] without poisoning snapshot.
    clearAccountPasskeysSnapshot();
    const logoutReq1 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 17);
    const logoutReq2 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 18);

    pendingFetches[16].resolve(makeResponse([{ id: "pre-logout-1", name: "Pre Logout 1" }]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    clearAccountPasskeysSnapshot();
    pendingFetches[17].reject(new Error("aborted after logout"));
    await assert.rejects(logoutReq2, /aborted after logout/);
    assert.deepEqual(
      await logoutReq1,
      [],
      "Trace E: req1 must return [] after logout clear even when superseded req2 rejects",
    );
    assert.equal(getAccountPasskeySnapshot(), null);

    // 12. Warm snapshot + req2 rejects -> req1 (started after warm commit) commits its fresher list.
    rememberAccountPasskeys([{ id: "warm-0", name: "Warm 0" }]);
    const warmFailReq1 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 19);
    const warmFailReq2 = prefetchAccountPasskeys(true);
    assert.equal(pendingFetches.length, 20);

    pendingFetches[18].resolve(makeResponse([{ id: "warm-fresh-1", name: "Warm Fresh 1" }]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    pendingFetches[19].reject(new Error("warm req2 failed"));
    await assert.rejects(warmFailReq2, /warm req2 failed/);
    assert.deepEqual(
      await warmFailReq1,
      [{ id: "warm-fresh-1", name: "Warm Fresh 1" }],
      "warm snapshot + req2 rejects must fall back to committing req1's fresher list",
    );
    assert.deepEqual(getAccountPasskeySnapshot(), [{ id: "warm-fresh-1", name: "Warm Fresh 1" }]);
  } finally {
    clearAccountPasskeysSnapshot();
    globalThis.fetch = originalFetch;
  }

  const sync = readFileSync("src/components/SessionActivitySync.tsx", "utf8");
  assert.match(sync, /clearAccountPasskeysSnapshot\(\)/);

  const terminal = readFileSync("src/pages/terminal/index.tsx", "utf8");
  assert.match(terminal, /usePasskeyAvailable\(\s*authorization === "required" \|\| reauthOpen/);
});

test("MUI v9 2FA fields avoid top-level inputMode/aria-label forwarding bugs and share recovery-code copy", () => {
  const exec = readFileSync("src/pages/admin/exec.tsx", "utf8");
  const schedules = readFileSync("src/pages/admin/remote-management/schedules.tsx", "utf8");
  const terminal = readFileSync("src/pages/terminal/index.tsx", "utf8");
  const mcp = readFileSync("src/pages/admin/remote-management/mcp.tsx", "utf8");

  assert.doesNotMatch(exec, /<MuiTextField[\s\S]{0,400}\binputMode=/);
  assert.doesNotMatch(exec, /<MuiTextField[\s\S]{0,400}\baria-label=/);
  assert.match(exec, /htmlInput:\s*\{[\s\S]{0,200}"aria-label":/);
  assert.doesNotMatch(schedules, /<MuiTextField[\s\S]{0,300}\binputMode=/);
  const remoteAuthFields = terminal.slice(
    terminal.indexOf("function RemoteAuthFields"),
    terminal.indexOf("export default function TerminalWorkspace"),
  );
  assert.doesNotMatch(remoteAuthFields, /\binputMode=/);
  assert.match(mcp, /login\.two_factor_or_recovery_placeholder/);

  for (const locale of ["zh_CN", "en", "zh_TW", "ja_JP"]) {
    const data = JSON.parse(readFileSync(`src/i18n/locales/${locale}.json`, "utf8")) as {
      common?: Record<string, string>;
      mcp?: Record<string, string>;
    };
    assert.ok(data.common?.back?.trim(), `${locale} missing common.back`);
    assert.ok(data.common?.show?.trim(), `${locale} missing common.show`);
    assert.match(data.mcp?.totp_placeholder ?? "", /XXXX-XXXX/, `${locale} mcp.totp_placeholder should mention recovery code`);
  }
});

test("passkey availability and 2FA input helpers are converged across admin pages", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls += 1;
    assert.equal(String(input), "/api/admin/account/passkeys");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.credentials, "same-origin");
    return new Response(JSON.stringify({ data: [{ id: "pk-1", name: "Key" }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const items = await prefetchAccountPasskeys(true);
    assert.equal(items.length, 1);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }

  for (const rel of [
    "src/pages/admin/settings/site.tsx",
    "src/pages/admin/index.tsx",
    "src/pages/admin/exec.tsx",
    "src/pages/admin/remote-management/schedules.tsx",
    "src/pages/admin/remote-management/mcp.tsx",
    "src/pages/terminal/index.tsx",
  ]) {
    const file = readFileSync(rel, "utf8");
    assert.match(file, /usePasskeyAvailable/, `${rel} should use usePasskeyAvailable`);
    assert.doesNotMatch(file, /fetch\("\/api\/admin\/account\/passkeys"/, `${rel} should not raw-fetch passkeys`);
  }

  const schedules = readFileSync("src/pages/admin/remote-management/schedules.tsx", "utf8");
  assert.doesNotMatch(schedules, /replace\(\/\[\^a-zA-Z0-9-\]\/g/);
  assert.match(schedules, /TWO_FACTOR_OR_RECOVERY_INPUT_PROPS/);
});
