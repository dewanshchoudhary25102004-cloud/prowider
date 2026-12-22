import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminRequest } from "@/lib/auth";
import { createAndAllocateLead, DuplicateLeadError } from "@/lib/lead-allocator";
import { dispatchNotificationsForLead } from "@/lib/notifications";
import { createLeadSchema } from "@/lib/validation";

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
    const simulateNotificationFailure = Boolean(body?.simulateNotificationFailure);
    const parsed = createLeadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const result = await createAndAllocateLead({
      customerName: parsed.data.customerName,
      mobileNumber: parsed.data.mobileNumber,
      city: parsed.data.city,
      serviceId: parsed.data.serviceType ?? null,
      description: parsed.data.description,
    });

    const failIds =
      simulateNotificationFailure && result.assignedProviders.length > 0
        ? [result.assignedProviders[0].providerId]
        : [];

    const notifications =
      result.lead.allocationStatus === "ALLOCATED"
        ? await dispatchNotificationsForLead(result.lead.id, {
            simulateFailureForProviderIds: failIds,
          })
        : [];

    return NextResponse.json(
      {
        ok: true,
        lead: result.lead,
        assignedProviders: result.assignedProviders,
        notifications,
        message: simulateNotificationFailure
          ? "Lead saved & allocated, and first provider notification intentionally failed for recovery testing."
          : "Test lead generated and allocated.",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DuplicateLeadError) {
      return NextResponse.json(
        { ok: false, duplicate: true, error: err.message },
        { status: 409 }
      );
    }
    console.error("POST /api/test-tools/simulate-lead failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to simulate lead." },
      { status: 500 }
    );
  }
}
