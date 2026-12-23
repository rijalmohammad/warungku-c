# Rancangan Spesifikasi REST API: WarungKu SPL

Dokumen ini mendefinisikan kontrak REST API untuk lini produk WarungKu. Semua endpoint menggunakan format JSON untuk request dan response. Nominal uang direpresentasikan sebagai **bilangan bulat (integer) dalam Rupiah (IDR)** tanpa desimal.

## 1. Konvensi Umum & Keamanan

* **Base URL:** `/api`
* **Format Request/Response:** `application/json`
* **Autentikasi:** 
  * Sebagian besar endpoint (kecuali `/api/auth/login` dan `/api/public/*`) memerlukan sesi staf yang valid. Token sesi berlaku 12 jam dan dikirim melalui header `Authorization: Bearer <token>`.
  * `POST /api/auth/login` mengembalikan `token` beserta profil staf (tanpa `passwordHash`). Kata sandi disimpan sebagai hash bcrypt.
  * **Kontrol Akses Berbasis Peran (RBAC):** Setiap endpoint membatasi akses berdasarkan peran (`OWNER`, `CASHIER`, `KITCHEN`) dan konfigurasi fitur aktif (`FR-CFG-02`, `FR-USR-02`). Jika fitur dinonaktifkan atau peran tidak sesuai, API mengembalikan status `404 Not Found` atau `403 Forbidden`.
* **Format Error Standar:**
  ```json
  {
    "error": "ORDER_NOT_PAID",
    "message": "Order belum dibayar"
  }
  ```
  *(Status HTTP error yang didukung: `400`, `401`, `403`, `404`, `409`)*

---

## 2. Rincian Endpoint API

### 2.1 Autentikasi & Konfigurasi Sistem (Inti)

#### `POST /api/auth/login`
* **Deskripsi:** Autentikasi staf dan memulai sesi login (`FR-USR-01`).
* **Akses:** Publik (Staf)
* **Request Body:**
  ```json
  {
    "email": "kasir@warungku.com",
    "password": "rahasiaPassword"
  }
  ```
* **Response (`200 OK`):**
  ```json
  {
    "token": "sess_abc123xyz",
    "staff": {
      "id": 1,
      "name": "Budi Kasir",
      "email": "kasir@warungku.com",
      "roles": ["CASHIER"]
    }
  }
  ```

