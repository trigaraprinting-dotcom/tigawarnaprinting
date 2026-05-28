import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useOrdersSnapshot } from '../../hooks/useOrders';
import { useAuth } from '../../contexts/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PrintInvoice } from '../../components/PrintInvoice';
import { useReactToPrint } from 'react-to-print';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import {
  Wallet, CreditCard, DollarSign, Activity, FileDown, Printer,
  ChevronLeft, ChevronRight, Search, Calendar, Clock, Landmark, FileText, CheckCircle2
} from 'lucide-react';
import { parseNumber } from '../../utils/number';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const COLORS = ['#607d6e', '#C29656', '#b285fa', '#347B5A', '#ef4444'];

const formatRupiah = (val) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);

const formatDate = (ts) => {
  if (!ts) return '-';
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatDateTime = (ts) => {
  if (!ts) return '-';
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
};

const formatInputDate = (date) => {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const parseTimestamp = (ts) => {
  if (!ts) return null;
  if (typeof ts.toMillis === 'function') return new Date(ts.toMillis());
  if (typeof ts.toDate === 'function') return ts.toDate();
  if (typeof ts.seconds === 'number') return new Date(ts.seconds * 1000);
  const d = new Date(ts);
  return isNaN(d.getTime()) ? null : d;
};

export const KasirPerforma = () => {
  const { orders, loading } = useOrdersSnapshot({});
  const { user } = useAuth();
  
  const [activeTab, setActiveTab] = useState('penerimaan'); // 'penerimaan' or 'piutang'
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 8;

  const [filterStart, setFilterStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29); // Default 30 hari terakhir
    return formatInputDate(d);
  });
  const [filterEnd, setFilterEnd] = useState(() => formatInputDate(new Date()));

  const [orderToPrint, setOrderToPrint] = useState(null);
  const printRef = useRef(null);
  const reportPrintRef = useRef(null);
  const handleReactPrint = useReactToPrint({
    contentRef: printRef,
    pageStyle: `
      @page {
        size: 58mm auto;
        margin: 0mm;
      }
      body {
        margin: 0px;
      }
    `,
    onAfterPrint: () => setOrderToPrint(null),
  });

  const handlePrintReport = useReactToPrint({
    contentRef: reportPrintRef,
    pageStyle: `
      @page {
        size: portrait;
        margin: 10mm;
      }
      body {
        margin: 0;
        color: black;
        background: white;
      }
      table {
        border-collapse: collapse;
        width: 100%;
      }
      th, td {
        border: 1px solid #1f2937;
        padding: 8px;
        text-align: left;
        font-size: 11px;
      }
    `,
  });

  useEffect(() => {
    if (!orderToPrint) return;
    const t = setTimeout(() => handleReactPrint(), 250);
    return () => clearTimeout(t);
  }, [orderToPrint, handleReactPrint]);

  const emailKasir = (user?.email || 'Unknown').toLowerCase();
  const displayName = user?.email?.split('@')[0] || 'Kasir';

  // Menyusun semua peristiwa kas masuk (penerimaan) yang diproses kasir ini
  const rawReceiptEvents = useMemo(() => {
    const events = [];
    orders.forEach((o) => {
      const dpConfirmedBy = o.dp_confirmed_by?.toLowerCase();
      const paidBy = o.paid_by?.toLowerCase();
      // 1. Peristiwa DP
      if (dpConfirmedBy === emailKasir && o.dp_confirmed_at) {
        events.push({
          id: `${o.id}-dp`,
          orderId: o.id,
          invoiceNumber: o.invoice_number || '-',
          customerName: o.customer_name || 'Umum',
          productName: o.items && o.items.length > 0 ? o.items.map(it => it.product_name).join(', ') : (o.product_name || '-'),
          type: 'DP (Uang Muka)',
          typeKey: 'DP',
          amount: Number(o.dp_amount || 0),
          paymentType: o.dp_payment_type || 'TRF',
          date: parseTimestamp(o.dp_confirmed_at),
          status: o.status,
          order: o
        });
      }
      // 2. Peristiwa Pelunasan
      if (paidBy === emailKasir && o.paid_at) {
        const sisa = Math.max(0, parseNumber(o.total_price) - parseNumber(o.dp_amount));
        events.push({
          id: `${o.id}-lunas`,
          orderId: o.id,
          invoiceNumber: o.invoice_number || '-',
          customerName: o.customer_name || 'Umum',
          productName: o.items && o.items.length > 0 ? o.items.map(it => it.product_name).join(', ') : (o.product_name || '-'),
          type: 'Pelunasan Akhir',
          typeKey: 'LUNAS',
          amount: Math.max(0, sisa),
          paymentType: o.final_payment_type === '-' ? (o.dp_payment_type || 'TRF') : (o.final_payment_type || 'TRF'),
          date: parseTimestamp(o.paid_at),
          status: o.status,
          order: o
        });
      }
    });

    // Urutkan berdasarkan tanggal terbaru
    return events.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
  }, [orders, emailKasir]);

  // Memfilter peristiwa kas berdasarkan input tanggal
  const filteredEvents = useMemo(() => {
    const start = filterStart ? new Date(`${filterStart}T00:00:00`) : null;
    const end = filterEnd ? new Date(`${filterEnd}T23:59:59.999`) : null;

    return rawReceiptEvents.filter((ev) => {
      if (!ev.date) return false;
      if (start && ev.date < start) return false;
      if (end && ev.date > end) return false;
      
      // Filter pencarian
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        return (
          ev.customerName.toLowerCase().includes(query) ||
          ev.invoiceNumber.toLowerCase().includes(query) ||
          ev.productName.toLowerCase().includes(query) ||
          ev.type.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [rawReceiptEvents, filterStart, filterEnd, searchQuery]);

  // Logika Piutang Aktif (Piutang atas pesanan yang DP-nya dikonfirmasi kasir ini dan belum lunas)
  const activeReceivables = useMemo(() => {
    return orders.filter((o) => {
      // DP dikonfirmasi kasir ini, status belum 'done' dan tidak ditolak
      const isMyOrder = o.dp_confirmed_by?.toLowerCase() === emailKasir;
      const isNotDone = o.status !== 'done' && o.status !== 'rejected';
      return isMyOrder && isNotDone;
    }).map((o) => {
      const dp = parseNumber(o.dp_amount);
      const total = parseNumber(o.total_price);
      const remaining = Math.max(0, total - dp);
      return {
        id: o.id,
        invoiceNumber: o.invoice_number || '-',
        customerName: o.customer_name || 'Umum',
        productName: o.items && o.items.length > 0 ? o.items.map(it => it.product_name).join(', ') : (o.product_name || '-'),
        totalPrice: total,
        dpAmount: dp,
        remainingBill: remaining,
        status: o.status,
        createdAt: parseTimestamp(o.created_at),
        order: o
      };
    }).sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
  }, [orders, emailKasir]);

  // Memfilter piutang aktif berdasarkan query pencarian saja (tidak dipengaruhi filter tanggal untuk outstanding)
  const filteredReceivables = useMemo(() => {
    if (!searchQuery) return activeReceivables;
    const query = searchQuery.toLowerCase();
    return activeReceivables.filter((r) =>
      r.customerName.toLowerCase().includes(query) ||
      r.invoiceNumber.toLowerCase().includes(query) ||
      r.productName.toLowerCase().includes(query)
    );
  }, [activeReceivables, searchQuery]);

  // Perhitungan Ringkasan Statistik
  const stats = useMemo(() => {
    let totalMasuk = 0;
    let totalDP = 0;
    let totalPelunasan = 0;
    let totalTx = filteredEvents.length;

    filteredEvents.forEach((ev) => {
      totalMasuk += ev.amount;
      if (ev.typeKey === 'DP') {
        totalDP += ev.amount;
      } else {
        totalPelunasan += ev.amount;
      }
    });

    // Piutang aktif (Outstanding - semua periode untuk kejelasan keuangan)
    let totalPiutang = activeReceivables.reduce((sum, r) => sum + r.remainingBill, 0);

    return { totalMasuk, totalDP, totalPelunasan, totalTx, totalPiutang };
  }, [filteredEvents, activeReceivables]);

  // Membentuk data chart tren harian berdasarkan filteredEvents
  const chartData = useMemo(() => {
    const dailyMap = {};
    // Urutkan dari terlama ke terbaru untuk chart
    const sortedEvents = [...filteredEvents].reverse();
    
    sortedEvents.forEach((ev) => {
      if (!ev.date) return;
      const key = ev.date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
      if (!dailyMap[key]) {
        dailyMap[key] = { name: key, UangMasuk: 0, DP: 0, Pelunasan: 0 };
      }
      dailyMap[key].UangMasuk += ev.amount;
      if (ev.typeKey === 'DP') {
        dailyMap[key].DP += ev.amount;
      } else {
        dailyMap[key].Pelunasan += ev.amount;
      }
    });
    return Object.values(dailyMap);
  }, [filteredEvents]);

  // Membentuk data pie chart untuk metode pembayaran
  const paymentTypeData = useMemo(() => {
    const map = { CASH: 0, TRF: 0, QRIS: 0 };
    filteredEvents.forEach((ev) => {
      const type = ev.paymentType.toUpperCase();
      if (map[type] !== undefined) {
        map[type] += ev.amount;
      } else {
        map.TRF += ev.amount; // fallback
      }
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .filter(item => item.value > 0);
  }, [filteredEvents]);

  // Paginated Data
  const currentTableData = activeTab === 'penerimaan' ? filteredEvents : filteredReceivables;
  const totalPages = Math.max(1, Math.ceil(currentTableData.length / PAGE_SIZE));
  const paginatedData = useMemo(() => {
    return currentTableData.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  }, [currentTableData, page]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, searchQuery, filterStart, filterEnd]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  // Preset Filter Tanggal
  const setDateRangePreset = (days) => {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - days);
    setFilterStart(formatInputDate(start));
    setFilterEnd(formatInputDate(end));
  };

  // Ekspor Laporan Ke PDF
  const exportPDF = () => {
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(16);
      pdf.text('Laporan Pendapatan & Performa Kasir', 14, 18);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.text(`Nama Kasir : ${displayName.toUpperCase()} (${emailKasir})`, 14, 24);
      pdf.text(`Periode Laporan: ${formatDate(new Date(filterStart))} s/d ${formatDate(new Date(filterEnd))}`, 14, 30);
      pdf.text(`Tanggal Cetak  : ${new Date().toLocaleString('id-ID')}`, 14, 36);

      // Garis pemisah
      pdf.setLineWidth(0.5);
      pdf.line(14, 40, 196, 40);

      // Stat Summary Table
      autoTable(pdf, {
        startY: 45,
        theme: 'grid',
        headStyles: { fillColor: [96, 125, 110], textColor: [255, 255, 255], fontStyle: 'bold' },
        head: [['Ringkasan Metrik', 'Jumlah Nominal / Vol']],
        body: [
          ['Total Penerimaan Uang Masuk', formatRupiah(stats.totalMasuk)],
          ['Penerimaan Uang Muka (DP)', formatRupiah(stats.totalDP)],
          ['Penerimaan Pelunasan Akhir', formatRupiah(stats.totalPelunasan)],
          ['Total Piutang Aktif Tertunda', formatRupiah(stats.totalPiutang)],
          ['Jumlah Transaksi Diproses', `${stats.totalTx} Pembayaran`],
        ],
        margin: { left: 14, right: 14 },
      });

      const nextY = pdf.lastAutoTable?.finalY || 45;

      // History Table
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.text('Daftar Rincian Penerimaan Kas', 14, nextY + 10);

      const tableRows = filteredEvents.map((ev, idx) => [
        idx + 1,
        ev.invoiceNumber,
        ev.customerName,
        ev.type,
        formatRupiah(ev.amount),
        ev.paymentType,
        formatDate(ev.date)
      ]);

      autoTable(pdf, {
        startY: nextY + 14,
        theme: 'striped',
        styles: { fontSize: 8.5 },
        headStyles: { fillColor: [26, 29, 27], textColor: [255, 255, 255], fontStyle: 'bold' },
        head: [['No', 'Invoice', 'Klien', 'Tipe Kas', 'Nominal', 'Metode', 'Tanggal']],
        body: tableRows.length > 0 ? tableRows : [['-', 'Tidak ada data', '', '', '', '', '']],
        margin: { left: 14, right: 14 },
      });

      const safeFilename = displayName.replace(/[^a-zA-Z0-9_-]/g, '_');
      pdf.save(`Laporan_Kasir_${safeFilename}_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (error) {
      console.error('Gagal membuat PDF:', error);
      window.alert('Terjadi kesalahan saat mengunduh PDF. Silakan coba lagi.');
    }
  };

  return (
    <>
      <div className="w-full max-w-[1400px] mb-10 pb-20 md:pb-0 space-y-6 print:hidden">
        
        {/* Banner Profil & Welcoming */}
        <div className="bg-white p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100 flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-[300px] h-[300px] bg-[#EAF4EF]/40 rounded-full blur-3xl pointer-events-none" />
          <div className="flex items-center gap-4 relative z-10">
            <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-100 p-1 border-[3px] border-[#607d6e]/20 shrink-0 shadow-md">
              <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${displayName}`} alt="Avatar" className="w-full h-full object-cover rounded-xl bg-slate-50" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#1A1D1B] capitalize">Hai, {displayName}!</h2>
              <p className="text-sm text-slate-500 font-medium mt-0.5">Berikut adalah rekapan performa transaksi & penerimaan uang masuk Anda.</p>
            </div>
          </div>
          
          <div className="flex gap-2 shrink-0 relative z-10 w-full md:w-auto">
            <button type="button" onClick={handlePrintReport} className="flex-1 md:flex-none flex items-center justify-center gap-1.5 bg-slate-50 border border-slate-200 text-[#646A66] text-xs font-bold px-4 py-3 rounded-xl hover:bg-slate-100 transition-all shadow-sm">
              <Printer size={15} /> Cetak Laporan
            </button>
            <button type="button" onClick={exportPDF} className="flex-1 md:flex-none flex items-center justify-center gap-1.5 bg-[#1A1D1B] text-white text-xs font-bold px-4 py-3 rounded-xl hover:bg-black transition-all shadow-lg shadow-black/10">
              <FileDown size={15} /> Unduh PDF
            </button>
          </div>
        </div>

        {/* Toolbar Pencarian & Filter Rentang Tanggal */}
        <div className="bg-white p-4 sm:p-5 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.02)] border border-slate-100 flex flex-col xl:flex-row items-center justify-between gap-4">
          
          {/* Quick Date Presets */}
          <div className="flex flex-wrap items-center gap-1.5 w-full xl:w-auto">
            {[
              { label: 'Hari Ini', days: 0 },
              { label: '7 Hari Terakhir', days: 6 },
              { label: '30 Hari Terakhir', days: 29 },
            ].map(preset => {
              const startPreset = formatInputDate(new Date(Date.now() - preset.days * 86400000));
              const isSelected = filterStart === startPreset && filterEnd === formatInputDate(new Date());
              return (
                <button
                  key={preset.label}
                  onClick={() => setDateRangePreset(preset.days)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                    isSelected
                      ? 'bg-[#607d6e] text-white border-[#607d6e] shadow-sm'
                      : 'bg-slate-50 text-[#646A66] border-slate-200/60 hover:bg-slate-100 hover:text-black'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full xl:w-auto xl:justify-end">
            {/* Date Pickers */}
            <div className="flex items-center gap-2 flex-1 sm:flex-none">
              <div className="relative flex-1 sm:flex-none">
                <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={filterStart}
                  onChange={(e) => setFilterStart(e.target.value)}
                  className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#1A1D1B] outline-none focus:border-[#607d6e] focus:bg-white transition-all w-full sm:w-auto"
                />
              </div>
              <span className="text-slate-300 text-xs font-bold shrink-0">s/d</span>
              <div className="relative flex-1 sm:flex-none">
                <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={filterEnd}
                  onChange={(e) => setFilterEnd(e.target.value)}
                  className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#1A1D1B] outline-none focus:border-[#607d6e] focus:bg-white transition-all w-full sm:w-auto"
                />
              </div>
            </div>

            {/* Input Search */}
            <div className="relative w-full sm:w-[220px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Cari transaksi..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 outline-none text-xs font-semibold text-[#1A1D1B] focus:border-[#607d6e] focus:bg-white transition-all placeholder-slate-400"
              />
            </div>
          </div>

        </div>

        {/* Baris Kartu Statistik (Stat Cards) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white p-5 rounded-[1.5rem] shadow-[0_4px_20px_rgb(0,0,0,0.02)] border border-slate-50 flex items-center gap-4 hover:-translate-y-1 transition-transform duration-300">
            <div className="w-12 h-12 rounded-2xl bg-[#EAF4EF] text-[#347B5A] flex items-center justify-center shrink-0 shadow-sm">
              <Wallet size={20} className="stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">TOTAL DITERIMA</p>
              <p className="text-lg font-black text-[#1A1D1B] whitespace-normal break-words max-w-full">{formatRupiah(stats.totalMasuk)}</p>
              <p className="text-[9px] font-bold text-[#347B5A] bg-[#EAF4EF] px-1.5 py-0.5 rounded w-max mt-1">DP + Pelunasan</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-[1.5rem] shadow-[0_4px_20px_rgb(0,0,0,0.02)] border border-slate-50 flex items-center gap-4 hover:-translate-y-1 transition-transform duration-300">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 shadow-sm">
              <CreditCard size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">DP TERKUMPUL</p>
              <p className="text-lg font-black text-[#1A1D1B] whitespace-normal break-words max-w-full">{formatRupiah(stats.totalDP)}</p>
              <p className="text-[9px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded w-max mt-1">Uang Muka Awal</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-[1.5rem] shadow-[0_4px_20px_rgb(0,0,0,0.02)] border border-slate-50 flex items-center gap-4 hover:-translate-y-1 transition-transform duration-300">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 shadow-sm">
              <DollarSign size={20} className="stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">PELUNASAN AKHIR</p>
              <p className="text-lg font-black text-[#1A1D1B] truncate">{formatRupiah(stats.totalPelunasan)}</p>
              <p className="text-[9px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded w-max mt-1">Penyerahan Barang</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-[1.5rem] shadow-[0_4px_20px_rgb(0,0,0,0.02)] border border-slate-50 flex items-center gap-4 hover:-translate-y-1 transition-transform duration-300">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shrink-0 shadow-sm">
              <Clock size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">PIUTANG AKTIF</p>
              <p className="text-lg font-black text-red-600 whitespace-normal break-words max-w-full">{formatRupiah(stats.totalPiutang)}</p>
              <p className="text-[9px] font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded w-max mt-1">Belum Dilunasi</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-[1.5rem] shadow-[0_4px_20px_rgb(0,0,0,0.02)] border border-slate-50 flex items-center gap-4 hover:-translate-y-1 transition-transform duration-300">
            <div className="w-12 h-12 rounded-2xl bg-slate-50 text-slate-500 flex items-center justify-center shrink-0 shadow-sm">
              <Activity size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1">TOTAL TRANSAKSI</p>
              <p className="text-lg font-black text-[#1A1D1B] truncate">{stats.totalTx}</p>
              <p className="text-[9px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded w-max mt-1">Pembayaran Sukses</p>
            </div>
          </div>
        </div>

        {/* Baris Grafik Analitik */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Grafik 1: Tren Penerimaan Harian */}
          <div className="lg:col-span-2 bg-white p-5 sm:p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100">
            <div className="mb-6">
              <h3 className="text-base font-black text-[#1A1D1B]">Tren Penerimaan Kas Harian</h3>
              <p className="text-xs font-semibold text-slate-500 mt-1">Nominal pembayaran masuk per-hari dalam rentang waktu terfilter</p>
            </div>

            {chartData.length === 0 ? (
              <div className="h-[260px] flex flex-col items-center justify-center text-slate-400 font-semibold bg-slate-50 rounded-2xl">
                <FileText size={32} className="text-slate-300 mb-2" />
                <p className="text-xs">Belum ada grafik transaksi pada periode ini</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#607d6e" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#607d6e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 600, fill: '#646A66' }} dy={10} />
                  <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#646A66' }} dx={-5} />
                  <Tooltip
                    formatter={v => [`${formatRupiah(v)}`, 'Nominal']}
                    contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.08)', padding: '12px 16px', fontWeight: 'bold' }}
                    itemStyle={{ color: '#1A1D1B' }}
                  />
                  <Area type="monotone" dataKey="UangMasuk" stroke="#607d6e" strokeWidth={3} fillOpacity={1} fill="url(#colorIncome)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Grafik 2: Pie/Donut Chart Distribusi Metode Pembayaran */}
          <div className="bg-white p-5 sm:p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100 flex flex-col">
            <div className="mb-4">
              <h3 className="text-base font-black text-[#1A1D1B]">Metode Pembayaran</h3>
              <p className="text-xs font-semibold text-slate-500 mt-1">Proporsi penerimaan uang berdasarkan jenis pembayaran</p>
            </div>

            {paymentTypeData.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 font-semibold bg-slate-50 rounded-2xl min-h-[20px]">
                <FileText size={32} className="text-slate-300" />
                <p className="text-xs">Tidak ada data pembayaran</p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-center relative">
                <div className="absolute inset-0 flex items-center justify-center flex-col pointer-events-none pb-18">
                  <div className="w-[84px] h-[84px] rounded-full bg-white shadow-sm flex flex-col items-center justify-center">
                    <span className="text-base font-black text-[#1A1D1B]">{formatRupiah(stats.totalMasuk)}</span>
                    <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">Total Kas</span>
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={320}>
                  <PieChart margin={{ top: 0, right: 0, left: 0, bottom: 20 }}>
                    <Pie
                      data={paymentTypeData}
                      cx="50%" cy="45%"
                      innerRadius={90} outerRadius={110}
                      paddingAngle={4} dataKey="value"
                      cornerRadius={10}
                      labelLine={false}
                    >
                      {paymentTypeData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Legend
                      formatter={v => <span className="text-xs font-bold text-slate-700 ml-1">{v}</span>}
                      layout="horizontal" verticalAlign="bottom" align="center"
                      wrapperStyle={{ marginTop: 8 }}
                    />
                    <Tooltip
                      formatter={v => [`${formatRupiah(v)}`, 'Total']}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.08)', fontWeight: 'bold' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

        </div>

        {/* Tabel Data & Tab Sistem */}
        <div className="bg-white rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-50 overflow-hidden flex flex-col">
          
          {/* Tab Selector & Navigation */}
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/40">
            <div className="flex gap-2 bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
              <button
                onClick={() => { setActiveTab('penerimaan'); setPage(1); }}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold flex-1 sm:flex-none transition-all ${
                  activeTab === 'penerimaan'
                    ? 'bg-white text-[#1A1D1B] shadow-sm border border-slate-200'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Landmark size={14} /> Riwayat Penerimaan Kas
              </button>
              <button
                onClick={() => { setActiveTab('piutang'); setPage(1); }}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold flex-1 sm:flex-none transition-all ${
                  activeTab === 'piutang'
                    ? 'bg-red-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Clock size={14} /> Daftar Piutang Aktif ({filteredReceivables.length})
              </button>
            </div>
            
            <div className="text-xs font-bold text-slate-400 shrink-0">
              Menampilkan <span className="text-[#1A1D1B]">{currentTableData.length}</span> data yang cocok
            </div>
          </div>

          {/* Table Container */}
          <div className="w-full overflow-x-auto">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <div className="w-8 h-8 border-3 border-slate-100 border-t-[#607d6e] rounded-full animate-spin" />
              </div>
            ) : paginatedData.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16">
                <FileText size={40} className="mb-2 text-slate-200 stroke-[1.5]" />
                <p className="font-bold text-[#1A1D1B] text-sm">Tidak Ada Data</p>
                <p className="text-xs text-slate-400 mt-1">Belum ada transaksi pada tab yang dipilih.</p>
              </div>
            ) : activeTab === 'penerimaan' ? (
              
              /* TABEL 1: RIWAYAT PENERIMAAN KAS */
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/20">
                    {['Informasi Transaksi', 'Klien / Produk', 'Tipe Kas', 'Nominal', 'Metode Bayar', 'Aksi'].map(h => (
                      <th key={h} className="px-6 py-4 text-[10px] uppercase tracking-widest font-bold text-slate-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {paginatedData.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/30 transition-colors group">
                      <td className="px-6 py-4">
                        <p className="font-bold text-[#1A1D1B] text-xs">{ev.invoiceNumber}</p>
                        <p className="text-[10px] text-slate-400 font-semibold mt-1">{formatDateTime(ev.date)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-[#1A1D1B] text-xs leading-snug">{ev.customerName}</p>
                        <p className="text-[10px] text-slate-400 font-semibold truncate max-w-[200px] mt-0.5">{ev.productName}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-block text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded ${
                          ev.typeKey === 'DP' ? 'bg-amber-50 text-amber-600 border border-amber-100' : 'bg-indigo-50 text-indigo-600 border border-indigo-100'
                        }`}>
                          {ev.typeKey === 'DP' ? 'DP (Uang Muka)' : 'Pelunasan Akhir'}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-extrabold text-xs text-[#1A1D1B]">{formatRupiah(ev.amount)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-extrabold text-[10px] text-slate-500 bg-slate-100 px-2 py-1 rounded">
                          {ev.paymentType}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => setOrderToPrint(ev.order)}
                          className="flex items-center gap-1 text-slate-500 bg-slate-100 hover:bg-slate-200 border border-slate-200 font-bold text-[10px] px-2.5 py-1.5 rounded-lg transition-all"
                          title="Cetak struk kasir"
                        >
                          <Printer size={12} /> Cetak Struk
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              
              /* TABEL 2: DAFTAR PIUTANG AKTIF TERTUNDA */
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/20">
                    {['Invoice / Tanggal', 'Klien / Produk', 'Status Pengerjaan', 'Total Tagihan', 'Terbayar (DP)', 'Sisa Piutang'].map(h => (
                      <th key={h} className="px-6 py-4 text-[10px] uppercase tracking-widest font-bold text-slate-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {paginatedData.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/30 transition-colors group">
                      <td className="px-6 py-4">
                        <p className="font-bold text-[#1A1D1B] text-xs">{item.invoiceNumber}</p>
                        <p className="text-[10px] text-slate-400 font-semibold mt-1">{formatDate(item.createdAt)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-[#1A1D1B] text-xs leading-snug">{item.customerName}</p>
                        <p className="text-[10px] text-slate-400 font-semibold truncate max-w-[200px] mt-0.5">{item.productName}</p>
                      </td>
                      <td className="px-6 py-4">
                        <div className="scale-90 origin-left">
                          <StatusBadge status={item.status} />
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-xs text-[#1A1D1B]">{formatRupiah(item.totalPrice)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-xs text-amber-600">{formatRupiah(item.dpAmount)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-extrabold text-xs text-red-600 bg-red-50 px-2.5 py-1 rounded w-max border border-red-100">
                          {formatRupiah(item.remainingBill)}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination Footer */}
          {!loading && currentTableData.length > PAGE_SIZE && (
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-50 bg-slate-50/20">
              <p className="text-[11px] font-bold text-slate-400">
                Menampilkan <span className="text-[#1A1D1B]">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, currentTableData.length)}</span> dari {currentTableData.length}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 hover:text-black hover:bg-slate-200 disabled:opacity-30 transition-all"
                >
                  <ChevronLeft size={14}/>
                </button>
                <div className="w-7 h-7 rounded-lg bg-[#1A1D1B] text-white text-[11px] font-bold flex items-center justify-center">
                  {page}
                </div>
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 hover:text-black hover:bg-slate-200 disabled:opacity-30 transition-all"
                >
                  <ChevronRight size={14}/>
                </button>
              </div>
            </div>
          )}

        </div>

      </div>

      {/* PRINT VIEW FOR KASIR REPORT - only visible during printing or when printing via react-to-print */}
      <div ref={reportPrintRef} className="screen-hidden-print-only">
        <div className="w-full bg-white text-black p-4">
          <div className="mb-6">
            <h1 className="text-2xl font-bold mb-1">Laporan Pendapatan & Performa Kasir</h1>
            <p className="text-sm mb-1">Kasir: {displayName.toUpperCase()} ({emailKasir})</p>
            <p className="text-sm mb-1">Periode: {formatDate(new Date(filterStart))} s/d {formatDate(new Date(filterEnd))}</p>
            <p className="text-sm">Dicetak: {new Date().toLocaleString('id-ID')}</p>
          </div>

          <div className="mb-6">
            <table className="w-full border border-black text-sm">
              <thead>
                <tr className="bg-slate-100">
                  <th className="px-3 py-2">Ringkasan</th>
                  <th className="px-3 py-2">Nilai</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: 'Total Diterima', value: formatRupiah(stats.totalMasuk) },
                  { label: 'DP Terkumpul', value: formatRupiah(stats.totalDP) },
                  { label: 'Pelunasan Akhir', value: formatRupiah(stats.totalPelunasan) },
                  { label: 'Piutang Aktif', value: formatRupiah(stats.totalPiutang) },
                  { label: 'Total Transaksi', value: `${stats.totalTx} Pembayaran` },
                ].map((row) => (
                  <tr key={row.label}>
                    <td className="px-3 py-2 font-bold">{row.label}</td>
                    <td className="px-3 py-2">{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="text-lg font-bold mb-3">{activeTab === 'penerimaan' ? 'Riwayat Penerimaan Kas' : 'Daftar Piutang Aktif'}</h2>
            <table className="w-full border border-black text-sm">
              <thead>
                <tr className="bg-slate-100">
                  {(
                    activeTab === 'penerimaan'
                      ? ['Invoice', 'Tanggal', 'Klien', 'Tipe Kas', 'Nominal', 'Metode']
                      : ['Invoice', 'Tanggal', 'Klien', 'Status', 'Total', 'DP', 'Sisa']
                  ).map((heading) => (
                    <th key={heading} className="px-3 py-2">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(activeTab === 'penerimaan' ? filteredEvents : filteredReceivables).map((item, idx) => (
                  <tr key={item.id || idx}>
                    <td className="px-3 py-2">{item.invoiceNumber}</td>
                    <td className="px-3 py-2">{activeTab === 'penerimaan' ? formatDateTime(item.date) : formatDate(item.createdAt)}</td>
                    <td className="px-3 py-2">{item.customerName}</td>
                    {activeTab === 'penerimaan' ? (
                      <>
                        <td className="px-3 py-2">{item.type}</td>
                        <td className="px-3 py-2">{formatRupiah(item.amount)}</td>
                        <td className="px-3 py-2">{item.paymentType}</td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2">{item.status}</td>
                        <td className="px-3 py-2">{formatRupiah(item.totalPrice)}</td>
                        <td className="px-3 py-2">{formatRupiah(item.dpAmount)}</td>
                        <td className="px-3 py-2">{formatRupiah(item.remainingBill)}</td>
                      </>
                    )}
                  </tr>
                ))}
                {(activeTab === 'penerimaan' ? filteredEvents : filteredReceivables).length === 0 && (
                  <tr>
                    <td colSpan={activeTab === 'penerimaan' ? 6 : 7} className="px-3 py-4 text-center">Tidak ada data untuk dicetak.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Invoice Thermal Print View (Hidden from screen view, utilized by react-to-print) */}
      <PrintInvoice ref={printRef} orderToPrint={orderToPrint} displayName={displayName} />
    </>
  );
};
