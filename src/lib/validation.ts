import { z } from "zod";

export function normalizeMobileNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91") && digits.length === 12) {
    return digits.slice(2);
  }
  return digits;
}

export function parseServiceId(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") {
    return null;
  }
  if (typeof raw === "number") {
    return [1, 2, 3].includes(raw) ? raw : NaN;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || trimmed === "none" || trimmed === "unselected") {
      return null;
    }
    if (trimmed === "1" || trimmed === "service 1" || trimmed === "service-1") return 1;
    if (trimmed === "2" || trimmed === "service 2" || trimmed === "service-2") return 2;
    if (trimmed === "3" || trimmed === "service 3" || trimmed === "service-3") return 3;
    return NaN;
  }
  return NaN;
}

export const createLeadSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(100, "Customer name is too long"),
  mobileNumber: z
    .string()
    .trim()
    .transform(normalizeMobileNumber)
    .refine((val) => /^\d{10,15}$/.test(val), {
      message: "Mobile number must contain 10 to 15 digits",
    }),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(80, "City name is too long"),
  serviceType: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .optional()
    .transform(parseServiceId)
    .refine((val) => val === null || [1, 2, 3].includes(val), {
      message: "Service Type must be Service 1, Service 2, Service 3, or left unselected",
    }),
  description: z
    .string()
    .trim()
    .min(5, "Description must be at least 5 characters")
    .max(1000, "Description must be under 1000 characters"),
});

export const subscribeSchema = z.object({
  providerId: z.coerce.number().int().min(1).max(8),
  amount: z.coerce.number().int().min(100).max(1000000).optional().default(999),
});

export const paymentWebhookSchema = z.object({
  eventId: z.string().trim().min(3, "eventId is required"),
  orderReference: z.string().trim().min(3, "orderReference is required"),
  status: z.enum(["succeeded", "failed"]),
  eventType: z.string().trim().optional(),
  timestamp: z.string().optional(),
});
