import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const storageSource = readFileSync(
  new URL("../src/pages/admin/update_storage_v4.tsx", import.meta.url),
  "utf8",
);
const shellSource = readFileSync(
  new URL("../src/components/install/MigrationGuideShell.tsx", import.meta.url),
  "utf8",
);
const routesSource = readFileSync(
  new URL("../src/routes.ts", import.meta.url),
  "utf8",
);
const mainSource = readFileSync(
  new URL("../src/main.tsx", import.meta.url),
  "utf8",
);

test("storage-v4 migration page uses the shared MUI guide shell with progress", () => {
  assert.match(storageSource, /<MigrationGuideShell/);
  assert.match(storageSource, /progress=\{progress\}/);
  assert.doesNotMatch(storageSource, /GuideHeader/);
  assert.doesNotMatch(storageSource, /@radix-ui\/themes/);
  assert.doesNotMatch(storageSource, /from "@\/components\/admin\/ui"/);
  assert.match(shellSource, /data-testid="migration-guide"/);
  assert.match(shellSource, /LinearProgress/);
  assert.match(shellSource, /LanguageMenu/);
  assert.match(shellSource, /ThemeMenu/);
  assert.match(shellSource, /LITE_NAME/);
  assert.match(shellSource, /LITE_BLUE/);
  assert.match(shellSource, /textTransform: "none"/);
  assert.match(
    shellSource,
    /\{subtitle \? \([\s\S]*\{showProgress \? \([\s\S]*LinearProgress/,
  );
});

test("storage-v4 migration page does not overlay a login dialog", () => {
  assert.doesNotMatch(storageSource, /RestrictedLoginDialog/);
  assert.doesNotMatch(storageSource, /logged_in/);
  assert.match(storageSource, /const \[authOpen, setAuthOpen\] = useState\(false\)/);
  assert.match(storageSource, /status\?\.state === "failed" && authOpen/);
});

test("storage-v4 request sends same-origin credentials and safely handles non-JSON responses", () => {
  const requestFn = storageSource.slice(
    storageSource.indexOf("class StorageUpdateRequestError"),
    storageSource.indexOf("function formatOAuthProvider"),
  );
  assert.match(requestFn, /status: number/);
  assert.match(requestFn, /credentials: "same-origin"/);
  assert.match(requestFn, /response\.json\(\)\.catch\(\(\) => null\)/);
  assert.match(requestFn, /new StorageUpdateRequestError\(/);
});

test("storage-v4 opens on-demand inline admin sign-in when retry receives 401 and auto-retries after login", () => {
  assert.match(storageSource, /error instanceof StorageUpdateRequestError && error\.status === 401/);
  assert.match(storageSource, /request<AuthConfig>\("\/auth"\)/);
  assert.match(storageSource, /sameOriginApiPath\("\/api\/login"\)/);
  assert.match(storageSource, /sameOriginApiPath\("\/api\/passkeys\/login\/options"\)/);
  assert.match(storageSource, /sameOriginApiPath\("\/api\/passkeys\/login\/verify"\)/);
  assert.match(storageSource, /sameOriginApiPath\("\/api\/oauth"\)/);
  assert.match(storageSource, /sameOriginApiPath\("\/api\/oauth\/2fa\/status"\)/);
  assert.match(storageSource, /sameOriginApiPath\("\/api\/oauth\/2fa\/verify"\)/);
  assert.match(storageSource, /completeSignInAndRetry[\s\S]{0,120}closeAuthForm\(\);[\s\S]{0,60}await retry\(true\);/);
  assert.match(storageSource, /error instanceof StorageUpdateRequestError && error\.status === 409[\s\S]{0,120}closeAuthForm\(\);[\s\S]{0,60}await refreshStatus\(\);/);
  assert.match(storageSource, /const retryingRef = useRef\(false\)/);
  assert.match(storageSource, /const authSubmittingRef = useRef\(false\)/);
  assert.match(storageSource, /closeAuthForm[\s\S]{0,160}abortPasskeyCeremony\(\);[\s\S]{0,80}authSubmittingRef\.current = false;/);
  assert.match(storageSource, /openAuthForm[\s\S]{0,180}abortPasskeyCeremony\(\);[\s\S]{0,80}authSubmittingRef\.current = false;/);
  assert.match(storageSource, /if \(retryingRef\.current \|\| authSubmittingRef\.current\) return;/);
  assert.match(storageSource, /if \(authSubmitting \|\| authSubmittingRef\.current \|\| retrying \|\| retryingRef\.current\) return;/);
  assert.match(storageSource, /if \(preview \|\| status\?\.state !== "failed"\) \{[\s\S]{0,120}checkedOAuth2FARef\.current = false;[\s\S]{0,240}\/api\/oauth\/2fa\/status[\s\S]{0,560}if \(!settled\) \{[\s\S]{0,80}checkedOAuth2FARef\.current = false;/);
  assert.match(storageSource, /passwordLoginRequiresTwoFactor/);
  assert.match(storageSource, /TWO_FACTOR_OR_RECOVERY_INPUT_PROPS/);
  assert.doesNotMatch(storageSource, /<TextField[\s\S]{0,300}\binputMode=/);
});

test("storage-v4 migration page supports URL preview without calling the real APIs", () => {
  assert.match(storageSource, /isGuidePreview/);
  assert.match(storageSource, /if \(preview\) return/);
});

test("legacy 1.2.7 upgrade wizard and dangling recovery routes are removed while storage-v4 and install stay routed", () => {
  assert.equal(existsSync(new URL("../src/pages/admin/update_1_2_7.tsx", import.meta.url)), false);
  assert.doesNotMatch(routesSource, /\/admin\/update\/1\.2\.7/);
  assert.doesNotMatch(routesSource, /update_1_2_7/);
  assert.doesNotMatch(mainSource, /\/admin\/update\/1\.2\.7/);
  assert.doesNotMatch(mainSource, /\/database-recovery/);
  assert.match(routesSource, /\/admin\/update\/storage-v4/);
  assert.match(routesSource, /\/install/);
  assert.match(mainSource, /\/admin\/update\/storage-v4/);
  assert.match(mainSource, /\/install/);
});
