export function normalizeBdPhone(phone: string): string {
  const cleaned = phone.replace(/[\s-]/g, "").trim();
  if (cleaned.startsWith("+880")) {
    return `0${cleaned.slice(4)}`;
  }
  if (cleaned.startsWith("880") && cleaned.length === 13) {
    return `0${cleaned.slice(3)}`;
  }
  return cleaned;
}

export function normalizeTransactionId(trxId: string): string {
  return trxId.trim().toUpperCase();
}

export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const normalized = normalizeBdPhone(phone);
  if (normalized.length < 7) return "****";
  return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
}

export function maskTransactionId(trxId: string | null | undefined): string | null {
  if (!trxId) return null;
  const trimmed = trxId.trim();
  if (trimmed.length <= 4) return "****";
  return `****${trimmed.slice(-4)}`;
}
