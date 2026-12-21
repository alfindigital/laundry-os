import type { Metadata, Viewport } from 'next';
import './globals.css';
import Link from 'next/link';
import BottomNav from '@/components/BottomNav';
import { Sparkles } from 'lucide-react';

export const metadata: Metadata = {
  title: 'LaundryOS — Kasir & Operasional Laundry UMKM',
  description: 'Sistem kasir laundry kiloan modern, WhatsApp-first, pelacak produksi 7-tahap, dan printer thermal bluetooth',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'LaundryOS',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#047857',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className="h-full bg-slate-50 antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 selection:bg-emerald-100 selection:text-emerald-900 font-sans">
        {/* Top App Bar */}
        <header className="sticky top-0 z-40 bg-emerald-700/95 backdrop-blur-md text-white border-b border-emerald-800/40 shadow-xs">
          <div className="max-w-4xl mx-auto px-4 py-2.5 flex items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2.5 font-black text-lg tracking-tight hover:opacity-90 active:scale-95 transition"
            >
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-xl shadow-xs">
                🧺
              </div>
              <div className="flex flex-col">
                <span className="leading-none text-base sm:text-lg font-black tracking-tight">LaundryOS</span>
                <span className="text-[10px] text-emerald-200/90 font-medium leading-tight">Laundry Contoh</span>
              </div>
            </Link>

            {/* Desktop Navigation Links */}
            <nav className="hidden sm:flex items-center gap-2 text-xs font-semibold">
              <Link
                href="/pos"
                className="px-3.5 py-2 rounded-xl bg-emerald-800/80 hover:bg-emerald-900 text-white transition active:scale-95 border border-emerald-600/30 flex items-center gap-1.5"
              >
                <span>⚡</span>
                <span>Kasir POS</span>
              </Link>
              <Link
                href="/production"
                className="px-3.5 py-2 rounded-xl bg-emerald-800/80 hover:bg-emerald-900 text-white transition active:scale-95 border border-emerald-600/30 flex items-center gap-1.5"
              >
                <span>📋</span>
                <span>Produksi</span>
              </Link>
              <Link
                href="/shifts"
                className="px-3.5 py-2 rounded-xl bg-emerald-800/80 hover:bg-emerald-900 text-white transition active:scale-95 border border-emerald-600/30 flex items-center gap-1.5"
              >
                <span>💵</span>
                <span>Kas Shift</span>
              </Link>
            </nav>

            {/* Outlet Status Badge on Mobile */}
            <div className="flex items-center gap-1.5 bg-emerald-800/60 px-2.5 py-1 rounded-full text-[11px] font-semibold text-emerald-100 border border-emerald-600/40">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>Buka</span>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 max-w-4xl mx-auto w-full px-3.5 sm:px-6 py-4 pb-28 sm:pb-12">
          {children}
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <BottomNav />

        {/* Desktop Minimal Footer */}
        <footer className="hidden sm:block bg-white border-t border-slate-200/80 py-4 text-center text-xs text-slate-500">
          <div className="max-w-4xl mx-auto px-4 flex justify-between items-center">
            <span>LaundryOS &copy; 2026 — Sistem Kasir & Operasional Ramah UMKM Indonesia</span>
            <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> WhatsApp-First Engine
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
