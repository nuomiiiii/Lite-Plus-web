export const TWO_FACTOR_CODE_MAX_LENGTH = 12;

export function sanitizeTwoFactorInput(value: string): string {
  return value.replace(/[^a-zA-Z0-9-]/g, "").slice(0, TWO_FACTOR_CODE_MAX_LENGTH);
}

export const TWO_FACTOR_OR_RECOVERY_INPUT_PROPS = {
  type: "text" as const,
  inputMode: "text" as const,
  autoComplete: "one-time-code" as const,
  maxLength: TWO_FACTOR_CODE_MAX_LENGTH,
};

export type Sensitive2FAAuth = {
  twoFactorCode?: string;
  code?: string;
  ceremony_id?: string;
  credential?: unknown;
};

export type Sensitive2FARequestOptions = {
  extraBody?: Record<string, unknown>;
  includeCodeInBody?: boolean;
};

export function buildSensitive2FARequestInit(
  auth?: Sensitive2FAAuth,
  options: Sensitive2FARequestOptions = {},
): {
  usingPasskey: boolean;
  headers: Record<string, string>;
  bodyObject?: Record<string, unknown>;
  body?: string;
} {
  const { extraBody, includeCodeInBody = true } = options;
  const usingPasskey = Boolean(auth?.ceremony_id && auth?.credential != null);
  const headers: Record<string, string> = {};
  const payload: Record<string, unknown> = extraBody ? { ...extraBody } : {};
  let hasBody = Boolean(extraBody);

  if (usingPasskey) {
    payload.ceremony_id = auth!.ceremony_id;
    payload.credential = auth!.credential;
    hasBody = true;
  } else {
    const cleanCode = sanitizeTwoFactorInput(auth?.twoFactorCode ?? auth?.code ?? "");
    if (cleanCode) {
      headers["X-2FA-Code"] = cleanCode;
      if (includeCodeInBody) {
        payload["2fa_code"] = cleanCode;
        hasBody = true;
      }
    }
  }

  if (hasBody) {
    headers["Content-Type"] = "application/json";
    return {
      usingPasskey,
      headers,
      bodyObject: payload,
      body: JSON.stringify(payload),
    };
  }

  return { usingPasskey, headers };
}
