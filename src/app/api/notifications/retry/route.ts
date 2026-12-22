import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminRequest } from "@/lib/auth";
import { retryFailedNotifications } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdminRequest(req))) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized: admin access required." },
      { status: 401 }
    );
  }

  try {
    let notificationId: string | undefined;
    try {
      const body = await req.json();
      if (body && typeof body.notificationId === "string") {
        notificationId = body.notificationId;
      }
    } catch {
      // empty body retries all failed notifications
    }

    const result = await retryFailedNotifications(notificationId);
    return NextResponse.json({
      ok: true,
      ...result,
      message:
        result.retriedCount > 0
          ? `Successfully retried ${result.retriedCount} failed notification(s) without creating duplicate assignments.`
          : "No failed notifications found to retry.",
    });
  } catch (err) {
    console.error("POST /api/notifications/retry failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to retry notifications." },
      { status: 500 }
    );
  }
}
