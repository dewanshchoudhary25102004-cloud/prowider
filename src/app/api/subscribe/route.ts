import { NextRequest, NextResponse } from "next/server";
import { subscribeSchema } from "@/lib/validation";
import { createPendingSubscription } from "@/lib/payment-service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues.map((i) => i.message).join("; "),
        },
        { status: 400 }
      );
    }

    const result = await createPendingSubscription(parsed.data.providerId, parsed.data.amount);
    return NextResponse.json(result, { status: result.statusCode });
  } catch (err) {
    console.error("POST /api/subscribe failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to initiate subscription payment." },
      { status: 500 }
    );
  }
}
