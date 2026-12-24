# LaundryOS

Aplikasi kasir dan operasional laundry untuk UMKM. Berbentuk web app (PWA) yang bisa dibuka di HP, tablet, atau laptop, dengan nota lewat WhatsApp dan cetak struk lewat printer thermal Bluetooth.

## Apa ini

- **Kasir (POS):** input pelanggan, pilih layanan kiloan atau satuan, berat desimal dua angka, hitung total otomatis.
- **Alur produksi 7 tahap:** `RECEIVED`, `WASHING`, `DRYING`, `IRONING`, `PACKED`, `READY_TO_PICKUP` (wajib isi nomor rak), `COMPLETED`. Pesanan bisa dibatalkan (`VOID`) dan setiap perubahan status tercatat di log aktivitas.
- **WhatsApp:** nota dan pemberitahuan siap diambil lewat tautan `wa.me` (pesan disiapkan, dikirim manual oleh kasir).
- **Cetak struk:** ESC/POS 58mm lewat Web Bluetooth (butuh Chrome di Android atau desktop).
- **Shift kasir:** buka dan tutup shift, rekonsiliasi uang fisik dengan hitungan sistem, ekspor CSV shift dan pesanan.
- **Halaman lacak publik:** `/track/[id]` untuk pelanggan, tanpa login, nomor HP disamarkan.

Stack: Next.js (App Router), React 19, SQLite (better-sqlite3), Drizzle ORM, Zod, Tailwind CSS v4, Vitest. Dokumen rancangan ada di folder [`specs/`](./specs).

## Demo

Coba di komputer sendiri dengan data contoh. Gunakan folder baru dan ikuti langkah di bawah. Pilih **Buat Nota Kasir** untuk mencoba alur kasir. Jangan masukkan data pelanggan asli karena demo belum memiliki pembatasan akses per pengguna.

## Menjalankan di lokal

Syarat: Node.js 22 atau lebih baru dan [pnpm](https://pnpm.io) (npm juga bisa untuk perintah di bawah).

```bash
pnpm install
pnpm db:migrate                # buat tabel di laundry.db
pnpm db:seed                   # isi data contoh (outlet, 3 staf, 4 layanan, 1 pelanggan; semuanya dummy)
pnpm dev --hostname 127.0.0.1  # buka http://127.0.0.1:3000
```

File `laundry.db` tidak ikut repo; selalu dibuat dari migrasi dan seed. Data seed: outlet "Laundry Contoh", staf `owner`, `cashier`, `operator`.

## Menjalankan tes

```bash
pnpm test        # vitest run
pnpm typecheck   # tsc --noEmit
pnpm build       # build produksi Next.js
```

## Keterbatasan

Proyek ini berstatus MVP. Yang belum ada atau belum aman untuk produksi:

- **Tidak ada login per pengguna atau per outlet.** Rute API tidak memeriksa sesi. Siapa pun yang bisa membuka aplikasi bisa memanggil API-nya.
- **Pergantian kasir hanya lewat PIN sederhana** (`/api/users/verify-pin`). Kata sandi disimpan apa adanya di kolom `password_hash` (tidak di-hash), dan ada PIN cadangan bawaan (misalnya `1234`, `0000`, nama pengguna). Jangan dipakai apa adanya untuk data nyata.
- **Satu outlet.** Skema punya kolom outlet, tetapi belum ada pemisahan data atau hak akses antar outlet.
- **Satu database SQLite lokal.** Belum ada panduan deploy, backup, atau multi-instance.
- **WhatsApp lewat tautan `wa.me`.** Tidak ada pengiriman otomatis; variabel `WHATSAPP_GATEWAY_*` di `.env.example` belum dipakai oleh alur utama.
- **Cetak Bluetooth** hanya diuji lewat tes unit dengan perangkat tiruan, bukan dengan printer fisik di repo ini.
- Belum pernah di-deploy ke produksi.

## Versi siap pakai

Tersedia versi hosting siap pakai; hubungi lewat GitHub ([@alfindigital](https://github.com/alfindigital)).

## Lisensi

[MIT](./LICENSE) (c) 2026 alfindigital
