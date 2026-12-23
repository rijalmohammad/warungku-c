# WarungKu

WarungKu adalah **Software Product Line (SPL)** untuk usaha kuliner kecil di Indonesia
(warung, kafe, dan cloud kitchen). Satu basis kode menghasilkan beberapa varian produk
yang dipilih sepenuhnya lewat file konfigurasi, dengan arsitektur **monolit modular**
(TypeScript di backend dan frontend).

Dokumen terkait:

- [`docs/SRS.pdf`](docs/SRS.pdf) — spesifikasi kebutuhan
- [`docs/architecture.md`](docs/architecture.md) — arsitektur sistem
- [`docs/api-design.md`](docs/api-design.md) — kontrak REST API
- [`docs/development-plan.md`](docs/development-plan.md) — rencana 8 fase

## Stack

| Lapisan | Teknologi |
| --- | --- |
| Backend | Node.js 20 LTS, Express 4, TypeScript, Prisma ORM |
| Database | PostgreSQL 15 |
| Autentikasi | Token JWT HS256 (12 jam), bcrypt (`bcryptjs`), RBAC |
| Frontend | React 19, Vite 7, Tailwind CSS 4 |
| Pengujian | Vitest, Supertest |
| Deployment | Docker, GitHub Actions (CI), deploy hook staging opsional |

## Struktur Proyek

```text
warungku-c/
├── config/                       # Definisi fitur produk + validator (FR-CFG-01)
│   ├── products/                 # Preset konfigurasi P1, P2, P3
│   ├── loader.ts                 # Pemuat konfigurasi (PRODUCT / CONFIG_PATH)
│   ├── types.ts                  # Tipe ProductConfig
│   └── validator.ts              # Validasi struktur + batasan lintas-pohon C1–C4
├── prisma/
│   ├── schema.prisma             # Skema domain inti
│   ├── seed.ts                   # Seed outlet + akun staf demo
│   └── migrations/               # Migrasi SQL
├── src/
│   ├── app.ts                    # Pembangun aplikasi Express
│   ├── server.ts                 # Bootstrap + validasi konfigurasi saat startup
│   ├── core/
│   │   ├── auth/                 # Login, token sesi, password, repositori staf
│   │   ├── menu/                 # CRUD + status habis item menu
│   │   ├── order/                # Pesanan, kode harian, status, total server
│   │   └── events/               # SSE GET /api/events (real-time)
│   ├── middleware/               # authenticate, RBAC (requireRoles), asyncHandler
│   └── lib/                      # Prisma singleton, HttpError
├── frontend/
│   └── src/
│       ├── api/client.ts         # Klien API, sesi, langganan SSE
│       ├── screens/              # LoginScreen, MenuScreen, OrdersScreen
│       └── App.tsx               # Routing sesi, tab Pesanan/Menu, header staf
├── tests/                        # Vitest (auth, menu, order, events, config, skema)
├── scripts/docker-entrypoint.sh
├── Dockerfile
└── docker-compose.yml
```

## Prasyarat

- Node.js >= 20
- PostgreSQL 15 (lokal) **atau** Docker

## Menjalankan Secara Lokal

```bash
# 1. Dependensi
npm install
npm run prisma:generate

# 2. Environment
cp .env.example .env          # isi DATABASE_URL & SESSION_SECRET

# 3. Database (pilih salah satu)
docker compose up -d db       # PostgreSQL via Docker
# atau gunakan PostgreSQL lokal sesuai DATABASE_URL di .env

npm run prisma:deploy         # terapkan migrasi
npm run prisma:seed           # isi outlet + akun staf demo

# 4. Backend (http://localhost:3000)
npm run dev

# 5. Frontend (terminal lain, http://localhost:5173)
cd frontend && npm install && npm run dev
```

### Akun Demo (hasil `npm run prisma:seed`)

Kata sandi default: `warungku123` (dapat diubah lewat `SEED_PASSWORD`).

| Email | Peran |
| --- | --- |
| `owner@warungku.com` | `OWNER` (Pemilik) |
| `kasir@warungku.com` | `CASHIER` (Kasir) |
| `dapur@warungku.com` | `KITCHEN` (Dapur) |

## Endpoint Tersedia

