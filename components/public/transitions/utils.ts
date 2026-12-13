/**
 * Reads a CSS custom property duration (`ms` or `s`) and normalizes it to milliseconds.
 * Handles LightningCSS minification (e.g. `2400ms` -> `2.4s`, `150ms` -> `.15s`).
 */
export function parseCssMs(
  name: string,
  fallback: number,
  target?: Element | null
): number {
  if (typeof window === "undefined") return fallback;
  const el = target ?? document.documentElement;
  const raw = getComputedStyle(el).getPropertyValue(name).trim();
  if (!raw) return fallback;
  const val = parseFloat(raw);
  if (!Number.isFinite(val)) return fallback;
  if (raw.endsWith("ms")) return val;
  if (raw.endsWith("s")) return val * 1000;
  return val;
}

/**
 * Reads a unitless or px CSS custom property as a finite number.
 */
export function parseCssNumber(
  name: string,
  fallback: number,
  target?: Element | null
): number {
  if (typeof window === "undefined") return fallback;
  const el = target ?? document.documentElement;
  const raw = getComputedStyle(el).getPropertyValue(name).trim();
  if (!raw) return fallback;
  const val = parseFloat(raw);
  return Number.isFinite(val) ? val : fallback;
}
