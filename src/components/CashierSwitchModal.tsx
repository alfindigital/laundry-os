'use client';

import React, { useState, useEffect } from 'react';
import { UserCheck, Lock, X, Check, ShieldAlert, KeyRound } from 'lucide-react';

export interface ActiveCashier {
  id: string;
  fullName: string;
  username: string;
  role: 'OWNER' | 'CASHIER' | 'OPERATOR';
  outletId?: string | null;
}

interface CashierSwitchModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeCashier: ActiveCashier | null;
  onCashierChanged: (cashier: ActiveCashier | null) => void;
}

export default function CashierSwitchModal({
  isOpen,
  onClose,
  activeCashier,
  onCashierChanged,
}: CashierSwitchModalProps) {
  const [users, setUsers] = useState<ActiveCashier[]>([]);
  const [selectedUser, setSelectedUser] = useState<ActiveCashier | null>(null);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      setPin('');
      fetch('/api/users')
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.data) {
            setUsers(data.data);
            if (activeCashier) {
              const matched = data.data.find((u: ActiveCashier) => u.id === activeCashier.id);
              setSelectedUser(matched || data.data[0]);
            } else if (data.data.length > 0) {
              setSelectedUser(data.data[0]);
            }
          }
        })
        .catch((err) => console.error('Gagal mengambil daftar kasir:', err));
    }
  }, [isOpen, activeCashier]);

  if (!isOpen) return null;

  const handleKeyPress = (num: string) => {
    if (pin.length < 12) {
      setPin((prev) => prev + num);
      setErrorMsg('');
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setErrorMsg('');
  };

  const handleClear = () => {
    setPin('');
    setErrorMsg('');
  };

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedUser) {
      setErrorMsg('Pilih kasir terlebih dahulu');
      return;
    }
    if (!pin.trim()) {
      setErrorMsg('Masukkan PIN atau kata sandi');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/users/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: selectedUser.id,
          pin: pin.trim(),
        }),
      });

      const data = await res.json();
      if (data.success && data.data) {
        localStorage.setItem('laundryos_active_cashier', JSON.stringify(data.data));
        onCashierChanged(data.data);
        onClose();
      } else {
        setErrorMsg(data.error || 'PIN / Kata sandi tidak valid');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghubungi server');
    } finally {
      setLoading(false);
    }
  };

  const handleLockSession = () => {
    localStorage.removeItem('laundryos_active_cashier');
    onCashierChanged(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-white rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 leading-none">Ganti / Verifikasi Kasir</h3>
              <p className="text-[11px] text-slate-400 mt-0.5">Pilih staf dan masukkan PIN</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Staff Selection Pills */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-600">Pilih Staf Kasir:</label>
          <div className="grid grid-cols-1 gap-1.5 max-h-36 overflow-y-auto pr-1">
            {users.map((u) => {
              const isSelected = selectedUser?.id === u.id;
              const isCurrent = activeCashier?.id === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setSelectedUser(u);
                    setErrorMsg('');
                  }}
                  className={`flex items-center justify-between p-2.5 rounded-xl border text-left transition ${
                    isSelected
                      ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950 font-bold'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700 font-medium'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <UserCheck className={`w-4 h-4 ${isSelected ? 'text-emerald-700' : 'text-slate-400'}`} />
                    <span className="text-xs">{u.fullName}</span>
                    <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">
                      {u.role}
                    </span>
                  </div>
                  {isCurrent && (
                    <span className="text-[10px] font-bold text-emerald-600 bg-emerald-100/60 px-1.5 py-0.5 rounded">
                      Aktif
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* PIN Input & Display */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-600">PIN / Password ({selectedUser?.fullName}):</label>
            <span className="text-[10px] text-slate-400">PIN default: 1234</span>
          </div>

          <div className="relative">
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleVerify();
                }
              }}
              placeholder="Masukkan PIN..."
              className="w-full text-center text-xl tracking-widest font-black py-2.5 px-4 bg-slate-50 border border-slate-300 rounded-2xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              autoFocus
            />
          </div>

          {errorMsg && (
            <div className="flex items-center gap-1.5 p-2 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Quick Touch Numpad for Tablet/Mobile POS */}
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((btn) => (
              <button
                key={btn}
                type="button"
                onClick={() => {
                  if (btn === 'C') handleClear();
                  else if (btn === '⌫') handleBackspace();
                  else handleKeyPress(btn);
                }}
                className={`py-2 rounded-xl text-sm font-black border transition active:scale-95 ${
                  btn === 'C'
                    ? 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
                    : btn === '⌫'
                    ? 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                    : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                }`}
              >
                {btn}
              </button>
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleVerify()}
            disabled={loading || !pin}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-md transition disabled:opacity-50 active:scale-98"
          >
            {loading ? (
              <span className="text-xs">Memverifikasi...</span>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span className="text-xs">Aktifkan Kasir Ini</span>
              </>
            )}
          </button>

          {activeCashier && (
            <button
              type="button"
              onClick={handleLockSession}
              className="w-full py-2 text-slate-400 hover:text-rose-600 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Kunci Layar (Keluar Kasir)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
