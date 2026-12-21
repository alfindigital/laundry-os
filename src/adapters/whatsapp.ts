/**
 * WhatsApp Adapter & Message Template Builder
 * LaundryOS - Indonesian WhatsApp-First Operations Engine
 */

export interface WhatsAppGatewayPayload {
  target: string;
  message: string;
  countryCode: string;
}

export const LAUNDRY_STATUS_LABELS: Record<string, string> = {
  RECEIVED: 'Pesanan Diterima (Dalam Antrean Cuci)',
  WASHING: 'Sedang Dicuci (Mesin Cuci)',
  DRYING: 'Sedang Dikeringkan (Mesin Pengering)',
  IRONING: 'Sedang Disetrika Uap',
  PACKED: 'Selesai Dikemas & Diberi Parfum',
  READY_TO_PICKUP: 'Selesai & Siap Diambil di Lemari/Rak',
  COMPLETED: 'Pesanan Selesai Diambil',
  VOID: 'Pesanan Dibatalkan',
};

/**
 * Normalizes Indonesian phone numbers into canonical 628xxx format.
 * Converts 08xxx, +628xxx, 8xxx to canonical 628xxx format.
 * Validates /^(08|628|\+628|8)[0-9]{8,13}$/ after stripping spaces, dashes, brackets, parentheses, dots.
 */
export function normalizeIndonesianPhone(phone: string): string {
  if (!phone || typeof phone !== 'string') {
    throw new Error('Phone number cannot be empty');
  }

  // Remove whitespace, dashes, brackets, parentheses, and dots
  const trimmed = phone.trim();
  const cleaned = trimmed.replace(/[\s\-\(\)\.]/g, '');

  if (!cleaned) {
    throw new Error('Phone number cannot be empty');
  }

  // Validate prefix and numeric content
  if (!/^(\+628|628|08|8)[0-9]{8,13}$/.test(cleaned)) {
    throw new Error(`Invalid Indonesian phone number format: ${phone}`);
  }

  // Convert to canonical 628xxx
  let normalized = cleaned;
  if (normalized.startsWith('+628')) {
    normalized = '628' + normalized.slice(4);
  } else if (normalized.startsWith('08')) {
    normalized = '628' + normalized.slice(2);
  } else if (normalized.startsWith('8')) {
    normalized = '628' + normalized.slice(1);
  } else if (normalized.startsWith('628')) {
    // Already 628
  }

  // Canonical format must be 628 followed by 8 to 13 digits
  if (!/^628[0-9]{8,13}$/.test(normalized)) {
    throw new Error(`Phone number length invalid: ${normalized}`);
  }

  return normalized;
}

/**
 * Alias for backward compatibility with existing test suites
 */
export const normalizePhoneNumber = normalizeIndonesianPhone;

/**
 * Template A: Nota Masuk & Bukti Setor Cucian (Deposit Receipt)
 * Includes outlet name, invoice number, customer name, date, itemized lines,
 * subtotal, discount, grand total, paid amount, payment status, and tracking link.
 */
export function buildDepositReceiptMessage(
  order: any,
  outlet: any,
  baseUrl: string = 'https://laundryos.app'
): string {
  const itemsText = (order.items || [])
    .map((item: any) => `• ${item.serviceName} (${item.quantity} ${item.unitType || 'KG'}) = Rp${item.totalPrice}`)
    .join('\n');

  const cleanBaseUrl = baseUrl.replace(/\/+$/, '');
  const trackingUrl = `${cleanBaseUrl}/track/${order.invoiceNumber}`;

  const isPaid = order.paymentStatus === 'PAID';
  const remaining = Math.max(0, (order.grandTotal || 0) - (order.paidAmount || 0));

  let paymentLine = `💳 *Status Bayar:* ${isPaid ? 'LUNAS' : 'BELUM LUNAS'}`;
  if (!isPaid && remaining > 0) {
    paymentLine += ` (Sisa: Rp${remaining})`;
  }

  let totalsSection = '';
  if (order.discount && order.discount > 0) {
    totalsSection = `Subtotal: Rp${order.subtotal || order.grandTotal}\nDiskon: -Rp${order.discount}\n💰 *Total Tagihan:* Rp${order.grandTotal}`;
  } else {
    totalsSection = `💰 *Total Tagihan:* Rp${order.grandTotal}`;
  }

  const outletName = (outlet.name || 'OUTLET').toUpperCase();

  return `*${outletName}* 🧺✨
${outlet.address || ''}
WhatsApp: ${outlet.phone || ''}
────────────────────────
Halo Kak *${order.customerName}*, terima kasih telah mempercayakan pakaian Anda kepada kami!

📄 *No. Nota:* ${order.invoiceNumber}
📅 *Tgl Masuk:* ${order.createdAt}
⏰ *Estimasi Selesai:* ${order.estimateCompletionAt}

*Rincian Cucian:*
${itemsText}

${totalsSection}
${paymentLine}

🔍 *Lacak Cucian & Nota Lengkap:*
👉 ${trackingUrl}

_Pakaian Anda kami rawat dengan higienis dan wangi!_ 🙏`;
}

