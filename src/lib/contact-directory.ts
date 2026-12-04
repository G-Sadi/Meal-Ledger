import { normalizePhoneNumber } from "@/lib/phone";
import type { ContactType } from "@/types/mess";

export interface ParsedContactLookup {
  contactKey: string;
  contactType: ContactType;
  normalizedValue: string;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Normalizes a raw email or phone string into a deterministic `contactDirectory` document key.
 * Format: `email:<lowercase_email>` or `phone:<e164_phone>`.
 */
export function parseContactLookupInput(
  raw: string,
): ParsedContactLookup | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.includes("@")) {
    const lower = trimmed.toLowerCase();
    if (!SIMPLE_EMAIL_REGEX.test(lower) || lower.length > 120) {
      return null;
    }
    return {
      contactKey: `email:${lower}`,
      contactType: "email",
      normalizedValue: lower,
    };
  }

  const normalizedPhone = normalizePhoneNumber(trimmed);
  if (!normalizedPhone) {
    return null;
  }

  return {
    contactKey: `phone:${normalizedPhone}`,
    contactType: "phone",
    normalizedValue: normalizedPhone,
  };
}

/**
 * Builds all valid `contactDirectory` keys owned by a user profile / auth user.
 */
export function buildUserContactKeys(params: {
  email?: string | null;
  phoneNumber?: string | null;
}): ParsedContactLookup[] {
  const result: ParsedContactLookup[] = [];
  const seen = new Set<string>();

  if (params.email) {
    const parsedEmail = parseContactLookupInput(params.email);
    if (parsedEmail && parsedEmail.contactType === "email") {
      seen.add(parsedEmail.contactKey);
      result.push(parsedEmail);
    }
  }

  if (params.phoneNumber) {
    const parsedPhone = parseContactLookupInput(params.phoneNumber);
    if (
      parsedPhone &&
      parsedPhone.contactType === "phone" &&
      !seen.has(parsedPhone.contactKey)
    ) {
      seen.add(parsedPhone.contactKey);
      result.push(parsedPhone);
    }
  }

  return result;
}
