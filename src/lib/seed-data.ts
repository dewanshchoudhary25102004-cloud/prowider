import { PrismaClient } from "@prisma/client";

export const SEED_SERVICES = [
  {
    id: 1,
    code: "service-1",
    name: "Service 1",
    description: "Mandatory Provider 1 + 2 rotated from Providers 2, 3, 4",
    requiredProviders: 3,
    mandatoryProviderIds: [1],
    poolProviderIds: [2, 3, 4],
  },
  {
    id: 2,
    code: "service-2",
    name: "Service 2",
    description: "Mandatory Provider 5 + 2 rotated from Providers 6, 7, 8",
    requiredProviders: 3,
    mandatoryProviderIds: [5],
    poolProviderIds: [6, 7, 8],
  },
  {
    id: 3,
    code: "service-3",
    name: "Service 3",
    description: "Mandatory Providers 1 & 4 + 1 rotated from Providers 2, 3, 5, 6, 7, 8",
    requiredProviders: 3,
    mandatoryProviderIds: [1, 4],
    poolProviderIds: [2, 3, 5, 6, 7, 8],
  },
] as const;

export const SEED_PROVIDERS = [
  { id: 1, name: "Provider 1", email: "provider1@prowider.demo", serviceIds: [1, 3] },
  { id: 2, name: "Provider 2", email: "provider2@prowider.demo", serviceIds: [1, 3] },
  { id: 3, name: "Provider 3", email: "provider3@prowider.demo", serviceIds: [1, 3] },
  { id: 4, name: "Provider 4", email: "provider4@prowider.demo", serviceIds: [1, 3] },
  { id: 5, name: "Provider 5", email: "provider5@prowider.demo", serviceIds: [2, 3] },
  { id: 6, name: "Provider 6", email: "provider6@prowider.demo", serviceIds: [2, 3] },
  { id: 7, name: "Provider 7", email: "provider7@prowider.demo", serviceIds: [2, 3] },
  { id: 8, name: "Provider 8", email: "provider8@prowider.demo", serviceIds: [2, 3] },
] as const;

let seedPromise: Promise<void> | null = null;

/**
 * Ensures the 3 canonical services and 8 providers exist in PostgreSQL.
 * Safe to call concurrently; preserves existing quotas, cursors, and leads.
 */
export async function ensureSeeded(db: PrismaClient): Promise<void> {
  const serviceCount = await db.service.count();
  const providerCount = await db.provider.count();
  if (serviceCount >= 3 && providerCount >= 8) {
    return;
  }

  if (!seedPromise) {
    seedPromise = runIdempotentSeed(db).finally(() => {
      seedPromise = null;
    });
  }
  await seedPromise;
}

export async function runIdempotentSeed(db: PrismaClient): Promise<void> {
  for (const svc of SEED_SERVICES) {
    await db.service.upsert({
      where: { id: svc.id },
      update: {
        code: svc.code,
        name: svc.name,
        description: svc.description,
        requiredProviders: svc.requiredProviders,
        mandatoryProviderIds: [...svc.mandatoryProviderIds],
        poolProviderIds: [...svc.poolProviderIds],
      },
      create: {
        id: svc.id,
        code: svc.code,
        name: svc.name,
        description: svc.description,
        requiredProviders: svc.requiredProviders,
        mandatoryProviderIds: [...svc.mandatoryProviderIds],
        poolProviderIds: [...svc.poolProviderIds],
        rotationCursor: -1,
      },
    });
  }

  for (const prov of SEED_PROVIDERS) {
    await db.provider.upsert({
      where: { id: prov.id },
      update: {
        name: prov.name,
        email: prov.email,
      },
      create: {
        id: prov.id,
        name: prov.name,
        email: prov.email,
        monthlyQuota: 10,
        leadsUsedInCycle: 0,
        totalLeadsReceived: 0,
        isActive: true,
        subscriptionStatus: "ACTIVE",
      },
    });

    for (const serviceId of prov.serviceIds) {
      await db.providerService.upsert({
        where: {
          providerId_serviceId: {
            providerId: prov.id,
            serviceId,
          },
        },
        update: {},
        create: {
          providerId: prov.id,
          serviceId,
        },
      });
    }
  }
}