#### `GET /api/config`
* **Deskripsi:** Mengambil daftar fitur yang aktif dan pengaturan outlet agar frontend mengetahui menu, layar, dan fungsionalitas yang harus ditampilkan (`FR-CFG-02`).
* **Akses:** Semua Staf yang sudah login
* **Response (`200 OK`):**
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
    },
    "outlet": {
      "name": "Kafe Bahagia",
      "address": "Jl. Merdeka No. 10",
      "qrisImage": "/uploads/qris.png",
      "bankAccount": "BCA 1234567890"
    }
  }
  ```

---

### 2.2 Manajemen Menu & Katalog (Inti & Fitur Opsional)

#### `GET /api/menu-items`
* **Deskripsi:** Mendapatkan daftar seluruh item menu outlet.
* **Akses:** Semua Staf

#### `POST /api/menu-items`
* **Deskripsi:** Menambahkan item menu baru (`FR-MENU-01`).
* **Akses:** Pemilik (`OWNER`)
* **Request Body:**
  ```json
  {
    "name": "Nasi Goreng Spesial",
    "price": 25000,
    "description": "Nasi goreng dengan telor dan ayam",
    "photoUrl": "https://example.com/nasigoreng.jpg"
  }
  ```

#### `PATCH /api/menu-items/{id}`
* **Deskripsi:** Mengubah detail item menu atau menandai status habis/tersedia (`FR-MENU-01`, `FR-MENU-02`).
* **Akses:** Pemilik (ubah semua), Kasir (hanya tandai habis)
* **Request Body:**
  ```json
  {
    "soldOut": true
  }
  ```
* **Catatan:** Field yang dikirim Kasir selain `soldOut` ditolak dengan `403 FORBIDDEN`. Field `description`/`photoUrl` dapat diisi `null` untuk mengosongkan.

#### `DELETE /api/menu-items/{id}`
* **Deskripsi:** Menghapus item menu (`FR-MENU-01`).
* **Akses:** Pemilik (`OWNER`)
* **Response (`204 No Content`):** Tanpa body.
* **Error:** `404 MENU_ITEM_NOT_FOUND` bila item tidak ada; `409 MENU_ITEM_IN_USE` bila item sudah dipakai pada pesanan.

#### `GET, POST /api/categories` *(Fitur: Kategori Menu)*
* **Deskripsi:** Melihat atau membuat kategori menu (`FR-MENU-03`).
* **Akses:** Baca: Semua Staf, Tulis: Pemilik

#### `GET, POST /api/menu-items/{id}/option-groups` *(Fitur: Opsi Item)*
* **Deskripsi:** Mengelola grup opsi (misal: "Level Pedas") dan pilihan opsi (misal: "Level 3", tambah Rp3.000) (`FR-MENU-04`).
* **Akses:** Baca: Semua Staf, Tulis: Pemilik

---

### 2.3 Pemesanan & Operasional (Inti, Meja, Dapur)

#### `GET /api/orders`
* **Deskripsi:** Melihat daftar pesanan, diurutkan dari yang terbaru (`createdAt` lalu `id` menurun).
* **Akses:** `OWNER`, `CASHIER`
* **Query (opsional):**
  * `status` — salah satu `NEW`, `PREPARING`, `READY`, `COMPLETED`, `CANCELLED`.
  * `date` — tanggal kalender UTC berformat `YYYY-MM-DD`.
* **Response (`200 OK`):** Array objek pesanan lengkap (lihat contoh respons `POST` di bawah).
* **Error:** `400 VALIDATION_ERROR` bila query tidak valid (termasuk parameter ganda).

#### `POST /api/orders`
* **Deskripsi:** Membuat pesanan baru dari sisi kasir. Kanal harus termasuk `features.channels` pada konfigurasi produk aktif (`FR-ORD-01`). Total **selalu dihitung server** dari harga katalog saat pesanan dibuat; klien tidak boleh mengirim harga/total (`NFR-08`). Kode pesanan pendek dibuat otomatis dan berurutan per hari UTC lalu reset esok harinya, mis. `A-001`, `A-002`, `A-023` (`FR-ORD-02`). Item menu yang `soldOut` ditolak (`FR-MENU-02`).
* **Akses:** `OWNER`, `CASHIER`
* **Request Body (Contoh - Pesanan Bawa Pulang):**
  ```json
  {
    "channel": "TAKEAWAY",
    "customerName": "Budi",
    "items": [
      { "menuItemId": 12, "quantity": 2, "note": "tanpa bawang" },
      { "menuItemId": 5, "quantity": 1 }
    ]
  }
  ```
  * `channel` wajib salah satu `DINE_IN`, `TAKEAWAY`, `DELIVERY` dan harus aktif pada produk.
  * `customerName` dan `note` opsional (`string` atau `null`); spasi saja dinormalisasi menjadi `null`.
  * `quantity` wajib bilangan bulat `>= 1`.
  * `optionChoiceIds` belum didukung sampai modul opsi item (Fase 7); boleh dihilangkan atau berisi array kosong `[]`.
  * Field lain di luar `channel`, `customerName`, `items`, `menuItemId`, `quantity`, `note`, `optionChoiceIds` ditolak.
* **Response (`201 Created`):**
  ```json
  {
    "id": 418,
    "code": "A-023",
    "status": "NEW",
    "channel": "TAKEAWAY",
    "customerName": "Budi",
    "cancelReason": null,
    "total": 47000,
    "items": [
      {
        "id": 901,
        "menuItemId": 12,
        "menuItemName": "Nasi Goreng Spesial",
        "quantity": 2,
        "unitPrice": 21000,
        "note": "tanpa bawang"
      },
      {
        "id": 902,
        "menuItemId": 5,
        "menuItemName": "Es Teh Manis",
        "quantity": 1,
        "unitPrice": 5000,
        "note": null
      }
    ],
    "createdAt": "2026-12-12T10:00:00.000Z",
    "updatedAt": "2026-12-12T10:00:00.000Z"
  }
  ```
* **Error:** `400 CHANNEL_NOT_AVAILABLE` (kanal tidak aktif pada produk), `400 VALIDATION_ERROR`, `400 ORDER_TOTAL_TOO_LARGE`, `404 MENU_ITEM_NOT_FOUND`, `409 MENU_ITEM_SOLD_OUT`.

#### `PATCH /api/orders/{id}`
* **Deskripsi:** Mengganti seluruh item pesanan selama status masih `NEW` (`FR-ORD-04`). Total dihitung ulang di server dengan aturan yang sama seperti `POST`. Kode pesanan tidak berubah.
* **Akses:** `CASHIER`
* **Request Body:**
  ```json
  {
    "items": [
      { "menuItemId": 5, "quantity": 3, "note": "es sedikit" }
    ]
  }
  ```
* **Response (`200 OK`):** Objek pesanan terbaru (bentuk sama dengan respons `POST`).
* **Error:** `404 ORDER_NOT_FOUND`, `409 ORDER_NOT_EDITABLE` (status bukan `NEW`), serta error validasi/item yang sama dengan `POST`.

#### `POST /api/orders/{id}/status`
* **Deskripsi:** Memajukan status pesanan secara berurutan `NEW` $\rightarrow$ `PREPARING` $\rightarrow$ `READY` $\rightarrow$ `COMPLETED`, atau membatalkan pesanan menjadi `CANCELLED` (`FR-ORD-03`, `FR-KDS-02`).
  * Transisi yang diizinkan: `NEW → PREPARING`, `NEW → CANCELLED`, `PREPARING → READY`, `PREPARING → CANCELLED`, `READY → COMPLETED`. Status `COMPLETED`/`CANCELLED` bersifat final.
  * `KITCHEN` hanya boleh mengirim `status` `PREPARING` atau `READY`.
  * Pembatalan hanya boleh dilakukan `CASHIER`, dari status `NEW` atau `PREPARING`, dengan `cancelReason` teks tidak kosong. `cancelReason` harus `null`/tidak dikirim untuk transisi non-pembatalan.
* **Akses:** `CASHIER`, `KITCHEN`
* **Request Body:**
  ```json
  {
    "status": "PREPARING",
    "cancelReason": null
  }
  ```
  Contoh pembatalan:
  ```json
  {
    "status": "CANCELLED",
    "cancelReason": "Pelanggan batal"
  }
  ```
* **Response (`200 OK`):** Objek pesanan terbaru dengan `status` (dan `cancelReason` bila dibatalkan) yang sudah diperbarui.
* **Error:** `400 VALIDATION_ERROR`, `403 FORBIDDEN` (peran/status yang tidak diizinkan untuk peran tersebut), `404 ORDER_NOT_FOUND`, `409 INVALID_STATUS_TRANSITION`.

#### `GET, POST /api/tables` *(Fitur: Manajemen Meja)*
* **Deskripsi:** Melihat daftar meja beserta status okupansinya (`FR-TBL-01`, `FR-TBL-02`).
* **Akses:** Baca: Kasir/Semua Staf, Tulis: Pemilik

---

### 2.4 Pemesanan Mandiri Publik (`/api/public/*`) *(Fitur: Pesan Mandiri QR)*

#### `GET /api/public/tables/{token}/menu`
* **Deskripsi:** Menampilkan menu publik khusus untuk meja yang diidentifikasi melalui token QR unik (`FR-QR-02`).
* **Akses:** Publik (Pelanggan tanpa login)

#### `POST /api/public/tables/{token}/orders`
* **Deskripsi:** Mengirimkan pesanan mandiri oleh pelanggan dari meja mereka (`FR-QR-02`). Pesanan otomatis berkanal `DINE_IN` dan terhubung ke meja terkait.
* **Akses:** Publik
* **Request Body:**
  ```json
  {
    "customerName": "Siti",
    "items": [
      { "menuItemId": 3, "quantity": 1 }
    ]
  }
  ```

---

### 2.5 Pembayaran & Loyalitas (Inti & Poin Loyalitas)

#### `POST /api/orders/{id}/payments`
* **Deskripsi:** Mencatat pembayaran pesanan menggunakan metode yang aktif (`CASH`, `QRIS`, `BANK_TRANSFER`) (`FR-PAY-01` s.d. `FR-PAY-04`).
* **Akses:** Kasir
* **Request Body (Contoh Tunai):**
  ```json
  {
    "method": "CASH",
    "amount": 50000,
    "cashReceived": 50000
  }
  ```
* **Response (`200 OK`):**
  ```json
  {
    "paymentId": 102,
    "change": 13000,
    "paid": true
  }
  ```

#### `GET /api/customers?phone=` *(Fitur: Poin Loyalitas)*
* **Deskripsi:** Mencari data pelanggan berdasarkan nomor telepon untuk pengecekan dan penukaran poin (`FR-LOY-01`).
* **Akses:** Kasir

---

### 2.6 Pelaporan, Ekspor, & Real-Time Events

#### `GET /api/reports/sales?from=&to=`
* **Deskripsi:** Mengambil ringkasan laporan penjualan harian dalam rentang tanggal tertentu (jumlah pesanan, total pendapatan, per metode pembayaran, per kanal, dan 5 item terlaris) (`FR-REP-01`, `FR-REP-02`).
* **Akses:** Pemilik (`OWNER`)

#### `GET /api/reports/orders.csv?from=&to=` *(Fitur: Ekspor CSV)*
* **Deskripsi:** Mengunduh data seluruh pesanan dalam bentuk file CSV (`FR-REP-03`).
* **Akses:** Pemilik

#### `GET /api/events`
* **Deskripsi:** Aliran Server-Sent Events (SSE) untuk menyampaikan perubahan status pesanan dan notifikasi pesanan mandiri baru secara *real-time* ke semua layar staf (kasir dan dapur) dalam waktu $<5$ detik (`NFR-02`).
* **Akses:** Semua Staf (`OWNER`, `CASHIER`, `KITCHEN`)
* **Header Respons:** `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache`, `Connection: keep-alive`.
* **Format Aliran:**
  * Saat terhubung server mengirim komentar `: connected`.
  * Setiap perubahan dikirim sebagai blok SSE:
    ```text
    event: order.status
    data: {"type":"order.status","order":{...},"previousStatus":"NEW","emittedAt":"2026-12-12T10:01:00.000Z"}
    ```
  * Tipe event: `order.created` (pesanan baru), `order.updated` (item pesanan diubah), `order.status` (perubahan status; menyertakan `previousStatus`).
  * Server mengirim komentar heartbeat `: ping` setiap 15 detik agar koneksi tidak diputus proxy.
* **Error:** `401 UNAUTHENTICATED` bila token sesi tidak dikirim/tidak valid.
