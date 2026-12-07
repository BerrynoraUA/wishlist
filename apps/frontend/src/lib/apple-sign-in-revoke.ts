import "server-only";

// App Review 5.1.1(v): deleting an account that used Sign in with Apple must revoke
// the user's Apple tokens. Supabase does not keep Apple's refresh token, so the app
// sends a fresh authorization code, which is exchanged here and revoked at once.
// https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens

const APPLE_ID_URL = "https://appleid.apple.com";
// The native app signs in with its bundle ID, so its tokens belong to that client.
const DEFAULT_CLIENT_ID = "com.berrynora.wishlane";

export class AppleRevokeConfigError extends Error {}

export class AppleRevokeRequestError extends Error {
  readonly step: "token" | "revoke";
  readonly status: number;
  readonly body: string;

  constructor(step: "token" | "revoke", status: number, body: string) {
    super(`Apple ${step} request failed with ${status}`);
    this.step = step;
    this.status = status;
    this.body = body;
  }
}

type AppleSignInKey = {
  teamId: string;
  keyId: string;
  privateKey: string;
  clientId: string;
};

function readAppleSignInKey(env: NodeJS.ProcessEnv = process.env): AppleSignInKey {
  const teamId = env.APPLE_TEAM_ID?.trim();
  const keyId = env.APPLE_SIGN_IN_KEY_ID?.trim();
  const privateKey = env.APPLE_SIGN_IN_PRIVATE_KEY?.trim();

  if (!teamId || !keyId || !privateKey) {
    throw new AppleRevokeConfigError(
      "Set APPLE_TEAM_ID, APPLE_SIGN_IN_KEY_ID and APPLE_SIGN_IN_PRIVATE_KEY to revoke Apple tokens.",
    );
  }

  return {
    teamId,
    keyId,
    // Env stores often keep the .p8 on one line with literal \n separators.
    privateKey: privateKey.replace(/\\n/g, "\n"),
    clientId: env.APPLE_SIGN_IN_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID,
  };
}

function base64Url(input: string | ArrayBuffer): string {
  const buffer = typeof input === "string" ? Buffer.from(input) : Buffer.from(input);
  return buffer.toString("base64url");
}

function pkcs8FromPem(pem: string): ArrayBuffer {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, "");
  const der = Buffer.from(body, "base64");
  return der.buffer.slice(der.byteOffset, der.byteOffset + der.byteLength);
}

/** The ES256 JWT Apple accepts as `client_secret`, valid for five minutes. */
export async function createAppleClientSecret(
  key: AppleSignInKey,
  now = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = base64Url(JSON.stringify({ alg: "ES256", kid: key.keyId }));
  const claims = base64Url(
    JSON.stringify({
      iss: key.teamId,
      iat: now,
      exp: now + 300,
      aud: APPLE_ID_URL,
      sub: key.clientId,
    }),
  );
  const signingInput = `${header}.${claims}`;

  const signingKey = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8FromPem(key.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  // WebCrypto returns the raw r||s signature, which is the form JWS expects.
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    new TextEncoder().encode(signingInput),
  );

  return `${signingInput}.${base64Url(signature)}`;
}

async function postForm(path: string, form: Record<string, string>) {
  return fetch(`${APPLE_ID_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
  });
}

/** Exchanges a Sign in with Apple authorization code and revokes the tokens it grants. */
export async function revokeAppleAuthorizationCode(
  authorizationCode: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const key = readAppleSignInKey(env);
  const clientSecret = await createAppleClientSecret(key);

  const tokenResponse = await postForm("/auth/token", {
    client_id: key.clientId,
    client_secret: clientSecret,
    code: authorizationCode,
    grant_type: "authorization_code",
  });
  if (!tokenResponse.ok) {
    throw new AppleRevokeRequestError("token", tokenResponse.status, await tokenResponse.text());
  }

  const tokens: unknown = await tokenResponse.json();
  const refreshToken =
    tokens && typeof tokens === "object" && "refresh_token" in tokens ? tokens.refresh_token : null;
  if (typeof refreshToken !== "string" || !refreshToken) {
    throw new AppleRevokeRequestError("token", tokenResponse.status, "No refresh_token returned");
  }

  const revokeResponse = await postForm("/auth/revoke", {
    client_id: key.clientId,
    client_secret: clientSecret,
    token: refreshToken,
    token_type_hint: "refresh_token",
  });
  if (!revokeResponse.ok) {
    throw new AppleRevokeRequestError("revoke", revokeResponse.status, await revokeResponse.text());
  }
}
