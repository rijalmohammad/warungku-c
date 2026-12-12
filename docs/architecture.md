# Dokumen Arsitektur: Lini Produk Perangkat Lunak (SPL) WarungKu

## 1. Pendahuluan & Ringkasan

### 1.1 Tujuan
Dokumen ini menetapkan arsitektur perangkat lunak untuk **WarungKu**, sebuah lini produk perangkat lunak (*Software Product Line*, SPL) yang menghasilkan aplikasi web kustom untuk usaha kuliner kecil di Indonesia (warung, kafe, dan dapur pesan antar). Dokumen ini menjembatani spesifikasi kebutuhan dalam `docs/SRS.pdf` dengan panduan implementasi teknis, merinci bagaimana aset inti dan fitur opsional disusun, dikonfigurasi, dan dideploy.

### 1.2 Tujuan & Batasan Arsitektur
* **Pendekatan Lini Produk (SPL):** Satu basis kode menghasilkan berbagai varian produk (misalnya P1 Warung Basic, P2 Kafe Dine-in, P3 Cloud Kitchen) yang ditentukan sepenuhnya melalui file konfigurasi produk.
* **Monolit Modular (*Modular Monolith*):** Dirancang agar cukup sederhana untuk diselesaikan oleh tim mahasiswa dalam satu semester, namun tetap memisahkan domain inti dari modul fitur opsional secara ketat (NFR-09).
* **Penyebaran Mandiri per Outlet (*Single-Tenant* di Cloud):** Setiap outlet mengoperasikan instans backend dan database terkelola sendiri di cloud (tidak memerlukan server lokal di outlet).
* **Keselarasan Teknologi:** Menggunakan TypeScript di sisi frontend (React, Vite, Tailwind CSS) maupun backend (Node.js 20 LTS, Express, Prisma ORM, PostgreSQL 15).

---

## 2. Arsitektur Tingkat Tinggi Sistem

WarungKu menggunakan arsitektur klien-server **Monolit Modular** dengan pemisahan tugas yang jelas, serta mendukung pembaruan waktu nyata (*real-time*) melalui Server-Sent Events (SSE).

```
 ┌──────────────────────────────────────────────────────────────┐
 │                      PERANGKAT KLIEN                         │
 │  ┌────────────────────────┐      ┌────────────────────────┐  │
 │  │ Browser Staf (SPA)     │      │ QR Pelanggan (Ponsel)  │  │
 │  │ (React + Tailwind)     │      │ (Fitur Opsional)       │  │
 │  └───────────┬────────────┘      └───────────┬────────────┘  │
 └──────────────┼───────────────────────────────┼───────────────┘
                │ HTTPS                         │ HTTPS
                ▼                               ▼
 ┌──────────────────────────────────────────────────────────────┐
 │                      CLOUD BACKEND (Node.js)                 │
 │  ┌────────────────────────────────────────────────────────┐  │
 │  │                 Router REST API Express                │  │
 │  ├────────────────────────────────────────────────────────┤  │
 │  │              Mesin Validator Konfigurasi               │  │
 │  ├──────────────────┬─────────────────┬───────────────────┤  │
 │  │   Modul Inti     │  Modul Opsional │ Lapisan Middleware│  │
 │  │  (Menu, Pesanan, │  (Loyalitas, KDS,│ (Auth, RBAC,      │  │
 │  │   Pembayaran)    │   QR Self-Order)│ Pelokalan/i18n)   │  │
 │  └──────────┬───────┴─────────────────┴─────────┬───────────┘  │
 └─────────────┼───────────────────────────────────┼──────────────┘
               │ Prisma ORM                        │ Server-Sent Events
               ▼                                   ▼
 ┌───────────────────────────┐         ┌────────────────────────┐
 │      PostgreSQL 15        │         │   Siaran Waktu Nyata   │
 │      Database Terkelola   │         │   (/api/events - SSE)  │
 └───────────────────────────┘         └────────────────────────┘
```

---

## 3. Variabilitas Lini Produk & Manajemen Konfigurasi

