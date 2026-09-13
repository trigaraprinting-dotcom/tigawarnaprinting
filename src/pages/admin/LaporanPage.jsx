import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useOrdersSnapshot } from '../../hooks/useOrders';
import { db } from '../../firebase/firebaseConfig';
import { collection, query, orderBy, onSnapshot, limit } from 'firebase/firestore';
import { StatusBadge } from '../../components/StatusBadge';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
  AreaChart, Area
} from 'recharts';
import { FileDown, Printer, CheckCircle, TrendingUp, DollarSign, Package, Users, Activity, Receipt, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const COLORS = ['#607d6e', '#8dafa0', '#c5d9d3', '#1A1D1B', '#EAF4EF', '#347B5A', '#C29656', '#b285fa'];

const formatRupiah = (val) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);

const formatDate = (ts) => {
  if (!ts) return '-';
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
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
  // Handle plain object { seconds, nanoseconds } dari Firestore serialized/SSR
  if (typeof ts.seconds === 'number') return new Date(ts.seconds * 1000);
  const d = new Date(ts);
  return isNaN(d.getTime()) ? null : d;
};

const getDateRange = (start, end) => ({
  startDate: start ? new Date(`${start}T00:00:00`) : null,
  endDate: end ? new Date(`${end}T23:59:59.999`) : null,
});

const ACCRUAL_EXCLUDED_STATUSES = ['pending', 'rejected', 'awaiting_dp'];

/** Tanggal pengakuan pendapatan akrual: validated_at, fallback created_at untuk data lama */
const getAccrualRecognitionDate = (order) => {
  const validated = parseTimestamp(order.validated_at);
  if (validated) return validated;
  if (order.status && !ACCRUAL_EXCLUDED_STATUSES.includes(order.status)) {
    return parseTimestamp(order.created_at);
  }
  return null;
};

const isAccrualEligible = (order) => {
  if (!order || order.status === 'rejected') return false;
  return getAccrualRecognitionDate(order) !== null;
};

