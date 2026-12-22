import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ensureSeeded } from "./seed-data";

export interface DashboardQueryOptions {
  search?: string;
  serviceId?: number | null;
  providerId?: number | null;
  page?: number;
  pageSize?: number;
}

export async function getDashboardData(options: DashboardQueryOptions = {}) {
  await ensureSeeded(prisma);

  const search = (options.search || "").trim();
  const serviceId = options.serviceId ?? null;
  const providerId = options.providerId ?? null;
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(25, Math.max(1, options.pageSize ?? 5));

  const [services, providers, totalLeads, allocatedLeads, pendingLeads, failedNotifications] =
    await Promise.all([
      prisma.service.findMany({ orderBy: { id: "asc" } }),
      prisma.provider.findMany({
        where: providerId ? { id: providerId } : undefined,
        orderBy: { id: "asc" },
        include: {
          services: {
            include: { service: true },
            orderBy: { serviceId: "asc" },
          },
          payments: {
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      }),
      prisma.lead.count(),
      prisma.lead.count({ where: { allocationStatus: "ALLOCATED" } }),
      prisma.lead.count({ where: { allocationStatus: "PENDING_ALLOCATION" } }),
      prisma.notificationLog.count({ where: { status: "FAILED" } }),
    ]);

  const leadFilter: Prisma.LeadWhereInput = {};
  if (serviceId) {
    leadFilter.serviceId = serviceId;
  }
  if (search) {
    leadFilter.OR = [
      { customerName: { contains: search, mode: "insensitive" } },
      { mobileNumber: { contains: search, mode: "insensitive" } },
      { city: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  const providersWithLeads = await Promise.all(
    providers.map(async (provider) => {
      const assignmentWhere: Prisma.LeadAssignmentWhereInput = {
        providerId: provider.id,
        lead: leadFilter,
      };

      const [filteredLeadCount, assignments] = await Promise.all([
        prisma.leadAssignment.count({ where: assignmentWhere }),
        prisma.leadAssignment.findMany({
          where: assignmentWhere,
          orderBy: { assignedAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            lead: {
              include: { service: true },
            },
            notification: true,
          },
        }),
      ]);

      return {
        id: provider.id,
        name: provider.name,
        email: provider.email,
        monthlyQuota: provider.monthlyQuota,
        leadsUsedInCycle: provider.leadsUsedInCycle,
        totalLeadsReceived: provider.totalLeadsReceived,
        remainingQuota: Math.max(0, provider.monthlyQuota - provider.leadsUsedInCycle),
        isActive: provider.isActive,
        subscriptionStatus: provider.subscriptionStatus,
        latestPayment: provider.payments[0] ?? null,
        servicesOffered: provider.services.map((ps) => ({
          id: ps.service.id,
          name: ps.service.name,
          code: ps.service.code,
        })),
        pagination: {
          page,
          pageSize,
          totalMatchingLeads: filteredLeadCount,
          totalPages: Math.max(1, Math.ceil(filteredLeadCount / pageSize)),
        },
        leads: assignments.map((a) => ({
          assignmentId: a.id,
          assignmentRole: a.assignmentRole,
          assignedAt: a.assignedAt.toISOString(),
          leadId: a.lead.id,
          customerName: a.lead.customerName,
          mobileNumber: a.lead.mobileNumber,
          city: a.lead.city,
          serviceId: a.lead.serviceId,
          serviceName: a.lead.service?.name ?? "Unassigned",
          description: a.lead.description,
          notificationStatus: a.notification?.status ?? "PENDING",
        })),
      };
    })
  );

  return {
    timestamp: new Date().toISOString(),
    summary: {
      totalLeads,
      allocatedLeads,
      pendingLeads,
      failedNotifications,
    },
    services: services.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      mandatoryProviderIds: s.mandatoryProviderIds,
      poolProviderIds: s.poolProviderIds,
      rotationCursor: s.rotationCursor,
    })),
    providers: providersWithLeads,
  };
}

export async function getDatabaseWatermark(): Promise<string> {
  const [leadAgg, provAgg, notifAgg, payAgg] = await Promise.all([
    prisma.lead.aggregate({ _count: true, _max: { updatedAt: true } }),
    prisma.provider.aggregate({ _max: { updatedAt: true }, _sum: { leadsUsedInCycle: true } }),
    prisma.notificationLog.aggregate({ _count: true, _max: { updatedAt: true } }),
    prisma.paymentEvent.aggregate({ _count: true, _max: { createdAt: true } }),
  ]);

  return [
    leadAgg._count,
    leadAgg._max.updatedAt?.getTime() ?? 0,
    provAgg._sum.leadsUsedInCycle ?? 0,
    provAgg._max.updatedAt?.getTime() ?? 0,
    notifAgg._count,
    notifAgg._max.updatedAt?.getTime() ?? 0,
    payAgg._count,
    payAgg._max.createdAt?.getTime() ?? 0,
  ].join(":");
}