| Endpoint | Akses | Keterangan |
| --- | --- | --- |
| `GET /health` | Publik | Status backend + produk aktif |
| `POST /api/auth/login` | Publik | Login staf, token berlaku 12 jam |
| `GET /api/config` | Semua staf | Fitur aktif & pengaturan outlet |
| `GET /api/menu-items` | Semua staf | Daftar item menu |
| `POST /api/menu-items` | `OWNER` | Tambah item menu |
| `PATCH /api/menu-items/{id}` | `OWNER`, `CASHIER`* | Ubah item menu |
| `DELETE /api/menu-items/{id}` | `OWNER` | Hapus item menu (409 bila dipakai pesanan) |
| `GET /api/orders` | `OWNER`, `CASHIER` | Daftar pesanan; filter `?status=` dan `?date=YYYY-MM-DD` |
| `POST /api/orders` | `OWNER`, `CASHIER` | Buat pesanan; kanal harus aktif, total dihitung server, kode harian `A-001`… |
| `PATCH /api/orders/{id}` | `CASHIER` | Ganti item pesanan selama status `NEW` |
| `POST /api/orders/{id}/status` | `CASHIER`, `KITCHEN` | Alur `NEW → PREPARING → READY → COMPLETED` atau `CANCELLED` + alasan |
| `GET /api/events` | Semua staf | SSE real-time (`order.created`, `order.updated`, `order.status`) |

\* Kasir hanya boleh mengirim field `soldOut` (tandai habis/tersedia); field lain ditolak `403 FORBIDDEN`.

Catatan pesanan:

- Total selalu dihitung ulang di server dari harga katalog; klien tidak mengirim harga/total (`NFR-08`).
- Kode pesanan pendek berurutan per hari kalender UTC dan reset ke `A-001` pada hari berikutnya (`FR-ORD-02`); pembuatan bersamaan diserialisasi dengan advisory lock PostgreSQL.
- `KITCHEN` hanya dapat memajukan `NEW → PREPARING` dan `PREPARING → READY`; pembatalan hanya oleh `CASHIER` dari status `NEW`/`PREPARING` dengan `cancelReason` wajib.
- Item menu berstatus habis ditolak `409 MENU_ITEM_SOLD_OUT` (`FR-MENU-02`); opsi item (`optionChoiceIds`) baru didukung pada Fase 7.

Autentikasi memakai header `Authorization: Bearer <token>`. Contoh cepat:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"owner@warungku.com","password":"warungku123"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')

curl -s http://localhost:3000/api/menu-items -H "Authorization: Bearer $TOKEN"

curl -s -X POST http://localhost:3000/api/menu-items \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Nasi Goreng Spesial","price":25000}'

# Contoh pesanan (item menu id 1 harus tersedia)
curl -s -X POST http://localhost:3000/api/orders \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"channel":"TAKEAWAY","customerName":"Budi","items":[{"menuItemId":1,"quantity":2,"note":"tanpa bawang"}]}'

# Dengarkan event real-time (SSE)
curl -N http://localhost:3000/api/events -H "Authorization: Bearer $TOKEN"
```

## Frontend & Backend Dideploy Terpisah

Saat development, Vite mem-proxy `/api` dan `/health` ke `http://localhost:3000`
(`frontend/vite.config.ts`), sehingga URL relatif sudah cukup.

Bila frontend dan backend berada di origin berbeda (mis. frontend di Vercel/Netlify,
backend di Render/Cloud Run), frontend membutuhkan **origin backend saat build**:

```bash
cd frontend
cp .env.example .env     # isi VITE_API_BASE_URL
VITE_API_BASE_URL=https://warungku-api.example.com npm run build
```

- `VITE_API_BASE_URL` ditanam saat build (bukan runtime), jadi build ulang bila URL backend berubah.
- Nilai tanpa garis miring akhir; semua permintaan menjadi `https://warungku-api.example.com/api/...`.
- Di backend, atur `CORS_ORIGINS` ke origin frontend (pisahkan koma) agar browser diizinkan:
  `CORS_ORIGINS=https://warungku-web.example.com`. Default `*` mencerminkan origin peminta
  (cukup untuk pengembangan; sebaiknya dibatasi di production).
- Autentikasi memakai header Bearer (bukan cookie), sehingga tidak membutuhkan kredensial CORS.

Di antarmuka: buka http://localhost:5173, masuk dengan akun demo, lalu kelola menu
sesuai peran (Pemilik: tambah/ubah/hapus + tandai habis; Kasir: tandai habis;
Dapur: lihat saja).

## Varian Produk

Pilih varian dengan environment `PRODUCT` (nama file di `config/products/`) atau
`CONFIG_PATH` (path eksplisit).

