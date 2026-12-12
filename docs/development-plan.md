# Rencana Pengembangan Bertahap (Phased Development Plan) WarungKu SPL

Dokumen ini mendefinisikan strategi dan tahapan pengembangan bertahap (*phased development*) untuk lini produk perangkat lunak WarungKu. Setiap fase mencakup cakupan fungsional, integrasi fitur variasi, serta strategi pengujian dan validasi untuk memastikan kualitas sistem tetap terjaga.

---

## 1. Ikhtisar Metodologi & Pengujian Berkelanjutan

Pengembangan WarungKu mengikuti pendekatan **Monolit Modular** dengan prinsip Lini Produk Perangkat Lunak (*Software Product Line*, SPL). Pengujian dan validasi tidak dilakukan di akhir saja, melainkan diintegrasikan ke dalam setiap fase untuk menjamin kepatuhan terhadap batasan model fitur (`FR-CFG-01`) dan kebutuhan non-fungsional (`NFR-01` s.d. `NFR-12`).

* **Validasi Konfigurasi Saat Startup:** Setiap kali backend dinyalakan, mesin validator memeriksa file konfigurasi (`config.json`) terhadap aturan lintas-pohon (`C1` s.d. `C4`). Jika konfigurasi tidak valid, sistem menolak untuk berjalan.
* **Pengujian Otomatis:** Menggunakan **Vitest** untuk uji unit/API dan **Playwright** untuk uji *end-to-end* (E2E) bergaya Gherkin (bahasa Indonesia).

---

## 2. Rincian Fase Pengembangan (8 Iterasi @ 2 Minggu)

### Fase 1: Persiapan, Infrastruktur Inti, & Pemodelan Domain (Iterasi 1)
* **Fokus:** Menyiapkan kerangka kerja monolit modular, pipeline CI/CD, deployment ke cloud, dan skema database inti.
* **Cakupan Tugas:**
  1. Inisialisasi repositori proyek (Node.js/Express untuk backend, React/Vite/Tailwind untuk frontend).
  2. Konfigurasi pipeline CI/CD (GitHub Actions) untuk otomatisasi *build* dan *deploy* ke cloud (Google Cloud Run / Render) dengan target lingkungan terisolasi (`NFR-11`).
  3. Pembuatan skema database PostgreSQL 15 menggunakan Prisma ORM untuk 6 kelas inti (`Outlet`, `Staff`, `MenuItem`, `Order`, `OrderItem`, `Payment`).
  4. Implementasi mesin pemuat dan validator konfigurasi (`FR-CFG-01`).
* **Pengujian & Validasi:**
  * Uji migrasi database dan validasi relasi kelas inti.
  * Uji unit otomatis untuk mesin validator konfigurasi terhadap aturan lintas-pohon.

### Fase 2: Autentikasi Staf & Pengelolaan Menu Dasar (Iterasi 2)
* **Fokus:** Membangun fondasi manajemen akses dan katalog produk minimum.
* **Cakupan Tugas:**
  1. Implementasi sistem autentikasi staf (`POST /api/auth/login`) dengan enkripsi password `bcrypt`/`argon2` dan sesi berdurasi 12 jam (`FR-USR-01`, `NFR-06`).
  2. Implementasi Kontrol Akses Berbasis Peran (RBAC) untuk `OWNER`, `CASHIER`, dan `KITCHEN` (`FR-USR-02`).
  3. Pembuatan API dan antarmuka manajemen menu dasar (`FR-MENU-01`, `FR-MENU-02`): membuat, mengubah, menghapus item menu, serta menandai item habis/tersedia.
* **Pengujian & Validasi:**
  * Uji unit dan API untuk otentikasi serta otorisasi RBAC.
  * Tinjauan kode (*code review*) keamanan sandi dan pembatasan endpoint.

### Fase 3: Sistem Pemesanan & Alur Status Real-Time (Iterasi 3)
* **Fokus:** Mengaktifkan pencatatan transaksi pesanan oleh kasir dan pembaruan layar secara langsung.
* **Cakupan Tugas:**
  1. Implementasi pembuatan pesanan (`GET/POST /api/orders`) dengan dukungan kanal aktif dan penghitungan total otomatis (`FR-ORD-01` s.d. `FR-ORD-04`).
  2. Pembuatan generator kode pendek harian yang mereset setiap hari (`Order.code`, misal: `A-023`).
  3. Implementasi endpoint alur status pesanan (`POST /api/orders/{id}/status`) dari `NEW` $\rightarrow$ `PREPARING` $\rightarrow$ `READY` $\rightarrow$ `COMPLETED` serta pembatalan pesanan dengan alasan.
  4. Implementasi Server-Sent Events (`GET /api/events`) untuk sinkronisasi pembaruan status ke seluruh layar staf dalam waktu $<5$ detik (`NFR-02`).
* **Pengujian & Validasi:**
  * Uji integrasi API untuk perhitungan total pesanan di server (`NFR-08`).
  * Pengujian multi-browser untuk memverifikasi propagasi status real-time via SSE (`NFR-02`).

