import crypto from "crypto";

export function getWebhookSecret(): string {
  return process.env.WEBHOOK_SECRET || "prowider-webhook-secret-change-in-production";
}

export function signWebhookPayload(rawBody: string, secret = getWebhookSecret()): string {
  return crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function verifyWebhookSignature(
  rawBody: string,
  providedSignature: string | null | undefined,
  secret = getWebhookSecret()
): boolean {
  if (!providedSignature) {
    return false;
  }
  const normalized = providedSignature.replace(/^sha256=/i, "").trim();
  if (!/^[a-f0-9]{64}$/i.test(normalized)) {
    return false;
  }
  const expected = signWebhookPayload(rawBody, secret);
  return crypto.timingSafeEqual(
    Buffer.from(normalized.toLowerCase(), "utf8"),
    Buffer.from(expected.toLowerCase(), "utf8")
  );
}
