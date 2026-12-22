import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminRequest } from "@/lib/auth";
import { processPaymentWebhook } from "@/lib/payment-service";
import { signWebhookPayload } from "@/lib/webhook";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdminRequest(req))) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized: admin access required." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const mode = body?.mode as
      | "success"
      | "failed"
      | "duplicate"
      | "invalid-signature"
      | undefined;
    const orderReference = typeof body?.orderReference === "string" ? body.orderReference : "";
    const providedEventId = typeof body?.eventId === "string" ? body.eventId : "";

    if (!mode || !orderReference) {
      return NextResponse.json(
        { ok: false, error: "mode and orderReference are required." },
        { status: 400 }
      );
    }

    const eventId =
      mode === "duplicate" && providedEventId
        ? providedEventId
        : `evt_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

    const payload = {
      eventId,
      orderReference,
      status: mode === "failed" ? "failed" : "succeeded",
      eventType: mode === "failed" ? "payment.failed" : "payment.succeeded",
      timestamp: new Date().toISOString(),
    };

    const rawBody = JSON.stringify(payload);
    const signature =
      mode === "invalid-signature"
        ? "0".repeat(64)
        : signWebhookPayload(rawBody);

    const webhookResult = await processPaymentWebhook(rawBody, signature);

    return NextResponse.json(
      {
        simulatedMode: mode,
        sentEventId: eventId,
        sentSignature: signature.slice(0, 16) + "...",
        webhookStatusCode: webhookResult.statusCode,
        webhookResponse: webhookResult,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/test-tools/simulate-webhook failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to simulate webhook." },
      { status: 500 }
    );
  }
}
