import Link from 'next/link';
import { db } from '@/db';
import { orders, customers } from '@/db/schema';
import { desc, isNull, eq } from 'drizzle-orm';
import { 
  Zap, 
  ClipboardList, 
  Wallet, 
  Search, 
  ArrowRight, 
  Sparkles, 
  TrendingUp, 
  Clock, 
  CheckCircle2, 
  Shirt,
  MessageCircle
} from 'lucide-react';
import { buildDepositReceiptMessage, buildWhatsAppIntentUrl } from '@/adapters/whatsapp';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let recentOrders: any[] = [];
  let stats = {
    todayTotal: 0,
    activeProcess: 0,
    readyPickup: 0,
    todayIncome: 0,
  };

  try {
    const rawOrders = await db
      .select({
        id: orders.id,
        invoiceNumber: orders.invoiceNumber,
        laundryStatus: orders.laundryStatus,
        paymentStatus: orders.paymentStatus,
        grandTotal: orders.grandTotal,
        rackLocation: orders.rackLocation,
        createdAt: orders.createdAt,
        customerName: customers.name,
        customerPhone: customers.phone,
      })
      .from(orders)
      .leftJoin(customers, eq(orders.customerId, customers.id))
      .where(isNull(orders.deletedAt))
      .orderBy(desc(orders.createdAt))
      .limit(10);

    recentOrders = rawOrders;

    stats.todayTotal = recentOrders.length;
    stats.activeProcess = recentOrders.filter((o) =>
      ['WASHING', 'DRYING', 'IRONING', 'PACKED'].includes(o.laundryStatus)
    ).length;
    stats.readyPickup = recentOrders.filter((o) => o.laundryStatus === 'READY_TO_PICKUP').length;
    stats.todayIncome = recentOrders
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + (o.grandTotal || 0), 0);
  } catch (err) {
    console.error('Error fetching dashboard data:', err);
  }

  const currentDate = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'RECEIVED':
        return { label: 'Antrean', bg: 'bg-slate-100 text-slate-700 border-slate-200' };
      case 'WASHING':
        return { label: 'Dicuci', bg: 'bg-sky-50 text-sky-700 border-sky-200' };
      case 'DRYING':
        return { label: 'Dikeringkan', bg: 'bg-amber-50 text-amber-700 border-amber-200' };
      case 'IRONING':
        return { label: 'Disetrika', bg: 'bg-purple-50 text-purple-700 border-purple-200' };
      case 'PACKED':
        return { label: 'Dipacking', bg: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
      case 'READY_TO_PICKUP':
        return { label: 'Siap Ambil', bg: 'bg-emerald-50 text-emerald-700 border-emerald-300 font-bold' };
      case 'COMPLETED':
        return { label: 'Selesai', bg: 'bg-slate-100 text-slate-500 border-slate-200' };
      default:
        return { label: status, bg: 'bg-slate-50 text-slate-600 border-slate-200' };
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Welcome Banner */}
      <div className="relative overflow-hidden bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 rounded-3xl p-5 sm:p-7 text-white shadow-lg shadow-emerald-900/10">
        <div className="relative z-10 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-200 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{currentDate}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight leading-snug">
              Semangat Pagi, Kasir! 🧺
            </h1>
            <p className="text-emerald-100/90 text-xs sm:text-sm max-w-md">
              Sistem kasir siap mencatat kiloan, cetak struk thermal, & kirim nota otomatis via WhatsApp.
            </p>
          </div>

          <Link
            href="/pos"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-white text-emerald-800 hover:bg-emerald-50 px-5 py-3.5 rounded-2xl font-black text-sm shadow-md transition-all active:scale-95"
          >
            <Zap className="w-4 h-4 fill-emerald-700 text-emerald-700" />
            <span>+ Buat Nota Kasir</span>
          </Link>
        </div>

        {/* Ambient background blur circle */}
        <div className="absolute -right-8 -bottom-8 w-44 h-44 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
      </div>

      {/* 4 Quick Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Omset Hari Ini */}
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Omset Masuk</span>
            <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-base sm:text-xl font-black text-slate-900 tracking-tight">
              Rp{stats.todayIncome.toLocaleString('id-ID')}
            </p>
            <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-0.5 mt-0.5">
              <span>●</span> Kas Lunas
            </span>
          </div>
        </div>

        {/* Total Cucian Aktif */}
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Cucian Aktif</span>
            <div className="w-7 h-7 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Shirt className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {stats.todayTotal} <span className="text-xs font-semibold text-slate-400">nota</span>
            </p>
            <span className="text-[10px] text-slate-500 font-medium mt-0.5 block">
              Dalam operasional
            </span>
          </div>
        </div>

        {/* Sedang Diproses */}
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Diproses</span>
            <div className="w-7 h-7 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-xl sm:text-2xl font-black text-amber-700 tracking-tight">
              {stats.activeProcess} <span className="text-xs font-semibold text-slate-400">nota</span>
            </p>
            <span className="text-[10px] text-amber-600 font-semibold mt-0.5 block">
              Cuci • Kering • Setrika
            </span>
          </div>
        </div>

        {/* Siap Diambil */}
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Siap Ambil</span>
            <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-xl sm:text-2xl font-black text-emerald-700 tracking-tight">
              {stats.readyPickup} <span className="text-xs font-semibold text-slate-400">nota</span>
            </p>
            <span className="text-[10px] text-emerald-600 font-semibold mt-0.5 block">
              Tersimpan di rak
            </span>
          </div>
        </div>
      </div>

      {/* Quick Access Menu Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Kasir POS */}
        <Link
          href="/pos"
          className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 hover:border-emerald-500 shadow-xs hover:shadow-md transition-all active:scale-98 flex items-center justify-between group"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-xl font-bold group-hover:scale-105 transition-transform shadow-xs">
              ⚡
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-sm sm:text-base group-hover:text-emerald-700 transition-colors">
                Input Kasir POS
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Timbang kiloan, cetak struk thermal</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-600 group-hover:translate-x-1 transition-all" />
        </Link>

        {/* Papan Produksi */}
        <Link
          href="/production"
          className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 hover:border-blue-500 shadow-xs hover:shadow-md transition-all active:scale-98 flex items-center justify-between group"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center text-xl font-bold group-hover:scale-105 transition-transform shadow-xs">
              📋
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-sm sm:text-base group-hover:text-blue-700 transition-colors">
                Papan Produksi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Kanban 7-tahap & nomor rak</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-1 transition-all" />
        </Link>

        {/* Shift Kasir */}
        <Link
          href="/shifts"
          className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 hover:border-amber-500 shadow-xs hover:shadow-md transition-all active:scale-98 flex items-center justify-between group"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center text-xl font-bold group-hover:scale-105 transition-transform shadow-xs">
              💵
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-sm sm:text-base group-hover:text-amber-700 transition-colors">
                Shift & Laci Kas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Buka/tutup shift kasir harian</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-amber-600 group-hover:translate-x-1 transition-all" />
        </Link>
      </div>

      {/* Recent Orders Section */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-base">🧺</span>
            <h2 className="font-black text-slate-900 text-sm sm:text-base">Pesanan Cucian Terbaru</h2>
          </div>
          <Link
            href="/production"
            className="text-xs text-emerald-700 font-bold hover:underline flex items-center gap-1"
          >
            <span>Semua di Produksi</span>
            <span>&rarr;</span>
          </Link>
        </div>

        {recentOrders.length === 0 ? (
          <div className="p-8 text-center text-slate-400 space-y-2">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 flex items-center justify-center text-2xl">
              🧺
            </div>
            <p className="text-sm font-semibold text-slate-700">Belum Ada Pesanan Cucian</p>
            <p className="text-xs text-slate-400">Tekan tombol di bawah untuk membuat nota kasir pertama.</p>
            <div className="pt-2">
              <Link
                href="/pos"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow hover:bg-emerald-700 transition"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>+ Buat Pesanan Baru</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentOrders.map((order) => {
              const status = getStatusBadge(order.laundryStatus);
              const initials = (order.customerName || 'P')
                .split(' ')
                .map((n: string) => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();

              // Clean phone for WhatsApp intent
              const cleanPhone = (order.customerPhone || '').replace(/[^0-9]/g, '');
              const waUrl = cleanPhone
                ? `https://wa.me/${cleanPhone.startsWith('0') ? '62' + cleanPhone.slice(1) : cleanPhone}?text=Halo%20Kak%20${encodeURIComponent(order.customerName || '')}%2C%20status%20cucian%20No.%20${order.invoiceNumber}%20saat%20ini%20adalah%3A%20${encodeURIComponent(status.label)}.`
                : '#';

              return (
                <div
                  key={order.id}
                  className="p-3.5 sm:p-4 hover:bg-slate-50/80 transition flex items-center justify-between gap-3 text-xs sm:text-sm"
                >
                  {/* Customer Info & Avatar */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 font-black text-xs flex items-center justify-center shrink-0 border border-emerald-100">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-black text-slate-900 truncate text-xs sm:text-sm">
                          {order.customerName || 'Pelanggan'}
                        </p>
                        <span
                          className={`text-[9px] font-bold px-2 py-0.5 rounded-md uppercase shrink-0 ${
                            order.paymentStatus === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {order.paymentStatus === 'PAID' ? 'Lunas' : 'Belum'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                        {order.invoiceNumber} • {order.customerPhone || '-'}
                      </p>
                    </div>
                  </div>

                  {/* Status & Price */}
                  <div className="text-right flex flex-col items-end shrink-0 gap-1.5">
                    <span className="font-black text-slate-900 text-xs sm:text-sm">
                      Rp{(order.grandTotal || 0).toLocaleString('id-ID')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-lg border ${status.bg}`}
                      >
                        {status.label}
                      </span>
                      {order.rackLocation && (
                        <span className="text-[10px] font-bold bg-purple-50 text-purple-700 px-2 py-0.5 rounded-lg border border-purple-200">
                          {order.rackLocation}
                        </span>
                      )}
                      <Link
                        href={`/track/${order.invoiceNumber}`}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition"
                        title="Buka Nota Publik"
                      >
                        Lacak
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