| Preset | Kanal | Fitur menonjol |
| --- | --- | --- |
| `p1-warung-basic` | Bawa pulang | Tunai, bayar di awal |
| `p2-kafe-dinein` | Dine-in, bawa pulang | Manajemen meja, QR self-order, KDS, QRIS, bayar di akhir, loyalitas |
| `p3-cloud-kitchen` | Bawa pulang, pesan antar | KDS, QRIS + transfer bank, ekspor CSV, antarmuka Inggris |

## Validasi Konfigurasi (FR-CFG-01)

Saat startup, backend memvalidasi konfigurasi. Bila batasan lintas-pohon dilanggar,
aplikasi **berhenti dengan exit code 1** dan pesan yang jelas:

```text
[WarungKu] Konfigurasi produk tidak valid, aplikasi dihentikan:
- [C1] features.tableManagement: Kanal DINE_IN (makan di tempat) membutuhkan tableManagement=true.
```

Aturan yang diperiksa:

- **C1** — `DINE_IN` membutuhkan `tableManagement=true`
- **C2** — `qrSelfOrder=true` membutuhkan `DINE_IN` dan `tableManagement=true`
- **C3** — `paymentTiming=PAY_LATER` membutuhkan `DINE_IN`
- **C4** — `DELIVERY` tidak boleh digabung dengan `PAY_LATER`

## Pengujian

```bash
npm run typecheck        # TypeScript
npm test                 # Vitest (79 test)
npm run test:coverage    # dengan ambang cakupan (NFR-10)
npm run build            # kompilasi ke dist/
```

Cakupan saat ini: ~97% baris pada `config/`, `src/app.ts`, `src/middleware/`, `src/core/`.
Repositori Prisma diuji melalui CI (migrasi + seed ke PostgreSQL 15).

## Docker

```bash
docker compose up --build
```

Compose menjalankan PostgreSQL 15 + backend. Entrypoint menjalankan migrasi database,
seed akun demo (`SEED_DB=true`), lalu `/health` aktif di http://localhost:3000.
Frontend tetap dijalankan dengan `cd frontend && npm run dev`.

Di production, `SESSION_SECRET` wajib diisi; tanpa itu penerbitan token akan gagal.

## CI/CD

`.github/workflows/ci.yml` menjalankan:

1. **Backend** — `prisma validate`, `prisma generate`, `prisma migrate deploy`,
   `npm run prisma:seed` ke PostgreSQL 15, typecheck, test + coverage, build.
2. **Frontend** — install & build (termasuk typecheck).
3. **Docker** — build image.
4. **Deploy** — memicu `RENDER_DEPLOY_HOOK_URL` (opsional, hanya push ke `main`).

## Status Pengembangan

### Fase 1 — Fondasi (selesai)

- [x] Struktur proyek monolit modular (backend + frontend)
- [x] Skema Prisma 6 kelas domain inti + migrasi SQL
- [x] Pemuat & validator konfigurasi produk (C1–C4)
- [x] Docker, docker-compose, dan pipeline GitHub Actions

### Fase 2 — Autentikasi & Menu Dasar (selesai)

- [x] `POST /api/auth/login` dengan hash bcrypt dan sesi JWT 12 jam
- [x] Middleware autentikasi Bearer + RBAC `OWNER` / `CASHIER` / `KITCHEN`
- [x] `GET/POST/PATCH/DELETE /api/menu-items` sesuai hak akses
- [x] Seed outlet + 3 akun staf demo
- [x] UI login dan manajemen menu responsif per peran
- [x] Pengujian unit/API autentikasi, RBAC, dan menu (79 test)

### Fase 3 — Sistem Pemesanan & Alur Status Real-Time (selesai)

- [x] `GET/POST /api/orders` dengan validasi kanal aktif dan total dihitung server (`FR-ORD-01`, `NFR-08`)
- [x] Generator kode pendek harian yang reset tiap hari, aman untuk pembuatan bersamaan (`FR-ORD-02`)
- [x] `PATCH /api/orders/{id}` untuk mengubah item selama status `NEW` (`FR-ORD-04`)
- [x] `POST /api/orders/{id}/status` dengan transisi berurutan dan pembatalan beralasan (`FR-ORD-03`)
- [x] `GET /api/events` (SSE) menyiarkan perubahan pesanan ke semua layar staf (`NFR-02`)
- [x] UI pesanan (buat/ubah item, filter, aksi status, pembatalan) + papan dapur real-time
- [x] Pengujian API total server, validasi, kode harian, status/RBAC, dan SSE (total 116 test)
