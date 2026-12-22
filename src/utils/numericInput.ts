export function clampNumericValue(value: number, min: number, max: number, step?: number): number {
  if (!Number.isFinite(value)) return min;
  const clamped = Math.min(max, Math.max(min, value));
  if (!step || step <= 0) return clamped;
  // Round to step precision without artificially clipping max
  const decimals = Math.max(0, (step.toString().split('.')[1] ?? '').length);
  const factor = Math.pow(10, Math.min(6, decimals + 2));
  return Math.round(clamped * factor) / factor;
}

export function parseAndValidateNumericInput(
  raw: string,
  min: number,
  max: number
): { valid: boolean; value?: number; reason?: string } {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
    return { valid: false, reason: 'Enter a number' };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { valid: false, reason: 'Invalid number' };
  }
  if (parsed < min) {
    return { valid: false, reason: `Min ${min}` };
  }
  if (parsed > max) {
    return { valid: false, reason: `Max ${max}` };
  }
  return { valid: true, value: parsed };
}

export function formatNumericDisplay(value: number, step: number): string {
  if (!Number.isFinite(value)) return '0';
  const stepStr = step.toString();
  const decimals = stepStr.includes('.') ? stepStr.split('.')[1].length : 0;
  if (decimals === 0) {
    return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1);
  }
  return value.toFixed(Math.min(3, decimals));
}
