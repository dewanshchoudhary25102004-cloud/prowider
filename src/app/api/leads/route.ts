import { NextRequest, NextResponse } from "next/server";
import { createLeadSchema } from "@/lib/validation";
import { createAndAllocateLead, DuplicateLeadError } from "@/lib/lead-allocator";
import { dispatchNotificationsForLead } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createLeadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues.map((i) => i.message).join("; "),
        },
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

    const notifications =
      result.lead.allocationStatus === "ALLOCATED"
        ? await dispatchNotificationsForLead(result.lead.id)
        : [];

    return NextResponse.json(
      {
        ok: true,
        lead: result.lead,
        assignedProviders: result.assignedProviders,
        notifications,
        message:
          result.lead.allocationStatus === "ALLOCATED"
            ? `Enquiry submitted and allocated to ${result.assignedProviders.map((p) => p.providerName).join(", ")}.`
            : `Enquiry saved and marked as pending allocation (${result.lead.allocationReason}).`,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DuplicateLeadError) {
      return NextResponse.json(
        {
          ok: false,
          duplicate: true,
          error: err.message,
        },
        { status: 409 }
      );
    }
    console.error("POST /api/leads failed:", err);
    return NextResponse.json(
      {
        ok: false,
        error: "Failed to process customer enquiry.",
      },
      { status: 500 }
    );
  }
}
