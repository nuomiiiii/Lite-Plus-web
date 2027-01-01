import { buildSensitive2FARequestInit } from "../utils/twoFactorInput.ts";

export class ClientTokenRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ClientTokenRequestError";
    this.status = status;
  }
}

export function isClientTokenTwoFactorRequired(error: unknown): boolean {
  return (
    error instanceof ClientTokenRequestError &&
    error.status === 401 &&
    /2fa code is required/i.test(error.message)
  );
}

export function isClientTokenTwoFactorInvalid(error: unknown): boolean {
  return (
    error instanceof ClientTokenRequestError &&
    error.status === 401 &&
    /invalid 2fa code/i.test(error.message)
  );
}

export function omitClientTokenFromNode<T extends object>(node: T): T {
  const copy = { ...node } as T & { token?: unknown };
  delete copy.token;
  return copy;
}

export type ClientTokenAuth = {
  signal?: AbortSignal;
  twoFactorCode?: string;
  ceremony_id?: string;
  credential?: unknown;
};

async function readSafeErrorMessage(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const payload = JSON.parse(text) as { message?: unknown };
    if (typeof payload.message === "string" && payload.message.trim()) {
      return payload.message;
    }
  } catch {
    // Ignore parse failures so response bodies are not forwarded into UI or logs.
  }
  return `HTTP ${response.status}`;
}

export async function fetchClientToken(
  uuid: string,
  options: ClientTokenAuth = {},
): Promise<string> {
  const req = buildSensitive2FARequestInit(options, { includeCodeInBody: false });
  const response = await fetch(
    `/api/admin/client/${encodeURIComponent(uuid)}/token`,
    {
      method: req.usingPasskey ? "POST" : "GET",
      cache: "no-store",
      signal: options.signal,
      headers: req.headers,
      body: req.usingPasskey ? req.body : undefined,
    },
  );
  if (!response.ok) {
    throw new ClientTokenRequestError(
      response.status,
      await readSafeErrorMessage(response),
    );
  }
  const payload = (await response.json()) as { token?: unknown };
  const token = typeof payload.token === "string" ? payload.token.trim() : "";
  if (!token) {
    throw new Error("Token is unavailable");
  }
  return token;
}

export async function rotateClientToken(
  uuid: string,
  options: ClientTokenAuth = {},
): Promise<void> {
  const req = buildSensitive2FARequestInit(options, {
    extraBody: { uuid },
    includeCodeInBody: false,
  });
  const response = await fetch("/api/admin/client/token/rotate", {
    method: "POST",
    cache: "no-store",
    signal: options.signal,
    headers: req.headers,
    body: req.body,
  });
  if (!response.ok) {
    throw new ClientTokenRequestError(
      response.status,
      await readSafeErrorMessage(response),
    );
  }
}
