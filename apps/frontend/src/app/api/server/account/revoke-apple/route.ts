import { NextRequest, NextResponse } from "next/server";
import { createClientWithKey } from "@wishlist/backend/supabase";
import {
  AppleRevokeConfigError,
  AppleRevokeRequestError,
  revokeAppleAuthorizationCode,
} from "@/lib/apple-sign-in-revoke";

const SUPABASE_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) as string;

// The native app calls this just before delete_user_account, with an authorization
// code from a fresh Sign in with Apple prompt.
export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const {
    data: { user },
    error: authError,
  } = await createClientWithKey(SUPABASE_ANON_KEY).auth.getUser(authHeader.slice(7));
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const authorizationCode =
    body && typeof body === "object" && "authorizationCode" in body ? body.authorizationCode : null;
  if (typeof authorizationCode !== "string" || !authorizationCode) {
    return NextResponse.json({ error: "authorizationCode is required" }, { status: 400 });
  }

  try {
    await revokeAppleAuthorizationCode(authorizationCode);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    if (err instanceof AppleRevokeConfigError) {
      console.error("[Apple Revoke]", err.message);
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof AppleRevokeRequestError) {
      console.error(`[Apple Revoke] User ${user.id}:`, err.message, err.body);
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    console.error("[Apple Revoke] Unexpected error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
