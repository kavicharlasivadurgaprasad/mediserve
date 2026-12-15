import crypto from "node:crypto";

export const DELIVERY_OTP_LENGTH = 6;
export const MAX_DELIVERY_OTP_ATTEMPTS = 5;
export const DELIVERY_OTP_LOCKOUT_MINUTES = 15;
export const DELIVERY_OTP_TTL_MINUTES = 24 * 60;

function deriveServerOtpKey(): Buffer {
  if (process.env.NODE_ENV === "production") {
    const dedicated = process.env.DELIVERY_OTP_SECRET?.trim();
    if (!dedicated || dedicated.length < 32) {
      throw new Error(
        "DELIVERY_OTP_SECRET (minimum 32 characters, separate from AUTH_SECRET) is required in production."
      );
    }
    const authSecret = process.env.AUTH_SECRET?.trim();
    if (authSecret && dedicated === authSecret) {
      throw new Error("DELIVERY_OTP_SECRET must be distinct from AUTH_SECRET in production.");
    }
    return crypto.createHmac("sha256", "MediServe-Delivery-OTP-v1").update(dedicated).digest();
  }
  const secret =
    process.env.DELIVERY_OTP_SECRET ||
    process.env.AUTH_SECRET ||
    "mediserve-dev-only-ephemeral-fallback-key";
  return crypto.createHmac("sha256", "MediServe-Delivery-OTP-v1").update(secret).digest();
}

/**
 * Generates a cryptographically secure 6-digit numeric delivery confirmation OTP.
 */
export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100_000, 1_000_000));
}

/**
 * Computes a domain-separated HMAC-SHA256 verification digest bound strictly
 * to the specific order, customer, active delivery partner, and purpose.
 */
export function hashDeliveryOtp(params: {
  otp: string;
  orderId: string;
  customerId: string;
  partnerId: string | null;
}): string {
  const key = deriveServerOtpKey();
  const message = `DELIVERY_COMPLETION:${params.orderId}:${params.customerId}:${params.partnerId ?? "UNBOUND"}:${params.otp}`;
  return crypto.createHmac("sha256", key).update(message).digest("hex");
}

export function verifyDeliveryOtpDigest(params: {
  otp: string;
  orderId: string;
  customerId: string;
  partnerId: string | null;
  expectedHash: string;
}): boolean {
  if (!/^\d{6}$/.test(params.otp)) return false;
  if (!/^[a-f0-9]{64}$/i.test(params.expectedHash)) return false;
  const computed = hashDeliveryOtp({
    otp: params.otp,
    orderId: params.orderId,
    customerId: params.customerId,
    partnerId: params.partnerId,
  });
  const bufA = Buffer.from(computed, "hex");
  const bufB = Buffer.from(params.expectedHash, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Encrypts the 6-digit OTP separately using AES-256-GCM solely so the authenticated
 * owning customer can inspect their live delivery verification code during eligible delivery stages.
 * Never exposed to delivery partners or administrators.
 */
export function encryptDeliveryOtpForCustomer(otp: string): string {
  const key = deriveServerOtpKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(otp, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptDeliveryOtpForCustomer(payload: string | null | undefined): string | null {
  if (!payload) return null;
  const parts = payload.split(":");
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const key = deriveServerOtpKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    const text = decrypted.toString("utf8");
    return /^\d{6}$/.test(text) ? text : null;
  } catch {
    return null;
  }
}
