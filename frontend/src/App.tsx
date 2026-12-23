import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  api,
  clearSession,
  loadSession,
  saveSession,
  type ProductConfig,
  type Role,
  type StoredSession,
} from './api/client';
import { LoginScreen } from './screens/LoginScreen';
import { MenuScreen } from './screens/MenuScreen';
import { OrdersScreen } from './screens/OrdersScreen';

type ActiveTab = 'orders' | 'menu';

type AppState =
  | { status: 'restoring' }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }
  | { status: 'ready'; session: StoredSession; config: ProductConfig };

const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Pemilik',
  CASHIER: 'Kasir',
  KITCHEN: 'Dapur',
};

export function App() {
  const [state, setState] = useState<AppState>({ status: 'restoring' });
  const [tab, setTab] = useState<ActiveTab>('orders');

  useEffect(() => {
    let active = true;
    const session = loadSession();
    if (!session) {
      setState({ status: 'unauthenticated' });
      return;
    }

    api
      .fetchConfig()
      .then((config) => {
        if (active) setState({ status: 'ready', session, config });
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          clearSession();
          setState({ status: 'unauthenticated' });
        } else {
          setState({
            status: 'error',
            message: caught instanceof Error ? caught.message : 'Gagal memuat konfigurasi.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const handleLogin = useCallback(async (session: StoredSession): Promise<void> => {
    saveSession(session);
    try {
      const config = await api.fetchConfig();
      setState({ status: 'ready', session, config });
    } catch (caught: unknown) {
      clearSession();
      throw caught;
    }
  }, []);

  const handleLogout = useCallback((): void => {
    clearSession();
    setTab('orders');
    setState({ status: 'unauthenticated' });
  }, []);

  if (state.status === 'restoring') {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="text-sm text-slate-500">Memulihkan sesi…</p>
      </main>
    );
  }

  if (state.status === 'unauthenticated') {
    return <LoginScreen onLogin={handleLogin} />;
  }

  if (state.status === 'error') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-xl font-semibold text-slate-900">Backend belum dapat dihubungi</h1>
        <p className="text-sm text-slate-500">{state.message}</p>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Kembali ke halaman masuk
        </button>
      </main>
    );
  }

  const { session, config } = state;
  const { staff } = session;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600">
              WarungKu
            </p>
            <h1 className="text-lg font-bold text-slate-900">{config.product}</h1>
            <p className="text-xs text-slate-500">
              {config.outlet?.name ?? 'Outlet belum dikonfigurasi'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-medium text-slate-800">{staff.name}</p>
              <div className="mt-1 flex justify-end gap-1">
                {staff.roles.map((role) => (
                  <span
                    key={role}
                    className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                  >
                    {ROLE_LABELS[role]}
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Keluar
            </button>
          </div>
        </div>
      </header>

      <div className="border-b border-slate-200 bg-white">
        <nav
          aria-label="Navigasi utama"
          className="mx-auto flex max-w-5xl gap-1 px-4"
        >
          {(
            [
              { id: 'orders' as const, label: 'Pesanan' },
              { id: 'menu' as const, label: 'Menu' },
            ]
          ).map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setTab(entry.id)}
              aria-current={tab === entry.id ? 'page' : undefined}
              className={
                tab === entry.id
                  ? 'border-b-2 border-emerald-600 px-4 py-3 text-sm font-semibold text-emerald-700'
                  : 'border-b-2 border-transparent px-4 py-3 text-sm font-medium text-slate-500 hover:text-slate-800'
              }
            >
              {entry.label}
            </button>
          ))}
        </nav>
      </div>

      <main className="mx-auto max-w-5xl px-4 py-8">
        {tab === 'orders' ? (
          <OrdersScreen staff={staff} config={config} onUnauthorized={handleLogout} />
        ) : (
          <MenuScreen staff={staff} onUnauthorized={handleLogout} />
        )}
      </main>
    </div>
  );
}
