import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  ApiError,
  api,
  type Channel,
  type MenuItem,
  type Order,
  type OrderItemInput,
  type OrderStatus,
  type OrderStreamEvent,
  type ProductConfig,
  type Staff,
} from '../api/client';

interface OrdersScreenProps {
  staff: Staff;
  config: ProductConfig;
  onUnauthorized: () => void;
}

interface DraftLine {
  key: number;
  menuItemId: string;
  quantity: string;
  note: string;
}

type ActiveFilterState = { kind: 'none' } | { kind: 'edit'; order: Order } | { kind: 'cancel'; order: Order };

const STATUS_LABELS: Record<OrderStatus, string> = {
  NEW: 'Baru',
  PREPARING: 'Disiapkan',
  READY: 'Siap',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
};

const STATUS_BADGES: Record<OrderStatus, string> = {
  NEW: 'bg-sky-100 text-sky-700',
  PREPARING: 'bg-amber-100 text-amber-700',
  READY: 'bg-emerald-100 text-emerald-700',
  COMPLETED: 'bg-slate-100 text-slate-700',
  CANCELLED: 'bg-rose-100 text-rose-700',
};

const CHANNEL_LABELS: Record<Channel, string> = {
  DINE_IN: 'Makan di Tempat',
  TAKEAWAY: 'Bawa Pulang',
  DELIVERY: 'Pesan Antar',
};

const ACTIVE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'NEW',
  'PREPARING',
  'READY',
]);

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const dateTimeFormat = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function errorMessage(caught: unknown): string {
  return caught instanceof Error ? caught.message : 'Terjadi kesalahan.';
}

function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function upsertOrder(list: Order[], order: Order): Order[] {
  const exists = list.some((entry) => entry.id === order.id);
  const next = exists
    ? list.map((entry) => (entry.id === order.id ? order : entry))
    : [order, ...list];
  return [...next].sort((a, b) => {
    const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    return timeDiff !== 0 ? timeDiff : b.id - a.id;
  });
}

interface OrderFormProps {
  menuItems: MenuItem[];
  channels: Channel[];
  initial?: Order;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (payload: {
    channel: Channel;
    customerName: string | null;
    items: OrderItemInput[];
  }) => Promise<void>;
  onUnauthorized: () => void;
}

