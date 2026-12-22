import { AssignmentRole, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ensureSeeded } from "./seed-data";

export interface ProviderSnapshot {
  id: number;
  name: string;
  email: string;
  monthlyQuota: number;
  leadsUsedInCycle: number;
  isActive: boolean;
}

export interface ServiceRuleSnapshot {
  id: number;
  name: string;
  requiredProviders: number;
  mandatoryProviderIds: number[];
  poolProviderIds: number[];
  rotationCursor: number;
}

export type SelectionResult =
  | {
      allocated: true;
      selected: Array<{ provider: ProviderSnapshot; role: AssignmentRole }>;
      nextRotationCursor: number;
    }
  | {
      allocated: false;
      reason: string;
    };

/**
 * Pure allocation selector implementing mandatory + persistent round-robin rules.
 * Guarantees:
 * - Mandatory providers must all be active and below monthlyQuota.
 * - Remaining slots are filled via persistent round-robin from poolProviderIds.
 * - Exactly requiredProviders (3) unique providers are returned, or allocated=false.
 */
export function selectProvidersForService(
  service: ServiceRuleSnapshot,
  providersById: Map<number, ProviderSnapshot>
): SelectionResult {
  const selected: Array<{ provider: ProviderSnapshot; role: AssignmentRole }> = [];
  const selectedIds = new Set<number>();

  for (const mandatoryId of service.mandatoryProviderIds) {
    const prov = providersById.get(mandatoryId);
    if (!prov) {
      return {
        allocated: false,
        reason: `Mandatory provider #${mandatoryId} was not found for ${service.name}.`,
      };
    }
    if (!prov.isActive) {
      return {
        allocated: false,
        reason: `Mandatory ${prov.name} is inactive; lead cannot be allocated without violating ${service.name} rules.`,
      };
    }
    if (prov.leadsUsedInCycle >= prov.monthlyQuota) {
      return {
        allocated: false,
        reason: `Mandatory ${prov.name} has exhausted monthly quota (${prov.leadsUsedInCycle}/${prov.monthlyQuota}).`,
      };
    }
    if (!selectedIds.has(prov.id)) {
      selectedIds.add(prov.id);
      selected.push({ provider: prov, role: "MANDATORY" });
    }
  }

  const neededFromPool = service.requiredProviders - selected.length;
  const pool = service.poolProviderIds;
  let nextCursor = service.rotationCursor;

  if (neededFromPool > 0) {
    if (pool.length === 0) {
      return {
        allocated: false,
        reason: `No rotation pool configured for ${service.name}.`,
      };
    }

    const startIdx = ((service.rotationCursor + 1) % pool.length + pool.length) % pool.length;
    const poolPicked: Array<{ provider: ProviderSnapshot; poolIdx: number }> = [];

    for (let offset = 0; offset < pool.length && poolPicked.length < neededFromPool; offset++) {
      const idx = (startIdx + offset) % pool.length;
      const candidateId = pool[idx];
      if (selectedIds.has(candidateId)) {
        continue;
      }
      const candidate = providersById.get(candidateId);
      if (!candidate || !candidate.isActive || candidate.leadsUsedInCycle >= candidate.monthlyQuota) {
        continue;
      }
      selectedIds.add(candidateId);
      poolPicked.push({ provider: candidate, poolIdx: idx });
    }

    if (poolPicked.length < neededFromPool) {
      return {
        allocated: false,
        reason: `Insufficient eligible rotation providers for ${service.name}: needed ${neededFromPool}, found ${poolPicked.length}.`,
      };
    }

    for (const item of poolPicked) {
      selected.push({ provider: item.provider, role: "ROTATION" });
    }
    nextCursor = poolPicked[poolPicked.length - 1].poolIdx;
  }

  if (selected.length !== service.requiredProviders) {
    return {
      allocated: false,
      reason: `Expected ${service.requiredProviders} providers for ${service.name}, resolved ${selected.length}.`,
    };
  }

  return {
    allocated: true,
    selected,
    nextRotationCursor: nextCursor,
  };
}

export class DuplicateLeadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DuplicateLeadError";
  }
}

export interface CreateLeadInput {
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceId: number | null;
  description: string;
}

export interface CreateLeadResult {
  lead: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceId: number | null;
    description: string;
    allocationStatus: "ALLOCATED" | "PENDING_ALLOCATION";
    allocationReason: string | null;
    createdAt: Date;
  };
  assignedProviders: Array<{
    providerId: number;
    providerName: string;
    role: AssignmentRole;
    notificationId: string;
    recipientEmail: string;
  }>;
}

interface LockedServiceRow {
  id: number;
  name: string;
  requiredProviders: number;
  mandatoryProviderIds: number[];
  poolProviderIds: number[];
  rotationCursor: number;
}

interface LockedProviderRow {
  id: number;
  name: string;
  email: string;
  monthlyQuota: number;
  leadsUsedInCycle: number;
  isActive: boolean;
}