const formatRangeLabel = (start, end) => {
  const fmt = (s) => {
    const d = new Date(`${s}T00:00:00`);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  return 'Semua periode';
};

export const LaporanPage = () => {
  const { orders, loading } = useOrdersSnapshot({});
  const tableRef = useRef();

  const [logs, setLogs] = useState([]);
  const [activeTab, setActiveTab] = useState('ikhtisar'); // ikhtisar, performa, transaksi
  const [filterStart, setFilterStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return formatInputDate(d);
  });
  const [filterEnd, setFilterEnd] = useState(() => formatInputDate(new Date()));
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [itemCurrentPage, setItemCurrentPage] = useState(1);

  useEffect(() => {
    const q = query(collection(db, 'activity_logs'), orderBy('created_at', 'desc'), limit(1000));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      },
      (err) => {
        console.error('Gagal memuat activity logs:', err);
      }
    );
    return unsubscribe;
  }, []);

  const handleFilterStart = (value) => {
    setFilterStart(value);
    if (value && filterEnd && value > filterEnd) setFilterEnd(value);
  };

  const handleFilterEnd = (value) => {
    setFilterEnd(value);
    if (value && filterStart && filterStart > value) setFilterStart(value);
  };

  const resetFilter30Days = () => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    setFilterStart(formatInputDate(d));
    setFilterEnd(formatInputDate(new Date()));
  };

  const filteredOrders = useMemo(() => {
    const { startDate, endDate } = getDateRange(filterStart, filterEnd);

    return orders.filter(o => {
      const created = parseTimestamp(o.created_at);
      if (!created) return false;
      if (startDate && created < startDate) return false;
      if (endDate && created > endDate) return false;
      return true;
    });
  }, [orders, filterStart, filterEnd]);

  /** Pesanan yang diakui pendapatannya berdasarkan tanggal validasi (Metode Akrual) */
  const accrualOrders = useMemo(() => {
    const { startDate, endDate } = getDateRange(filterStart, filterEnd);

    return orders.filter(o => {
      if (!isAccrualEligible(o)) return false;
      const recognitionDate = getAccrualRecognitionDate(o);
      if (!recognitionDate) return false;
      if (startDate && recognitionDate < startDate) return false;
      if (endDate && recognitionDate > endDate) return false;
      return true;
    });
  }, [orders, filterStart, filterEnd]);

  const workerStats = useMemo(() => {
    const { startDate, endDate } = getDateRange(filterStart, filterEnd);

    const statsMap = {};
    logs.forEach(log => {
      const logDate = parseTimestamp(log.created_at);
      if (!logDate) return;
      if (startDate && logDate < startDate) return;
      if (endDate && logDate > endDate) return;

      const email = log.user_email || 'System';
      if (!statsMap[email]) {
        statsMap[email] = {
          email,
          role: log.user_role || 'Unknown',
          totalActivities: 0,
          createdOrders: 0,
          statusUpdates: 0,
          lastActive: log.created_at
        };
      }
      statsMap[email].totalActivities += 1;

      if (log.action === 'CREATE_ORDER') statsMap[email].createdOrders += 1;
      if (log.action === 'UPDATE_STATUS') statsMap[email].statusUpdates += 1;
    });

    return Object.values(statsMap).sort((a, b) => b.totalActivities - a.totalActivities);
  }, [logs, filterStart, filterEnd]);

  const stats = useMemo(() => {
    const monthlyMap = {};
    const clientMap = {};
    const statusMap = {};
    let totalOmzet = 0;
    let totalDiscount = 0;
    let totalProfit = 0;
    let totalPesanan = accrualOrders.length;
    let selesai = 0;
    let totalQuantity = 0;

    accrualOrders.forEach(o => {
      totalOmzet += Number(o.total_price || 0);
      totalDiscount += Number(o.discount_amount || 0);
      totalQuantity += Number(o.quantity || 0);
      if (o.status === 'done') selesai++;

      // Hitung order cost (HPP) dari items atau single item
      const totalPrice = Number(o.total_price || 0);
      const quantity = Number(o.quantity || 0);
      let orderCost = 0;

      if (o.items && o.items.length > 0) {
        o.items.forEach(it => {
          const costPerUnit = Number(it.product_cost_per_unit || 0);
          const pVal = Number(it.panjang) || 0;
          const lVal = Number(it.lebar) || 0;
          const qty = Number(it.quantity) || 0;
          if (pVal > 0 && lVal > 0) {
            orderCost += pVal * lVal * costPerUnit * qty;
          } else {
            orderCost += costPerUnit * qty;
          }
        });
      } else {
        const pVal = Number(o.panjang) || 0;
        const lVal = Number(o.lebar) || 0;
        const costPerUnit = Number(o.product_cost_per_unit || 0);
        if (pVal > 0 && lVal > 0) {
          orderCost = pVal * lVal * costPerUnit * quantity;
        } else {
          orderCost = costPerUnit * quantity;
        }
      }

      const orderProfit = totalPrice - orderCost;
      totalProfit += orderProfit;

      const recognitionDate = getAccrualRecognitionDate(o);
      if (recognitionDate) {
        const key = recognitionDate.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
        if (!monthlyMap[key]) monthlyMap[key] = { name: key, omzet: 0, profit: 0, ms: recognitionDate.getTime() };
        monthlyMap[key].omzet += totalPrice;
        monthlyMap[key].profit += orderProfit;
      }

      const cn = o.customer_name || 'Unknown';
      clientMap[cn] = (clientMap[cn] || 0) + 1;

      const st = o.status || 'unknown';
      statusMap[st] = (statusMap[st] || 0) + 1;
    });

    const monthlyData = Object.values(monthlyMap).sort((a, b) => a.ms - b.ms);
    const topClients = Object.entries(clientMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    const statusData = Object.entries(statusMap).map(([name, value]) => ({ name, value }));
    const averageOrderValue = totalPesanan > 0 ? (totalOmzet / totalPesanan) : 0;
    const averageProfit = totalPesanan > 0 ? (totalProfit / totalPesanan) : 0;
    const profitMargin = totalOmzet > 0 ? ((totalProfit / totalOmzet) * 100) : 0;

    return { monthlyData, topClients, statusData, totalOmzet, totalProfit, totalPesanan, selesai, averageOrderValue, averageProfit, profitMargin, totalQuantity, totalDiscount };
  }, [accrualOrders]);

  const commissionStats = useMemo(() => {
    const comMap = {};
    filteredOrders.forEach(o => {
      if (o.operator_email) {
        const email = o.operator_email;
        if (!comMap[email]) {
          comMap[email] = {
            email: email,
            total_designs: 0,
            total_qty: 0,
            generated_design_fee: 0,
            generated_print_fee: 0
          };
        }
        comMap[email].total_qty += Number(o.quantity || 0);
        comMap[email].generated_print_fee += (Number(o.total_price || 0) - (o.needs_design ? Number(o.design_price || 0) : 0));
      }

      if (o.needs_design && o.designer_email) {
        const dEmail = o.designer_email;
        if (!comMap[dEmail]) {
          comMap[dEmail] = {
            email: dEmail,
            total_designs: 0,
            total_qty: 0,
            generated_design_fee: 0,
            generated_print_fee: 0
          };
        }
        comMap[dEmail].total_designs += 1;
        comMap[dEmail].generated_design_fee += Number(o.design_price || 0);
      }
    });
    return Object.values(comMap).sort((a, b) => b.generated_print_fee - a.generated_print_fee);
  }, [filteredOrders]);

  const itemSales = useMemo(() => {
    const salesMap = {};
    accrualOrders.forEach(o => {
      const processItem = (it) => {
        const name = it.product_name || 'Tidak Diketahui';
        const qty = Number(it.quantity || 0);
        const hargaSatuan = Number(it.harga_satuan || it.product_sell_price || 0);
        const p = Number(it.panjang) || 0;
        const l = Number(it.lebar) || 0;
        const jenisUkuran = (it.product_jenis_ukuran || '').trim();
        const isCm = jenisUkuran === 'Centimeter (cm)' || (p > 10 && l > 10 && p * l > 100);
        const isMeteran = p > 0 && l > 0;
        const areaFactor = isMeteran ? (isCm ? (p * l / 10000) : (p * l)) : 0;
        const itemM2 = isMeteran ? areaFactor * qty : 0;
        let revenue = 0;
        if (isMeteran) {
          revenue = areaFactor * hargaSatuan * qty;
        } else {
          revenue = hargaSatuan * qty;
        }

        const rawSatuan = (it.product_satuan || it.product_unit || it.satuan || '').trim();

        if (!salesMap[name]) {
          salesMap[name] = {
            name,
            quantity: 0,
            totalM2: 0,
            revenue: 0,
            count: 0,
            isMeteran: false,
            satuan: rawSatuan || 'Pcs'
          };
        }

        salesMap[name].quantity += qty;
        if (isMeteran) {
          salesMap[name].totalM2 += itemM2;
          salesMap[name].isMeteran = true;
        }
        if (rawSatuan && (salesMap[name].satuan === 'Pcs' || !salesMap[name].satuan)) {
          salesMap[name].satuan = rawSatuan;
        }
        salesMap[name].revenue += revenue;
        salesMap[name].count += 1;
      };

      if (o.items && o.items.length > 0) {
        o.items.forEach(it => processItem(it));
      } else {
        processItem(o);
      }
    });

    return Object.values(salesMap).sort((a, b) => {
      const valB = b.isMeteran ? b.totalM2 : b.quantity;
      const valA = a.isMeteran ? a.totalM2 : a.quantity;
      return valB - valA || b.revenue - a.revenue;
    });
  }, [accrualOrders]);

  const filteredItemSales = useMemo(() => {
    if (!itemSearchQuery.trim()) return itemSales;
    const q = itemSearchQuery.toLowerCase();
    return itemSales.filter(it => it.name.toLowerCase().includes(q));
  }, [itemSales, itemSearchQuery]);

  const paginatedItemSales = useMemo(() => {
    const start = (itemCurrentPage - 1) * 10;
    return filteredItemSales.slice(start, start + 10);
  }, [filteredItemSales, itemCurrentPage]);

  const totalItemPages = Math.ceil(filteredItemSales.length / 10) || 1;

  useEffect(() => {
    setItemCurrentPage(1);
  }, [itemSearchQuery]);


  const exportPDF = () => {
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.text('Laporan & Analitik Tiga Warna', 14, 18);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.text(`Periode: ${formatRangeLabel(filterStart, filterEnd)}`, 14, 24);
    pdf.text(`Dicetak: ${new Date().toLocaleString('id-ID')}`, 14, 30);

    const commonStyles = {
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 3, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.1 },
      headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' },
      margin: { left: 14, right: 14 },
    };

    // 1. Ikhtisar Bisnis
    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'bold');
    pdf.text('Ikhtisar Bisnis', 14, 40);

    autoTable(pdf, {
      ...commonStyles,
      startY: 44,
      head: [['Total Omzet', 'Total Profit', 'Margin Profit', 'Total Pesanan', 'Pesanan Selesai', 'Rata-Rata Profit/Order']],
      body: [[
        formatRupiah(stats.totalOmzet),
        formatRupiah(stats.totalProfit),
        `${stats.profitMargin.toFixed(1)}%`,
        `${stats.totalPesanan} Transaksi`,
        `${stats.selesai} Selesai`,
        formatRupiah(stats.averageProfit)
      ]],
    });

    // 2. Penjualan per Item
    let finalY = pdf.lastAutoTable.finalY || 38;
    pdf.text('Penjualan per Item', 14, finalY + 10);

    const itemSalesBody = itemSales.length === 0
      ? [['Tidak ada data', '', '', '', '']]
      : itemSales.map((item, i) => {
        let qtyLabel = `${item.quantity.toLocaleString('id-ID')} ${item.satuan || 'Pcs'}`;
        if (item.isMeteran) {
          const m2Str = item.totalM2.toLocaleString('id-ID', { maximumFractionDigits: 2 });
          qtyLabel = `${m2Str} m²`;
        }
        return [
          i + 1,
          item.name,
          qtyLabel,
          `${item.count} Transaksi`,
          formatRupiah(item.revenue)
        ];
      });

    autoTable(pdf, {
      ...commonStyles,
      startY: finalY + 14,
      head: [['No', 'Nama Produk', 'Total Kuantitas', 'Jumlah Transaksi', 'Total Omzet']],
      body: itemSalesBody,
    });

    // 3. Performa Operator & Komisi
    finalY = pdf.lastAutoTable.finalY || finalY + 14;
    pdf.text('Performa Operator & Komisi', 14, finalY + 10);

    const commBody = commissionStats.length === 0
      ? [['Tidak ada data', '', '', '', '', '']]
      : commissionStats.map(c => [
        c.email.split('@')[0],
        c.total_qty,
        c.total_designs,
        formatRupiah(c.generated_print_fee),
        formatRupiah(c.generated_design_fee),
        formatRupiah(c.generated_print_fee + c.generated_design_fee)
      ]);

    autoTable(pdf, {
      ...commonStyles,
      startY: finalY + 14,
      head: [['Operator', 'Vol Cetakan', 'Desain', 'Valuasi Cetak', 'Komisi Desain', 'Total Value']],
      body: commBody,
    });

    // 3. Direktori Transaksi
    finalY = pdf.lastAutoTable.finalY || finalY + 14;
    pdf.text('Direktori Transaksi', 14, finalY + 10);

    const ordersBody = accrualOrders.length === 0
      ? [['Belum ada transaksi', '', '', '', '', '']]
      : accrualOrders.map((o, i) => [
        i + 1,
        formatDate(getAccrualRecognitionDate(o)),
        o.customer_name || '-',
        o.product_name || '-',
        formatRupiah(o.total_price),
        (o.status || '-').replace(/_/g, ' ').toUpperCase()
      ]);

    autoTable(pdf, {
      ...commonStyles,
      startY: finalY + 14,
      head: [['No', 'Tgl Validasi', 'Klien', 'Produk', 'Total Harga', 'Status']],
      body: ordersBody,
    });

    pdf.save(`Laporan_Tiga_Warna_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-10 h-10 border-4 border-slate-100 border-t-[#607d6e] rounded-full animate-spin" />
    </div>
  );

  return (
    <>
      {/* SCREEN VIEW (Dashboard) */}
      <div className="w-full max-w-[1400px] mb-10 pb-20 md:pb-0 space-y-6 print:hidden">
        {/* Header */}
        <div className="bg-white p-5 sm:p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100/50">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 bg-[#EAF4EF] text-[#347B5A] rounded-2xl flex items-center justify-center shrink-0">
              <TrendingUp size={24} className="sm:hidden stroke-[2.5]" />
              <TrendingUp size={28} className="hidden sm:block stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-black text-[#1A1D1B]">Laporan & Analitik</h2>
              <p className="text-sm text-[#646A66] font-medium mt-0.5">Sentral data intelijen bisnis dan performa tim Tiga Warna</p>
            </div>
          </div>
        </div>

        {/* Tabs + Filter Toolbar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-white p-2 sm:p-3 rounded-2xl shadow-[0_4px_20px_rgb(0,0,0,0.02)] border border-slate-100">
          <div className="flex overflow-x-auto hide-scrollbar gap-2 shrink-0">
            {[
              { id: 'ikhtisar', label: 'Ikhtisar Bisnis', icon: <Activity size={18} /> },
              { id: 'performa', label: 'Performa Tim', icon: <Users size={18} /> },
              { id: 'transaksi', label: 'Data Transaksi', icon: <Receipt size={18} /> },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 font-bold text-sm px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl transition-all whitespace-nowrap
                ${activeTab === tab.id
                    ? 'bg-[#607d6e] text-white shadow-md shadow-[#607d6e]/20'
                    : 'text-[#646A66] hover:bg-slate-50'
                  }`}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 xl:justify-end border-t xl:border-t-0 border-slate-100 pt-3 xl:pt-0">
           
            <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 flex-1 xl:flex-none min-w-0">
              <label className="flex items-center gap-2 text-xs text-[#646A66] font-semibold shrink-0">
                <div className="hidden sm:inline">Dari</div>
                <input
                  type="date"
                  value={filterStart}
                  onChange={(e) => handleFilterStart(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 sm:px-3 py-2 text-sm text-[#1A1D1B] outline-none focus:border-[#607d6e] focus:bg-white min-w-0 w-full sm:w-auto"
                />
              </label>
              <span className="text-slate-300 text-xs shrink-0">–</span>
              <label className="flex items-center gap-2 text-xs text-[#646A66] font-semibold shrink-0">
                <span className="hidden sm:inline">Sampai</span>
                <input
                  type="date"
                  value={filterEnd}
                  onChange={(e) => handleFilterEnd(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 sm:px-3 py-2 text-sm text-[#1A1D1B] outline-none focus:border-[#607d6e] focus:bg-white min-w-0 w-full sm:w-auto"
                />
              </label>
            </div>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 text-[#646A66] text-sm font-bold px-3 sm:px-4 py-2 rounded-xl hover:bg-slate-100 transition-all"
                title="Cetak"
              >
                <Printer size={16} /> <span className="hidden md:inline">Cetak</span>
              </button>
              <button
                onClick={exportPDF}
                className="flex items-center gap-1.5 bg-[#1A1D1B] text-white text-sm font-bold px-3 sm:px-4 py-2 rounded-xl hover:bg-[#333] transition-all shadow-lg"
                title="Unduh PDF"
              >
                <FileDown size={16} /> <span className="hidden md:inline">Unduh PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* TAB CONTENT: IKHTISAR BISNIS */}
        {activeTab === 'ikhtisar' && (
          <div className="space-y-6 animate-fade-in">
            {/* Main Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
              <DetailStatCard
                icon={<DollarSign size={24} />}
                label="Total Omzet Keseluruhan"
                value={formatRupiah(stats.totalOmzet)}
                sub="Metode Akrual · tanggal validasi"
                color="text-[#347B5A]"
                bg="bg-[#EAF4EF]"
              />
              <DetailStatCard
                icon={<DollarSign size={24} />}
                label="Total Profit Keseluruhan"
                value={formatRupiah(stats.totalProfit)}
                sub={`Margin: ${stats.profitMargin.toFixed(1)}%`}
                color="text-emerald-600"
                bg="bg-emerald-50"
              />
              <DetailStatCard
                icon={<Receipt size={24} />}
                label="Total Diskon Diberikan"
                value={formatRupiah(stats.totalDiscount)}
                sub="Akumulasi pemotongan harga"
                color="text-red-600"
                bg="bg-red-50"
              />
              <DetailStatCard
                icon={<Package size={24} />}
                label="Pesanan Terakui"
                value={stats.totalPesanan}
                sub="Divalidasi dalam periode"
                color="text-[#1A1D1B]"
                bg="bg-slate-100"
              />
              <DetailStatCard
                icon={<CheckCircle size={24} />}
                label="Tingkat Penyelesaian"
                value={`${stats.totalPesanan > 0 ? Math.round(stats.selesai / stats.totalPesanan * 100) : 0}%`}
                sub={`${stats.selesai} dari ${stats.totalPesanan} selesai`}
                color="text-[#5b21b6]"
                bg="bg-indigo-50"
              />
              <DetailStatCard
                icon={<TrendingUp size={24} />}
                label="Rata-Rata Profit/Order"
                value={formatRupiah(stats.averageProfit)}
                sub="Total Profit / Total Pesanan"
                color="text-[#b45309]"
                bg="bg-amber-50"
              />
            </div>

            {/* Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Area Chart: Omzet Monthly Trend */}
              <div className="lg:col-span-1 bg-white p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100">
                <div className="flex justify-between items-center mb-8">
                  <div>
                    <h3 className="text-lg font-black text-[#1A1D1B]">Tren Omzet Bulanan</h3>
                    <p className="text-sm font-medium text-[#646A66]">Revenue berdasarkan tanggal validasi</p>
                  </div>
                  <div className="bg-slate-50 px-3 py-1 rounded-lg text-xs font-bold text-slate-500 border border-slate-200">
                    Total {stats.monthlyData.length} Bulan
                  </div>
                </div>

                {stats.monthlyData.length === 0 ? (
                  <div className="h-[280px] flex items-center justify-center text-slate-400 font-semibold bg-slate-50 rounded-2xl">Belum ada data pendapatan</div>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <AreaChart data={stats.monthlyData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorOmzet" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#607d6e" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#607d6e" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fontWeight: 600, fill: '#646A66' }} dy={10} />
                      <YAxis tickFormatter={v => `${(v / 1000000).toFixed(0)}M`} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#646A66' }} dx={-10} />
                      <Tooltip
                        formatter={v => [`${formatRupiah(v)}`, 'Omzet']}
                        contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', padding: '12px 16px', fontWeight: 'bold' }}
                        itemStyle={{ color: '#1A1D1B' }}
                      />
                      <Area type="monotone" dataKey="omzet" stroke="#607d6e" strokeWidth={4} fillOpacity={1} fill="url(#colorOmzet)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Area Chart: Profit Monthly Trend */}
              <div className="lg:col-span-1 bg-white p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100">
                <div className="flex justify-between items-center mb-8">
                  <div>
                    <h3 className="text-lg font-black text-[#1A1D1B]">Tren Profit Bulanan</h3>
                    <p className="text-sm font-medium text-[#646A66]">Keuntungan kotor (harga jual - HPP)</p>
                  </div>
                  <div className="bg-slate-50 px-3 py-1 rounded-lg text-xs font-bold text-slate-500 border border-slate-200">
                    Total {stats.monthlyData.length} Bulan
                  </div>
                </div>

                {stats.monthlyData.length === 0 ? (
                  <div className="h-[280px] flex items-center justify-center text-slate-400 font-semibold bg-slate-50 rounded-2xl">Belum ada data profit</div>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <AreaChart data={stats.monthlyData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fontWeight: 600, fill: '#646A66' }} dy={10} />
                      <YAxis tickFormatter={v => `${(v / 1000000).toFixed(0)}M`} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#646A66' }} dx={-10} />
                      <Tooltip
                        formatter={v => [`${formatRupiah(v)}`, 'Profit']}
                        contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', padding: '12px 16px', fontWeight: 'bold' }}
                        itemStyle={{ color: '#1A1D1B' }}
                      />
                      <Area type="monotone" dataKey="profit" stroke="#10b981" strokeWidth={4} fillOpacity={1} fill="url(#colorProfit)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Donut Chart: Status Distribution */}
              <div className="bg-white p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100 flex flex-col">
                <div className="mb-6">
                  <h3 className="text-lg font-black text-[#1A1D1B]">Distribusi Status </h3>
                  <p className="text-sm font-medium text-[#646A66]">Proporsi perjalanan pesanan</p>
                </div>

                {stats.statusData.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-slate-400 font-semibold bg-slate-50 rounded-2xl">Belum ada data</div>
                ) : (
                  <div className="flex-1 flex flex-col justify-center relative">
                    <div className="absolute inset-0 flex items-center justify-center flex-col pointer-events-none pb-8">
                      <span className="text-3xl font-black text-[#1A1D1B]">{stats.totalPesanan}</span>
                      <span className="text-[10px] font-bold text-[#646A66] uppercase tracking-wider">Total</span>
                    </div>
                    <ResponsiveContainer width="100%" height={260}>
                      <PieChart>
                        <Pie
                          data={stats.statusData}
                          cx="50%" cy="50%"
                          innerRadius={65} outerRadius={90}
                          paddingAngle={5} dataKey="value"
                          cornerRadius={6}
                        >
                          {stats.statusData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Pie>
                        <Legend
                          formatter={v => <span className="text-xs font-bold text-[#1A1D1B] ml-1">{String(v).replace(/_/g, ' ').toUpperCase()}</span>}
                          wrapperStyle={{ paddingTop: '20px' }}
                        />
                        <Tooltip
                          formatter={v => [`${v} pesanan`, 'Jumlah']}
                          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', fontWeight: 'bold' }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Top Clients */}
            <div className="bg-white p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 bg-amber-50 text-amber-700 rounded-xl flex items-center justify-center">
                  <TrendingUp size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#1A1D1B]">Top Klien Setia</h3>
                  <p className="text-sm font-medium text-[#646A66]">Pelanggan dengan intensitas order tertinggi</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                {stats.topClients.length === 0 ? (
                  <div className="col-span-full py-10 text-center text-slate-400 font-semibold bg-slate-50 rounded-2xl">Belum ada data klien</div>
                ) : stats.topClients.map((client, i) => (
                  <div key={client.name} className="bg-slate-50 border border-slate-100 rounded-2xl p-5 hover:border-[#607d6e] transition-colors group">
                    <div className="text-3xl font-black text-slate-200 group-hover:text-[#607d6e]/20 transition-colors mb-2">#{i + 1}</div>
                    <p className="font-bold text-[#1A1D1B] truncate" title={client.name}>{client.name}</p>
                    <p className="text-sm font-extrabold text-[#607d6e] mt-1">{client.count} Transaksi</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Penjualan per Item */}
            <div className="bg-white p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-emerald-50 text-emerald-700 rounded-xl flex items-center justify-center shrink-0">
                    <Package size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-[#1A1D1B]">Penjualan per Item</h3>
                    <p className="text-sm font-medium text-[#646A66]">Daftar item/produk terlaris berdasarkan kuantitas yang terjual</p>
                  </div>
                </div>

                {/* Search Bar */}
                <div className="relative w-full md:w-72 shrink-0">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <input
                    type="text"
                    value={itemSearchQuery}
                    onChange={(e) => setItemSearchQuery(e.target.value)}
                    placeholder="Cari nama produk..."
                    className="w-full pl-10 pr-4 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 outline-none focus:border-[#607d6e] focus:bg-white transition-all text-[#1A1D1B] font-semibold"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-100">
                      {['#', 'Nama Produk', 'Total Kuantitas', 'Jumlah Transaksi', 'Total Omzet'].map(h => (
                        <th key={h} className="text-left px-6 py-4 text-[11px] font-extrabold text-[#646A66] uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedItemSales.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="text-center py-12 text-slate-400 font-semibold bg-slate-50">
                          {itemSearchQuery.trim() ? "Tidak ada produk yang cocok dengan pencarian Anda." : "Belum ada data penjualan produk."}
                        </td>
                      </tr>
                    ) : paginatedItemSales.map((item, i) => {
                      const rank = (itemCurrentPage - 1) * 10 + i + 1;
                      return (
                        <tr key={item.name} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4">
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-xs ${rank === 1 ? 'bg-[#C29656]/20 text-[#C29656]' : rank === 2 ? 'bg-slate-200 text-slate-600' : rank === 3 ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-400'}`}>
                              {rank}
                            </div>
                          </td>
                          <td className="px-6 py-4 font-bold text-[#1A1D1B]">{item.name}</td>
                          <td className="px-6 py-4">
                            {item.isMeteran ? (
                              <span className="font-black text-[13px] bg-[#EAF4EF] text-[#347B5A] px-3 py-1 rounded-lg border border-[#347B5A]/20">
                                {item.totalM2.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m²
                              </span>
                            ) : (
                              <span className="font-black text-[13px] bg-slate-100 text-slate-600 px-3 py-1 rounded-lg border border-slate-200">
                                {item.quantity.toLocaleString('id-ID')} {item.satuan || 'Pcs'}
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 font-semibold text-slate-500">{item.count} Transaksi</td>
                          <td className="px-6 py-4 font-black text-[#347B5A]">{formatRupiah(item.revenue)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {filteredItemSales.length > 10 && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-5 mt-5">
                  <p className="text-sm font-semibold text-[#646A66]">
                    Menampilkan {(itemCurrentPage - 1) * 10 + 1}–{Math.min(itemCurrentPage * 10, filteredItemSales.length)} dari {filteredItemSales.length}
                  </p>
                  
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setItemCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={itemCurrentPage === 1}
                      className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-[#646A66] hover:bg-slate-200 disabled:opacity-40 transition-all cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span className="text-sm font-bold text-[#1A1D1B] px-2">
                      {itemCurrentPage} / {totalItemPages}
                    </span>
                    <button
                      onClick={() => setItemCurrentPage(prev => Math.min(totalItemPages, prev + 1))}
                      disabled={itemCurrentPage === totalItemPages}
                      className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-[#646A66] hover:bg-slate-200 disabled:opacity-40 transition-all cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB CONTENT: PERFORMA TIM */}
        {activeTab === 'performa' && (
          <div className="space-y-6 animate-fade-in">
            <div className="flex justify-end">
              <span className="text-xs font-bold text-[#607d6e] bg-[#EAF4EF] px-3 py-1.5 rounded-lg border border-[#c5d9d3]">
                Periode: {formatRangeLabel(filterStart, filterEnd)}
              </span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

              {/* Leaderboard Modalitas Aktifitas System */}
              <div className="lg:col-span-1 bg-white p-6 rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100 flex flex-col">
                <div className="mb-6">
                  <h3 className="text-lg font-black text-[#1A1D1B]">Aktivitas Sistem</h3>
                  <p className="text-sm font-medium text-[#646A66]">Frekuensi aksi dalam sistem</p>
                </div>

                <div className="flex-1 overflow-y-auto pr-2 max-h-[500px] space-y-3 custom-scrollbar">
                  {workerStats.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-slate-400 font-semibold bg-slate-50 rounded-2xl min-h-[200px]">Belum ada data</div>
                  ) : workerStats.map((stat, i) => (
                    <div key={stat.email} className="flex items-center gap-3 p-3 rounded-2xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:shadow-md transition-all">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${i === 0 ? 'bg-[#C29656]/20 text-[#C29656]' : i === 1 ? 'bg-slate-200 text-slate-600' : 'bg-slate-100 text-slate-400'}`}>
                        {i + 1}
                      </div>
                      <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border border-slate-200">
                        <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${stat.email}`} alt="" className="w-full h-full object-cover bg-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-extrabold text-[13px] text-[#1A1D1B] truncate">{stat.email.split('@')[0]}</p>
                        <p className="text-[10px] font-bold text-[#607d6e] uppercase tracking-wider">{stat.role.replace(/_/g, ' ')}</p>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-black text-[#347B5A]">{stat.totalActivities}</div>
                        <div className="text-[9px] font-bold text-slate-400 uppercase">Aksi</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tabel Performa Operator & Gaji */}
              <div className="lg:col-span-2 bg-white rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100 overflow-hidden flex flex-col">
                <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-slate-50/50">
                  <div>
                    <h3 className="text-lg font-black text-[#1A1D1B]">Kinerja Pekerja Produksi</h3>
                    <p className="text-sm font-medium text-[#646A66] mt-1">Estimasi komisi dan kontribusi cetakan per-operator</p>
                  </div>
                  <span className="text-xs font-bold text-indigo-700 bg-indigo-100 px-3 py-1.5 rounded-lg border border-indigo-200 flex items-center gap-1.5">
                    <Activity size={14} /> Payroll Analysis
                  </span>
                </div>

                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-white">
                        <th className="text-left px-6 py-4 text-[11px] font-extrabold text-[#646A66] uppercase tracking-wider">Operator</th>
                        <th className="text-center px-6 py-4 text-[11px] font-extrabold text-[#646A66] uppercase tracking-wider">Vol Cetakan</th>
                        <th className="text-center px-6 py-4 text-[11px] font-extrabold text-[#646A66] uppercase tracking-wider">Desain</th>
                        <th className="text-right px-6 py-4 text-[11px] font-extrabold text-[#646A66] uppercase tracking-wider">Valuasi Cetak</th>
                        <th className="text-right px-6 py-4 text-[11px] font-extrabold text-[#646A66] uppercase tracking-wider">Komisi Desain</th>
                        <th className="text-right px-6 py-4 text-[11px] font-extrabold text-[#1A1D1B] uppercase tracking-wider">Total Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {commissionStats.length === 0 ? (
                        <tr>
                          <td colSpan="6" className="text-center py-12 text-slate-400 font-semibold bg-slate-50">Belum ada data pekerja produksi yang menangani order.</td>
                        </tr>
                      ) : commissionStats.map((c) => (
                        <tr key={c.email} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-full bg-slate-100 overflow-hidden shrink-0 border border-slate-200">
                                <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${c.email}`} alt="" className="w-full h-full object-cover" />
                              </div>
                              <span className="font-bold text-[#1A1D1B]">{c.email.split('@')[0]}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-center">
                            <span className="font-black text-[13px] bg-slate-100 text-slate-600 px-3 py-1 rounded-lg border border-slate-200">{c.total_qty}</span>
                          </td>
                          <td className="px-6 py-4 text-center">
                            <span className="font-black text-[13px] bg-[#EAF4EF] text-[#347B5A] px-3 py-1 rounded-lg border border-[#c5d9d3]">{c.total_designs}x</span>
                          </td>
                          <td className="px-6 py-4 text-right font-bold text-slate-500">{formatRupiah(c.generated_print_fee)}</td>
                          <td className="px-6 py-4 text-right font-extrabold text-[#347B5A]">{formatRupiah(c.generated_design_fee)}</td>
                          <td className="px-6 py-4 text-right font-black text-indigo-900 bg-indigo-50/30">
                            {formatRupiah(c.generated_print_fee + c.generated_design_fee)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* TAB CONTENT: DATA TRANSAKSI */}
        {activeTab === 'transaksi' && (
          <div className="bg-white rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100 overflow-hidden animate-fade-in" ref={tableRef}>
            <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-black text-[#1A1D1B]">Direktori Transaksi</h3>
                <p className="text-sm font-medium text-[#646A66] mt-1">Pesanan terakui pendapatan (Metode Akrual) dalam periode terpilih</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[#607d6e] bg-[#EAF4EF] px-3 py-1.5 rounded-lg border border-[#c5d9d3]">
                  {formatRangeLabel(filterStart, filterEnd)}
                </span>
                <div className="bg-slate-50 px-4 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-600">
                  Total: {accrualOrders.length} Data
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100">
                    {['#', 'Klien', 'Produk', 'Total', 'Status', 'Tgl Validasi'].map(h => (
                      <th key={h} className="text-left px-6 py-4 text-[11px] font-extrabold text-[#646A66] uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {accrualOrders.map((o, i) => (
                    <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 text-[#646A66] font-semibold text-xs">{i + 1}</td>
                      <td className="px-6 py-4 font-bold text-[#1A1D1B]">{o.customer_name}</td>
                      <td className="px-6 py-4 text-[#646A66] max-w-[200px] truncate">{o.product_name}</td>
                      <td className="px-6 py-4 font-black text-[#1A1D1B]">{formatRupiah(o.total_price)}</td>
                      <td className="px-6 py-4"><StatusBadge status={o.status} size="sm" /></td>
                      <td className="px-6 py-4 text-[#646A66] font-medium text-xs">{formatDate(getAccrualRecognitionDate(o))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {accrualOrders.length === 0 && (
                <div className="p-12 text-center text-slate-400 font-semibold bg-slate-50">Belum ada transaksi terekam.</div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* PRINT VIEW (Clean, Excel-like layout) */}
      <div className="hidden print:block w-full bg-white text-black p-4">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold">Laporan & Analitik Tiga Warna</h1>
          <p className="text-sm mt-1">Periode: {formatRangeLabel(filterStart, filterEnd)}</p>
          <p className="text-sm">Dicetak pada: {new Date().toLocaleString('id-ID')}</p>
        </div>

        <div className="mb-8">
          <h2 className="text-base font-bold mb-2 uppercase border-b border-black pb-1">Ikhtisar Bisnis</h2>
          <table className="w-full border-collapse border border-black text-sm mt-2">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-3 py-2 text-left font-bold">Total Omzet</th>
                <th className="border border-black px-3 py-2 text-left font-bold">Total Profit</th>
                <th className="border border-black px-3 py-2 text-left font-bold">Margin Profit</th>
                <th className="border border-black px-3 py-2 text-left font-bold">Total Pesanan</th>
                <th className="border border-black px-3 py-2 text-left font-bold">Pesanan Selesai</th>
                <th className="border border-black px-3 py-2 text-left font-bold">Rata-Rata Profit</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black px-3 py-2">{formatRupiah(stats.totalOmzet)}</td>
                <td className="border border-black px-3 py-2">{formatRupiah(stats.totalProfit)}</td>
                <td className="border border-black px-3 py-2">{stats.profitMargin.toFixed(1)}%</td>
                <td className="border border-black px-3 py-2">{stats.totalPesanan} Transaksi</td>
                <td className="border border-black px-3 py-2">{stats.selesai} Selesai</td>
                <td className="border border-black px-3 py-2">{formatRupiah(stats.averageProfit)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mb-8">
          <h2 className="text-base font-bold mb-2 uppercase border-b border-black pb-1">Penjualan per Item</h2>
          <table className="w-full border-collapse border border-black text-sm mt-2">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-3 py-2 text-left font-bold">No</th>
                <th className="border border-black px-3 py-2 text-left font-bold">Nama Produk</th>
                <th className="border border-black px-3 py-2 text-center font-bold">Total Kuantitas</th>
                <th className="border border-black px-3 py-2 text-center font-bold">Jumlah Transaksi</th>
                <th className="border border-black px-3 py-2 text-right font-bold">Total Omzet</th>
              </tr>
            </thead>
            <tbody>
              {itemSales.length === 0 ? (
                <tr>
                  <td colSpan="5" className="border border-black px-3 py-2 text-center">Tidak ada data</td>
                </tr>
              ) : itemSales.map((item, i) => (
                <tr key={item.name}>
                  <td className="border border-black px-3 py-2">{i + 1}</td>
                  <td className="border border-black px-3 py-2">{item.name}</td>
                  <td className="border border-black px-3 py-2 text-center">{item.quantity}</td>
                  <td className="border border-black px-3 py-2 text-center">{item.count} Transaksi</td>
                  <td className="border border-black px-3 py-2 text-right">{formatRupiah(item.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mb-8">
          <h2 className="text-base font-bold mb-2 uppercase border-b border-black pb-1">Performa Operator & Komisi</h2>
          <table className="w-full border-collapse border border-black text-sm mt-2">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-3 py-2 text-left font-bold">Operator</th>
                <th className="border border-black px-3 py-2 text-center font-bold">Vol Cetakan</th>
                <th className="border border-black px-3 py-2 text-center font-bold">Desain</th>
                <th className="border border-black px-3 py-2 text-right font-bold">Valuasi Cetak</th>
                <th className="border border-black px-3 py-2 text-right font-bold">Komisi Desain</th>
                <th className="border border-black px-3 py-2 text-right font-bold">Total Value</th>
              </tr>
            </thead>
            <tbody>
              {commissionStats.length === 0 ? (
                <tr>
                  <td colSpan="6" className="border border-black px-3 py-2 text-center">Tidak ada data</td>
                </tr>
              ) : commissionStats.map(c => (
                <tr key={c.email}>
                  <td className="border border-black px-3 py-2">{c.email.split('@')[0]}</td>
                  <td className="border border-black px-3 py-2 text-center">{c.total_qty}</td>
                  <td className="border border-black px-3 py-2 text-center">{c.total_designs}</td>
                  <td className="border border-black px-3 py-2 text-right">{formatRupiah(c.generated_print_fee)}</td>
                  <td className="border border-black px-3 py-2 text-right">{formatRupiah(c.generated_design_fee)}</td>
                  <td className="border border-black px-3 py-2 text-right font-bold">{formatRupiah(c.generated_print_fee + c.generated_design_fee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <h2 className="text-base font-bold mb-2 uppercase border-b border-black pb-1">Direktori Transaksi</h2>
          <table className="w-full border-collapse border border-black text-xs mt-2">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-2 py-2 text-left font-bold">No</th>
                <th className="border border-black px-2 py-2 text-left font-bold">Tgl Validasi</th>
                <th className="border border-black px-2 py-2 text-left font-bold">Klien</th>
                <th className="border border-black px-2 py-2 text-left font-bold">Produk</th>
                <th className="border border-black px-2 py-2 text-right font-bold">Total Harga</th>
                <th className="border border-black px-2 py-2 text-center font-bold">Status</th>
              </tr>
            </thead>
            <tbody>
              {accrualOrders.length === 0 ? (
                <tr><td colSpan="6" className="border border-black px-2 py-2 text-center">Belum ada transaksi</td></tr>
              ) : accrualOrders.map((o, i) => (
                <tr key={o.id}>
                  <td className="border border-black px-2 py-2">{i + 1}</td>
                  <td className="border border-black px-2 py-2">{formatDate(getAccrualRecognitionDate(o))}</td>
                  <td className="border border-black px-2 py-2">{o.customer_name}</td>
                  <td className="border border-black px-2 py-2">{o.product_name}</td>
                  <td className="border border-black px-2 py-2 text-right">{formatRupiah(o.total_price)}</td>
                  <td className="border border-black px-2 py-2 text-center uppercase">{(o.status || '-').replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};

const DetailStatCard = ({ icon, label, value, sub, color, bg }) => (
  <div className="bg-white p-6 rounded-3xl shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100 flex flex-col gap-4 group hover:border-slate-200 transition-colors">
    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${bg} ${color}`}>
      {icon}
    </div>
    <div>
      <p className="text-slate-500 font-bold text-[13px] mb-1">{label}</p>
      <p className={`text-2xl font-black tracking-tight ${color}`}>{value}</p>
    </div>
    <div className="pt-4 mt-auto border-t border-slate-100">
      <p className="text-[11px] font-extrabold uppercase text-slate-400">{sub}</p>
    </div>
  </div>
);
