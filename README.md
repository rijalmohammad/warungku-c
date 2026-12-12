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
| Frontend | React 19, Vite 7, Tailwind CSS 4 |
| Pengujian | Vitest, Supertest |
| Deployment | Docker, GitHub Actions (CI), cloud/staging via deploy hook |

## Struktur Proyek

```text
warungku-c/
├── config/                  # Definisi fitur produk + validator (FR-CFG-01)
│   ├── products/            # Preset konfigurasi P1, P2, P3
│   ├── loader.ts            # Pemuat konfigurasi (PRODUCT / CONFIG_PATH)
│   ├── types.ts             # Tipe ProductConfig
│   └── validator.ts         # Validasi struktur + batasan lintas-pohon C1–C4
├── prisma/                  # Skema domain inti + migrasi SQL
├── src/
│   ├── app.ts               # Pembangun aplikasi Express
│   ├── server.ts            # Bootstrap + validasi konfigurasi saat startup
│   └── lib/prisma.ts        # Singleton Prisma Client
├── frontend/                # SPA React (Vite + Tailwind)
├── tests/                   # Vitest (konfigurasi, API, skema)
├── scripts/                 # Entrypoint Docker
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
cp .env.example .env

# 3. Database (pilih salah satu)
docker compose up -d db        # PostgreSQL via Docker
# atau gunakan PostgreSQL lokal sesuai DATABASE_URL di .env

npm run prisma:deploy          # terapkan migrasi

# 4. Backend (http://localhost:3000)
npm run dev

# 5. Frontend (terminal lain, http://localhost:5173)
cd frontend && npm install && npm run dev
```

Endpoint yang tersedia pada fase ini:

| Endpoint | Keterangan |
| --- | --- |
| `GET /health` | Status backend + produk aktif |
| `GET /api/config` | Fitur aktif & pengaturan outlet |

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

Selain itu divalidasi: tipe boolean fitur, nilai enum kanal/metode pembayaran/bahasa,
duplikasi, serta kewajiban `CASH` sebagai metode pembayaran inti.

## Pengujian

```bash
npm run typecheck        # TypeScript
npm test                 # Vitest (46 test)
npm run test:coverage    # dengan ambang cakupan (NFR-10)
npm run build            # kompilasi ke dist/
```

Cakupan saat ini: `config/` dan `src/app.ts` ~98% baris.

## Docker

```bash
docker compose up --build
```

Compose menjalankan PostgreSQL 15 + backend (migrasi otomatis lewat entrypoint,
lalu `GET /health`).

## CI/CD

`.github/workflows/ci.yml` menjalankan:

1. **Backend** — `prisma validate`, `prisma generate`, `prisma migrate deploy`
   ke PostgreSQL 15, typecheck, test + coverage, build.
2. **Frontend** — install & build (termasuk typecheck).
3. **Docker** — build image.
4. **Deploy** — memicu `RENDER_DEPLOY_HOOK_URL` (opsional, hanya push ke `main`).

## Status Fase 1

- [x] Struktur proyek monolit modular (backend + frontend)
- [x] Skema Prisma untuk 6 kelas domain inti + migrasi SQL teruji di PostgreSQL 15
- [x] Pemuat & validator konfigurasi produk (C1–C4) + penghentian startup saat invalid
- [x] Endpoint dasar `GET /health` dan `GET /api/config`
- [x] SPA React membaca konfigurasi aktif
- [x] Pengujian Vitest/Supertest dan ambang cakupan
- [x] Dockerfile, docker-compose, dan pipeline GitHub Actions