async function allocateInsideTransaction(
  tx: Prisma.TransactionClient,
  leadId: string,
  serviceId: number
): Promise<{
  allocationStatus: "ALLOCATED" | "PENDING_ALLOCATION";
  allocationReason: string | null;
  assignedProviders: CreateLeadResult["assignedProviders"];
}> {
  const serviceRows = await tx.$queryRaw<LockedServiceRow[]>`
    SELECT "id", "name", "requiredProviders", "mandatoryProviderIds", "poolProviderIds", "rotationCursor"
    FROM "Service"
    WHERE "id" = ${serviceId}
    FOR UPDATE
  `;

  if (serviceRows.length === 0) {
    return {
      allocationStatus: "PENDING_ALLOCATION",
      allocationReason: `Service #${serviceId} does not exist.`,
      assignedProviders: [],
    };
  }

  const service = serviceRows[0];
  const candidateIds = Array.from(
    new Set([...service.mandatoryProviderIds, ...service.poolProviderIds])
  ).sort((a, b) => a - b);

  // Lock candidate provider rows in strict ascending ID order to guarantee zero deadlocks.
  const lockedProviders = await tx.$queryRaw<LockedProviderRow[]>`
    SELECT "id", "name", "email", "monthlyQuota", "leadsUsedInCycle", "isActive"
    FROM "Provider"
    WHERE "id" = ANY(${candidateIds}::int[])
    ORDER BY "id" ASC
    FOR UPDATE
  `;

  const providersById = new Map<number, ProviderSnapshot>(
    lockedProviders.map((p) => [p.id, p])
  );

  const selection = selectProvidersForService(service, providersById);

  if (!selection.allocated) {
    await tx.lead.update({
      where: { id: leadId },
      data: {
        allocationStatus: "PENDING_ALLOCATION",
        allocationReason: selection.reason,
      },
    });
    return {
      allocationStatus: "PENDING_ALLOCATION",
      allocationReason: selection.reason,
      assignedProviders: [],
    };
  }

  const assignedProviders: CreateLeadResult["assignedProviders"] = [];

  for (const item of selection.selected) {
    const assignment = await tx.leadAssignment.create({
      data: {
        leadId,
        providerId: item.provider.id,
        assignmentRole: item.role,
      },
    });

    const notification = await tx.notificationLog.create({
      data: {
        leadAssignmentId: assignment.id,
        leadId,
        providerId: item.provider.id,
        recipientEmail: item.provider.email,
        status: "PENDING",
      },
    });

    await tx.provider.update({
      where: { id: item.provider.id },
      data: {
        leadsUsedInCycle: { increment: 1 },
        totalLeadsReceived: { increment: 1 },
      },
    });

    assignedProviders.push({
      providerId: item.provider.id,
      providerName: item.provider.name,
      role: item.role,
      notificationId: notification.id,
      recipientEmail: item.provider.email,
    });
  }

  await tx.service.update({
    where: { id: service.id },
    data: { rotationCursor: selection.nextRotationCursor },
  });

  await tx.lead.update({
    where: { id: leadId },
    data: {
      allocationStatus: "ALLOCATED",
      allocationReason: null,
    },
  });

  return {
    allocationStatus: "ALLOCATED",
    allocationReason: null,
    assignedProviders,
  };
}

export async function createAndAllocateLead(input: CreateLeadInput): Promise<CreateLeadResult> {
  await ensureSeeded(prisma);

  try {
    return await prisma.$transaction(
      async (tx) => {
        // Acquire transaction-scoped advisory lock before any FK/row locks so
        // concurrent Lead inserts (which take FOR KEY SHARE on Service) never
        // deadlock against Service/Provider FOR UPDATE locks.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(900100)`;

        const createdLead = await tx.lead.create({
          data: {
            customerName: input.customerName,
            mobileNumber: input.mobileNumber,
            city: input.city,
            serviceId: input.serviceId,
            description: input.description,
            allocationStatus: "PENDING_ALLOCATION",
            allocationReason:
              input.serviceId === null ? "No service selected by customer" : null,
          },
        });

        if (input.serviceId === null) {
          return {
            lead: createdLead,
            assignedProviders: [],
          };
        }

        const allocation = await allocateInsideTransaction(tx, createdLead.id, input.serviceId);

        return {
          lead: {
            ...createdLead,
            allocationStatus: allocation.allocationStatus,
            allocationReason: allocation.allocationReason,
          },
          assignedProviders: allocation.assignedProviders,
        };
      },
      {
        maxWait: 20000,
        timeout: 30000,
      }
    );
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new DuplicateLeadError(
        `An enquiry with mobile number ${input.mobileNumber} already exists for this service.`
      );
    }
    throw err;
  }
}

export async function retryPendingLeadAllocation(leadId: string) {
  await ensureSeeded(prisma);

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(900100)`;

      const leadRows = await tx.$queryRaw<
        Array<{
          id: string;
          serviceId: number | null;
          allocationStatus: "ALLOCATED" | "PENDING_ALLOCATION";
        }>
      >`
        SELECT "id", "serviceId", "allocationStatus"
        FROM "Lead"
        WHERE "id" = ${leadId}
        FOR UPDATE
      `;

      if (leadRows.length === 0) {
        throw new Error("Lead not found");
      }

      const lead = leadRows[0];
      if (lead.allocationStatus === "ALLOCATED") {
        return {
          alreadyAllocated: true,
          allocationStatus: "ALLOCATED" as const,
          allocationReason: null,
          assignedProviders: [],
        };
      }

      if (lead.serviceId === null) {
        return {
          alreadyAllocated: false,
          allocationStatus: "PENDING_ALLOCATION" as const,
          allocationReason: "Cannot auto-allocate a lead without a selected service.",
          assignedProviders: [],
        };
      }

      const existingCount = await tx.leadAssignment.count({
        where: { leadId: lead.id },
      });

      if (existingCount > 0) {
        throw new Error("Lead already has partial or existing assignments; refusing duplicate retry.");
      }

      const allocation = await allocateInsideTransaction(tx, lead.id, lead.serviceId);
      return {
        alreadyAllocated: false,
        ...allocation,
      };
    },
    { maxWait: 10000, timeout: 15000 }
  );
}
