# Technical & Functional Specification (Tech Spec) — Laundry OS

> **Tujuan:** Menjawab pertanyaan **"HOW"** secara komprehensif. Menetapkan kontrak data, antarmuka API, validasi skema (Zod), aturan transisi state machine, dan protokol thermal print ESC/POS.

---

## 1. Zod Validation Schemas

```typescript
import { z } from "zod";

// Validasi Form Input Pesanan Baru
export const createOrderItemSchema = z.object({
  serviceId: z.string().uuid(),
  quantity: z.number().positive({ message: "Berat/Qty harus lebih dari 0" }),
  notes: z.string().optional(),
});

export const createOrderSchema = z.object({
  outletId: z.string().uuid(),
  customerName: z.string().min(2, { message: "Nama pelanggan minimal 2 karakter" }),
  customerPhone: z.string().regex(/^(08|628)[0-9]{8,13}$/, { 
    message: "Format nomor WhatsApp tidak valid (contoh: 08123456789 atau 628123456789)" 
  }),
  customerAddress: z.string().optional(),
  items: z.array(createOrderItemSchema).min(1, { message: "Minimal pilih 1 layanan cucian" }),
  rackLocation: z.string().optional(),
  notes: z.string().optional(),
  paymentMethod: z.enum(["CASH", "QRIS", "UNPAID"]),
  paidAmount: z.number().nonnegative().default(0),
});

// Validasi Update Status Cucian
export const updateOrderStatusSchema = z.object({
  toStatus: z.enum([
    "RECEIVED",
    "WASHING",
    "DRYING",
    "IRONING",
    "PACKED",
    "READY_TO_PICKUP",
    "COMPLETED",
    "VOID"
  ]),
  rackLocation: z.string().optional(), // Wajib jika toStatus === 'READY_TO_PICKUP'
  voidReason: z.string().optional(), // Wajib jika toStatus === 'VOID'
});
```

---

## 2. Laundry State Machine & Business Transitions

Transisi status cucian dikontrol ketat oleh fungsi domain untuk mencegah lompatan status yang tidak logis:

```text
               ┌──────────┐
               │ RECEIVED │ (Pesanan masuk, ditimbang di kasir)
               └────┬─────┘
                    │
                    ▼
               ┌──────────┐
               │ WASHING  │ (Sedang dalam mesin cuci)
               └────┬─────┘
                    │
                    ▼
               ┌──────────┐
               │  DRYING  │ (Masuk mesin pengering / jemur)
               └────┬─────┘
                    │
                    ▼
               ┌──────────┐
               │ IRONING  │ (Proses setrika uap)
               └────┬─────┘
                    │
                    ▼
               ┌──────────┐
               │  PACKED  │ (Dibungkus plastik rapi & diberi parfum)
               └────┬─────┘
                    │
                    ▼
            ┌─────────────────┐
            │ READY_TO_PICKUP │ (Masuk lemari/rak -> Notifikasi WA Otomatis terpicu!)
            └───────┬─────────┘
                    │
                    ▼
              ┌───────────┐
              │ COMPLETED │ (Diambil pelanggan & lunas)
              └───────────┘
```

* **Aturan Khusus Status `VOID`:** Hanya dapat dilakukan jika status cucian masih `RECEIVED`. Jika sudah `WASHING` ke atas, void membutuhkan otorisasi role `OWNER`.
* **Side-Effect Saat `READY_TO_PICKUP`:** Memicu pengiriman pesan WhatsApp ke nomor pelanggan.

---

## 3. Template Pesan WhatsApp (WhatsApp Template Builder)

### Template A: Nota Masuk & Bukti Setor Cucian
```text
*LAUNDRY CONTOH* 🧺✨
Jl. Contoh No. 12, Kota Contoh
WhatsApp: 0812-3456-7890
────────────────────────
Halo Kak *{{customer_name}}*, terima kasih telah mencuci di Laundry Contoh!

📄 *No. Nota:* {{invoice_number}}
📅 *Tgl Masuk:* {{created_at}}
⏰ *Estimasi Selesai:* {{estimate_completion}}

*Rincian Cucian:*
{{#items}}
• {{service_name}} ({{quantity}} {{unit}}) = Rp{{total_price}}
{{/items}}

💰 *Total Tagihan:* Rp{{grand_total}}
💳 *Status Bayar:* {{payment_badge}} {{#is_unpaid}}(Sisa: Rp{{remaining_amount}}){{/is_unpaid}}

🔍 *Lacak Cucian & Nota Lengkap:*
👉 {{tracking_url}}

_Pakaian Anda kami rawat dengan higienis dan wangi!_ 🙏
```

### Template B: Cucian Selesai (Siap Diambil)
```text
*CUCIAN SUDAH SELESAI!* 🧺🎉

Halo Kak *{{customer_name}}*, cucian Anda dengan No. Nota *{{invoice_number}}* sudah selesai, wangi, dan rapi dibungkus!

📍 *Posisi:* {{rack_location}}
💰 *Status Tagihan:* {{payment_status_text}}

Silakan diambil di outlet kami ya Kak. Jangan lupa tunjukkan pesan ini atau sebutkan No. Nota saat pengambilan. Terima kasih! 🙏
```

---

## 4. Protokol Cetak Struk Thermal Bluetooth (ESC/POS)

- **Format Ukuran:** Standar 58mm (lebar kertas 32 karakter per baris, font standar `Font A 12x24`).
- **Encoding:** Binary ArrayBuffer via `navigator.bluetooth` GATT Service `000018f0-0000-1000-8000-00805f9b34fb` (Serial Port Profile).
- **Struktur Baris Struk:**
  1. Header Tengah: Nama Laundry + Alamat + No. HP (Double Height/Width).
  2. Garis Pemisah: `--------------------------------` (32 dash).
  3. No. Invoice + Kasir + Tanggal.
  4. Daftar Item: Nama Layanan, Berat x Harga Satuan, Subtotal rata kanan.
  5. Total, Bayar, Kembalian.
  6. QR Code di bagian bawah yang mengarah ke link `/track/[id]`.
  7. Feed 3 lines & Paper Cut command: `\x1B\x64\x03\x1D\x56\x00`.
