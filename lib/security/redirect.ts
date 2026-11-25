const SENTINEL_ORIGIN = "https://redirect.invalid";

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates that a redirect target is a safe same-origin relative path.
 * Rejects protocol-relative URLs (`//`), backslashes (`\`), control characters,
 * and external origins normalized by WHATWG URL parsing.
 */
export function sanitizeRelativeRedirect(
  url: string | null | undefined,
  fallback = "/chats"
): string {
  if (typeof url !== "string") return fallback;

  const trimmed = url.trim();
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    hasControlChars(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, SENTINEL_ORIGIN);
    if (parsed.origin !== SENTINEL_ORIGIN || !parsed.pathname.startsWith("/")) {
      return fallback;
    }
    return trimmed;
  } catch {
    return fallback;
  }
}