### Fase 4: Pembayaran, Pelaporan Dasar, & Rilis Produk P1 (Iterasi 4)
* **Fokus:** Menyelesaikan siklus transaksi finansial pertama dan meluncurkan produk **P1 (Warung Basic)**.
* **Cakupan Tugas:**
  1. Implementasi pencatatan pembayaran tunai (`FR-PAY-02`) beserta penghitungan uang kembalian.
  2. Implementasi aturan pembayaran awal (`FR-PAY-05`).
  3. Pembuatan fitur struk digital (`FR-PAY-07`) dan laporan penjualan harian (`FR-REP-01`, `FR-REP-02`).
* **Pengujian & Validasi:**
  * Uji otomatis E2E (Playwright) menggunakan skenario Gherkin untuk pembayaran tunai dan validasi "order belum dibayar" (`FR-PAY-02`, `FR-PAY-05`).
  * Verifikasi fungsionalitas penuh untuk rilis produk **P1 (Warung Basic)**.

### Fase 5: Perluasan Kanal, Manajemen Meja, & Bayar di Akhir (Iterasi 5)
* **Fokus:** Menambahkan fleksibilitas operasional restoran berskala duduk.
* **Cakupan Tugas:**
  1. Implementasi fitur opsional **Manajemen Meja** (`FR-TBL-01`, `FR-TBL-02`, kelas `DiningTable`) dan relasi pesanan makan di tempat (`FR-ORD-05`).
  2. Implementasi kanal **Bawa Pulang** (`FR-ORD-06`) dan **Pesan Antar** (`FR-ORD-07`, kelas `DeliveryInfo`).
  3. Implementasi aturan waktu bayar alternatif **Bayar di Akhir** (`FR-PAY-06`) beserta validasi batasan lintas-pohon (`C1`, `C3`).
* **Pengujian & Validasi:**
  * Uji validasi aturan lintas-pohon (memastikan *Bayar di Akhir* dan *Makan di Tempat* terikat dengan benar).
  * Pengujian ketahanan koneksi singkat (*network throttling* / `NFR-05`).

### Fase 6: Layar Dapur & Pemesanan Mandiri QR, Rilis Produk P2 (Iterasi 6)
* **Fokus:** Mengoptimalkan alur dapur dan otomatisasi pesanan mandiri, serta meluncurkan produk **P2 (Kafe Dine-in)**.
* **Cakupan Tugas:**
  1. Implementasi fitur **Layar Dapur / KDS** (`FR-KDS-01`, `FR-KDS-02`) untuk menampilkan antrean pesanan berdasarkan waktu terlama.
  2. Implementasi fitur **Pesan Mandiri QR** (`FR-QR-01` s.d. `FR-QR-03`): pencetakan token QR meja dan halaman menu publik pelanggan (`/api/public/tables/{token}/menu`).
  3. Validasi aturan lintas-pohon `C2` (Pesan Mandiri QR membutuhkan Makan di Tempat).
* **Pengujian & Validasi:**
  * Uji keamanan API publik pesan mandiri QR untuk memastikan pelanggan hanya dapat mengakses meja mereka sendiri (`NFR-07`).
  * Verifikasi fungsionalitas penuh untuk rilis produk **P2 (Kafe Dine-in)**.

### Fase 7: Fitur Variabel Tambahan & Rilis Produk P3 (Iterasi 7)
* **Fokus:** Memperkaya opsi kustomisasi lanjutan dan meluncurkan produk **P3 (Cloud Kitchen)**.
* **Cakupan Tugas:**
  1. Implementasi modul opsional **Kategori Menu** (`FR-MENU-03`) dan **Opsi Item/Grup Opsi** (`FR-MENU-04`, kelas `OptionGroup` & `OptionChoice`).
  2. Integrasi metode pembayaran opsional **QRIS** (`FR-PAY-03`) dan **Transfer Bank** (`FR-PAY-04`).
  3. Implementasi modul **Poin Loyalitas** (`FR-LOY-01` s.d. `FR-LOY-03`, kelas `Customer` & `PointEntry`) dan **Ekspor CSV** (`FR-REP-03`).
  4. Implementasi pelokalan bahasa antarmuka (Bahasa Indonesia & Inggris via `FR-CFG-03`, `NFR-12`).
* **Pengujian & Validasi:**
  * Tinjauan kode modular (`NFR-09`) untuk memastikan fitur opsional terisolasi dengan benar dan tidak mencemari kode inti.
  * Verifikasi fungsionalitas penuh untuk rilis produk **P3 (Cloud Kitchen)**.

### Fase 8: Pengujian Menyeluruh Lini Produk & Demo Akhir (Iterasi 8)
* **Fokus:** Jaminan kualitas (*Quality Assurance*), pengujian integrasi lini produk, dan perbaikan akhir.
* **Cakupan Tugas:**
  1. Menjalankan seluruh rangkaian uji otomatis pada ketiga konfigurasi produk (P1, P2, P3).
  2. Memverifikasi seluruh target kebutuhan non-fungsional (`NFR-01` s.d. `NFR-12`), termasuk uji beban (*load testing*) dan uji kegunaan (*usability testing*).
  3. Perbaikan bug, penyempurnaan antarmuka responsif seluler (`NFR-04`), dan demonstrasi sistem akhir.
* **Pengujian & Validasi:**
  * Pemeriksaan laporan cakupan baris kode minimal 70% untuk logika inti (`NFR-10`).
  * Validasi laporan CI/CD dari seluruh skenario pengujian sukses.