### 3.1 Model Fitur & Batasan
Lini produk ini mendukung 27 fitur berdasarkan notasi FODA:
* **Wajib (Inti):** Item menu, pemesanan dasar, pembayaran tunai, laporan penjualan, manajemen pengguna, dan validator konfigurasi.
* **Fitur Opsional:** Kategori menu, opsi item, manajemen meja, pesan mandiri QR, sistem layar dapur (KDS), pembayaran QRIS/transfer bank, poin loyalitas, ekspor CSV, dan pelokalan Bahasa Inggris.
* **Aturan Lintas-Pohon (`FR-CFG-01`):**
  1. `C1`: Makan di Tempat membutuhkan Manajemen Meja (`DineIn $\rightarrow$ TableManagement`)
  2. `C2`: Pesan Mandiri QR membutuhkan Makan di Tempat (`QRSelfOrder $\rightarrow$ DineIn`)
  3. `C3`: Bayar di Akhir membutuhkan Makan di Tempat (`PayLater $\rightarrow$ DineIn`)
  4. `C4`: Pesan Antar tidak boleh bersama Bayar di Akhir ($\neg(\text{Delivery} \land \text{PayLater})$)

### 3.2 File Konfigurasi (`config.json`)
Saat aplikasi dinyalakan, backend membaca file konfigurasi JSON. Jika konfigurasi melanggar aturan lintas-pohon apa pun, aplikasi akan berhenti berjalan dan memberikan pesan kesalahan yang jelas.

```json
{
  "product": "Kafe Dine-in",
  "features": {
    "menuCategories": true,
    "itemOptions": true,
    "channels": ["DINE_IN", "TAKEAWAY"],
    "tableManagement": true,
    "qrSelfOrder": true,
    "kitchenDisplay": true,
    "paymentMethods": ["CASH", "QRIS"],
    "paymentTiming": "PAY_LATER",
    "loyaltyPoints": true,
    "csvExport": false,
    "language": "id"
  }
}
```

---

## 4. Arsitektur Model Domain

Skema database dipetakan langsung dari 13 kelas domain (7 di antaranya diaktifkan secara kondisional melalui *feature flags*):

```
                       ┌──────────────┐
                       │    Outlet    │
                       └──────┬───────┘
                              │ 1
                              ├──────────────────────────┐
                              │ 1                        │ 1
                       ┌──────┴───────┐           ┌──────┴───────┐
                       │    Staff     │           │   Category   │
                       └──────────────┘           └──────┬───────┘
                                                         │ 1
                              ┌──────────────┐           │ *
                              │ DiningTable  │           ┌──────┴───────┐
                              │ (Opsional)   │           │   MenuItem   │
                              └──────┬───────┘           └──────┬───────┘
                                     │ 0..1                     │ 1
                                     │                          │ *
┌──────────────┐      ┌──────────────┴───────┐    ┌─────────────┴───────┐
│ DeliveryInfo │      │        Order         │    │      OrderItem      │
│ (Opsional)   │0..1  │                      │    └─────────────┬───────┘
└──────────────┘      └──────┬───────────────┘                  │ *
                             │ 1                                │ 1..*
                      ┌──────┴───────┐                   ┌──────┴───────┐
                      │   Payment    │                   │ OptionGroup  │
                      └──────────────┘                   │ (Opsional)   │
                                                         └──────┬───────┘
                                                                │ 1
                                                                │ *
┌──────────────┐      ┌──────────────┐                   ┌──────┴───────┐
│  PointEntry  │ *    │   Customer   │                   │ OptionChoice │
│ (Opsional)   ├──────┤ (Opsional)   │                   │ (Opsional)   │
└──────────────┘      └──────────────┘                   └──────────────┘
```

---

## 5. Struktur Direktori Modular

Untuk menjaga pemisahan tugas dan menghindari kode kondisional yang berantakan (*if-else* yang tersebar di mana-mana, sesuai `NFR-09`), basis kode dibagi menjadi modul inti dan modul fitur:

