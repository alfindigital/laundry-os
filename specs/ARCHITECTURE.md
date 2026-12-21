# System Architecture & Technical Guidelines — Laundry OS

> **Tujuan:** Menjelaskan struktur arsitektur sistem, pembagian lapisan tanggung jawab (*Separation of Concerns*), dan catatan keputusan arsitektur (ADR).

---

## 1. Tech Stack Definition

| Layer | Teknologi Terpilih | Justifikasi Pemilihan |
| :--- | :--- | :--- |
| **Framework Fullstack** | **Next.js (App Router) / React 19** | PWA mobile-first, Server Components untuk SEO/halaman publik nota, Server Actions untuk transaksi aman. |
| **Styling & UI Components** | **Tailwind CSS + Shadcn UI + Lucide Icons** | Ringan, responsif di HP kasir Android murah, kontras warna tinggi, zero bloated CSS. |
| **Database & ORM** | **SQLite / PostgreSQL + Drizzle ORM** | ACID compliant untuk pencatatan transaksi uang/kasir, type-safety end-to-end, migrasi skema instan dan hemat memori server. |
| **Validasi Skema** | **Zod** | Validasi payload form kasir, berat kiloan, dan API boundary. |
| **Cetak Struk Thermal** | **Web Bluetooth API + ESC/POS Generator** | Kasir bisa cetak langsung dari browser Chrome di HP/tablet Android ke printer thermal bluetooth tanpa perlu install driver/software tambahan. |
| **WhatsApp Integration** | **Adapter Pattern (Direct Intent `wa.me` + Gateway API)** | Fleksibel: Mode gratis menggunakan URL Intent `https://wa.me/`, mode Pro menggunakan webhook/REST API provider (Fonnte / WABA). |

---

## 2. Layered Architecture & Separation of Concerns (SoC)

```text
┌─────────────────────────────────────────────────────────────┐
│ 1. PRESENTATION / UI LAYER (/app, /components)              │
│    - Halaman Kasir POS (/pos)                               │
│    - Papan Kanban Status Cucian (/production)               │
│    - Dashboard Owner (/dashboard)                           │
│    - Halaman Nota Publik (/track/[id])                      │
│    * DILARANG: Query database langsung di dalam komponen UI  │
└─────────────────────────────┬───────────────────────────────┘
                              │
┌─────────────────────────────▼───────────────────────────────┐
│ 2. APPLICATION / DOMAIN SERVICE LAYER (/services)           │
│    - OrderService (hitung berat, minimum charge, diskon)    │
│    - LaundryStateMachine (validasi transisi status cucian)  │
│    - ShiftService (rekonsiliasi uang kas fisik vs sistem)   │
│    - ReceiptFormatterService (format nota ESC/POS & WA text)│
└─────────────────────────────┬───────────────────────────────┘
                              │
┌─────────────────────────────▼───────────────────────────────┐
│ 3. DATA & INFRASTRUCTURE LAYER (/db, /lib)                  │
│    - Drizzle ORM Schema & Migrations (/db/schema.ts)        │
│    - Repositories & Database Transactions (db.transaction)  │
│    - WhatsApp Gateway Client & Bluetooth Printer Driver     │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Architectural Decision Records (ADR)

### ADR-001: PWA Web-First vs Native APK
* **Konteks:** Pemilik laundry sering enggan install aplikasi dari Play Store jika ukurannya besar atau butuh akun Google Play baru.
* **Keputusan:** Bangun aplikasi sebagai **Progressive Web App (PWA)** yang dapat di-"Install / Add to Home Screen" langsung dari Chrome.
* **Konsekuensi:** Biaya deployment murah, update aplikasi instan tanpa review Google Play Store, dan link nota bisa langsung dibuka pelanggan tanpa install apapun.

### ADR-002: Direct Web Bluetooth API untuk Printer Thermal
* **Konteks:** Aplikasi kasir laundry wajib mencetak struk thermal ke printer mini Bluetooth (58mm/80mm murah harga 150-200 ribuan di Tokopedia/Shopee).
* **Keputusan:** Gunakan browser standard `navigator.bluetooth` dengan generator byte ESC/POS murni di client-side.
* **Konsekuensi:** Bebas lisensi pihak ketiga, tidak membutuhkan aplikasi jembatan (seperti RawBT) untuk browser Chrome modern.

### ADR-003: Strict Transaction State Machine
* **Konteks:** Perubahan status cucian tidak boleh melompat sembarangan (misal: dari Diterima langsung Selesai Diambil tanpa melalui proses produksi).
* **Keputusan:** Implementasi State Machine ketat di `LaundryStateMachine` dengan logging mutlak ke tabel `order_activity_logs`.
