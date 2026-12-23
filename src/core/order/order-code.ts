/** Awalan kode pesanan pendek harian (FR-ORD-02), mis. "A-023". */
export const ORDER_CODE_PREFIX = 'A';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export function formatOrderCode(sequence: number): string {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error(`Nomor urut kode pesanan tidak valid: ${sequence}`);
  }
  return `${ORDER_CODE_PREFIX}-${String(sequence).padStart(3, '0')}`;
}

/** Mengembalikan nomor urut dari kode "A-023", atau null bila format lain. */
export function parseOrderCodeSequence(code: string): number | null {
  const match = /^A-(\d+)$/.exec(code);
  if (!match?.[1]) {
    return null;
  }
  const sequence = Number(match[1]);
  return Number.isSafeInteger(sequence) && sequence > 0 ? sequence : null;
}

export function maxOrderSequence(codes: readonly string[]): number {
  let max = 0;
  for (const code of codes) {
    const sequence = parseOrderCodeSequence(code);
    if (sequence !== null && sequence > max) {
      max = sequence;
    }
  }
  return max;
}

/** Rentang satu hari kalender UTC: [start, end). */
export function utcDayRange(at: Date): { start: Date; end: Date } {
  const start = new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()),
  );
  return { start, end: new Date(start.getTime() + DAY_IN_MS) };
}

/** Kunci numerik hari UTC untuk advisory lock PostgreSQL, mis. 20261223. */
export function utcDateKey(at: Date): number {
  const year = at.getUTCFullYear();
  const month = String(at.getUTCMonth() + 1).padStart(2, '0');
  const day = String(at.getUTCDate()).padStart(2, '0');
  return Number(`${year}${month}${day}`);
}

/** Memvalidasi tanggal YYYY-MM-DD dan mengembalikan awal hari UTC. */
export function parseIsoDateUtc(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [yearRaw, monthRaw, dayRaw] = value.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const day = Number(dayRaw);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}
