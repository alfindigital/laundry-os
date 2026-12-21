'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

export default function PublicTrackingPage() {
  const params = useParams();
  const id = params?.id as string;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    fetch(`/api/track/${id}`)
      .then((res) => res.json())
      .then((resData) => {
        if (resData.success) {
          setData(resData.data);
        } else {
          setError(resData.error || 'Pesanan tidak ditemukan');
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="max-w-md mx-auto py-16 text-center text-slate-400 space-y-2">
        <p className="animate-spin text-4xl">⏳</p>
        <p className="text-sm font-bold text-slate-600">Memuat status cucian...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto py-12 text-center bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-3">
        <p className="text-4xl">🔍</p>
        <h2 className="text-lg font-black text-slate-900">Nota Tidak Ditemukan</h2>
        <p className="text-xs text-slate-500">
          Nomor nota <span className="font-bold">{id}</span> tidak ditemukan atau telah kadaluarsa.
        </p>
        <Link href="/" className="inline-block px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
          Kembali ke Beranda
        </Link>
      </div>
    );
  }

  const steps = [
    { label: 'Diterima', icon: '📝' },
    { label: 'Dicuci', icon: '🧺' },
    { label: 'Kering', icon: '☀️' },
    { label: 'Setrika', icon: '👔' },
    { label: 'Packing', icon: '📦' },
    { label: 'Siap Ambil', icon: '📍' },
    { label: 'Selesai', icon: '✅' },
  ];

  return (
    <div className="max-w-md mx-auto space-y-4 pb-12">
      {/* Header Nota */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm text-center space-y-1">
        <span className="text-3xl">🧺</span>
        <h1 className="font-black text-lg text-slate-900">{data.outletName || 'Laundry'}</h1>
        <p className="text-xs text-slate-500">{data.outletAddress}</p>
        <div className="pt-2">
          <span className="inline-block text-xs font-black px-3 py-1 bg-slate-100 text-slate-700 rounded-full">
            No. Nota: {data.invoiceNumber}
          </span>
        </div>
      </div>

      {/* Progress Status Stepper */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
        <div className="text-center space-y-0.5">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Status Cucian</span>
          <h2 className="text-xl font-black text-emerald-700">{data.statusText}</h2>
          {data.rackLocation && (
            <p className="text-xs font-bold text-purple-700 bg-purple-50 inline-block px-2.5 py-1 rounded-full mt-1">
              📍 Posisi: {data.rackLocation}
            </p>
          )}
        </div>

        {/* Stepper Grid */}
        <div className="grid grid-cols-7 gap-1 pt-2">
          {steps.map((step, idx) => {
            const isDone = data.currentStepIndex >= idx;
            const isCurrent = data.currentStepIndex === idx;
            return (
              <div key={idx} className="flex flex-col items-center gap-1">
                <div
                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-bold transition ${
                    isCurrent
                      ? 'bg-emerald-600 text-white ring-4 ring-emerald-100 scale-110'
                      : isDone
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-300'
                  }`}
                >
                  {step.icon}
                </div>
                <span
                  className={`text-[9px] font-bold text-center leading-tight ${
                    isCurrent ? 'text-emerald-700' : isDone ? 'text-slate-700' : 'text-slate-300'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rincian Nota Cucian */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-3 text-xs">
        <h3 className="font-bold text-slate-400 uppercase tracking-wider text-[11px]">Rincian Pesanan</h3>

        <div className="flex justify-between text-slate-600 pb-2 border-b border-slate-100">
          <span>Pelanggan:</span>
          <span className="font-bold text-slate-900">{data.customerName} ({data.maskedPhone})</span>
        </div>

        <div className="space-y-1.5 py-1">
          {data.items?.map((item: any, idx: number) => (
            <div key={idx} className="flex justify-between items-center text-slate-800">
              <span>• {item.serviceName} ({item.quantity} {item.unitType})</span>
              <span className="font-bold">Rp{item.totalPrice?.toLocaleString('id-ID')}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-100 pt-2 space-y-1">
          <div className="flex justify-between text-slate-500">
            <span>Subtotal:</span>
            <span>Rp{data.subtotal?.toLocaleString('id-ID')}</span>
          </div>
          {data.discount > 0 && (
            <div className="flex justify-between text-emerald-600">
              <span>Diskon:</span>
              <span>-Rp{data.discount?.toLocaleString('id-ID')}</span>
            </div>
          )}
          <div className="flex justify-between text-sm font-black text-slate-900 pt-1">
            <span>Total Tagihan:</span>
            <span className="text-emerald-700">Rp{data.grandTotal?.toLocaleString('id-ID')}</span>
          </div>
        </div>

        {/* Payment Status Card */}
        <div
          className={`p-3 rounded-xl border flex items-center justify-between font-bold ${
            data.isPaid
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <span>Status Pembayaran:</span>
          <span>{data.paymentStatusText}</span>
        </div>

        {!data.isPaid && data.remainingBalance > 0 && (
          <p className="text-center text-rose-600 font-bold text-[11px]">
            Sisa Tagihan yang Harus Dibayar: Rp{data.remainingBalance?.toLocaleString('id-ID')}
          </p>
        )}
      </div>

      {/* Outlet Contact Button */}
      {data.outletPhone && (
        <a
          href={`https://wa.me/${data.outletPhone.replace(/[^0-9]/g, '')}`}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-center py-3 bg-white hover:bg-slate-50 border border-slate-200 text-emerald-700 font-bold text-xs rounded-2xl shadow-xs transition"
        >
          💬 Hubungi Laundry via WhatsApp
        </a>
      )}
    </div>
  );
}
