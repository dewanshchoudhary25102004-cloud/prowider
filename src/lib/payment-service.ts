import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ensureSeeded } from "./seed-data";
import { paymentWebhookSchema } from "./validation";
import { verifyWebhookSignature } from "./webhook";

export async function createPendingSubscription(providerId: number, amount = 999) {
  await ensureSeeded(prisma);

  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
  });
  if (!provider) {
    return { ok: false as const, statusCode: 404, error: `Provider ${providerId} not found.` };
  }

  const orderReference = `ORD_P${providerId}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

  const payment = await prisma.subscriptionPayment.create({
    data: {
      providerId,
      orderReference,
      amount,
      currency: "INR",
      status: "PENDING",
    },
  });

  return {
    ok: true as const,
    statusCode: 201,
    payment,
    message: `Pending payment created (${orderReference}). Subscription remains unchanged until verified payment webhook arrives.`,
  };
}

export async function processPaymentWebhook(
  rawBody: string,
  signatureHeader: string | null | undefined
) {
  await ensureSeeded(prisma);

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return {
      ok: false as const,
      statusCode: 400,
      error: "Invalid JSON payload.",
    };
  }

  const signatureValid = verifyWebhookSignature(rawBody, signatureHeader);

  if (!signatureValid) {
    const auditEventId = `invalid_sig_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    await prisma.paymentEvent.create({
      data: {
        eventId: auditEventId,
        eventType: "webhook.invalid_signature",
        signatureValid: false,
        processingResult: "REJECTED_INVALID_SIGNATURE",
        message: "Webhook rejected due to missing or invalid HMAC-SHA256 signature.",
        payload: parsedJson as Prisma.InputJsonValue,
      },
    });

    return {
      ok: false as const,
      statusCode: 401,
      error: "Invalid webhook signature.",
    };
  }

  const validated = paymentWebhookSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      ok: false as const,
      statusCode: 400,
      error: validated.error.issues.map((i) => i.message).join("; "),
    };
  }

  const data = validated.data;
  const eventType =
    data.eventType || (data.status === "succeeded" ? "payment.succeeded" : "payment.failed");

  try {
    return await prisma.$transaction(async (tx) => {
      // Unique constraint on eventId atomically blocks duplicate webhook processing.
      const eventRecord = await tx.paymentEvent.create({
        data: {
          eventId: data.eventId,
          eventType,
          signatureValid: true,
          processingResult: "PROCESSING",
          message: "Webhook received with valid signature.",
          payload: parsedJson as Prisma.InputJsonValue,
        },
      });

      const lockedPayments = await tx.$queryRaw<
        Array<{
          id: string;
          providerId: number;
          orderReference: string;
          status: "PENDING" | "SUCCEEDED" | "FAILED";
        }>
      >`
        SELECT "id", "providerId", "orderReference", "status"
        FROM "SubscriptionPayment"
        WHERE "orderReference" = ${data.orderReference}
        FOR UPDATE
      `;

      if (lockedPayments.length === 0) {
        await tx.paymentEvent.update({
          where: { id: eventRecord.id },
          data: {
            processingResult: "REJECTED_INVALID_PAYMENT",
            message: `Order reference ${data.orderReference} not found.`,
          },
        });
        return {
          ok: false as const,
          statusCode: 404,
          error: `Order reference ${data.orderReference} not found.`,
        };
      }

      const payment = lockedPayments[0];

      if (payment.status !== "PENDING") {
        await tx.paymentEvent.update({
          where: { id: eventRecord.id },
          data: {
            paymentId: payment.id,
            providerId: payment.providerId,
            processingResult: "REJECTED_ALREADY_FINALIZED",
            message: `Payment ${payment.orderReference} is already ${payment.status}; quota was not modified again.`,
          },
        });
        return {
          ok: false as const,
          statusCode: 409,
          duplicate: true,
          error: `Payment ${payment.orderReference} already finalized (${payment.status}).`,
        };
      }

      if (data.status === "failed") {
        await tx.subscriptionPayment.update({
          where: { id: payment.id },
          data: { status: "FAILED" },
        });
        await tx.paymentEvent.update({
          where: { id: eventRecord.id },
          data: {
            paymentId: payment.id,
            providerId: payment.providerId,
            processingResult: "FAILED_PAYMENT",
            message: `Payment ${payment.orderReference} marked FAILED; provider quota unchanged.`,
          },
        });

        return {
          ok: true as const,
          statusCode: 200,
          outcome: "FAILED_PAYMENT",
          paymentId: payment.id,
          providerId: payment.providerId,
          orderReference: payment.orderReference,
          message: `Payment failed for ${payment.orderReference}. Subscription and quota unchanged.`,
        };
      }

      // Payment succeeded -> activate subscription and reset monthly quota to 10 (0 used of 10).
      await tx.subscriptionPayment.update({
        where: { id: payment.id },
        data: { status: "SUCCEEDED" },
      });

      const updatedProvider = await tx.provider.update({
        where: { id: payment.providerId },
        data: {
          subscriptionStatus: "ACTIVE",
          isActive: true,
          monthlyQuota: 10,
          leadsUsedInCycle: 0,
        },
      });

      await tx.paymentEvent.update({
        where: { id: eventRecord.id },
        data: {
          paymentId: payment.id,
          providerId: payment.providerId,
          processingResult: "APPLIED",
          message: `Subscription activated and monthly quota reset to 10 for ${updatedProvider.name}.`,
        },
      });

      return {
        ok: true as const,
        statusCode: 200,
        outcome: "APPLIED",
        paymentId: payment.id,
        providerId: updatedProvider.id,
        providerName: updatedProvider.name,
        orderReference: payment.orderReference,
        remainingQuota: updatedProvider.monthlyQuota - updatedProvider.leadsUsedInCycle,
        message: `${updatedProvider.name} subscription activated and monthly quota reset to 10.`,
      };
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      // Record duplicate attempt in audit history with distinct suffix for visibility?
      // Better: return 409 immediately without mutating anything!
      return {
        ok: false as const,
        statusCode: 409,
        duplicate: true,
        error: `Duplicate webhook event "${data.eventId}" rejected; quota was not modified.`,
      };
    }
    throw err;
  }
}
