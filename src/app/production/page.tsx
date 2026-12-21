'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

interface OrderItem {
  service?: { name: string };
  quantity: number;
  totalPrice: number;
}

interface Order {
  id: string;
  invoiceNumber: string;
  laundryStatus: string;
  paymentStatus: string;
  grandTotal: number;
  rackLocation?: string;
  createdAt: number;
  customer?: { name: string; phone: string };
  items?: OrderItem[];
}

const STATUS_FLOW = [
  { key: 'RECEIVED', label: 'Diterima', next: 'WASHING', nextLabel: '🧺 Mulai Cuci' },
  { key: 'WASHING', label: 'Dicuci', next: 'DRYING', nextLabel: '☀️ Mulai Keringkan' },
  { key: 'DRYING', label: 'Dikeringkan', next: 'IRONING', nextLabel: '👔 Mulai Setrika' },
  { key: 'IRONING', label: 'Disetrika', next: 'PACKED', nextLabel: '📦 Mulai Packing' },
  { key: 'PACKED', label: 'Dipacking', next: 'READY_TO_PICKUP', nextLabel: '📍 Masukkan ke Rak' },
  { key: 'READY_TO_PICKUP', label: 'Siap Diambil', next: 'COMPLETED', nextLabel: '✅ Serahkan ke Pelanggan' },
  { key: 'COMPLETED', label: 'Selesai', next: null, nextLabel: '' },
];

export default function ProductionPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeTab, setActiveTab] = useState('RECEIVED');
  const [loading, setLoading] = useState(true);

  // Rack modal state
  const [rackModalOrder, setRackModalOrder] = useState<Order | null>(null);
  const [rackLocationInput, setRackLocationInput] = useState('Rak A-01');
  const [advanceLoading, setAdvanceLoading] = useState(false);
  const [waNotification, setWaNotification] = useState<any>(null);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/orders');
      const data = await res.json();
      if (data.success) {
        setOrders(data.data);
      }
    } catch (err) {
      console.error('Failed to load production orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleAdvanceStatus = async (order: Order, nextStatus: string) => {
    if (nextStatus === 'READY_TO_PICKUP') {
      setRackModalOrder(order);
      return;
    }

    setAdvanceLoading(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus: nextStatus }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchOrders();
      } else {
        alert(`Gagal: ${data.error}`);
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setAdvanceLoading(false);
    }
  };

  const handleConfirmRack = async () => {
    if (!rackModalOrder) return;
    setAdvanceLoading(true);
    try {
      const res = await fetch(`/api/orders/${rackModalOrder.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toStatus: 'READY_TO_PICKUP',
          rackLocation: rackLocationInput.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setWaNotification(data.whatsapp);
        await fetchOrders();
      } else {
        alert(`Gagal: ${data.error}`);
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setAdvanceLoading(false);
    }
  };

  const currentTabOrders = orders.filter((o) => o.laundryStatus === activeTab);
  const currentStepInfo = STATUS_FLOW.find((s) => s.key === activeTab);

  return (
    <div className="space-y-5 max-w-4xl mx-auto pb-20">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2">
            <span>📋</span> Papan Alur Produksi
          </h1>
          <p className="text-xs text-slate-500">Pindahkan status cucian dari cuci hingga rak siap diambil</p>
        </div>
        <button
          type="button"
          onClick={fetchOrders}
          className="text-xs px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg font-bold text-slate-700"
        >
          🔄 Segarkan
        </button>
      </div>

      {/* Horizontal Status Stepper Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-2 no-scrollbar">
        {STATUS_FLOW.map((s) => {
          const count = orders.filter((o) => o.laundryStatus === s.key).length;
          const isActive = activeTab === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setActiveTab(s.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-2 transition ${
                isActive
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>{s.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  isActive ? 'bg-emerald-800 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Stage Orders List */}
      {loading ? (
        <div className="p-8 text-center text-slate-400">
          <p className="animate-spin text-2xl mb-2">⏳</p>
          <p className="text-xs font-bold">Memuat pesanan cucian...</p>
        </div>
      ) : currentTabOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-400 space-y-2">
          <p className="text-4xl">🧺</p>
          <p className="text-sm font-bold text-slate-600">Tidak ada cucian di tahap {currentStepInfo?.label}</p>
          <p className="text-xs text-slate-400">Seluruh pakaian pada tahap ini sudah diproses ke tahap berikutnya.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {currentTabOrders.map((order) => (
            <div
              key={order.id}
              className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between space-y-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-sm text-slate-900">{order.invoiceNumber}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                      order.paymentStatus === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {order.paymentStatus === 'PAID' ? 'LUNAS' : 'BELUM LUNAS'}
                  </span>
                </div>

                <p className="text-xs font-bold text-slate-800">{order.customer?.name || 'Pelanggan'}</p>
                <p className="text-[11px] text-slate-500">
                  Total: <span className="font-bold text-slate-800">Rp{order.grandTotal.toLocaleString('id-ID')}</span>
                  {order.rackLocation && (
                    <span className="ml-2 bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded font-bold">
                      📍 {order.rackLocation}
                    </span>
                  )}
                </p>

                <div className="text-[11px] text-slate-600 border-t border-slate-100 pt-1.5">
                  {order.items?.map((item, idx) => (
                    <p key={idx} className="truncate">
                      • {item.service?.name} ({item.quantity} kg/pcs)
                    </p>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <Link
                  href={`/track/${order.invoiceNumber}`}
                  className="text-xs text-slate-500 hover:text-emerald-700 font-semibold underline"
                >
                  Lihat Nota
                </Link>

                {currentStepInfo?.next && (
                  <button
                    type="button"
                    disabled={advanceLoading}
                    onClick={() => handleAdvanceStatus(order, currentStepInfo.next!)}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition active:scale-95 disabled:opacity-50"
                  >
                    {currentStepInfo.nextLabel} &rarr;
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Masukkan ke Rak */}
      {rackModalOrder && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4">
            <div className="text-center">
              <span className="text-3xl">📍</span>
              <h3 className="font-black text-slate-900 text-base mt-1">Simpan Cucian ke Rak</h3>
              <p className="text-xs text-slate-500">Tentukan lokasi rak pakaian agar mudah dicari saat diambil</p>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
              <p className="font-bold text-slate-800">{rackModalOrder.invoiceNumber}</p>
              <p className="text-slate-500">{rackModalOrder.customer?.name}</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Lokasi Rak Penyimpanan</label>
              <input
                type="text"
                value={rackLocationInput}
                onChange={(e) => setRackLocationInput(e.target.value)}
                placeholder="Contoh: Rak B-04, Gantungan 12"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-hidden font-bold"
              />
            </div>

            {waNotification && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                <p className="text-xs font-bold text-emerald-800">✅ Status Berubah: Siap Diambil!</p>
                <a
                  href={waNotification.intentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-center py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg"
                >
                  💬 Kirim Notifikasi WhatsApp ke Pelanggan
                </a>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setRackModalOrder(null);
                  setWaNotification(null);
                }}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
              >
                Tutup
              </button>
              {!waNotification && (
                <button
                  type="button"
                  disabled={advanceLoading || !rackLocationInput.trim()}
                  onClick={handleConfirmRack}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl disabled:opacity-50"
                >
                  {advanceLoading ? 'Menyimpan...' : 'Simpan ke Rak'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
