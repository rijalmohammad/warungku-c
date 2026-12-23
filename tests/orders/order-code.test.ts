import { describe, expect, it } from 'vitest';
import {
  formatOrderCode,
  maxOrderSequence,
  parseIsoDateUtc,
  parseOrderCodeSequence,
  utcDateKey,
  utcDayRange,
} from '../../src/core/order/order-code.js';
import { InMemoryOrderRepository } from '../../src/core/order/in-memory-order.repository.js';

describe('kode pesanan harian', () => {
  it('memformat nomor urut menjadi kode pendek A-023', () => {
    expect(formatOrderCode(1)).toBe('A-001');
    expect(formatOrderCode(23)).toBe('A-023');
    expect(formatOrderCode(1000)).toBe('A-1000');
  });

  it('menolak nomor urut yang bukan bilangan bulat positif', () => {
    for (const value of [0, -1, 1.5, Number.NaN]) {
      expect(() => formatOrderCode(value)).toThrow();
    }
  });

  it('mengurai kembali kode A-xxx dan mengabaikan format lain', () => {
    expect(parseOrderCodeSequence('A-023')).toBe(23);
    expect(parseOrderCodeSequence('A-000')).toBeNull();
    expect(parseOrderCodeSequence('B-023')).toBeNull();
    expect(parseOrderCodeSequence('23')).toBeNull();
    expect(parseOrderCodeSequence('A-abc')).toBeNull();
  });

  it('mengambil nomor urut terbesar dari daftar kode', () => {
    expect(maxOrderSequence([])).toBe(0);
    expect(maxOrderSequence(['A-001', 'A-010', 'A-003', 'X-999'])).toBe(10);
  });

  it('menghitung rentang hari UTC dan kunci tanggal', () => {
    const at = new Date('2026-12-23T17:45:12.000Z');
    const { start, end } = utcDayRange(at);
    expect(start.toISOString()).toBe('2026-12-23T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-24T00:00:00.000Z');
    expect(utcDateKey(at)).toBe(20261223);
  });

  it('memvalidasi parameter tanggal YYYY-MM-DD', () => {
    expect(parseIsoDateUtc('2026-02-28')?.toISOString()).toBe('2026-02-28T00:00:00.000Z');
    for (const invalid of ['2026-02-30', '2026-1-1', '23-12-2026', 'besok', '']) {
      expect(parseIsoDateUtc(invalid)).toBeNull();
    }
  });
});

describe('InMemoryOrderRepository — reset kode harian', () => {
  it('mengulang nomor urut menjadi A-001 pada hari UTC berikutnya', async () => {
    let current = new Date('2026-01-01T10:00:00.000Z');
    const repository = new InMemoryOrderRepository(() => current);
    const data = {
      channel: 'TAKEAWAY' as const,
      customerName: 'Budi',
      total: 25_000,
      items: [
        {
          menuItemId: 1,
          menuItemName: 'Nasi Goreng Spesial',
          quantity: 1,
          unitPrice: 25_000,
          note: null,
        },
      ],
    };

    const first = await repository.create(data);
    const second = await repository.create(data);
    expect([first.code, second.code]).toEqual(['A-001', 'A-002']);

    current = new Date('2026-01-01T23:59:59.000Z');
    const third = await repository.create(data);
    expect(third.code).toBe('A-003');

    current = new Date('2026-01-02T00:00:01.000Z');
    const nextDay = await repository.create(data);
    expect(nextDay.code).toBe('A-001');

    const all = await repository.list();
    expect(all.map((order) => order.id)).toEqual([4, 3, 2, 1]);
  });
});
