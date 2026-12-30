export const PHONE_ERROR = "Enter a Sri Lankan number, such as 077-123-4567. For another country, start with + and the country code, such as +1 416-555-0123.";
export const PHONE_TAKEN = "This phone number already exists in the system.";
export const EMAIL_ERROR = "Enter an email address with an @ and a domain, such as name@company.com.";

/** The digits of a number from another country, when it is written with its country code (+1 416... or 001 416...); "" for a Sri Lankan one. */
function abroad(value: string): string {
  const text = value.trim();
  if (!text.startsWith("+") && !text.startsWith("00")) return "";
  const digits = text.replace(/\D/g, "").replace(/^0+/, "");
  // +94 is Sri Lanka: once complete it is written the local way, 077-123-4567.
  return digits.startsWith("94") && digits.length > 10 ? "" : digits.slice(0, 15);
}

/** The number without spaces and dashes, used to find the same number twice: 0771234567, or +14165550123 for another country. */
export function phoneDigits(value: string): string {
  const other = abroad(value);
  if (other) return `+${other}`;
  let digits = value.replace(/\D/g, "").replace(/^0+(?=94\d{9})/, "");
  if (digits.startsWith("94") && digits.length > 10) digits = `0${digits.slice(2)}`;
  // Only a number starting with 0 is cut to the Sri Lankan length; any other may be missing its + and must not lose digits.
  return digits.slice(0, digits.startsWith("0") ? 10 : 15);
}

export function formatPhone(value: string): string {
  const d = phoneDigits(value);
  if (!d) return /^\s*(\+|00)/.test(value) ? "+" : "";
  if (d.startsWith("+1") && d.length > 2) return `+1 ${[d.slice(2, 5), d.slice(5, 8), d.slice(8)].filter(Boolean).join("-")}`;
  if (!d.startsWith("0")) return d;
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join("-");
}

/** A Sri Lankan number, or one from another country with its country code. */
export function validPhone(value: string): boolean {
  const d = phoneDigits(value);
  if (d.startsWith("+94")) return false;
  // Canada and the United States always have ten digits after +1.
  if (d.startsWith("+1")) return /^\+1[2-9]\d{9}$/.test(d);
  if (d.startsWith("+")) return /^\+[2-9]\d{7,14}$/.test(d);
  if (/^07[01245678]\d{7}$/.test(d)) return true;
  return /^0(?:11|21|23|24|25|26|27|31|32|33|34|35|36|37|38|41|45|47|51|52|54|55|57|63|65|66|67|81|91)\d{7}$/.test(d);
}

export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