function OrderForm({
  menuItems,
  channels,
  initial,
  submitLabel,
  onCancel,
  onSubmit,
  onUnauthorized,
}: OrderFormProps) {
  const nextKey = useRef(1);
  const [editingItemsOnly] = useState(initial !== undefined);
  const [channel, setChannel] = useState<Channel>(
    initial?.channel ?? channels[0] ?? 'TAKEAWAY',
  );
  const [customerName, setCustomerName] = useState(initial?.customerName ?? '');
  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (initial) {
      return initial.items.map((item) => ({
        key: nextKey.current++,
        menuItemId: String(item.menuItemId),
        quantity: String(item.quantity),
        note: item.note ?? '',
      }));
    }
    const firstAvailable = menuItems.find((item) => !item.soldOut);
    return [
      {
        key: nextKey.current++,
        menuItemId: firstAvailable ? String(firstAvailable.id) : '',
        quantity: '1',
        note: '',
      },
    ];
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectableItems = useMemo(
    () => menuItems.filter((item) => !item.soldOut),
    [menuItems],
  );

  function updateLine(key: number, patch: Partial<DraftLine>): void {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function removeLine(key: number): void {
    setLines((current) => current.filter((line) => line.key !== key));
  }

  function addLine(): void {
    const firstAvailable = selectableItems[0];
    setLines((current) => [
      ...current,
      {
        key: nextKey.current++,
        menuItemId: firstAvailable ? String(firstAvailable.id) : '',
        quantity: '1',
        note: '',
      },
    ]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    if (lines.length === 0) {
      setFormError('Tambahkan minimal satu item pesanan.');
      return;
    }

    const items: OrderItemInput[] = [];
    for (const [index, line] of lines.entries()) {
      const menuItemId = Number(line.menuItemId);
      const quantity = Number(line.quantity);
      if (!Number.isInteger(menuItemId) || menuItemId <= 0) {
        setFormError(`Baris ${index + 1}: pilih item menu terlebih dahulu.`);
        return;
      }
      if (!Number.isInteger(quantity) || quantity < 1) {
        setFormError(`Baris ${index + 1}: jumlah wajib bilangan bulat minimal 1.`);
        return;
      }
      const note = line.note.trim();
      items.push({ menuItemId, quantity, note: note === '' ? null : note });
    }

    setSaving(true);
    try {
      await onSubmit({
        channel,
        customerName: customerName.trim() === '' ? null : customerName.trim(),
        items,
      });
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        onUnauthorized();
        return;
      }
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <h3 className="text-base font-semibold text-slate-800">
        {editingItemsOnly ? `Ubah item pesanan ${initial?.code ?? ''}` : 'Buat pesanan baru'}
      </h3>

      {!editingItemsOnly && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="order-channel" className="mb-1 block text-sm font-medium text-slate-700">
              Kanal pesanan
            </label>
            <select
              id="order-channel"
              value={channel}
              onChange={(event) => setChannel(event.target.value as Channel)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              {channels.map((option) => (
                <option key={option} value={option}>
                  {CHANNEL_LABELS[option]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="order-customer" className="mb-1 block text-sm font-medium text-slate-700">
              Nama pelanggan <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              id="order-customer"
              type="text"
              maxLength={100}
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
        </div>
      )}

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-slate-700">Item pesanan</legend>
        {selectableItems.length === 0 && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Tidak ada item menu yang tersedia. Tandai item sebagai tersedia terlebih dahulu.
          </p>
        )}
        <div className="mt-2 space-y-3">
          {lines.map((line, index) => (
            <div
              key={line.key}
              className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_5rem_1fr_auto] sm:items-end"
            >
              <div>
                <label
                  htmlFor={`line-item-${line.key}`}
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Item menu
                </label>
                <select
                  id={`line-item-${line.key}`}
                  value={line.menuItemId}
                  onChange={(event) => updateLine(line.key, { menuItemId: event.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">Pilih item…</option>
                  {selectableItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} — {rupiah.format(item.price)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor={`line-qty-${line.key}`}
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Jumlah
                </label>
                <input
                  id={`line-qty-${line.key}`}
                  type="number"
                  min={1}
                  step={1}
                  value={line.quantity}
                  onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>
              <div>
                <label
                  htmlFor={`line-note-${line.key}`}
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Catatan <span className="font-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  id={`line-note-${line.key}`}
                  type="text"
                  maxLength={200}
                  value={line.note}
                  onChange={(event) => updateLine(line.key, { note: event.target.value })}
                  placeholder="mis. tanpa bawang"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>
              <button
                type="button"
                disabled={lines.length === 1}
                onClick={() => removeLine(line.key)}
                aria-label={`Hapus baris ${index + 1}`}
                className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
              >
                Hapus
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          disabled={selectableItems.length === 0}
          onClick={addLine}
          className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          + Tambah baris
        </button>
      </fieldset>

      <p className="mt-3 text-xs text-slate-500">
        Total pesanan dihitung otomatis oleh server berdasarkan harga katalog saat pesanan disimpan.
      </p>

      {formError !== null && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {formError}
        </p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={saving || selectableItems.length === 0}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {saving ? 'Menyimpan…' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function OrdersScreen({ staff, config, onUnauthorized }: OrdersScreenProps) {
  const isOwner = staff.roles.includes('OWNER');
  const isCashier = staff.roles.includes('CASHIER');
  const isKitchen = staff.roles.includes('KITCHEN');
  const canViewList = isOwner || isCashier;
  const canCreate = isCashier || isOwner;
  const canEditItems = isCashier;
  const canAdvance = isCashier || isKitchen;
  const canCancel = isCashier;

  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(canViewList);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<ActiveFilterState>({ kind: 'none' });
  const [showCreate, setShowCreate] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<'' | OrderStatus>('');
  const [dateFilter, setDateFilter] = useState('');
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const handleError = useCallback(
    (caught: unknown): void => {
      if (caught instanceof ApiError && caught.status === 401) {
        onUnauthorized();
        return;
      }
      setError(errorMessage(caught));
    },
    [onUnauthorized],
  );

  // Muat katalog menu untuk formulir pesanan.
  useEffect(() => {
    let active = true;
    api
      .fetchMenuItems()
      .then((items) => {
        if (active) setMenuItems(items);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          onUnauthorized();
          return;
        }
        setError(errorMessage(caught));
      });
    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  // Muat daftar pesanan berdasarkan filter (hanya untuk peran yang boleh melihat daftar).
  useEffect(() => {
    if (!canViewList) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    api
      .fetchOrders({
        ...(statusFilter !== '' ? { status: statusFilter } : {}),
        ...(dateFilter !== '' ? { date: dateFilter } : {}),
      })
      .then((data) => {
        if (!active) return;
        setOrders(data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          onUnauthorized();
          return;
        }
        setError(errorMessage(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canViewList, statusFilter, dateFilter, onUnauthorized]);

  // Berlangganan SSE perubahan pesanan secara real-time (NFR-02).
  useEffect(() => {
    const controller = new AbortController();
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    function handleEvent(event: OrderStreamEvent): void {
      if (event.type === 'order.snapshot') {
        // Papan dapur memakai snapshot pesanan aktif saat SSE terhubung.
        if (!canViewList) {
          setOrders(
            event.orders.filter(
              (order) =>
                ACTIVE_ORDER_STATUSES.has(order.status) &&
                (statusFilter === '' || order.status === statusFilter),
            ),
          );
        }
        return;
      }

      const order = event.order;
      if (!canViewList) {
        const matchesStatus = statusFilter === '' || order.status === statusFilter;
        if (!ACTIVE_ORDER_STATUSES.has(order.status) || !matchesStatus) {
          // Pesanan selesai/dibatalkan (atau beda filter) keluar dari antrean dapur.
          setOrders((current) => current.filter((entry) => entry.id !== order.id));
          return;
        }
      }
      setOrders((current) => upsertOrder(current, order));
    }

    async function connect(): Promise<void> {
      if (closed) return;
      try {
        await api.subscribeEvents(
          handleEvent,
          controller.signal,
          () => {
            if (!closed) {
              setLiveConnected(true);
              setLiveNotice(null);
            }
          },
        );
      } catch (caught: unknown) {
        if (closed) return;
        if (caught instanceof ApiError && caught.status === 401) {
          onUnauthorized();
          return;
        }
      }
      if (!closed) {
        setLiveConnected(false);
        setLiveNotice('Koneksi real-time terputus, mencoba menyambung ulang…');
        retryTimer = setTimeout(() => {
          void connect();
        }, 2000);
      }
    }

    void connect();

    return () => {
      closed = true;
      controller.abort();
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      setLiveConnected(false);
    };
  }, [canViewList, onUnauthorized, statusFilter]);

  async function handleCreate(payload: {
    channel: Channel;
    customerName: string | null;
    items: OrderItemInput[];
  }): Promise<void> {
    setError(null);
    const created = await api.createOrder(payload);
    setOrders((current) => upsertOrder(current, created));
    setShowCreate(false);
  }

  async function handleEditSubmit(payload: {
    channel: Channel;
    customerName: string | null;
    items: OrderItemInput[];
  }): Promise<void> {
    if (form.kind !== 'edit') return;
    setError(null);
    const updated = await api.updateOrderItems(form.order.id, payload.items);
    setOrders((current) => upsertOrder(current, updated));
    setForm({ kind: 'none' });
  }

  async function handleStatus(order: Order, status: OrderStatus): Promise<void> {
    setError(null);
    setBusyId(order.id);
    try {
      const updated = await api.updateOrderStatus(order.id, { status, cancelReason: null });
      setOrders((current) => upsertOrder(current, updated));
    } catch (caught: unknown) {
      handleError(caught);
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(order: Order): Promise<void> {
    setCancelError(null);
    const reason = cancelReason.trim();
    if (reason === '') {
      setCancelError('Alasan pembatalan wajib diisi.');
      return;
    }
    setError(null);
    setBusyId(order.id);
    try {
      const updated = await api.updateOrderStatus(order.id, {
        status: 'CANCELLED',
        cancelReason: reason,
      });
      setOrders((current) => upsertOrder(current, updated));
      setForm({ kind: 'none' });
      setCancelReason('');
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        onUnauthorized();
        return;
      }
      setCancelError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  const channels = config.features.channels;
  const visibleOrders = useMemo(() => {
    if (!canViewList) {
      return orders.filter((order) => statusFilter === '' || order.status === statusFilter);
    }
    return orders;
  }, [canViewList, orders, statusFilter]);

  const subtitle = isKitchen
    ? 'Papan dapur menampilkan antrean pesanan aktif (Baru, Disiapkan, Siap) secara real-time dan dapat memajukan status ke Disiapkan lalu Siap.'
    : isCashier
      ? 'Buat pesanan, ubah item selama status Baru, dan majukan atau batalkan pesanan.'
      : 'Pantau pesanan dan buat pesanan baru. Perubahan status dikelola kasir atau staf dapur.';

  return (
    <section aria-labelledby="orders-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="orders-heading" className="text-xl font-bold text-slate-900">
            {isKitchen ? 'Papan Dapur' : 'Pesanan'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          <p className="mt-1 text-xs text-slate-500" aria-live="polite">
            <span
              className={
                liveConnected
                  ? 'mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500'
                  : 'mr-1 inline-block h-2 w-2 rounded-full bg-slate-300'
              }
            />
            {liveConnected ? 'Pembaruan real-time aktif' : 'Menghubungkan pembaruan real-time…'}
          </p>
        </div>
        {canCreate && !showCreate && form.kind === 'none' && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            + Pesanan Baru
          </button>
        )}
      </div>

      {error !== null && (
        <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}
      {liveNotice !== null && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {liveNotice}
        </p>
      )}

      {(showCreate || form.kind === 'edit') && (
        <div className="mt-4">
          <OrderForm
            key={form.kind === 'edit' ? `edit-${form.order.id}` : 'create'}
            menuItems={menuItems}
            channels={channels}
            {...(form.kind === 'edit' ? { initial: form.order } : {})}
            submitLabel={form.kind === 'edit' ? 'Simpan Perubahan' : 'Simpan Pesanan'}
            onCancel={() => {
              setShowCreate(false);
              setForm({ kind: 'none' });
            }}
            onSubmit={form.kind === 'edit' ? handleEditSubmit : handleCreate}
            onUnauthorized={onUnauthorized}
          />
        </div>
      )}

      {canViewList && (
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="filter-status" className="mb-1 block text-xs font-medium text-slate-600">
              Filter status
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as '' | OrderStatus)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">Semua status</option>
              {(Object.keys(STATUS_LABELS) as OrderStatus[]).map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-date" className="mb-1 block text-xs font-medium text-slate-600">
              Filter tanggal
            </label>
            <input
              id="filter-date"
              type="date"
              value={dateFilter}
              onChange={(event) => setDateFilter(event.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
          {(statusFilter !== '' || dateFilter !== '') && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('');
                setDateFilter('');
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset filter
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setStatusFilter('');
              setDateFilter(todayIsoDate());
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Hari ini
          </button>
        </div>
      )}

      <div className="mt-5">
        {loading ? (
          <p className="text-sm text-slate-500">Memuat pesanan…</p>
        ) : visibleOrders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              {isKitchen ? 'Belum ada pesanan aktif di antrean.' : 'Belum ada pesanan.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {canCreate
                ? 'Klik “Pesanan Baru” untuk mencatat pesanan pertama.'
                : 'Pesanan baru akan muncul otomatis di layar ini.'}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {visibleOrders.map((order) => {
              const busy = busyId === order.id;
              const isCancelling = form.kind === 'cancel' && form.order.id === order.id;
              return (
                <li
                  key={order.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">{order.code}</h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_BADGES[order.status]}`}
                        >
                          {STATUS_LABELS[order.status]}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          {CHANNEL_LABELS[order.channel]}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {dateTimeFormat.format(new Date(order.createdAt))}
                        {order.customerName !== null ? ` • ${order.customerName}` : ''}
                      </p>
                      {order.status === 'CANCELLED' && order.cancelReason !== null && (
                        <p className="mt-1 text-xs text-rose-700">
                          Alasan batal: {order.cancelReason}
                        </p>
                      )}
                    </div>
                    <p className="text-base font-bold text-slate-900">{rupiah.format(order.total)}</p>
                  </div>

                  <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-100 text-sm">
                    {order.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-1.5"
                      >
                        <span className="text-slate-700">
                          <span className="font-semibold">{item.quantity}×</span> {item.menuItemName}
                          {item.note !== null && (
                            <span className="ml-1 text-xs text-slate-500">({item.note})</span>
                          )}
                        </span>
                        <span className="text-xs text-slate-500">
                          {rupiah.format(item.unitPrice * item.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {(canAdvance || canCancel || (canEditItems && order.status === 'NEW')) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {canAdvance && order.status === 'NEW' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatus(order, 'PREPARING')}
                          className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-60"
                        >
                          Mulai Siapkan
                        </button>
                      )}
                      {canAdvance && order.status === 'PREPARING' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatus(order, 'READY')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          Tandai Siap
                        </button>
                      )}
                      {isCashier && order.status === 'READY' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleStatus(order, 'COMPLETED')}
                          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
                        >
                          Selesaikan
                        </button>
                      )}
                      {canEditItems && order.status === 'NEW' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setShowCreate(false);
                            setCancelReason('');
                            setCancelError(null);
                            setForm({ kind: 'edit', order });
                          }}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                          Ubah Item
                        </button>
                      )}
                      {canCancel && (order.status === 'NEW' || order.status === 'PREPARING') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (isCancelling) {
                              setForm({ kind: 'none' });
                              setCancelReason('');
                              setCancelError(null);
                            } else {
                              setShowCreate(false);
                              setCancelReason('');
                              setCancelError(null);
                              setForm({ kind: 'cancel', order });
                            }
                          }}
                          className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                        >
                          {isCancelling ? 'Tutup Pembatalan' : 'Batalkan'}
                        </button>
                      )}
                    </div>
                  )}

                  {isCancelling && (
                    <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3">
                      <label
                        htmlFor={`cancel-reason-${order.id}`}
                        className="mb-1 block text-xs font-medium text-rose-800"
                      >
                        Alasan pembatalan {order.code}
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          id={`cancel-reason-${order.id}`}
                          type="text"
                          maxLength={200}
                          value={cancelReason}
                          onChange={(event) => setCancelReason(event.target.value)}
                          className="min-w-48 flex-1 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleCancel(order)}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          {busy ? 'Membatalkan…' : 'Konfirmasi Batal'}
                        </button>
                      </div>
                      {cancelError !== null && (
                        <p role="alert" className="mt-2 text-xs text-rose-700">
                          {cancelError}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
