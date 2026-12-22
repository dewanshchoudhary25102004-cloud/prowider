import { describe, expect, it } from "vitest";
import {
  ProviderSnapshot,
  selectProvidersForService,
  ServiceRuleSnapshot,
} from "../src/lib/lead-allocator";
import { signWebhookPayload, verifyWebhookSignature } from "../src/lib/webhook";
import { createLeadSchema } from "../src/lib/validation";

function makeProviders(): Map<number, ProviderSnapshot> {
  const map = new Map<number, ProviderSnapshot>();
  for (let id = 1; id <= 8; id++) {
    map.set(id, {
      id,
      name: `Provider ${id}`,
      email: `provider${id}@prowider.demo`,
      monthlyQuota: 10,
      leadsUsedInCycle: 0,
      isActive: true,
    });
  }
  return map;
}

describe("selectProvidersForService", () => {
  it("enforces Service 1 mandatory Provider 1 and rotates fairly across 2, 3, 4", () => {
    const providers = makeProviders();
    let service: ServiceRuleSnapshot = {
      id: 1,
      name: "Service 1",
      requiredProviders: 3,
      mandatoryProviderIds: [1],
      poolProviderIds: [2, 3, 4],
      rotationCursor: -1,
    };

    const counts = new Map<number, number>();
    for (let i = 0; i < 6; i++) {
      const res = selectProvidersForService(service, providers);
      expect(res.allocated).toBe(true);
      if (!res.allocated) return;
      expect(res.selected).toHaveLength(3);
      expect(res.selected[0].provider.id).toBe(1);
      expect(res.selected[0].role).toBe("MANDATORY");

      const uniqueIds = new Set(res.selected.map((s) => s.provider.id));
      expect(uniqueIds.size).toBe(3);

      for (const s of res.selected) {
        s.provider.leadsUsedInCycle += 1;
        counts.set(s.provider.id, (counts.get(s.provider.id) ?? 0) + 1);
      }
      service = { ...service, rotationCursor: res.nextRotationCursor };
    }

    expect(counts.get(1)).toBe(6);
    expect(counts.get(2)).toBe(4);
    expect(counts.get(3)).toBe(4);
    expect(counts.get(4)).toBe(4);
  });

  it("enforces Service 2 mandatory Provider 5 and rotates fairly across 6, 7, 8", () => {
    const providers = makeProviders();
    let service: ServiceRuleSnapshot = {
      id: 2,
      name: "Service 2",
      requiredProviders: 3,
      mandatoryProviderIds: [5],
      poolProviderIds: [6, 7, 8],
      rotationCursor: -1,
    };

    const counts = new Map<number, number>();
    for (let i = 0; i < 3; i++) {
      const res = selectProvidersForService(service, providers);
      expect(res.allocated).toBe(true);
      if (!res.allocated) return;
      expect(res.selected[0].provider.id).toBe(5);
      for (const s of res.selected) {
        s.provider.leadsUsedInCycle += 1;
        counts.set(s.provider.id, (counts.get(s.provider.id) ?? 0) + 1);
      }
      service = { ...service, rotationCursor: res.nextRotationCursor };
    }

    expect(counts.get(5)).toBe(3);
    expect(counts.get(6)).toBe(2);
    expect(counts.get(7)).toBe(2);
    expect(counts.get(8)).toBe(2);
  });

  it("enforces Service 3 mandatory Providers 1 & 4 and rotates across 2,3,5,6,7,8", () => {
    const providers = makeProviders();
    let service: ServiceRuleSnapshot = {
      id: 3,
      name: "Service 3",
      requiredProviders: 3,
      mandatoryProviderIds: [1, 4],
      poolProviderIds: [2, 3, 5, 6, 7, 8],
      rotationCursor: -1,
    };

    const poolPicked: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = selectProvidersForService(service, providers);
      expect(res.allocated).toBe(true);
      if (!res.allocated) return;
      expect(res.selected.map((s) => s.provider.id).slice(0, 2)).toEqual([1, 4]);
      poolPicked.push(res.selected[2].provider.id);
      service = { ...service, rotationCursor: res.nextRotationCursor };
    }

    expect(poolPicked).toEqual([2, 3, 5, 6, 7, 8]);
  });

  it("returns allocated=false when mandatory provider quota is exhausted or inactive", () => {
    const providers = makeProviders();
    providers.get(1)!.leadsUsedInCycle = 10;

    const service: ServiceRuleSnapshot = {
      id: 1,
      name: "Service 1",
      requiredProviders: 3,
      mandatoryProviderIds: [1],
      poolProviderIds: [2, 3, 4],
      rotationCursor: -1,
    };

    const exhaustedRes = selectProvidersForService(service, providers);
    expect(exhaustedRes.allocated).toBe(false);
    if (!exhaustedRes.allocated) {
      expect(exhaustedRes.reason).toContain("exhausted monthly quota");
    }

    providers.get(1)!.leadsUsedInCycle = 0;
    providers.get(1)!.isActive = false;

    const inactiveRes = selectProvidersForService(service, providers);
    expect(inactiveRes.allocated).toBe(false);
    if (!inactiveRes.allocated) {
      expect(inactiveRes.reason).toContain("inactive");
    }
  });

  it("refuses partial allocation if fewer than required eligible pool providers exist", () => {
    const providers = makeProviders();
    providers.get(2)!.isActive = false;
    providers.get(3)!.leadsUsedInCycle = 10;

    const service: ServiceRuleSnapshot = {
      id: 1,
      name: "Service 1",
      requiredProviders: 3,
      mandatoryProviderIds: [1],
      poolProviderIds: [2, 3, 4],
      rotationCursor: -1,
    };

    const res = selectProvidersForService(service, providers);
    expect(res.allocated).toBe(false);
    if (!res.allocated) {
      expect(res.reason).toContain("Insufficient eligible rotation providers");
    }
  });
});

describe("Webhook HMAC-SHA256 verification", () => {
  it("accepts valid signatures and rejects tampered payloads or invalid signatures", () => {
    const payload = JSON.stringify({
      eventId: "evt_123",
      orderReference: "ORD_P1_1",
      status: "succeeded",
    });
    const secret = "test-secret-123";
    const sig = signWebhookPayload(payload, secret);

    expect(verifyWebhookSignature(payload, sig, secret)).toBe(true);
    expect(verifyWebhookSignature(payload, `sha256=${sig}`, secret)).toBe(true);
    expect(verifyWebhookSignature(payload + " ", sig, secret)).toBe(false);
    expect(verifyWebhookSignature(payload, "0".repeat(64), secret)).toBe(false);
    expect(verifyWebhookSignature(payload, null, secret)).toBe(false);
  });
});

describe("Customer enquiry validation", () => {
  it("allows submitting without a selected service and normalizes mobile numbers", () => {
    const parsed = createLeadSchema.safeParse({
      customerName: "Riya Verma",
      mobileNumber: "+91 99999-99999",
      city: "Jaipur",
      serviceType: null,
      description: "Looking for general consultation.",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.mobileNumber).toBe("9999999999");
      expect(parsed.data.serviceType).toBeNull();
    }
  });
});
