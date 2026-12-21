# Design System & UI/UX Guidelines — Laundry OS

> **Tujuan:** Menetapkan standar visual, token desain CSS, tipografi, dan tata letak antarmuka (UI) mobile-first kasir laundry agar cepat, kontras tinggi, dan nyaman digunakan di smartphone layar kecil.

---

## 1. Design Tokens & Color Palette

Tema visual mengusung nuansa **kebersihan, kesegaran, dan profesionalisme UMKM** (*Clean Fresh Aqua & Emerald Trust*):

```css
:root {
  /* Brand Primary: Fresh Emerald / Mint Clean */
  --primary: #059669; /* Emerald 600 */
  --primary-hover: #047857; /* Emerald 700 */
  --primary-foreground: #ffffff;

  /* Accent: Electric Sky (Air & Kesegaran) */
  --accent: #0284c7; /* Sky 600 */
  --accent-light: #e0f2fe; /* Sky 100 */

  /* Neutral Surface: Pure White & Slate */
  --background: #f8fafc; /* Slate 50 */
  --surface: #ffffff; /* Card / Sheet Surface */
  --foreground: #0f172a; /* Slate 900 */
  --muted: #64748b; /* Slate 500 */
  --border: #e2e8f0; /* Slate 200 */

  /* Status Badges */
  --status-received: #64748b; /* Abu-abu Antrean */
  --status-washing: #0284c7;  /* Biru Air */
  --status-drying: #f59e0b;   /* Oranye Hangat */
  --status-ironing: #8b5cf6;  /* Ungu Rapi */
  --status-ready: #10b981;    /* Hijau Siap Diambil */
  --status-completed: #1e293b;/* Slate Gelap Selesai */
  --status-void: #ef4444;     /* Merah Batal */

  /* Radii */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 16px;
  --radius-full: 9999px;
}
```

---

## 2. Kasir POS Layout Principles (Touch-Optimized)

1. **Touch Targets Ramah Jari (Min 48px x 48px):**
   - Tombol tambah timbangan, pemilihan layanan, dan tombol simpan didesain besar agar kasir tidak salah ketuk saat tangan agak basah atau terburu-buru.
2. **Numeric Keypad Bawaan:**
   - Input berat kiloan memunculkan keyboard angka desimal langsung di HP (`inputmode="decimal"`).
3. **Quick Presets Berat Populer:**
   - Tombol pintas sekali klik untuk berat umum: `+1 kg`, `+2 kg`, `+3 kg`, `+5 kg` untuk mempercepat pengisian.
4. **Bottom Sheet Checkout:**
   - Di tampilan mobile, ringkasan total bayar dan tombol [Simpan & Cetak] menempel di bagian bawah (*Sticky Bottom Bar*) sehingga selalu terjangkau ibu jari kasir.
