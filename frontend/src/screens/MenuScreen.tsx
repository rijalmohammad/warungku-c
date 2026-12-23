import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, type MenuItem, type Staff } from '../api/client';

interface MenuScreenProps {
  staff: Staff;
  onUnauthorized: () => void;
}

interface ItemFormValues {
  name: string;
  price: string;
  description: string;
  photoUrl: string;
}

type FormState = { mode: 'create' } | { mode: 'edit'; item: MenuItem } | null;

const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

function errorMessage(caught: unknown): string {
  return caught instanceof Error ? caught.message : 'Terjadi kesalahan.';
}

interface MenuItemFormProps {
  initial?: MenuItem;
  submitLabel: string;
  onCancel: () => void;
  onSave: (values: ItemFormValues) => Promise<void>;
  onUnauthorized: () => void;
}

function MenuItemForm({ initial, submitLabel, onCancel, onSave, onUnauthorized }: MenuItemFormProps) {
  const [values, setValues] = useState<ItemFormValues>({
    name: initial?.name ?? '',
    price: initial ? String(initial.price) : '',
    description: initial?.description ?? '',
    photoUrl: initial?.photoUrl ?? '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    if (values.name.trim() === '') {
      setFormError('Nama item wajib diisi.');
      return;
    }
    const price = Number(values.price);
    if (values.price.trim() === '' || !Number.isInteger(price) || price < 0) {
      setFormError('Harga wajib berupa bilangan bulat >= 0.');
      return;
    }

    setSaving(true);
    try {
      await onSave(values);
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
        {initial ? `Ubah: ${initial.name}` : 'Tambah item menu'}
      </h3>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="item-name" className="mb-1 block text-sm font-medium text-slate-700">
            Nama item
          </label>
          <input
            id="item-name"
            type="text"
            required
            maxLength={100}
            value={values.name}
            onChange={(event) => setValues({ ...values, name: event.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div>
          <label htmlFor="item-price" className="mb-1 block text-sm font-medium text-slate-700">
            Harga (Rupiah)
          </label>
          <input
            id="item-price"
            type="number"
            min={0}
            step={500}
            required
            value={values.price}
            onChange={(event) => setValues({ ...values, price: event.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="item-description" className="mb-1 block text-sm font-medium text-slate-700">
            Deskripsi <span className="font-normal text-slate-400">(opsional)</span>
          </label>
          <textarea
            id="item-description"
            rows={2}
            value={values.description}
            onChange={(event) => setValues({ ...values, description: event.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="item-photo" className="mb-1 block text-sm font-medium text-slate-700">
            URL foto <span className="font-normal text-slate-400">(opsional)</span>
          </label>
          <input
            id="item-photo"
            type="url"
            value={values.photoUrl}
            onChange={(event) => setValues({ ...values, photoUrl: event.target.value })}
            placeholder="https://…"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>
      </div>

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
          disabled={saving}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {saving ? 'Menyimpan…' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function MenuScreen({ staff, onUnauthorized }: MenuScreenProps) {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const isOwner = staff.roles.includes('OWNER');
  const canToggle = isOwner || staff.roles.includes('CASHIER');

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

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .fetchMenuItems()
      .then((data) => {
        if (!active) return;
        setItems(data);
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
  }, [onUnauthorized]);

  async function handleToggleSoldOut(item: MenuItem): Promise<void> {
    setError(null);
    setBusyId(item.id);
    try {
      const updated = await api.updateMenuItem(item.id, { soldOut: !item.soldOut });
      setItems((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
    } catch (caught: unknown) {
      handleError(caught);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: MenuItem): Promise<void> {
    if (!window.confirm(`Hapus item menu "${item.name}"?`)) {
      return;
    }
    setError(null);
    setBusyId(item.id);
    try {
      await api.deleteMenuItem(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (caught: unknown) {
      handleError(caught);
    } finally {
      setBusyId(null);
    }
  }

  async function handleSave(values: ItemFormValues): Promise<void> {
    const payload = {
      name: values.name.trim(),
      price: Number(values.price),
      description: values.description.trim() === '' ? null : values.description.trim(),
      photoUrl: values.photoUrl.trim() === '' ? null : values.photoUrl.trim(),
    };

    if (form?.mode === 'edit') {
      const updated = await api.updateMenuItem(form.item.id, payload);
      setItems((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
    } else {
      const created = await api.createMenuItem(payload);
      setItems((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)));
    }
    setForm(null);
  }

  const subtitle = isOwner
    ? 'Tambah, ubah, hapus, dan tandai ketersediaan item menu.'
    : canToggle
      ? 'Anda dapat menandai item menu sebagai habis atau tersedia.'
      : 'Mode lihat saja — hanya pemilik dan kasir yang dapat mengubah menu.';

  return (
    <section aria-labelledby="menu-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="menu-heading" className="text-xl font-bold text-slate-900">
            Manajemen Menu
          </h2>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
        </div>
        {isOwner && form === null && (
          <button
            type="button"
            onClick={() => setForm({ mode: 'create' })}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            + Tambah Item
          </button>
        )}
      </div>

      {error !== null && (
        <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      {form !== null && (
        <div className="mt-4">
          <MenuItemForm
            initial={form.mode === 'edit' ? form.item : undefined}
            submitLabel={form.mode === 'edit' ? 'Simpan Perubahan' : 'Simpan Item'}
            onCancel={() => setForm(null)}
            onSave={handleSave}
            onUnauthorized={onUnauthorized}
          />
        </div>
      )}

      <div className="mt-6">
        {loading ? (
          <p className="text-sm text-slate-500">Memuat item menu…</p>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">Belum ada item menu.</p>
            {isOwner && (
              <p className="mt-1 text-xs text-slate-500">
                Klik &ldquo;Tambah Item&rdquo; untuk membuat item menu pertama.
              </p>
            )}
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => {
              const busy = busyId === item.id;
              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 gap-3">
                      {item.photoUrl !== null && (
                        <img
                          src={item.photoUrl}
                          alt=""
                          className="h-16 w-16 shrink-0 rounded-lg border border-slate-100 object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-slate-900">{item.name}</h3>
                          <span
                            className={
                              item.soldOut
                                ? 'rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700'
                                : 'rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700'
                            }
                          >
                            {item.soldOut ? 'Habis' : 'Tersedia'}
                          </span>
                        </div>
                        <p className="mt-1 text-base font-bold text-slate-800">
                          {rupiah.format(item.price)}
                        </p>
                        {item.description !== null && (
                          <p className="mt-1 text-sm text-slate-500">{item.description}</p>
                        )}
                      </div>
                    </div>

                    {(isOwner || canToggle) && (
                      <div className="flex flex-wrap gap-2">
                        {canToggle && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleSoldOut(item)}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            {item.soldOut ? 'Tandai Tersedia' : 'Tandai Habis'}
                          </button>
                        )}
                        {isOwner && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setForm({ mode: 'edit', item })}
                              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDelete(item)}
                              className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                            >
                              Hapus
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
