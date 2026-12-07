import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@wishlist/backend/supabase/admin";
import { sendReportAlert } from "@/lib/notify-email";

const MODERATION_WEBHOOK_SECRET = process.env.MODERATION_WEBHOOK_SECRET;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Posted by the invoke_moderation_webhook trigger for every new item or user report,
// so the team hears about it and can act within App Review 1.2's 24 hours.
export async function POST(request: NextRequest) {
  const secret = request.headers.get("x-moderation-webhook-secret");
  if (!MODERATION_WEBHOOK_SECRET || secret !== MODERATION_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const report = parseReport(body);
  if (!report) {
    return NextResponse.json({ error: "Unsupported payload" }, { status: 400 });
  }

  const db = createAdminClient(SUPABASE_SERVICE_ROLE_KEY);

  if (report.kind === "item") {
    const { data: item } = await db
      .from("item")
      .select("name, url, wishlist_id")
      .eq("id", report.targetId)
      .maybeSingle();
    await sendReportAlert({
      kind: "item",
      targetId: report.targetId,
      reporterId: report.reporterId,
      label: item?.name ?? "(deleted item)",
      details: [`Wishlist ${item?.wishlist_id ?? "unknown"}`, item?.url ?? "no link"],
    });
  } else {
    const { data: profile } = await db
      .from("profiles")
      .select("nickname, display_name")
      .eq("id", report.targetId)
      .maybeSingle();
    await sendReportAlert({
      kind: "user",
      targetId: report.targetId,
      reporterId: report.reporterId,
      label: profile?.nickname ?? profile?.display_name ?? "(deleted user)",
      details: ["Review their nickname, profile image and wishlists."],
    });
  }

  return NextResponse.json({ success: true });
}

type Report = { kind: "item" | "user"; targetId: string; reporterId: string };

function parseReport(body: unknown): Report | null {
  if (!body || typeof body !== "object" || !("table" in body) || !("record" in body)) return null;
  const record = body.record;
  if (!record || typeof record !== "object" || !("reporter_id" in record)) return null;
  const reporterId = record.reporter_id;
  if (typeof reporterId !== "string") return null;

  if (body.table === "item_reports" && "item_id" in record && typeof record.item_id === "string") {
    return { kind: "item", targetId: record.item_id, reporterId };
  }
  if (
    body.table === "user_reports" &&
    "reported_id" in record &&
    typeof record.reported_id === "string"
  ) {
    return { kind: "user", targetId: record.reported_id, reporterId };
  }
  return null;
}
