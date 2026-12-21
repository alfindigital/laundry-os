'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  ArrowLeft, 
  Zap, 
  User, 
  Phone, 
  FileText, 
  Minus, 
  Plus, 
  Check, 
  Printer, 
  MessageSquare, 
  ExternalLink,
  RotateCcw,
  Sparkles,
  KeyRound
} from 'lucide-react';
import CashierSwitchModal, { ActiveCashier } from '@/components/CashierSwitchModal';

interface Service {
  id: string;
  name: string;
  unitType: 'KG' | 'PCS' | 'METER';
  pricePerUnit: number;
  minUnit: number;
}

export default function PosPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [activeTab, setActiveTab] = useState<'KG' | 'PCS'>('KG');
  const [selectedService, setSelectedService] = useState<Service | null>(null);

  // Cashier State
  const [activeCashier, setActiveCashier] = useState<ActiveCashier | null>(null);
  const [showCashierModal, setShowCashierModal] = useState(false);

  // Form State
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [quantity, setQuantity] = useState<string>('3.0');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'QRIS' | 'UNPAID'>('CASH');
  const [paidAmount, setPaidAmount] = useState<string>('');

  // UI state
  const [loading, setLoading] = useState(false);
  const [resultModal, setResultModal] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    // Load persisted cashier from localStorage
    try {
      const saved = localStorage.getItem('laundryos_active_cashier');
      if (saved) {
        setActiveCashier(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Failed to parse cached cashier:', e);
    }
  }, []);

  useEffect(() => {
    fetch('/api/services')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data.length > 0) {
          setServices(data.data);
          const firstKg = data.data.find((s: Service) => s.unitType === 'KG');
          if (firstKg) setSelectedService(firstKg);
        }
      })
      .catch((err) => console.error('Failed to load services:', err));
  }, []);

  // Calculate billable qty & price
  const numQty = parseFloat(quantity) || 0;
  const minUnit = selectedService?.minUnit || 1.0;
  const isMinimumApplied = selectedService?.unitType === 'KG' && numQty < minUnit && numQty > 0;
  const billableQty = isMinimumApplied ? minUnit : numQty;
  const unitPrice = selectedService?.pricePerUnit || 0;
  const calculatedTotal = Math.round(billableQty * unitPrice);

  const adjustWeight = (delta: number) => {
    const curr = parseFloat(quantity) || 0;
    const next = Math.max(0.1, Number((curr + delta).toFixed(2)));
    setQuantity(next.toString());
  };

  const setWeightValue = (val: number) => {
    setQuantity(val.toFixed(1));
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedService) {
      setErrorMsg('Pilih layanan cucian terlebih dahulu');
      return;
    }
    if (!customerPhone.trim() || !customerName.trim()) {
      setErrorMsg('Nama dan nomor WhatsApp pelanggan wajib diisi');
      return;
    }
    if (numQty <= 0) {
      setErrorMsg('Berat atau jumlah harus lebih besar dari 0');
      return;
    }

    setLoading(true);

    try {
      const payloadPaid =
        paymentMethod === 'UNPAID'
          ? 0
          : paidAmount
          ? parseFloat(paidAmount)
          : calculatedTotal;

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          createdById: activeCashier?.id,
          items: [
            {
              serviceId: selectedService.id,
              quantity: numQty,
              notes: notes.trim() || undefined,
            },
          ],
          paymentMethod,
          paidAmount: payloadPaid,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        setErrorMsg(data.error || 'Gagal membuat pesanan');
      } else {
        setResultModal(data);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan jaringan');
    } finally {
      setLoading(false);
    }
  };

  const handlePrintBluetooth = async () => {
    if (!resultModal) return;
    try {
      if (!('bluetooth' in navigator)) {
        alert('Web Bluetooth tidak didukung pada browser ini. Gunakan Google Chrome pada Android atau Desktop.');
        return;
      }
      alert('Menghubungkan ke printer Bluetooth thermal 58mm...');
    } catch (err: any) {
      alert(`Gagal mencetak: ${err.message}`);
    }
  };

  const resetForm = () => {
    setResultModal(null);
    setCustomerName('');
    setCustomerPhone('');
    setQuantity('3.0');
    setNotes('');
    setPaidAmount('');
    setPaymentMethod('CASH');
  };

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-36">
      {/* Top Header */}
      <div className="flex items-center justify-between py-1 border-b border-slate-200/80">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-emerald-700 active:scale-95 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali</span>
        </Link>
        <div className="text-center">
          <h1 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-emerald-600 fill-emerald-600" />
            <span>Kasir POS Cepat</span>
          </h1>
        </div>
        <button
          type="button"
          onClick={resetForm}
          className="text-xs text-slate-400 hover:text-rose-600 font-semibold flex items-center gap-1"
          title="Reset Form"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Reset</span>
        </button>
      </div>

      {/* Cashier Quick Switch Bar */}
      <div className="flex items-center justify-between bg-emerald-50/80 border border-emerald-200/80 px-3.5 py-2 rounded-2xl">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-xs shadow-xs font-black">
            {activeCashier ? activeCashier.fullName.slice(0, 1) : 'K'}
          </div>
          <div className="flex flex-col text-left">
            <span className="text-xs font-black text-emerald-950 leading-tight">
              {activeCashier ? activeCashier.fullName : 'Kasir Belum Terpilih'}
            </span>
            <span className="text-[10px] text-emerald-700 font-semibold leading-none">
              {activeCashier ? `Role: ${activeCashier.role}` : 'Ketuk tombol untuk verifikasi PIN / ganti kasir'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowCashierModal(true)}
          className="flex items-center gap-1 text-xs font-bold text-emerald-800 bg-white hover:bg-emerald-100 border border-emerald-300 px-2.5 py-1.5 rounded-xl shadow-xs transition active:scale-95"
        >
          <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
          <span>{activeCashier ? 'Ganti Kasir' : 'Pilih Kasir'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 font-bold flex items-center gap-2 animate-shake">
          <span>⚠️</span>
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmitOrder} className="space-y-3.5">
        {/* Step 1: Customer Info */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-wider">
            <User className="w-3.5 h-3.5 text-emerald-600" />
            <span>1. Data Pelanggan</span>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nomor WhatsApp <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="tel"
                  inputMode="tel"
                  placeholder="08xxxxxxxxxx"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full px-3.5 py-3 text-sm font-semibold border border-slate-200 rounded-2xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:outline-hidden bg-slate-50/50"
                  required
                />
                <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nama Lengkap <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="Nama Pelanggan"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3.5 py-3 text-sm font-semibold border border-slate-200 rounded-2xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:outline-hidden bg-slate-50/50"
                required
              />
            </div>
          </div>
        </div>

        {/* Step 2: Service Selection */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>2. Pilih Layanan</span>
            </div>

            {/* Category Pill Switcher */}
            <div className="flex bg-slate-100 p-1 rounded-2xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab('KG')}
                className={`px-3 py-1.5 rounded-xl transition-all ${
                  activeTab === 'KG'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                ⚖️ Kiloan
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('PCS')}
                className={`px-3 py-1.5 rounded-xl transition-all ${
                  activeTab === 'PCS'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                👔 Satuan
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {services
              .filter((s) => (activeTab === 'KG' ? s.unitType === 'KG' : s.unitType !== 'KG'))
              .map((srv) => {
                const isSelected = selectedService?.id === srv.id;
                return (
                  <button
                    type="button"
                    key={srv.id}
                    onClick={() => setSelectedService(srv)}
                    className={`p-3.5 rounded-2xl border text-left flex justify-between items-center transition-all active:scale-98 ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/80 text-emerald-950 ring-2 ring-emerald-500 shadow-xs'
                        : 'border-slate-200/80 hover:border-slate-300 text-slate-800 bg-white'
                    }`}
                  >
                    <div>
                      <p className="font-bold text-xs sm:text-sm">{srv.name}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {srv.unitType === 'KG' ? `Min. ${srv.minUnit} kg` : 'Per Satuan'}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-black text-xs sm:text-sm text-emerald-700 block">
                        Rp{srv.pricePerUnit.toLocaleString('id-ID')}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">/{srv.unitType.toLowerCase()}</span>
                    </div>
                  </button>
                );
              })}
          </div>
        </div>

        {/* Step 3: Weight / Quantity Keypad */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-wider">
              <span>⚖️</span>
              <span>
                3. {selectedService?.unitType === 'KG' ? 'Timbangan Kiloan' : 'Jumlah Barang (Pcs)'}
              </span>
            </div>
            {isMinimumApplied && (
              <span className="text-[10px] font-bold text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded-full border border-amber-200">
                Min. {minUnit} kg berlaku
              </span>
            )}
          </div>

          {/* Large Numeric Stepper */}
          <div className="bg-slate-50/80 rounded-2xl p-3 border border-slate-200/80">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => adjustWeight(-0.5)}
                className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-700 font-black text-xl flex items-center justify-center hover:bg-slate-100 active:scale-90 shadow-xs transition"
              >
                <Minus className="w-5 h-5" />
              </button>

              <div className="flex-1 text-center">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.05"
                  min="0.1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full text-3xl sm:text-4xl font-black text-center text-slate-900 bg-transparent focus:outline-hidden"
                />
                <span className="text-xs font-bold text-slate-400 block -mt-1">
                  {selectedService?.unitType === 'KG' ? 'Kilogram (Kg)' : 'Pcs'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => adjustWeight(0.5)}
                className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-700 font-black text-xl flex items-center justify-center hover:bg-slate-100 active:scale-90 shadow-xs transition"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Preset Buttons */}
            {selectedService?.unitType === 'KG' && (
              <div className="grid grid-cols-5 gap-1.5 mt-3 pt-3 border-t border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setWeightValue(1)}
                  className="py-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 active:scale-95 transition"
                >
                  1 kg
                </button>
                <button
                  type="button"
                  onClick={() => setWeightValue(2)}
                  className="py-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 active:scale-95 transition"
                >
                  2 kg
                </button>
                <button
                  type="button"
                  onClick={() => setWeightValue(3)}
                  className="py-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 active:scale-95 transition"
                >
                  3 kg
                </button>
                <button
                  type="button"
                  onClick={() => setWeightValue(5)}
                  className="py-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 active:scale-95 transition"
                >
                  5 kg
                </button>
                <button
                  type="button"
                  onClick={() => setWeightValue(3)}
                  className="py-2 bg-emerald-100/70 hover:bg-emerald-200/70 text-emerald-800 rounded-xl text-xs font-black active:scale-95 transition"
                >
                  Reset
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Khusus</label>
            <input
              type="text"
              placeholder="Contoh: Pisah baju putih, luntur, pewangi ekstra"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs border border-slate-200 rounded-2xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden bg-slate-50/50"
            />
          </div>
        </div>

        {/* Step 4: Payment Selector Card */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-xs font-black text-slate-400 uppercase tracking-wider">
            <span>💳</span>
            <span>4. Metode Pembayaran</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setPaymentMethod('CASH')}
              className={`py-3 px-2 rounded-2xl border text-center transition-all active:scale-95 ${
                paymentMethod === 'CASH'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-500 font-black'
                  : 'border-slate-200 text-slate-600 bg-white font-semibold'
              }`}
            >
              <span className="text-base block mb-0.5">💵</span>
              <span className="text-xs block">Tunai</span>
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('QRIS')}
              className={`py-3 px-2 rounded-2xl border text-center transition-all active:scale-95 ${
                paymentMethod === 'QRIS'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-500 font-black'
                  : 'border-slate-200 text-slate-600 bg-white font-semibold'
              }`}
            >
              <span className="text-base block mb-0.5">📱</span>
              <span className="text-xs block">QRIS</span>
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('UNPAID')}
              className={`py-3 px-2 rounded-2xl border text-center transition-all active:scale-95 ${
                paymentMethod === 'UNPAID'
                  ? 'border-amber-600 bg-amber-50 text-amber-950 ring-2 ring-amber-500 font-black'
                  : 'border-slate-200 text-slate-600 bg-white font-semibold'
              }`}
            >
              <span className="text-base block mb-0.5">⏳</span>
              <span className="text-xs block">Nanti</span>
            </button>
          </div>
        </div>

        {/* Sticky Bottom Sheet for Mobile & Desktop */}
        <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 p-3.5 sm:p-4 shadow-[0_-8px_30px_rgba(0,0,0,0.1)] z-50">
          <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Total Tagihan</p>
              <p className="text-xl sm:text-2xl font-black text-emerald-700 tracking-tight leading-none mt-0.5">
                Rp{calculatedTotal.toLocaleString('id-ID')}
              </p>
              <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                {billableQty} {selectedService?.unitType.toLowerCase()} • {paymentMethod}
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex-1 max-w-xs py-3.5 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm rounded-2xl shadow-md transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <Zap className="w-4 h-4 fill-white" />
              <span>{loading ? 'Memproses...' : 'Proses Nota 🚀'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Post-Order Success Modal */}
      {resultModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl space-y-4">
            <div className="text-center space-y-1">
              <div className="w-14 h-14 mx-auto rounded-3xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-2xl shadow-xs">
                🎉
              </div>
              <h3 className="text-base sm:text-lg font-black text-slate-900">Nota Berhasil Dibuat!</h3>
              <p className="text-xs text-slate-500 font-mono font-bold">
                {resultModal.data?.invoiceNumber}
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400 font-medium">Pelanggan:</span>
                <span className="font-bold text-slate-800">{customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-medium">Total Tagihan:</span>
                <span className="font-black text-emerald-700">Rp{calculatedTotal.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-medium">Status Bayar:</span>
                <span className="font-bold text-slate-800 uppercase">{paymentMethod}</span>
              </div>
            </div>

            <div className="space-y-2">
              <a
                href={resultModal.whatsapp?.intentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm rounded-2xl shadow-sm transition active:scale-95"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Kirim Nota via WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={handlePrintBluetooth}
                className="w-full flex items-center justify-center gap-2 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm rounded-2xl shadow-sm transition active:scale-95"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Struk Thermal (Bluetooth)</span>
              </button>

              <Link
                href={`/track/${resultModal.data?.invoiceNumber}`}
                className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs text-slate-600 hover:text-emerald-700 font-bold"
              >
                <span>Lihat Nota Publik Pelanggan</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            <button
              type="button"
              onClick={resetForm}
              className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs rounded-2xl transition active:scale-95"
            >
              + Buat Nota Baru Lagi
            </button>
          </div>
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