```text
warungku-c/
├── config/                  # Definisi fitur produk dan logika validator
├── prisma/                  # Skema dan migrasi Prisma ORM
├── src/
│   ├── core/                # Logika domain inti (Menu, Pesanan, Pembayaran, Pengguna)
│   │   ├── controllers/
│   │   ├── services/
│   │   └── routes/
│   ├── modules/             # Modul fitur opsional (NFR-09)
│   │   ├── dining-table/    # Manajemen meja & routing token QR
│   │   ├── qr-self-order/   # Endpoint pemesanan publik pelanggan
│   │   ├── kitchen-display/ # Event KDS waktu nyata & pembaruan status
│   │   ├── loyalty/         # Pelacakan & penukaran poin pelanggan
│   │   └── csv-export/      # Generator laporan pesanan CSV
│   ├── middleware/          # Otentikasi, RBAC, penanganan error, pelokalan
│   ├── app.ts               # Pembangun aplikasi Express yang digerakkan config.json
│   └── server.ts            # Bootstrap aplikasi & validasi saat startup
├── frontend/                # Klien SPA React
│   ├── src/
│   │   ├── components/      # Komponen UI & tata letak responsif (360px+)
│   │   ├── screens/         # 10 layar dinamis yang mengikuti feature flags
│   │   ├── api/             # Klien REST API & listener event SSE
│   │   └── i18n/            # File pelokalan bahasa (id, en)
└── tests/                   # Pengujian unit/API Vitest & suite E2E Playwright
```

---

## 6. Antarmuka Eksternal & Arsitektur API

### 6.1 Kontrol Akses Berbasis Peran (RBAC) & Endpoint
* **Otentikasi:** Token stateless atau cookie sesi aman (`POST /api/auth/login`, masa berlaku 12 jam).
* **Sinkronisasi Konfigurasi:** Frontend mengambil data dari `GET /api/config` saat dimuat untuk menampilkan menu, layar, dan navigasi yang diaktifkan secara dinamis (`FR-CFG-02`).
* **Sinkronisasi Waktu Nyata:** `GET /api/events` menyediakan aliran Server-Sent Events (SSE) untuk pembaruan instan pada layar dapur dan status pesanan di semua layar staf yang terbuka dalam waktu 5 detik (`NFR-02`).

### 6.2 Ringkasan Endpoint REST Utama
| Metode & Path | Kegunaan | Peran yang Diizinkan | Ketergantungan Fitur |
| :--- | :--- | :--- | :--- |
| `POST /api/auth/login` | Login dan memulai sesi staf | Publik | Inti |
| `GET /api/config` | Memuat fitur aktif & pengaturan outlet | Semua Staf | Inti |
| `GET, POST /api/orders` | Melihat atau membuat pesanan | Kasir | Inti |
| `POST /api/orders/{id}/status` | Memajukan status atau membatalkan pesanan | Kasir / Dapur | Inti |
| `POST /api/orders/{id}/payments`| Mencatat pembayaran (Tunai/QRIS/Transfer) | Kasir | Inti / Metode Pembayaran |
| `GET /api/events` | Aliran event waktu nyata (SSE) | Semua Staf | Inti |
| `GET /api/public/tables/{token}/menu` | Menu publik untuk QR meja | Publik | Pesan Mandiri QR |
| `POST /api/public/tables/{token}/orders`| Mengirim pesanan mandiri meja | Publik | Pesan Mandiri QR |
| `GET /api/reports/orders.csv` | Mengekspor pesanan ke file CSV | Pemilik | Ekspor CSV |

---

## 7. Arsitektur Non-Fungsional & Verifikasi

| ID Kebutuhan | Kategori | Target / Standar | Cara Verifikasi |
| :--- | :--- | :--- | :--- |
| **NFR-01** | Kinerja | Membuka layar staf & menyimpan pesanan $< 1$ detik (persentil ke-95) dengan 300 pesanan/hari. | Uji beban dengan data contoh. |
| **NFR-02** | Kinerja | Perubahan status sampai ke semua layar $< 5$ detik. | Uji dengan dua browser. |
| **NFR-05** | Keandalan | Tahan terhadap gangguan koneksi singkat hingga 30 detik. | Uji dengan pembatasan jaringan. |
| **NFR-06** | Keamanan | Enskripsi sandi bcrypt/argon2, akses via HTTPS, sesi berakhir dalam 12 jam. | Tinjauan kode (*code review*). |
| **NFR-09** | Pemeliharaan | Fitur opsional terisolasi di modul mandiri (tidak ada pengecekan `if` yang tersebar). | Tinjauan kode. |
| **NFR-10** | Pengujian | Cakupan baris kode inti minimal 70%; pengujian otomatis untuk setiap kebutuhan Must. | Laporan CI. |
| **NFR-11** | Deployment | Deploy otomatis ke cloud via GitHub Actions & Docker Compose (`docker-compose.up`). | Uji deploy ke lingkungan staging. |