/**
 * Template B: Cucian Selesai (Siap Diambil / Ready for Pickup)
 * Enforcing rackLocation, remaining balance calculation, tracking URL, and pickup greeting.
 */
export function buildReadyForPickupMessage(
  order: any,
  outlet: any,
  baseUrl: string = 'https://laundryos.app'
): string {
  const isPaid = order.paymentStatus === 'PAID';
  const remaining = Math.max(0, (order.grandTotal || 0) - (order.paidAmount || 0));
  const paymentText = isPaid ? 'LUNAS' : `BELUM LUNAS (Sisa: Rp${remaining})`;

  const cleanBaseUrl = baseUrl.replace(/\/+$/, '');
  const trackingUrl = `${cleanBaseUrl}/track/${order.invoiceNumber}`;
  const rack = order.rackLocation || 'Kasir';

  return `*CUCIAN SUDAH SELESAI!* 🧺🎉

Halo Kak *${order.customerName}*, cucian Anda dengan No. Nota *${order.invoiceNumber}* sudah selesai, wangi, dan rapi dibungkus!

📍 *Posisi:* ${rack}
💰 *Status Tagihan:* ${paymentText}

🔍 *Lacak Cucian & Detail:*
👉 ${trackingUrl}

Silakan diambil di outlet kami ya Kak. Jangan lupa tunjukkan pesan ini atau sebutkan No. Nota saat pengambilan. Terima kasih! 🙏`;
}

/**
 * Template C: Update Status Pengerjaan Cucian (Intermediate States)
 */
export function buildStatusUpdateMessage(
  order: any,
  outlet: any,
  newStatus: string,
  baseUrl: string = 'https://laundryos.app'
): string {
  const cleanBaseUrl = baseUrl.replace(/\/+$/, '');
  const trackingUrl = `${cleanBaseUrl}/track/${order.invoiceNumber}`;
  const statusLabel = LAUNDRY_STATUS_LABELS[newStatus] || newStatus;
  const outletName = (outlet.name || 'LaundryOS').toUpperCase();

  let rackLine = '';
  if (newStatus === 'READY_TO_PICKUP' && order.rackLocation) {
    rackLine = `\n📍 *Posisi:* ${order.rackLocation}`;
  }

  return `*UPDATE STATUS CUCIAN* 🧺✨
*${outletName}*
────────────────────────
Halo Kak *${order.customerName}*, status cucian Anda dengan No. Nota *${order.invoiceNumber}* saat ini telah diperbarui:

👉 *${statusLabel}*${rackLine}

🔍 *Lacak proses pengerjaan cucian secara live:*
👉 ${trackingUrl}

Terima kasih telah mempercayakan pakaian Anda kepada kami! 🙏`;
}

/**
 * Generates direct wa.me link preserving Indonesian emojis.
 * Formats: https://wa.me/{normalizedPhone}?text={encodeURIComponent(message)}
 */
export function buildWhatsAppIntentUrl(phone: string, message: string): string {
  const normalized = normalizeIndonesianPhone(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

/**
 * Creates payload formatted for external WhatsApp gateway webhooks.
 * Returns { target: normalizedPhone, message, countryCode: '62' }
 */
export function createWhatsAppGatewayPayload(
  phone: string,
  message: string
): WhatsAppGatewayPayload {
  const normalized = normalizeIndonesianPhone(phone);
  return {
    target: normalized,
    message,
    countryCode: '62',
  };
}
