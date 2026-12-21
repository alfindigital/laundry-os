import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { cashShifts, orders, users, outlets } from '@/db/schema';
import { desc, isNull, eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

function escapeCsv(val: any): string {
  if (val === null || val === undefined) return '';
  let str = String(val);
  // Protect against CSV Formula Injection (CWE-1236) in spreadsheet applications
  if (/^[=\+\-@]/.test(str) && str !== '-') {
    str = `'${str}`;
  }
  if (
    str.includes(',') ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r') ||
    str.includes(';')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvRow(items: any[]): string {
  return items.map(escapeCsv).join(',');
}

function formatDate(timestamp?: number | null): string {
  if (!timestamp) return '-';
  const d = new Date(timestamp);
  return d.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const exportType = searchParams.get('type') || 'shifts'; // 'shifts' | 'orders'

    if (exportType === 'orders') {
      // Export Orders CSV
      const ordersList = await db.query.orders.findMany({
        where: isNull(orders.deletedAt),
        with: {
          customer: true,
          createdBy: true,
          items: {
            with: {
              service: true,
            },
          },
          payments: true,
        },
        orderBy: [desc(orders.createdAt)],
      });

      const headers = [
        'No Invoice',
        'Tanggal Masuk',
        'Estimasi Selesai',
        'Pelanggan',
        'No WhatsApp',
        'Rincian Layanan',
        'Total Qty',
        'Total Tagihan (Rp)',
        'Uang Dibayar (Rp)',
        'Status Cucian',
        'Status Pembayaran',
        'Metode Bayar',
        'Lokasi Lemari/Rak',
        'Kasir / Staf',
        'Catatan',
      ];

      const rows: string[] = [toCsvRow(headers)];

      for (const ord of ordersList) {
        const itemSummary = ord.items
          .map((it) => `${it.service?.name || 'Layanan'} (${it.quantity} ${it.service?.unitType || 'KG'})`)
          .join('; ');
        const totalQty = ord.items.reduce((acc, it) => acc + (it.quantity || 0), 0);
        const lastPayment = ord.payments && ord.payments.length > 0 ? ord.payments[ord.payments.length - 1] : null;

        rows.push(
          toCsvRow([
            ord.invoiceNumber,
            formatDate(ord.createdAt),
            formatDate(ord.estimateCompletionAt),
            ord.customer?.name || '-',
            ord.customer?.phone || '-',
            itemSummary,
            totalQty.toFixed(2),
            ord.grandTotal,
            ord.paidAmount,
            ord.laundryStatus,
            ord.paymentStatus,
            lastPayment?.paymentMethod || 'UNPAID',
            ord.rackLocation || '-',
            ord.createdBy?.fullName || ord.createdById || '-',
            ord.notes || '-',
          ])
        );
      }

      const csvContent = '\uFEFF' + rows.join('\r\n');
      const filename = `laundryos-orders-${new Date().toISOString().slice(0, 10)}.csv`;

      return new NextResponse(csvContent, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
        },
      });
    }

    // Default: Export Shifts CSV
    const shiftsList = await db
      .select({
        id: cashShifts.id,
        outletId: cashShifts.outletId,
        cashierId: cashShifts.cashierId,
        cashierName: users.fullName,
        outletName: outlets.name,
        openedAt: cashShifts.openedAt,
        closedAt: cashShifts.closedAt,
        startCash: cashShifts.startCash,
        expectedCash: cashShifts.expectedCash,
        actualCash: cashShifts.actualCash,
        difference: cashShifts.difference,
        notes: cashShifts.notes,
      })
      .from(cashShifts)
      .leftJoin(users, eq(cashShifts.cashierId, users.id))
      .leftJoin(outlets, eq(cashShifts.outletId, outlets.id))
      .orderBy(desc(cashShifts.openedAt))
      .all();

    const headers = [
      'ID Shift',
      'Outlet',
      'Nama Kasir',
      'Waktu Buka Shift',
      'Waktu Tutup Shift',
      'Modal Awal Kasir (Rp)',
      'Estimasi Kas Sistem (Rp)',
      'Uang Fisik Aktual (Rp)',
      'Selisih Kas (Rp)',
      'Status Rekonsiliasi',
      'Catatan Kasir',
    ];

    const rows: string[] = [toCsvRow(headers)];

    for (const sh of shiftsList) {
      let status = 'OPEN';
      if (sh.closedAt !== null) {
        if (sh.difference === 0) status = 'BALANCED (PAS)';
        else if ((sh.difference || 0) > 0) status = 'SURPLUS (LEBIH)';
        else status = 'SHORTAGE (KURANG)';
      }

      rows.push(
        toCsvRow([
          sh.id,
          sh.outletName || sh.outletId || '-',
          sh.cashierName || sh.cashierId || '-',
          formatDate(sh.openedAt),
          formatDate(sh.closedAt),
          sh.startCash,
          sh.expectedCash ?? '-',
          sh.actualCash ?? '-',
          sh.difference ?? '-',
          status,
          sh.notes || '-',
        ])
      );
    }

    const csvContent = '\uFEFF' + rows.join('\r\n');
    const filename = `laundryos-shifts-${new Date().toISOString().slice(0, 10)}.csv`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
