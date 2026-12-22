import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminRequest } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureSeeded } from "@/lib/seed-data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await isAuthorizedAdminRequest(req))) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized: admin access required." },
      { status: 401 }
    );
  }

  await ensureSeeded(prisma);

  const [providers, services, pendingLeads, failedNotifications, payments, paymentEvents] =
    await Promise.all([
      prisma.provider.findMany({
        orderBy: { id: "asc" },
        include: {
          services: { include: { service: true }, orderBy: { serviceId: "asc" } },
        },
      }),
      prisma.service.findMany({ orderBy: { id: "asc" } }),
      prisma.lead.findMany({
        where: { allocationStatus: "PENDING_ALLOCATION" },
        orderBy: { createdAt: "desc" },
        include: { service: true },
        take: 50,
      }),
      prisma.notificationLog.findMany({
        where: { status: "FAILED" },
        orderBy: { createdAt: "desc" },
        include: {
          lead: { include: { service: true } },
          provider: true,
        },
        take: 50,
      }),
      prisma.subscriptionPayment.findMany({
        orderBy: { createdAt: "desc" },
        include: { provider: true },
        take: 30,
      }),
      prisma.paymentEvent.findMany({
        orderBy: { createdAt: "desc" },
        include: { provider: true },
        take: 40,
      }),
    ]);

  return NextResponse.json({
    ok: true,
    providers: providers.map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      monthlyQuota: p.monthlyQuota,
      leadsUsedInCycle: p.leadsUsedInCycle,
      totalLeadsReceived: p.totalLeadsReceived,
      remainingQuota: Math.max(0, p.monthlyQuota - p.leadsUsedInCycle),
      isActive: p.isActive,
      subscriptionStatus: p.subscriptionStatus,
      services: p.services.map((s) => s.service.name),
    })),
    services,
    pendingLeads,
    failedNotifications,
    payments,
    paymentEvents,
  });
}
