import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminRequest } from "@/lib/auth";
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
    const body = await req.json();
    const providerId = Number(body?.providerId);
    if (!Number.isInteger(providerId) || providerId < 1 || providerId > 8) {
      return NextResponse.json({ ok: false, error: "Invalid providerId." }, { status: 400 });
    }

    const data: {
      isActive?: boolean;
      leadsUsedInCycle?: number;
      subscriptionStatus?: "ACTIVE" | "EXPIRED" | "PENDING";
    } = {};

    if (typeof body.isActive === "boolean") {
      data.isActive = body.isActive;
    }
    if (typeof body.exhaustQuota === "boolean" && body.exhaustQuota) {
      data.leadsUsedInCycle = 10;
    } else if (typeof body.leadsUsedInCycle === "number") {
      data.leadsUsedInCycle = Math.min(10, Math.max(0, Math.floor(body.leadsUsedInCycle)));
    }
    if (body.subscriptionStatus === "ACTIVE" || body.subscriptionStatus === "EXPIRED") {
      data.subscriptionStatus = body.subscriptionStatus;
    }

    const updated = await prisma.provider.update({
      where: { id: providerId },
      data,
    });

    return NextResponse.json({
      ok: true,
      provider: updated,
      message: `${updated.name} updated (active=${updated.isActive}, quota=${updated.leadsUsedInCycle}/${updated.monthlyQuota}).`,
    });
  } catch (err) {
    console.error("POST /api/test-tools/provider-status failed:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to update provider status." },
      { status: 500 }
    );
  }
}
