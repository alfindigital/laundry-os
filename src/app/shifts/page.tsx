'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Download, FileSpreadsheet, KeyRound, ArrowLeft } from 'lucide-react';
import CashierSwitchModal, { ActiveCashier } from '@/components/CashierSwitchModal';

export default function ShiftsPage() {
  const [currentShift, setCurrentShift] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Cashier State
  const [activeCashier, setActiveCashier] = useState<ActiveCashier | null>(null);
  const [showCashierModal, setShowCashierModal] = useState(false);

  // CSV Export State
  const [exporting, setExporting] = useState<'shifts' | 'orders' | null>(null);

  // Modal Open Shift
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [startCashInput, setStartCashInput] = useState('100000');

  // Modal Close Shift
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [actualCashInput, setActualCashInput] = useState('');
  const [cashOutInput, setCashOutInput] = useState('0');
  const [closeNotesInput, setCloseNotesInput] = useState('');

  const [actionLoading, setActionLoading] = useState(false);
  const [closeResult, setCloseResult] = useState<any>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('laundryos_active_cashier');
      if (saved) {
        setActiveCashier(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Failed to load cached cashier:', e);
    }
  }, []);

  const handleDownloadCsv = async (type: 'shifts' | 'orders') => {
    try {
      setExporting(type);
      const res = await fetch(`/api/shifts/export?type=${type}`);
      if (!res.ok) throw new Error('Gagal mengunduh file CSV');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `laundryos-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      alert(err.message || 'Gagal export CSV');
    } finally {
      setExporting(null);
    }
  };

  const fetchShiftData = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/shifts');
      const data = await res.json();
      if (data.success) {
        setCurrentShift(data.currentShift);
        setHistory(data.history || []);
      }
    } catch (err) {
      console.error('Failed to load shift data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShiftData();
  }, []);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const res = await fetch('/api/shifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'OPEN',
          startCash: parseFloat(startCashInput) || 0,
          cashierId: activeCashier?.id,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowOpenModal(false);
        await fetchShiftData();
      } else {
        alert(data.error);
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const res = await fetch('/api/shifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CLOSE',
          actualCash: parseFloat(actualCashInput) || 0,
          cashOut: parseFloat(cashOutInput) || 0,
          notes: closeNotesInput,
          cashierId: activeCashier?.id,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setCloseResult(data.summary);
        setShowCloseModal(false);
        await fetchShiftData();
      } else {
        alert(data.error);
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2">
            <span>💵</span> Rekonsiliasi Shift Kasir
          </h1>
          <p className="text-xs text-slate-500">Buka modal awal kasir, catat kas keluar, dan verifikasi fisik uang harian</p>
        </div>
        <Link href="/" className="text-xs font-semibold text-slate-500 hover:text-emerald-600">
          &larr; Beranda
        </Link>
      </div>

      {/* Cashier Quick Switch Bar */}
      <div className="flex items-center justify-between bg-emerald-50/80 border border-emerald-200/80 px-4 py-2.5 rounded-2xl">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-xs shadow-xs font-black">
            {activeCashier ? activeCashier.fullName.slice(0, 1) : 'K'}
          </div>
          <div className="flex flex-col text-left">
            <span className="text-xs font-black text-emerald-950 leading-tight">
              {activeCashier ? activeCashier.fullName : 'Kasir Belum Terpilih'}
            </span>
            <span className="text-[11px] text-emerald-700 font-semibold leading-none">
              {activeCashier ? `Role: ${activeCashier.role} • Siap verifikasi kas shift` : 'Ketuk untuk verifikasi PIN staf kasir'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowCashierModal(true)}
          className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-white hover:bg-emerald-100 border border-emerald-300 px-3 py-1.5 rounded-xl shadow-xs transition active:scale-95"
        >
          <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
          <span>{activeCashier ? 'Ganti Kasir / PIN' : 'Pilih Kasir'}</span>
        </button>
      </div>

      {/* Current Shift Status Banner */}
      {loading ? (
        <div className="p-8 text-center text-slate-400">Memuat status kasir...</div>
      ) : currentShift ? (
        <div className="bg-emerald-900 text-white p-6 rounded-3xl shadow-md space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold bg-emerald-700 px-3 py-1 rounded-full uppercase tracking-wider">
              🟢 Shift Sedang Aktif
            </span>
            <span className="text-xs text-emerald-200">
              Dibuka: {new Date(currentShift.openedAt).toLocaleString('id-ID')}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-emerald-800 pt-3">
            <div>
              <p className="text-xs text-emerald-300">Modal Kas Awal</p>
              <p className="text-2xl font-black mt-0.5">Rp{currentShift.startCash.toLocaleString('id-ID')}</p>
            </div>
            <div>
              <p className="text-xs text-emerald-300">Status Laci Kasir</p>
              <p className="text-sm font-bold mt-1 text-emerald-100">Siap menerima transaksi tunai</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCloseModal(true)}
            className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs sm:text-sm rounded-xl shadow transition"
          >
            🔒 Tutup Shift & Rekonsiliasi Uang Fisik Kasir
          </button>
        </div>
      ) : (
        <div className="bg-white p-6 rounded-3xl border border-slate-200 text-center space-y-3 shadow-xs">
          <span className="text-4xl">🚪</span>
          <h2 className="font-black text-slate-900 text-lg">Belum Ada Shift Kasir yang Dibuka</h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Buka shift kasir terlebih dahulu dengan memasukkan nominal modal uang kembalian sebelum memulai transaksi.
          </p>
          <button
            type="button"
            onClick={() => setShowOpenModal(true)}
            className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow transition"
          >
            🔓 Buka Shift Kasir Baru
          </button>
        </div>
      )}

      {/* Summary Alert after closing shift */}
      {closeResult && (
        <div
          className={`p-5 rounded-2xl border space-y-2 ${
            closeResult.status === 'BALANCED'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : closeResult.status === 'SURPLUS'
              ? 'bg-blue-50 border-blue-200 text-blue-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">
              Hasil Tutup Shift: <span className="uppercase font-black">{closeResult.status}</span>
            </h3>
            <span className="text-xs font-black">
              Selisih: Rp{closeResult.difference.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
            <div>
              <span className="text-slate-500 block">Modal Awal:</span>
              <span className="font-bold">Rp{closeResult.startCash?.toLocaleString('id-ID')}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Penerimaan Tunai:</span>
              <span className="font-bold">Rp{closeResult.cashCollected?.toLocaleString('id-ID')}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Kas Keluar:</span>
              <span className="font-bold">Rp{closeResult.cashOut?.toLocaleString('id-ID')}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Uang Fisik Kasir:</span>
              <span className="font-bold">Rp{closeResult.actualCash?.toLocaleString('id-ID')}</span>
            </div>
          </div>
        </div>
      )}

      {/* Shift History Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-bold text-slate-900 text-sm">Riwayat Rekonsiliasi Kas Kasir</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadCsv('shifts')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold transition active:scale-95 disabled:opacity-50"
              title="Unduh rekapitulasi shift kasir dalam format CSV"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>{exporting === 'shifts' ? 'Mengunduh...' : 'Export Shift CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadCsv('orders')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition active:scale-95 disabled:opacity-50"
              title="Unduh seluruh pesanan & transaksi dalam format CSV"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>{exporting === 'orders' ? 'Mengunduh...' : 'Export Order CSV'}</span>
            </button>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="p-6 text-center text-slate-400 text-xs font-medium">Belum ada riwayat shift</div>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {history.map((s) => (
              <div key={s.id} className="p-4 flex items-center justify-between hover:bg-slate-50">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">
                      Modal: Rp{(s.startCash || 0).toLocaleString('id-ID')}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        s.closedAt ? 'bg-slate-100 text-slate-700' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {s.closedAt ? 'Selesai' : 'Aktif'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {new Date(s.openedAt).toLocaleString('id-ID')}
                    {s.closedAt && ` - ${new Date(s.closedAt).toLocaleTimeString('id-ID')}`}
                  </p>
                </div>

                <div className="text-right">
                  {s.closedAt ? (
                    <div>
                      <span className="font-bold text-slate-900">
                        Fisik: Rp{(s.actualCash || 0).toLocaleString('id-ID')}
                      </span>
                      <p
                        className={`text-[10px] font-black ${
                          s.difference === 0
                            ? 'text-emerald-700'
                            : s.difference > 0
                            ? 'text-blue-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {s.difference === 0 ? 'SEIMBANG' : `Selisih: Rp${(s.difference || 0).toLocaleString('id-ID')}`}
                      </p>
                    </div>
                  ) : (
                    <span className="text-emerald-600 font-bold">Sedang Berjalan</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Buka Shift */}
      {showOpenModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <form onSubmit={handleOpenShift} className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4">
            <div className="text-center">
              <span className="text-3xl">🔓</span>
              <h3 className="font-black text-slate-900 text-base mt-1">Buka Shift Kasir Baru</h3>
              <p className="text-xs text-slate-500">Masukkan modal kas awal untuk uang kembalian</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Modal Kas Awal (Rp)</label>
              <input
                type="number"
                step="5000"
                value={startCashInput}
                onChange={(e) => setStartCashInput(e.target.value)}
                className="w-full px-3 py-2 text-lg font-black border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden text-center"
                required
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowOpenModal(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={actionLoading}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl disabled:opacity-50"
              >
                {actionLoading ? 'Membuka...' : 'Buka Shift'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tutup Shift */}
      {showCloseModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCloseShift} className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4">
            <div className="text-center">
              <span className="text-3xl">🔒</span>
              <h3 className="font-black text-slate-900 text-base mt-1">Tutup Shift Kasir</h3>
              <p className="text-xs text-slate-500">Hitung total uang fisik kasir di laci saat ini</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Total Fisik Uang Tunai (Rp)</label>
              <input
                type="number"
                step="1000"
                placeholder="Jumlah uang di laci kasir"
                value={actualCashInput}
                onChange={(e) => setActualCashInput(e.target.value)}
                className="w-full px-3 py-2 text-lg font-black border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden text-center"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Pengeluaran Kas Kecil (Rp)</label>
              <input
                type="number"
                step="1000"
                placeholder="Beli sabun/plastik (opsional)"
                value={cashOutInput}
                onChange={(e) => setCashOutInput(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Catatan</label>
              <input
                type="text"
                placeholder="Keterangan tutup shift (opsional)"
                value={closeNotesInput}
                onChange={(e) => setCloseNotesInput(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowCloseModal(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={actionLoading || !actualCashInput}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold rounded-xl disabled:opacity-50"
              >
                {actionLoading ? 'Menghitung...' : 'Tutup & Rekonsiliasi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cashier PIN Switch Modal */}
      <CashierSwitchModal
        isOpen={showCashierModal}
        onClose={() => setShowCashierModal(false)}
        activeCashier={activeCashier}
        onCashierChanged={setActiveCashier}
      />
    </div>
  );
}
