import { NextRequest, NextResponse } from "next/server";
import { processPaymentWebhook } from "@/lib/payment-service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-webhook-signature");

    const result = await processPaymentWebhook(rawBody, signature);
    return NextResponse.json(result, { status: result.statusCode });
  } catch (err) {
    console.error("POST /api/webhook/payment-success failed:", err);
    return NextResponse.json(
      { ok: false, error: "Webhook processing error." },
      { status: 500 }
    );
  }
}
