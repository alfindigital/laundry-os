/**
 * ESC/POS 58mm Thermal Printer Adapter
 * LaundryOS - 32-column Thermal Receipt Generator & QR Code Model 2
 */

export const ESC_POS_COMMANDS = {
  INIT: new Uint8Array([0x1b, 0x40]),
  ALIGN_LEFT: new Uint8Array([0x1b, 0x61, 0x00]),
  ALIGN_CENTER: new Uint8Array([0x1b, 0x61, 0x01]),
  ALIGN_RIGHT: new Uint8Array([0x1b, 0x61, 0x02]),
  BOLD_ON: new Uint8Array([0x1b, 0x45, 0x01]),
  BOLD_OFF: new Uint8Array([0x1b, 0x45, 0x00]),
  FONT_DOUBLE: new Uint8Array([0x1d, 0x21, 0x11]),
  FONT_NORMAL: new Uint8Array([0x1d, 0x21, 0x00]),
  FEED_3_LINES: new Uint8Array([0x1b, 0x64, 0x03]),
  PAPER_CUT: new Uint8Array([0x1d, 0x56, 0x00]),
  FEED_AND_CUT: new Uint8Array([0x1b, 0x64, 0x03, 0x1d, 0x56]),
};

export function cmdInit(): Uint8Array {
  return new Uint8Array([0x1b, 0x40]);
}

export function cmdAlign(alignment: 'left' | 'center' | 'right'): Uint8Array {
  const code = alignment === 'center' ? 0x01 : alignment === 'right' ? 0x02 : 0x00;
  return new Uint8Array([0x1b, 0x61, code]);
}

export function cmdBold(enable: boolean): Uint8Array {
  return new Uint8Array([0x1b, 0x45, enable ? 0x01 : 0x00]);
}

export function cmdFontSize(size: 'normal' | 'double'): Uint8Array {
  return new Uint8Array([0x1d, 0x21, size === 'double' ? 0x11 : 0x00]);
}

export function cmdFeedLines(lines: number = 3): Uint8Array {
  return new Uint8Array([0x1b, 0x64, lines]);
}

export function cmdPaperCut(mode: number = 0): Uint8Array {
  return new Uint8Array([0x1d, 0x56, mode]);
}

/**
 * Formats a 32-column receipt line with left-aligned and right-aligned text.
 * Auto-truncates left text if necessary and pads with spaces.
 */
export function format32ColumnLine(left: string, right: string): string {
  const leftStr = left ?? '';
  const rightStr = right ?? '';
  const availableSpace = 32 - rightStr.length;

  if (availableSpace <= 0) {
    return rightStr.slice(-32);
  }

  if (leftStr.length > availableSpace) {
    return leftStr.slice(0, availableSpace) + rightStr;
  }

  const padding = ' '.repeat(availableSpace - leftStr.length);
  return leftStr + padding + rightStr;
}

/**
 * Alias for backward compatibility
 */
export const format32Columns = format32ColumnLine;

/**
 * Generates native Model 2 ESC/POS QR code command sequence using GS ( k.
 */
export function generateQrCodeEscPosCommands(data: string): Uint8Array {
  const encoder = new TextEncoder();
  const dataBytes = encoder.encode(data);

  const len = dataBytes.length + 3;
  const pL = len & 0xff;
  const pH = (len >> 8) & 0xff;

  const commands: number[] = [
    // 1. Select QR model (Model 2: 1D 28 6B 04 00 31 41 32 00)
    0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00,
    // 2. Set module size (size 6: 1D 28 6B 03 00 31 43 06)
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x06,
    // 3. Set error correction Level M: 1D 28 6B 03 00 31 45 31
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31,
    // 4. Store data in symbol storage area: 1D 28 6B pL pH 31 50 30 <data>
    0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30,
    ...Array.from(dataBytes),
    // 5. Print symbol data: 1D 28 6B 03 00 31 51 30
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30,
  ];

  return new Uint8Array(commands);
}

/**
 * Generates a complete 58mm ESC/POS thermal receipt binary stream.
 */
export function generateEscPos58mmReceipt(order: any, outlet: any): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];

  const addText = (text: string) => {
    chunks.push(encoder.encode(text + '\n'));
  };

  const addBytes = (bytes: number[] | Uint8Array) => {
    chunks.push(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  };

  // 1. Initialize printer: ESC @ (0x1B, 0x40)
  addBytes([0x1b, 0x40]);

  // Center alignment for Header: ESC a 1
  addBytes([0x1b, 0x61, 0x01]);
  // Double height & width: GS ! 0x11
  addBytes([0x1d, 0x21, 0x11]);
  addText(outlet.name || 'OUTLET LAUNDRY');
  // Normal text: GS ! 0x00
  addBytes([0x1d, 0x21, 0x00]);
  if (outlet.address) addText(outlet.address);
  if (outlet.phone) addText(`Telp: ${outlet.phone}`);

  // Divider (32 dash characters)
  addText('--------------------------------');

  // Left alignment for details: ESC a 0
  addBytes([0x1b, 0x61, 0x00]);
  addText(format32Columns(`No: ${order.invoiceNumber}`, order.createdAt || ''));
  addText(`Kasir: ${order.cashierName || 'Kasir'}`);
  if (order.customerName) {
    addText(`Pelanggan: ${order.customerName}`);
  }
  addText('--------------------------------');

  // Item List
  for (const item of order.items || []) {
    const qtyStr = `${item.quantity} ${item.unitType || 'KG'}`;
    const priceStr = `Rp${item.totalPrice}`;
    addText(item.serviceName);
    addText(format32Columns(`  ${qtyStr} x ${item.unitPrice}`, priceStr));
  }

  addText('--------------------------------');
  addText(format32Columns('Subtotal', `Rp${order.subtotal}`));
  if (order.discount && order.discount > 0) {
    addText(format32Columns('Diskon', `-Rp${order.discount}`));
  }
  addText(format32Columns('TOTAL', `Rp${order.grandTotal}`));
  addText(format32Columns(`Bayar (${order.paymentMethod || 'CASH'})`, `Rp${order.paidAmount || 0}`));
  if (order.changeAmount !== undefined && order.changeAmount >= 0) {
    addText(format32Columns('Kembalian', `Rp${order.changeAmount}`));
  }
  addText(format32Columns('Status', order.paymentStatus === 'PAID' ? 'LUNAS' : 'BELUM LUNAS'));
  addText('--------------------------------');

  // Center alignment for footer and QR: ESC a 1
  addBytes([0x1b, 0x61, 0x01]);
  if (outlet.receiptFooter) {
    addText(outlet.receiptFooter);
  }

  // QR Code encoding tracking URL
  const trackingUrl = `https://laundry.app/track/${order.invoiceNumber}`;
  addBytes(generateQrCodeEscPosCommands(trackingUrl));

  // End with Feed 3 lines & Paper Cut (1B 64 03 1D 56)
  addBytes([0x1b, 0x64, 0x03, 0x1d, 0x56]);

  // Combine chunks into single Uint8Array
  const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }

  return result;
}
