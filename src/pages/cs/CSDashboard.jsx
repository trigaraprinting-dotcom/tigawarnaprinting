import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useReactToPrint } from 'react-to-print';
import { useOrdersSnapshot } from '../../hooks/useOrders';
import { StatusBadge, PaymentStatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { PrintInvoice } from '../../components/PrintInvoice';
import { useAuth } from '../../contexts/AuthContext';
import { doc, deleteDoc } from 'firebase/firestore';
import { db } from '../../firebase/firebaseConfig';
import { Eye, PlusCircle, Search, Filter, ChevronLeft, ChevronRight, LayoutDashboard, Clock, PlayCircle, CheckCircle2, Edit, Printer, Trash2, Hammer, Layers } from 'lucide-react';
import clsx from 'clsx';
const formatRupiah = (val) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);

const formatDate = (ts) => {
  if (!ts) return '-';
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

const PAGE_SIZE = 10;

export const CSDashboard = () => {
  const { orders, loading } = useOrdersSnapshot({});
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterPayment, setFilterPayment] = useState('');
  const [page, setPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderToPrint, setOrderToPrint] = useState(null);
  const [deleteOrderTarget, setDeleteOrderTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const executeDeleteOrder = async () => {
    if (!deleteOrderTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'orders', deleteOrderTarget.id));
    } catch (err) {
      alert("Gagal menghapus pesanan: " + err.message);
    } finally {
      setDeleting(false);
      setDeleteOrderTarget(null);
    }
  };

  const displayName = user?.email?.split('@')[0] || 'CS Staff';

  const printRef = useRef(null);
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
  });

  const handlePrint = (order) => {
    setOrderToPrint(order);
  };

  useEffect(() => {
    if (!orderToPrint) return;
    const t = setTimeout(() => handleReactPrint(), 250);
    return () => clearTimeout(t);
  }, [orderToPrint]);

  // Derived statistics
  const totalDone        = orders.filter(o => o.status === 'done').length;
  const awaitingDpCount  = orders.filter(o => o.status === 'awaiting_dp').length;
  const inProgressCount  = orders.filter(o =>
    ['pending', 'cetak', 'finishing', 'packing', 'ready'].includes(o.status)
  ).length;
  const progressPercent  = Math.min(100, Math.max(0, Math.round((totalDone / Math.max(1, orders.length)) * 100)));

  // Sidebar: hanya order yg menunggu konfirmasi DP kasir
  const priorityOrders       = orders.filter(o => o.status === 'awaiting_dp').slice(0, 4);
  // Horizontal scroll: yang sedang dalam proses produksi
  const activeProcessOrders  = orders.filter(o =>
    ['cetak', 'finishing', 'packing', 'ready'].includes(o.status)
  ).slice(0, 4);

  // Filtered + paginated for table
  const filtered = orders.filter(o => {
    const productText = o.items && o.items.length > 0 ? o.items.map(i => i.product_name).join(' ') : (o.product_name || '');
    const matchSearch = !search ||
      o.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      productText?.toLowerCase().includes(search.toLowerCase()) ||
      o.invoice_number?.toLowerCase().includes(search.toLowerCase());

    let matchStatus = true;
    if (filterStatus === 'proses') {
      matchStatus = ['pending', 'validated', 'dp_confirmed', 'designing', 'cetak', 'finishing', 'packing'].includes(o.status);
    } else if (filterStatus) {
      matchStatus = o.status === filterStatus;
    }

    let matchPayment = true;
    const isPaid = Number(o.total_price || 0) - Number(o.dp_amount || 0) <= 0;
    if (filterPayment === 'lunas') {
      matchPayment = isPaid;
    } else if (filterPayment === 'belum_lunas') {
      matchPayment = !isPaid;
    }

    return matchSearch && matchStatus && matchPayment;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated  = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const statCards = [
    { label: 'Total Pesanan',  count: orders.length,    icon: LayoutDashboard, text: 'text-blue-500',      bg: 'bg-blue-50'      },
    { label: 'Menunggu DP',    count: awaitingDpCount,  icon: Clock,           text: 'text-amber-500',    bg: 'bg-amber-50'     },
    { label: 'Dalam Proses',   count: inProgressCount,  icon: PlayCircle,      text: 'text-emerald-500',  bg: 'bg-emerald-50'   },
    { label: 'Telah Selesai',  count: totalDone,         icon: CheckCircle2,    text: 'text-[#347B5A]',   bg: 'bg-[#EAF4EF]'   },
  ];

  return (
    <>
      <div className="w-full max-w-[1400px] mb-10 pb-20 md:pb-0 flex flex-col xl:flex-row gap-6 sm:gap-8 overflow-hidden print:hidden">
      
      {/* ── KIRI: Main Content ── */}
      <div className="flex-1 min-w-0 flex flex-col gap-6 sm:gap-8 overflow-hidden">
        
        {/* Hero / Greeting */}
        <div className="relative overflow-hidden bg-[#607d6e] rounded-[2rem] p-8 sm:p-10 shadow-xl shadow-[#607d6e]/20 flex items-center justify-between border border-[#ffffff10]">
          <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-white/5 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-8 -left-8 w-40 h-40 bg-white/5 rounded-full blur-2xl pointer-events-none" />
          
          <div className="relative z-10 w-full flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <p className="text-white/80 font-bold text-[10px] tracking-widest uppercase mb-2">Workspace Customer Service</p>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mb-2 leading-tight">
                Tingkatkan Penjualan<br />Hari Ini dengan Cepat
              </h2>
            </div>
            <button
              onClick={() => navigate('/cs/pesanan/tambah')}
              className="flex items-center justify-center gap-3 bg-white text-[#1A1D1B] font-extrabold px-6 py-3.5 rounded-full shadow-lg hover:shadow-xl hover:-translate-y-1 hover:bg-slate-50 transition-all shrink-0 group"
            >
              <span className="text-[14px]">Buat Pesanan</span>
              <div className="w-7 h-7 bg-[#1A1D1B] rounded-full flex items-center justify-center text-white"><ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" /></div>
            </button>
          </div>
        </div>

        {/* Quick Stats (Pills) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {statCards.map((s) => {
             const Icon = s.icon;
             return (
               <div key={s.label} className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-4 sm:px-5 sm:py-3.5 rounded-[1.5rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-50 hover:-translate-y-1 transition-transform group">
                 <div className={clsx(`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-110`, s.bg)}>
                    <Icon size={18} className={s.text} />
                 </div>
                 <div className="flex flex-col justify-center min-w-0">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1.5 hidden sm:block truncate pr-1" title={s.label}>{s.label}</p>
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider leading-none mb-1 sm:hidden truncate">{s.label}</p>
                    <p className="text-xl font-extrabold text-[#1A1D1B] leading-none">{s.count}</p>
                 </div>
               </div>
             )
          })}
        </div>

        {/* Sedang Diproses (Horizontal scroll) */}
        {activeProcessOrders.length > 0 && (
          <div>
             <div className="flex items-center justify-between mb-4">
                <h3 className="text-[18px] font-extrabold text-[#1A1D1B]">Sedang Diproses</h3>
                <div className="flex gap-2">
                   <button className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 hover:text-[#1A1D1B] transition-colors"><ChevronLeft size={16}/></button>
                   <button className="w-8 h-8 rounded-full bg-[#607d6e] text-white flex items-center justify-center hover:bg-[#526b5e] transition-colors shadow-md shadow-[#607d6e]/20"><ChevronRight size={16}/></button>
                </div>
             </div>
             
             <div className="flex gap-4 sm:gap-6 overflow-x-auto pb-4 hide-scrollbar snap-x px-2 -mx-2 pt-2">
               {activeProcessOrders.map(o => (
                 <div key={o.id} className="min-w-[280px] max-w-[280px] bg-white rounded-2xl p-5 shadow-[0_4px_20px_rgb(0,0,0,0.04)] border border-slate-100 snap-start flex flex-col group hover:border-[#607d6e]/40 hover:shadow-xl hover:-translate-y-1 transition-all cursor-pointer relative overflow-hidden" onClick={() => setSelectedOrder(o)}>
                    <div className={`absolute top-0 left-0 w-full h-[5px] transition-colors ${o.status === 'ready' ? 'bg-[#347B5A]' : 'bg-[#607d6e]/60 group-hover:bg-[#607d6e]'}`}></div>
                    
                    <div className="flex items-center justify-between mb-4 mt-0.5">
                       <span className="text-[10px] uppercase font-extrabold text-[#1A1D1B] bg-slate-100 px-2.5 py-1 rounded-md tracking-wider">
                         {o.quantity} {o.product_unit}
                       </span>
                       <div className="scale-90 origin-right">
                         <StatusBadge status={o.status} />
                       </div>
                    </div>
                    
                    <h4 className="font-extrabold text-[#1A1D1B] text-[15px] leading-snug line-clamp-2 mb-1">{(o.items && o.items.length > 0) ? o.items.map(i => i.product_name).join(', ') : o.product_name}</h4>
                    <p className="text-[11px] font-semibold text-slate-400 mb-5">{formatDate(o.created_at)}</p>
                    
                    <div className="mt-auto flex items-center justify-between pt-4 border-t border-slate-100">
                       <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-[#EAF4EF] overflow-hidden shrink-0 ring-[3px] ring-white shadow-sm flex items-center justify-center">
                             <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${o.customer_name}`} alt="av" className="w-full h-full object-cover" />
                          </div>
                          <div className="min-w-0">
                             <p className="text-[12px] font-bold text-[#1A1D1B] truncate pr-2">{o.customer_name}</p>
                          </div>
                       </div>
                       <div className="w-8 h-8 rounded-full bg-slate-50 flex items-center justify-center text-[#607d6e] group-hover:bg-[#607d6e] group-hover:text-white transition-colors border border-slate-100 group-hover:border-[#607d6e]">
                          <Eye size={14} strokeWidth={2.5} />
                       </div>
                    </div>
                 </div>
               ))}
             </div>
          </div>
        )}

        {/* Filters & Table Area ("Your Lesson") */}
        <div id="tableArea" className="bg-white rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-50 overflow-hidden flex flex-col flex-1">
          <div className="p-5 md:p-6 border-b border-slate-50 flex flex-col sm:flex-row items-center justify-between gap-4">
            <h3 className="font-extrabold text-[#1A1D1B] text-lg w-full sm:w-auto">Daftar Pesanan</h3>
            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
              <div className="relative w-full sm:w-[220px]">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari pesanan..."
                  value={search}
                  onChange={e => { setSearch(e.target.value); setPage(1); }}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-transparent focus:bg-white focus:border-[#607d6e] focus:ring-4 focus:ring-[#607d6e]/10 outline-none text-[13px] font-semibold text-[#1A1D1B] placeholder-slate-400 transition-all"
                />
              </div>
              <div className="relative w-full sm:w-[155px]">
                <Filter size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <select
                  value={filterStatus}
                  onChange={e => { setFilterStatus(e.target.value); setPage(1); }}
                  className="pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 border border-transparent focus:bg-white focus:border-[#607d6e] focus:ring-4 focus:ring-[#607d6e]/10 outline-none text-[13px] font-bold text-[#1A1D1B] appearance-none cursor-pointer w-full transition-all"
                >
                  <option value="">Semua Status</option>
                  <option value="awaiting_dp">Belum DP</option>
                  <option value="proses">Dalam Proses</option>
                  <option value="ready">Siap Diambil</option>
                  <option value="done">Selesai</option>
                  <option value="rejected">Ditolak</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                  <ChevronRight size={14} className="rotate-90" />
                </div>
              </div>
              <div className="relative w-full sm:w-[155px]">
                <Filter size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <select
                  value={filterPayment}
                  onChange={e => { setFilterPayment(e.target.value); setPage(1); }}
                  className="pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 border border-transparent focus:bg-white focus:border-[#607d6e] focus:ring-4 focus:ring-[#607d6e]/10 outline-none text-[13px] font-bold text-[#1A1D1B] appearance-none cursor-pointer w-full transition-all"
                >
                  <option value="">Semua Bayar</option>
                  <option value="lunas">Lunas</option>
                  <option value="belum_lunas">Belum Lunas</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                  <ChevronRight size={14} className="rotate-90" />
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 w-full relative">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <div className="w-10 h-10 border-4 border-slate-100 border-t-[#607d6e] rounded-full animate-spin" />
              </div>
            ) : paginated.length === 0 ? (
               <div className="flex flex-col items-center justify-center h-48">
                 <div className="text-4xl mb-3 opacity-50">📭</div>
                 <p className="font-bold text-[15px] text-[#1A1D1B]">Belum ada pesanan</p>
                 <p className="text-[13px] text-slate-500 mt-1">Coba sesuaikan filter pencarianmu.</p>
               </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100">
                      {['Informasi Klien', 'Detail Pesanan', 'File & Jasa Desain', 'Status', 'Aksi'].map(h => (
                        <th key={h} className="px-6 py-4 text-[10px] uppercase tracking-widest font-bold text-slate-400">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {paginated.map((order) => (
                      <tr key={order.id} className="hover:bg-slate-50/50 transition-colors group">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-slate-100 overflow-hidden shrink-0"><img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${order.customer_name}`} alt="av" className="w-full h-full object-cover" /></div>
                            <div>
                               <p className="font-bold text-[#1A1D1B] text-[13px] leading-tight">{order.customer_name}</p>
                               <p className="text-[11px] font-semibold text-slate-400 truncate max-w-[150px]">{formatDate(order.created_at)}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-bold text-[#1A1D1B] text-[13px] max-w-[200px] truncate">{(order.items && order.items.length > 0) ? order.items.map(i => i.product_name).join(', ') : order.product_name}</p>
                          <p className="text-[11px] font-semibold text-[#607d6e] mt-0.5">{(order.items && order.items.length > 0) ? order.items.reduce((s,it) => s + Number(it.quantity || 0), 0) : order.quantity} {order.product_unit}</p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-[11px] font-semibold text-[#1A1D1B] max-w-[200px] truncate">
                            {order.file_name || '-'}
                          </p>
                          <p className="text-[11px] font-semibold text-[#607d6e] mt-0.5">
                            {order.needs_design ? `Desainer: ${order.designer_email}` : 'Tanpa Jasa Desain'}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-1 items-start scale-90 origin-left">
                            <StatusBadge status={order.status} size="sm" />
                            <PaymentStatusBadge isPaid={Number(order.total_price || 0) - Number(order.dp_amount || 0) <= 0} size="sm" />
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2 justify-end">
                            {(order.status === 'pending' || order.status === 'awaiting_dp') && (
                              <button
                                onClick={(e) => { e.stopPropagation(); setDeleteOrderTarget(order); }}
                                className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:border-red-500 hover:text-red-500 hover:bg-red-50 transition-all"
                                title="Hapus Pesanan"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                            {(order.status === 'pending' || order.status === 'awaiting_dp') && (
                              <button
                                onClick={(e) => { e.stopPropagation(); navigate(`/cs/pesanan/edit/${order.id}`); }}
                                className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:border-blue-500 hover:text-blue-500 hover:bg-blue-50 transition-all"
                                title="Edit Pesanan"
                              >
                                <Edit size={16} />
                              </button>
                            )}
                            <button
                              onClick={(e) => { e.stopPropagation(); handlePrint(order); }}
                              className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:border-[#607d6e] hover:text-[#607d6e] hover:bg-[#EAF4EF] transition-all"
                              title="Cetak Nota"
                            >
                              <Printer size={16} />
                            </button>
                            <button
                              onClick={() => setSelectedOrder(order)}
                              className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:border-[#607d6e] hover:text-[#607d6e] hover:bg-[#EAF4EF] transition-all"
                              title="Lihat Detail"
                            >
                              <ChevronRight size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {!loading && filtered.length > PAGE_SIZE && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-50">
                <p className="text-[12px] font-bold text-slate-400">
                  Menampilkan <span className="text-[#1A1D1B]">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)}</span> dari {filtered.length}
                </p>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400 hover:text-black hover:bg-slate-100 disabled:opacity-30"><ChevronLeft size={14}/></button>
                  <div className="w-8 h-8 rounded-lg bg-[#1A1D1B] text-white text-[12px] font-bold flex items-center justify-center">{page}</div>
                  <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400 hover:text-black hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={14}/></button>
                </div>
              </div>
            )}
          </div>
        </div>

      </div> {/* End KIRI */}

      {/* ── KANAN: Statistic & Sidebar ── */}
      <div className="w-full xl:w-[320px] 2xl:w-[340px] shrink-0 space-y-6 flex flex-col">
        
        {/* Profile + Circular Stat */}
        <div className="bg-white rounded-[2rem] p-7 flex flex-col items-center justify-center text-center shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-50 relative">
           <div className="absolute top-5 right-5 w-6 h-6 flex items-center justify-center text-slate-300 hover:text-slate-600 cursor-pointer transition-colors">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg>
           </div>
           
           <div className="w-full flex justify-between items-center mb-6 px-1">
             <h3 className="font-extrabold text-[16px] text-[#1A1D1B]">Statistic</h3>
           </div>
           
           <div className="relative w-32 h-32 mb-6">
              {/* SVG Circular Progress */}
              <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="46" stroke="#F0EFEE" strokeWidth="8" fill="none" />
                <circle cx="50" cy="50" r="46" stroke="#607d6e" strokeWidth="8" fill="none" strokeDasharray={`${progressPercent * 2.89} 289`} strokeLinecap="round" className="transition-all duration-1000 ease-out" />
              </svg>
              <div className="absolute inset-0 m-auto w-[68px] h-[68px] rounded-full overflow-hidden bg-amber-50 p-1 border-[3px] border-white shadow-lg shadow-black/5">
                 <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${displayName}`} alt="Avatar" className="w-full h-full object-cover rounded-full bg-slate-100" />
              </div>
              <div className="absolute top-0 right-0 bg-[#607d6e] text-white text-[10px] font-bold px-2 py-0.5 rounded-full border-2 border-white shadow-sm z-10">
                 {progressPercent}%
              </div>
           </div>
           
           <h2 className="text-[17px] font-extrabold text-[#1A1D1B] mb-1">Halo, {displayName.charAt(0).toUpperCase() + displayName.slice(1)}</h2>
           <p className="text-[12px] text-slate-400 font-semibold leading-relaxed max-w-[200px]">
             Lanjutkan kerjamu untuk mencapai target hari ini!
           </p>

           {/* Target Harian Box */}
           <div className="w-full mt-6 bg-[#EAF4EF] rounded-2xl p-5 border border-[#607d6e]/10 flex items-center justify-between shadow-sm">
              <div className="text-left">
                 <p className="text-[10px] font-extrabold text-[#347B5A] uppercase tracking-widest mb-1">Target Harian</p>
                 <p className="text-[13px] font-bold text-[#1A1D1B]">{totalDone} Selesai</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-[#347B5A] shadow-sm">
                 <CheckCircle2 size={18} strokeWidth={2.5} />
              </div>
           </div>
        </div>

        {/* Priority / "Your mentor" List */}
        <div className="bg-white rounded-[2rem] p-7 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-50 relative flex-1 flex flex-col">
           <div className="flex items-center justify-between mb-6">
              <h3 className="font-extrabold text-[#1A1D1B] text-[16px]">Prioritas DP</h3>
              <div className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:text-[#1A1D1B] hover:bg-slate-50 cursor-pointer transition-colors">
                 <PlusCircle size={14} />
              </div>
           </div>
           
           <div className="space-y-4 flex-1">
              {priorityOrders.length === 0 ? (
                 <div className="flex flex-col flex-1 items-center justify-center text-center py-6 opacity-60">
                    <CheckCircle2 size={32} className="text-[#347B5A] mb-3 opacity-50" strokeWidth={1.5} />
                    <p className="text-[13px] font-bold text-slate-500">Semua DP sudah beres!</p>
                 </div>
              ) : priorityOrders.map(o => (
                  <div key={o.id} className="flex items-center justify-between group gap-2 py-1">
                     <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-slate-100 overflow-hidden relative shrink-0">
                           <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${o.customer_name}`} alt="Ava" className="w-full h-full object-cover" />
                           <div className="absolute bottom-0 right-0 w-3 h-3 bg-white rounded-full flex items-center justify-center"><div className="w-2 h-2 bg-amber-400 rounded-full"></div></div>
                        </div>
                        <div className="flex flex-col min-w-0">
                           <h4 className="font-bold text-[13px] text-[#1A1D1B] truncate max-w-[120px]">{o.customer_name}</h4>
                           <p className="text-[10px] font-bold text-slate-400 truncate tracking-wide">{o.status === 'awaiting_dp' ? 'VERIFIKASI' : 'MENUNGGU'}</p>
                        </div>
                     </div>
                     <button onClick={() => setSelectedOrder(o)} className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-100 text-[#607d6e] text-[10px] font-bold tracking-widest uppercase hover:bg-[#EAF4EF] hover:border-[#EAF4EF] transition-all">
                        Cek
                     </button>
                  </div>
              ))}
           </div>
           
           {priorityOrders.length > 0 && (
              <button onClick={() => { setFilterStatus('awaiting_dp'); document.getElementById('tableArea')?.scrollIntoView({behavior:'smooth'}) }} className="w-full mt-6 bg-slate-50 hover:bg-slate-100 text-[#607d6e] font-bold text-[12px] py-3 rounded-xl transition-colors tracking-wide">
                Lihat Semua DP
              </button>
           )}
        </div>

      </div>

      {/* Detail Modal */}
      <Modal open={!!selectedOrder} onClose={() => setSelectedOrder(null)} title="Detail Pesanan" size="md">
        {selectedOrder && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[
                ['Klien', selectedOrder.customer_name],
                ['No. HP', selectedOrder.customer_phone || '-'],
                ['Tanggal Masuk', formatDate(selectedOrder.created_at)],
                ['Total Biaya', formatRupiah(selectedOrder.total_price)],
                ['DP Kasir', selectedOrder.dp_amount ? formatRupiah(selectedOrder.dp_amount) : 'Belum ada'],
                ['Sisa Tagihan', formatRupiah(Math.max(0, Number(selectedOrder.total_price || 0) - Number(selectedOrder.dp_amount || 0)))],
                ['Status Produksi', <StatusBadge status={selectedOrder.status} />],
                ['Status Pembayaran', <PaymentStatusBadge isPaid={Number(selectedOrder.total_price || 0) - Number(selectedOrder.dp_amount || 0) <= 0} />],
              ].map(([label, val]) => (
                <div key={label} className="bg-slate-50 rounded-xl p-3">
                  <p className="text-[10px] font-bold text-[#646A66] uppercase tracking-wider mb-0.5">{label}</p>
                  <div className="font-bold text-sm text-[#1A1D1B]">{val}</div>
                </div>
              ))}
            </div>

            {/* List of items */}
            <div className="space-y-2.5">
              <p className="text-[10px] font-extrabold text-[#646A66] uppercase tracking-wider">Daftar Item Pesanan</p>
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {(selectedOrder.items && selectedOrder.items.length > 0 
                  ? selectedOrder.items 
                  : [{
                      product_name: selectedOrder.product_name,
                      quantity: selectedOrder.quantity,
                      harga_satuan: selectedOrder.harga_satuan,
                      panjang: selectedOrder.panjang,
                      lebar: selectedOrder.lebar,
                      keliling: selectedOrder.keliling,
                      ongkos_potong: selectedOrder.ongkos_potong,
                      needs_design: selectedOrder.needs_design,
                      design_price: selectedOrder.design_price,
                      file_name: selectedOrder.file_name,
                      jasa_pasang_kayu: selectedOrder.jasa_pasang_kayu,
                      harga_pasang_kayu: selectedOrder.harga_pasang_kayu,
                      jasa_lipat_press: selectedOrder.jasa_lipat_press,
                      harga_lipat_press: selectedOrder.harga_lipat_press,
                    }]
                ).map((it, idx) => {
                  const pVal = Number(it.panjang) || 0;
                  const lVal = Number(it.lebar) || 0;
                  const qVal = Number(it.quantity) || 1;
                  const hasDimensions = pVal > 0 && lVal > 0;
                  const luas = hasDimensions ? pVal * lVal : 0;
                  const keliling = it.keliling || (hasDimensions ? 2 * (pVal + lVal) : 0);
                  const isStandaloneService =
                    selectedOrder.order_type === 'design_only' ||
                    it.item_type === 'design_service' ||
                    (it.needs_design && Number(it.design_price || 0) > 0 && Number(it.harga_satuan || 0) === 0);
                  const linePrice = isStandaloneService && it.needs_design
                    ? Number(it.design_price || 0)
                    : Number(it.harga_satuan || 0);
                  const showDesignAddOn = it.needs_design && Number(it.design_price || 0) > 0 && !isStandaloneService;

                  return (
                    <div key={idx} className="bg-slate-50 border border-slate-100 rounded-xl p-3 space-y-2">
                      <div className="flex justify-between items-start">
                        <div className="min-w-0 flex-1">
                          <h4 className="font-extrabold text-[#1A1D1B] text-xs truncate">{it.product_name}</h4>
                          <p className="text-[10px] text-slate-400 font-semibold mt-0.5">File: <span className="text-slate-600 font-bold">{it.file_name || '-'}</span></p>
                        </div>
                        <span className="bg-slate-100 text-[#1A1D1B] font-extrabold px-2 py-0.5 rounded-lg text-[10px] shrink-0 ml-2">
                          {qVal} Pcs
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] font-semibold text-slate-500">
                        <div>Harga: <span className="text-[#1A1D1B] font-bold">{formatRupiah(linePrice)}</span></div>
                        {hasDimensions && (
                          <div className="col-span-2 text-[10px] text-slate-400 mt-0.5">
                            Ukuran: {pVal} × {lVal} m (Luas: {luas.toFixed(2)} m² | Kel: {keliling.toFixed(2)} m)
                          </div>
                        )}
                      </div>

                      {/* Additional services details inside the card */}
                      {(Number(it.ongkos_potong || 0) > 0 || it.needs_design || it.jasa_pasang_kayu || it.jasa_lipat_press) && (
                        <div className="pt-1.5 border-t border-slate-200/50 space-y-1 text-[10px] font-bold">
                          {Number(it.ongkos_potong || 0) > 0 && (
                            <div className="flex justify-between items-center text-slate-500">
                              <span>✂️ Jasa Cutting</span>
                              <span className="text-[#1A1D1B]">{formatRupiah(it.ongkos_potong)}</span>
                            </div>
                          )}
                          {showDesignAddOn && (
                            <div className="flex justify-between items-center text-rose-600">
                              <span>🎨 Jasa Desain ({it.designer_email || 'Desainer'})</span>
                              <span>{formatRupiah(it.design_price)}</span>
                            </div>
                          )}
                          {isStandaloneService && it.needs_design && it.designer_email && (
                            <div className="flex justify-between items-center text-rose-600">
                              <span>🎨 Desainer</span>
                              <span className="truncate max-w-[140px]">{it.designer_email}</span>
                            </div>
                          )}
                          {it.jasa_pasang_kayu && (
                            <div className="flex justify-between items-center text-amber-700">
                              <span className="flex items-center gap-1"><Hammer size={10} /> Jasa Pasang Kayu</span>
                              <span>{formatRupiah(it.harga_pasang_kayu)}</span>
                            </div>
                          )}
                          {it.jasa_lipat_press && (
                            <div className="flex justify-between items-center text-blue-700">
                              <span className="flex items-center gap-1"><Layers size={10} /> Jasa Lipat Press</span>
                              <span>{formatRupiah(it.harga_lipat_press)}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {selectedOrder.notes && (
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-3">
                <p className="text-[10px] font-bold text-amber-700 mb-0.5 uppercase">Catatan</p>
                <p className="text-xs text-amber-800 font-semibold">{selectedOrder.notes}</p>
              </div>
            )}
            
            <div className="mt-4 pt-4 border-t border-slate-100 flex justify-end gap-2">
               <button 
                  onClick={() => handlePrint(selectedOrder)}
                  className="px-5 py-2.5 bg-slate-50 text-slate-600 font-bold rounded-xl text-sm hover:bg-slate-100 transition-colors flex items-center gap-2 border border-slate-200"
               >
                  <Printer size={16} /> Cetak Nota
               </button>

               <button onClick={() => setSelectedOrder(null)} className="px-5 py-2.5 bg-slate-100 text-[#1A1D1B] font-bold rounded-xl text-sm hover:bg-slate-200 transition-colors">Tutup</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirmation Delete Order Modal */}
      <Modal open={!!deleteOrderTarget} onClose={() => setDeleteOrderTarget(null)} title="Konfirmasi Hapus" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-[#646A66] font-medium leading-relaxed">
            Apakah Anda yakin ingin menghapus pesanan <span className="font-bold text-[#1A1D1B]">"{deleteOrderTarget?.product_name}"</span> dari klien <span className="font-bold text-[#1A1D1B]">"{deleteOrderTarget?.customer_name}"</span>? Data yang dihapus tidak dapat dikembalikan.
          </p>
          <div className="flex gap-3 pt-4 border-t border-slate-100">
            <button onClick={() => setDeleteOrderTarget(null)} className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-[#1A1D1B] font-bold rounded-xl transition-colors text-sm" disabled={deleting}>Batal</button>
            <button onClick={executeDeleteOrder} className="flex-1 py-3 bg-red-500 hover:bg-red-600 text-white font-bold rounded-xl transition-colors text-sm shadow-lg shadow-red-500/25 flex items-center justify-center" disabled={deleting}>
              {deleting ? 'Menghapus...' : 'Hapus Pesanan'}
            </button>
          </div>
        </div>
      </Modal>
      </div> {/* End of main dashboard div */}

      <PrintInvoice ref={printRef} orderToPrint={orderToPrint} displayName={displayName} />
    </>
  );
};
