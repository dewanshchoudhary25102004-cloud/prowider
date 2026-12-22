import { NotificationStatus } from "@prisma/client";
import { prisma } from "./prisma";

export interface NotificationDispatchResult {
  notificationId: string;
  providerId: number;
  recipientEmail: string;
  status: NotificationStatus;
  attempts: number;
  error: string | null;
}

/**
 * Dispatches pending notifications for a newly allocated lead.
 * Never alters LeadAssignment rows; failures are recorded on NotificationLog for safe retry.
 */
export async function dispatchNotificationsForLead(
  leadId: string,
  options?: { simulateFailureForProviderIds?: number[]; simulateAllFail?: boolean }
): Promise<NotificationDispatchResult[]> {
  const logs = await prisma.notificationLog.findMany({
    where: { leadId, status: "PENDING" },
    orderBy: { providerId: "asc" },
  });

  const results: NotificationDispatchResult[] = [];

  for (const log of logs) {
    const shouldFail =
      options?.simulateAllFail ||
      options?.simulateFailureForProviderIds?.includes(log.providerId);

    const now = new Date();
    if (shouldFail) {
      const errorMsg = `Simulated email delivery failure to ${log.recipientEmail} (SMTP 550 timeout)`;
      const updated = await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          status: "FAILED",
          attempts: { increment: 1 },
          lastError: errorMsg,
          lastAttemptAt: now,
        },
      });
      results.push({
        notificationId: updated.id,
        providerId: updated.providerId,
        recipientEmail: updated.recipientEmail,
        status: updated.status,
        attempts: updated.attempts,
        error: updated.lastError,
      });
    } else {
      const updated = await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          status: "SENT",
          attempts: { increment: 1 },
          lastError: null,
          lastAttemptAt: now,
          sentAt: now,
        },
      });
      results.push({
        notificationId: updated.id,
        providerId: updated.providerId,
        recipientEmail: updated.recipientEmail,
        status: updated.status,
        attempts: updated.attempts,
        error: null,
      });
    }
  }

  return results;
}

/**
 * Retries one or all FAILED notifications atomically without touching LeadAssignment rows.
 */
export async function retryFailedNotifications(notificationId?: string): Promise<{
  retriedCount: number;
  results: NotificationDispatchResult[];
}> {
  const candidates = await prisma.notificationLog.findMany({
    where: notificationId
      ? { id: notificationId, status: "FAILED" }
      : { status: "FAILED" },
    orderBy: { createdAt: "asc" },
  });

  const results: NotificationDispatchResult[] = [];

  for (const item of candidates) {
    const claimed = await prisma.notificationLog.updateMany({
      where: { id: item.id, status: "FAILED" },
      data: {
        status: "SENT",
        attempts: { increment: 1 },
        lastError: null,
        lastAttemptAt: new Date(),
        sentAt: new Date(),
      },
    });

    if (claimed.count === 1) {
      const refreshed = await prisma.notificationLog.findUnique({
        where: { id: item.id },
      });
      if (refreshed) {
        results.push({
          notificationId: refreshed.id,
          providerId: refreshed.providerId,
          recipientEmail: refreshed.recipientEmail,
          status: refreshed.status,
          attempts: refreshed.attempts,
          error: null,
        });
      }
    }
  }

  return {
    retriedCount: results.length,
    results,
  };
}
