const E164_REGEX = /^\+[1-9]\d{6,14}$/;

/**
 * Normalizes a phone input into strict E.164 format (e.g. "+8801712345678").
 * Supports Bangladeshi local numbers ("01XXXXXXXXX" -> "+8801XXXXXXXXX" and
 * "8801XXXXXXXXX" -> "+8801XXXXXXXXX") as well as arbitrary "+<country><number>".
 * Returns null if the resulting string is not valid E.164.
 */
export function normalizePhoneNumber(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Strip common formatting characters: spaces, dashes, parentheses, dots
  let cleaned = trimmed.replace(/[\s\-().]/g, "");

  if (cleaned.startsWith("00")) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  if (!cleaned.startsWith("+")) {
    // Bangladesh local 11-digit mobile: 013..019xxxxxxxx
    if (/^01[3-9]\d{8}$/.test(cleaned)) {
      cleaned = `+88${cleaned}`;
    } else if (/^8801[3-9]\d{8}$/.test(cleaned)) {
      cleaned = `+${cleaned}`;
    } else if (/^[1-9]\d{6,14}$/.test(cleaned)) {
      // Fallback for numbers entered with country code omitting leading '+'
      cleaned = `+${cleaned}`;
    } else {
      return null;
    }
  }

  if (!E164_REGEX.test(cleaned)) {
    return null;
  }

  return cleaned;
}

export function isValidE164Phone(value: string): boolean {
  return E164_REGEX.test(value.trim());
}

export function maskPhoneNumber(e164: string): string {
  const clean = e164.trim();
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 4)}••••${clean.slice(-3)}`;
}
