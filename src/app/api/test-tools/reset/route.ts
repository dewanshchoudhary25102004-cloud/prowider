import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminRequest } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { runIdempotentSeed } from "@/lib/seed-data";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAdminRequest(req))) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized: admin access required." },
      { status: 401 }
    );
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.paymentEvent.deleteMany({});
      await tx.subscriptionPayment.deleteMany({});
      await tx.notificationLog.deleteMany({});
      await tx.leadAssignment.deleteMany({});
      await tx.lead.deleteMany({});
      await tx.provider.updateMany({
        data: {
          monthlyQuota: 10,
          leadsUsedInCycle: 0,
          totalLeadsReceived: 0,
          isActive: true,
          subscriptionStatus: "ACTIVE",
        },
      });
      await tx.service.updateMany({
        data: {
          rotationCursor: -1,
        },
      });
    });

    await runIdempotentSeed(prisma);

    return NextResponse.json({
      ok: true,
      message: "All leads, assignments, notifications, and payment records reset; 8 providers restored to 10/10 quota.",
    });
  } catch (err) {
    console.error("POST /api/test-tools/reset failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to reset demo data." },
      { status: 500 }
    );
  }
}
