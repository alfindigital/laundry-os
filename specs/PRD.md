# Product Requirements Document (PRD) — Laundry OS

> **Tujuan:** Menjawab pertanyaan **"WHAT"** dari sudut pandang produk dan fungsionalitas pengguna. Menjadi jembatan antara kebutuhan bisnis dan detail teknis (Tech Spec).

---

## 1. Product Overview & Core Vision

- **Nama Produk:** **LaundryOS PWA (Aplikasi Kasir & Pelacak Laundry)**
- **Value Proposition:** "Kelola kasir laundry, lacak alur cucian, dan kirim nota WhatsApp otomatis semudah 3 kali sentuh di HP."
- **Target Persona:** 
  1. *Bu Rina (Pemilik Laundry Rumahan):* Butuh pantau omset harian dari rumah tanpa takut karyawannya manipulasi nota.
  2. *Dimas (Karyawan/Operator Kasir):* Butuh input pesanan cepat saat pelanggan antre jam ramai sore hari dan langsung print struk thermal bluetooth.
  3. *Andi (Pelanggan Mahasiswa/Kos):* Butuh tahu pasti kapan bajunya selesai tanpa perlu bolak-balik chat WhatsApp.
- **Pilar Utama Produk:**
  1. **Speed of Entry:** Input pesanan selesai dalam < 20 detik.
  2. **WhatsApp-First:** Kirim nota & reminder otomatis via WhatsApp tanpa kertas.
  3. **Zero-Friction Mobile Web:** Berjalan mulus di browser Chrome HP Android kasir murah (PWA).

---

## 2. Scope & Boundaries (Lingkup Kerja)

### In-Scope (Fitur MVP):
- [x] **Manajemen Layanan:** Setup tarif Kiloan (per kg, min kg, durasi jam/hari: Reguler, Express, Kilat) dan Satuan (jas, bedcover, sepatu, selimut).
- [x] **POS Kasir Cepat:** Input pelanggan (auto-complete dari nomor WA), input berat / item satuan, hitung total, pilihan bayar (Lunas Tunai, Lunas QRIS, Bayar Nanti saat ambil).
- [x] **Workflow Pelacak Status Cucian (7 Status):**
  `DITERIMA` ➔ `DICUCI` ➔ `DIKERINGKAN` ➔ `DISETRIKA` ➔ `DIPACKING/RAK` ➔ `SIAP_DIAMBIL` ➔ `SELESAI_DIAMBIL`.
- [x] **Nota Digital & Integrasi WhatsApp:**
  - Link publik halaman nota digital (misal: `/nota/[orderId]` atau `/track/[orderId]`).
  - Tombol 1-klik kirim nota via WhatsApp (`wa.me` intent untuk free tier / WhatsApp Gateway API untuk pro).
  - Pesan otomatis saat status berubah menjadi `SIAP_DIAMBIL`.
- [x] **Cetak Struk Bluetooth Thermal:** Format ESC/POS untuk ukuran kertas 58mm dan 80mm via Web Bluetooth API.
- [x] **Manajemen Kas & Shift Harian:** Form buka shift kas awal, pencatatan pengeluaran kecil (beli plastik/sabun), dan tutup shift harian.
- [x] **Dashboard Ringkasan Omset:** Total pendapatan hari ini, jumlah cucian aktif di mesin, dan total cucian belum diambil.

### Out-of-Scope (TIDAK Dikerjakan di MVP):
- [ ] Integrasi Modul Hardware IoT (pengunci mesin cuci otomatis — fase v2).
- [ ] Multi-gudang konsinyasi bahan deterjen (supply chain B2B — fase v2).
- [ ] Aplikasi native APK di Play Store (fokus 100% pada PWA responsif instan).
- [ ] Integrasi pembayaran kartu kredit internasional.

---

## 3. User Journeys & Acceptance Criteria

### User Story 1: Input Pesanan Kiloan di Kasir
* **Sebagai:** Kasir Laundry
* **Saya ingin:** Menimbang cucian pelanggan, memilih paket layanan, dan mencatat transaksi dalam waktu kurang dari 30 detik.
* **Sehingga:** Antrean pelanggan jam sibuk tertangani dengan cepat dan nota digital langsung terkirim.
* **Acceptance Criteria:**
  - [ ] Input nomor telepon pelanggan memicu auto-lookup nama pelanggan lama. Jika baru, langsung simpan sebagai pelanggan baru.
  - [ ] Input berat menerima desimal (contoh: `2.4` kg). Sistem menghitung total harga sesuai tarif layanan. Jika di bawah minimal berat (misal: min 3 kg), sistem otomatis menerapkan harga minimal order dengan notifikasi transparan.
  - [ ] Pilihan status pembayaran: `LUNAS_TUNAI`, `LUNAS_QRIS`, atau `BELUM_LUNAS` (Bayar saat ambil).
  - [ ] Tombol submit menyimpan data ke database dalam waktu < 300ms dan langsung memunculkan pop-up: [Kirim WA] dan [Print Struk Bluetooth].

### User Story 2: Pembaruan Status Cucian di Ruang Produksi
* **Sebagai:** Operator Produksi / Kasir
* **Saya ingin:** Mengubah status cucian (misal dari "Dicuci" ke "Siap Diambil") dengan satu ketukan tombol.
* **Sehingga:** Seluruh tim tahu posisi cucian dan pelanggan otomatis mendapat kabar.
* **Acceptance Criteria:**
  - [ ] Halaman papan produksi menampilkan tab/kolom kanban status: Antrean Cuci, Sedang Cuci/Kering, Setrika/Packing, dan Siap Diambil.
  - [ ] Saat status diubah ke `SIAP_DIAMBIL`, sistem meminta lokasi rak penyimpanan (contoh: `Rak A-03`).
  - [ ] Sistem otomatis menyiapkan draft pesan WA: *"Halo Kak [Nama], cucian nota #[ID] sudah selesai, wangi, dan rapi di Rak [Rak]. Total tagihan: Rp[X]. Silakan diambil ya Kak! 🙏"*.

### User Story 3: Pelanggan Mengecek Status Cucian Mandiri
* **Sebagai:** Pelanggan Laundry
* **Saya ingin:** Membuka link nota yang dikirim via WhatsApp untuk melihat status pengerjaan pakaian saya.
* **Sehingga:** Saya tidak perlu mengirim chat tanya-tanya ke pemilik laundry.
* **Acceptance Criteria:**
  - [ ] Halaman web publik `/track/[orderNumber]` ringan, cepat, dan tidak memerlukan login.
  - [ ] Menampilkan progress bar visual (Diterima ➔ Cuci ➔ Kering ➔ Setrika ➔ Siap Diambil).
  - [ ] Menampilkan rincian layanan, berat, status pembayaran (LUNAS / BELUM LUNAS), dan alamat/kontak outlet laundry.

---

## 4. UI/UX State Requirements

Setiap layar antarmuka wajib mengimplementasikan 4 kondisi:
1. **Default State:** Tampilan bersih dengan tombol aksi kontras tinggi (cocok untuk kasir terburu-buru).
2. **Loading / Skeleton State:** Skeleton loader abu-abu halus saat data riwayat dimuat, zero layout shift (CLS < 0.1).
3. **Empty State:** Ilustrasi ramah jika belum ada transaksi di hari tersebut: *"Belum ada cucian masuk hari ini. Yuk mulai timbang pesanan pertama!"* dengan tombol CTA hijau mencolok.
4. **Error State:** Pesan kegagalan ramah jika printer disconnect atau jaringan terputus, dilengkapi tombol coba lagi (*Retry*).
