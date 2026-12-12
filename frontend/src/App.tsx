import { useEffect, useState } from 'react';
import { fetchConfig, fetchHealth, type HealthStatus, type ProductConfig } from './api/client';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; config: ProductConfig; health: HealthStatus }
  | { status: 'error'; message: string };

const FEATURE_LABELS: Array<[keyof ProductConfig['features'], string]> = [
  ['menuCategories', 'Kategori Menu'],
  ['itemOptions', 'Opsi Item'],
  ['tableManagement', 'Manajemen Meja'],
  ['qrSelfOrder', 'Pesan Mandiri QR'],
  ['kitchenDisplay', 'Layar Dapur (KDS)'],
  ['loyaltyPoints', 'Poin Loyalitas'],
  ['csvExport', 'Ekspor CSV'],
];

const CHANNEL_LABELS: Record<ProductConfig['features']['channels'][number], string> = {
  DINE_IN: 'Makan di Tempat',
  TAKEAWAY: 'Bawa Pulang',
  DELIVERY: 'Pesan Antar',
};

const PAYMENT_LABELS: Record<ProductConfig['features']['paymentMethods'][number], string> = {
  CASH: 'Tunai',
  QRIS: 'QRIS',
  BANK_TRANSFER: 'Transfer Bank',
};

export function App() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let active = true;

    Promise.all([fetchConfig(), fetchHealth()])
      .then(([config, health]) => {
        if (active) setState({ status: 'ready', config, health });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setState({ status: 'error', message: error instanceof Error ? error.message : 'Gagal memuat data' });
      });

    return () => {
      active = false;
    };
  }, []);

  if (state.status === 'loading') {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl items-center justify-center px-4">
        <p className="text-sm text-slate-500">Memuat konfigurasi produk…</p>
      </main>
    );
  }

  if (state.status === 'error') {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-xl font-semibold">Backend belum dapat dihubungi</h1>
        <p className="text-sm text-slate-500">{state.message}</p>
        <p className="text-xs text-slate-400">
          Jalankan <code className="rounded bg-slate-200 px-1">npm run dev</code> pada root proyek.
        </p>
      </main>
    );
  }

  const { config, health } = state;
  const { features } = config;

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-emerald-600">
            WarungKu · Lini Produk
          </p>
          <h1 className="mt-1 text-2xl font-bold">{config.product}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {config.outlet?.name ?? 'Outlet belum dikonfigurasi'}
            {config.outlet?.address ? ` · ${config.outlet.address}` : ''}
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Backend aktif · {health.uptimeSeconds}s
        </span>
      </header>

      <section className="mt-8 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-700">Kanal Penjualan</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {features.channels.map((channel) => (
            <span
              key={channel}
              className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
            >
              {CHANNEL_LABELS[channel]}
            </span>
          ))}
        </div>

        <h2 className="mt-6 text-sm font-semibold text-slate-700">Metode Pembayaran</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {features.paymentMethods.map((method) => (
            <span
              key={method}
              className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700"
            >
              {PAYMENT_LABELS[method]}
            </span>
          ))}
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
            {features.paymentTiming === 'PAY_LATER' ? 'Bayar di Akhir' : 'Bayar di Awal'}
          </span>
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-700">Fitur Produk</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {FEATURE_LABELS.map(([key, label]) => {
            const enabled = features[key];
            return (
              <li
                key={key}
                className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-sm"
              >
                <span className={enabled ? 'text-slate-800' : 'text-slate-400'}>{label}</span>
                <span
                  className={
                    enabled
                      ? 'rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700'
                      : 'rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-400'
                  }
                >
                  {enabled ? 'Aktif' : 'Nonaktif'}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-xs text-slate-400">
          Bahasa: {features.language === 'id' ? 'Indonesia' : 'Inggris'}
        </p>
      </section>

      <footer className="mt-8 text-center text-xs text-slate-400">
        Fase 1 · Fondasi proyek, konfigurasi produk, dan model domain
      </footer>
    </main>
  );
}
