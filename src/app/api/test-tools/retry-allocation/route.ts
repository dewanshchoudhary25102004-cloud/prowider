import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminRequest } from "@/lib/auth";
import { retryPendingLeadAllocation } from "@/lib/lead-allocator";
import { dispatchNotificationsForLead } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdminRequest(req))) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized: admin access required." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const leadId = typeof body?.leadId === "string" ? body.leadId : undefined;

    const targets = leadId
      ? [{ id: leadId }]
      : await prisma.lead.findMany({
          where: { allocationStatus: "PENDING_ALLOCATION", serviceId: { not: null } },
          select: { id: true },
          orderBy: { createdAt: "asc" },
        });

    const results = [];
    for (const t of targets) {
      const allocation = await retryPendingLeadAllocation(t.id);
      if (allocation.allocationStatus === "ALLOCATED" && !allocation.alreadyAllocated) {
        await dispatchNotificationsForLead(t.id);
      }
      results.push({ leadId: t.id, ...allocation });
    }

    return NextResponse.json({
      ok: true,
      processed: results.length,
      results,
      message: `Processed ${results.length} pending lead(s).`,
    });
  } catch (err) {
    console.error("POST /api/test-tools/retry-allocation failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to retry pending allocations." },
      { status: 500 }
    );
  }
}
