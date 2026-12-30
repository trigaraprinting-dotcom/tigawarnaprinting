import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOrdersSnapshot } from '../../hooks/useOrders';
import { StatusBadge, PaymentStatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { useAuth } from '../../contexts/AuthContext';
import {
  Eye, Search, Filter, ChevronLeft, ChevronRight,
  LayoutDashboard, Printer, Package, PackageCheck, PlayCircle, CheckCircle2
} from 'lucide-react';
import clsx from 'clsx';
import { isPaidOff } from '../../utils/number';

const formatRupiah = (val) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);

const formatDate = (ts) => {
  if (!ts) return '-';
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

const PRODUCTION_STATUSES = ['cetak', 'finishing', 'packing', 'ready'];
const PAGE_SIZE = 10;

export const ProduksiDashboard = () => {
  const { orders, loading } = useOrdersSnapshot({ status: PRODUCTION_STATUSES });
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState(null);

  const displayName = user?.email?.split('@')[0] || 'Produksi';

  const productionOrders = orders.filter(o => PRODUCTION_STATUSES.includes(o.status));
  const cetakOrders = orders.filter(o => o.status === 'cetak');
  const finishingOrders = orders.filter(o => o.status === 'finishing');
  const packingOrders = orders.filter(o => o.status === 'packing');
  const readyOrders = orders.filter(o => o.status === 'ready');

  const totalDone = packingOrders.length + readyOrders.length;
  const progressPercent = Math.min(100, Math.max(0,
    Math.round((totalDone / Math.max(1, productionOrders.length)) * 100)
  ));

  // Active orders for horizontal scroll (cetak + finishing)
  const activeOrders = orders
    .filter(o => ['cetak', 'finishing'].includes(o.status))
    .slice(0, 6);

  // Priority = packing (siap diselesaikan)
  const priorityOrders = packingOrders.slice(0, 4);

  // Filtered + paginated table
  const filtered = productionOrders.filter(o => {
    const productText = o.items && o.items.length > 0 ? o.items.map(i => i.product_name).join(' ') : (o.product_name || '');
    const matchSearch = !search ||
      o.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      productText?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = !filterStatus || o.status === filterStatus;
    return matchSearch && matchStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const statCards = [
    { label: 'Total Produksi', count: productionOrders.length, icon: LayoutDashboard, text: 'text-blue-500', bg: 'bg-blue-50' },
    { label: 'Proses Cetak', count: cetakOrders.length, icon: Printer, text: 'text-cyan-500', bg: 'bg-cyan-50' },
    { label: 'Finishing', count: finishingOrders.length, icon: Package, text: 'text-indigo-500', bg: 'bg-indigo-50' },
    { label: 'Packing / Siap', count: packingOrders.length + readyOrders.length, icon: PackageCheck, text: 'text-[#347B5A]', bg: 'bg-[#EAF4EF]' },
  ];

  const STATUS_LABEL = {
    cetak: 'Cetak',
    finishing: 'Finishing',
    packing: 'Packing',
    ready: 'Siap Diambil',
  };

  return (
    <div className="w-full max-w-[1400px] mb-10 pb-20 md:pb-0 flex flex-col xl:flex-row gap-6 sm:gap-8 overflow-hidden">

      {/* ── KIRI: Main Content ── */}
      <div className="flex-1 min-w-0 flex flex-col gap-6 sm:gap-8 overflow-hidden">

        {/* Hero / Greeting */}
        <div className="relative overflow-hidden bg-[#3d6b5a] rounded-[2rem] p-8 sm:p-10 shadow-xl shadow-[#3d6b5a]/25 flex items-center justify-between border border-[#ffffff10]">
          <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-white/5 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-8 -left-8 w-40 h-40 bg-white/5 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute top-4 right-[280px] w-2 h-2 bg-white/20 rounded-full" />
          <div className="absolute top-10 right-[250px] w-1.5 h-1.5 bg-white/15 rounded-full" />

          <div className="relative z-10 w-full flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <p className="text-white/80 font-bold text-[10px] tracking-widest uppercase mb-2">Workspace Petugas Produksi</p>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mb-2 leading-tight">
                Pantau & Kelola<br />Proses Produksi
              </h2>
              <p className="text-white/60 font-semibold text-sm mt-1">
                {productionOrders.length} pesanan sedang berjalan
              </p>
            </div>
            <button
              onClick={() => navigate('/produksi/proses')}
              className="flex items-center justify-center gap-3 bg-white text-[#1A1D1B] font-extrabold px-6 py-3.5 rounded-full shadow-lg hover:shadow-xl hover:-translate-y-1 hover:bg-slate-50 transition-all shrink-0 group"
            >
              <span className="text-[14px]">Proses Produksi</span>
              <div className="w-7 h-7 bg-[#1A1D1B] rounded-full flex items-center justify-center text-white">
                <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
              </div>
            </button>
          </div>
        </div>

        {/* Quick Stats (Pills) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {statCards.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-4 sm:px-5 sm:py-3.5 rounded-[1.5rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-50 hover:-translate-y-1 transition-transform group">
                <div className={clsx('w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-110', s.bg)}>
                  <Icon size={18} className={s.text} />
                </div>
                <div className="flex flex-col justify-center min-w-0">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none mb-1.5 hidden sm:block truncate pr-1" title={s.label}>{s.label}</p>
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider leading-none mb-1 sm:hidden truncate">{s.label}</p>
                  <p className="text-xl font-extrabold text-[#1A1D1B] leading-none">{s.count}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Sedang Diproses (Horizontal Scroll) */}
        {activeOrders.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[18px] font-extrabold text-[#1A1D1B]">Sedang Diproses</h3>
              <button
                onClick={() => navigate('/produksi/proses')}
                className="flex items-center gap-1.5 text-[12px] font-bold text-[#3d6b5a] hover:underline"
              >
                Lihat Semua <ChevronRight size={14} />
              </button>
            </div>

            <div className="flex gap-4 sm:gap-6 overflow-x-auto pb-4 hide-scrollbar snap-x px-2 -mx-2 pt-2">
              {activeOrders.map(o => (
                <div
                  key={o.id}
                  className="min-w-[280px] max-w-[280px] bg-white rounded-2xl p-5 shadow-[0_4px_20px_rgb(0,0,0,0.04)] border border-slate-100 snap-start flex flex-col group hover:border-[#3d6b5a]/40 hover:shadow-xl hover:-translate-y-1 transition-all cursor-pointer relative overflow-hidden"
                  onClick={() => setSelectedOrder(o)}
                >
                  <div className={`absolute top-0 left-0 w-full h-[5px] transition-colors ${o.status === 'finishing' ? 'bg-indigo-400' : 'bg-cyan-400'}`} />

                  <div className="flex items-center justify-between mb-4 mt-0.5">
                    <span className="text-[10px] uppercase font-extrabold text-[#1A1D1B] bg-slate-100 px-2.5 py-1 rounded-md tracking-wider">
                      {o.quantity} {o.product_unit}
                    </span>
                    <div className="scale-90 origin-right">
                      <StatusBadge status={o.status} />
                    </div>
                  </div>

                  <h4 className="font-extrabold text-[#1A1D1B] text-[15px] leading-snug line-clamp-2 mb-1">
                    {o.items && o.items.length > 0
                      ? o.items.map(it => it.product_name).join(', ')
                      : o.product_name}
                  </h4>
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
                    <div className="w-8 h-8 rounded-full bg-slate-50 flex items-center justify-center text-[#3d6b5a] group-hover:bg-[#3d6b5a] group-hover:text-white transition-colors border border-slate-100 group-hover:border-[#3d6b5a]">
                      <Eye size={14} strokeWidth={2.5} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filters & Table */}
        <div id="tableArea" className="bg-white rounded-[2rem] shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-50 overflow-hidden flex flex-col flex-1">
          <div className="p-5 md:p-6 border-b border-slate-50 flex flex-col sm:flex-row items-center justify-between gap-4">
            <h3 className="font-extrabold text-[#1A1D1B] text-lg w-full sm:w-auto">Daftar Produksi</h3>
            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
              <div className="relative w-full sm:w-[220px]">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari pesanan..."
                  value={search}
                  onChange={e => { setSearch(e.target.value); setPage(1); }}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-transparent focus:bg-white focus:border-[#3d6b5a] focus:ring-4 focus:ring-[#3d6b5a]/10 outline-none text-[13px] font-semibold text-[#1A1D1B] placeholder-slate-400 transition-all"
                />
              </div>
              <div className="relative w-full sm:w-[170px]">
                <Filter size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <select
                  value={filterStatus}
                  onChange={e => { setFilterStatus(e.target.value); setPage(1); }}
                  className="pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 border border-transparent focus:bg-white focus:border-[#3d6b5a] focus:ring-4 focus:ring-[#3d6b5a]/10 outline-none text-[13px] font-bold text-[#1A1D1B] appearance-none cursor-pointer w-full transition-all"
                >
                  <option value="">Semua Status</option>
                  <option value="cetak">Proses Cetak</option>
                  <option value="finishing">Finishing</option>
                  <option value="packing">Packing</option>
                  <option value="ready">Siap Diambil</option>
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
                <div className="w-10 h-10 border-4 border-slate-100 border-t-[#3d6b5a] rounded-full animate-spin" />
              </div>
            ) : paginated.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48">
                <div className="text-4xl mb-3 opacity-50">🖨️</div>
                <p className="font-bold text-[15px] text-[#1A1D1B]">Tidak ada pesanan produksi</p>
                <p className="text-[13px] text-slate-500 mt-1">Coba sesuaikan filter pencarianmu.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100">
                      {['Informasi Klien', 'Detail Pesanan', 'Status', 'Aksi'].map(h => (
                        <th key={h} className="px-6 py-4 text-[10px] uppercase tracking-widest font-bold text-slate-400">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {paginated.map((order) => (
                      <tr key={order.id} className="hover:bg-slate-50/50 transition-colors group">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-slate-100 overflow-hidden shrink-0">
                              <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${order.customer_name}`} alt="av" className="w-full h-full object-cover" />
                            </div>
                            <div>
                              <p className="font-bold text-[#1A1D1B] text-[13px] leading-tight">{order.customer_name}</p>
                              <p className="text-[11px] font-semibold text-slate-400 truncate max-w-[150px]">{formatDate(order.created_at)}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-bold text-[#1A1D1B] text-[13px] max-w-[200px] truncate">
                            {order.items && order.items.length > 0
                              ? order.items.map(it => it.product_name).join(', ')
                              : order.product_name}
                          </p>
                          <p className="text-[11px] font-semibold text-[#3d6b5a] mt-0.5">
                            {order.items && order.items.length > 0
                              ? order.items.reduce((sum, it) => sum + Number(it.quantity || 0), 0)
                              : order.quantity}{' '}
                            {order.product_unit || ''}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-1">
                            <div className="scale-90 origin-left"><StatusBadge status={order.status} /></div>
                            <div className="scale-90 origin-left"><PaymentStatusBadge isPaid={isPaidOff(order.total_price, order.dp_amount)} /></div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <button
                            onClick={() => setSelectedOrder(order)}
                            className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-400 hover:border-[#3d6b5a] hover:text-[#3d6b5a] hover:bg-[#EAF4EF] transition-all"
                          >
                            <ChevronRight size={16} />
                          </button>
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
                  <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400 hover:text-black hover:bg-slate-100 disabled:opacity-30"><ChevronLeft size={14} /></button>
                  <div className="w-8 h-8 rounded-lg bg-[#1A1D1B] text-white text-[12px] font-bold flex items-center justify-center">{page}</div>
                  <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400 hover:text-black hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={14} /></button>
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
            <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="46" stroke="#F0EFEE" strokeWidth="8" fill="none" />
              <circle cx="50" cy="50" r="46" stroke="#3d6b5a" strokeWidth="8" fill="none"
                strokeDasharray={`${progressPercent * 2.89} 289`} strokeLinecap="round"
                className="transition-all duration-1000 ease-out" />
            </svg>
            <div className="absolute inset-0 m-auto w-[68px] h-[68px] rounded-full overflow-hidden bg-emerald-50 p-1 border-[3px] border-white shadow-lg shadow-black/5">
              <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${displayName}`} alt="Avatar" className="w-full h-full object-cover rounded-full bg-slate-100" />
            </div>
            <div className="absolute top-0 right-0 bg-[#3d6b5a] text-white text-[10px] font-bold px-2 py-0.5 rounded-full border-2 border-white shadow-sm z-10">
              {progressPercent}%
            </div>
          </div>

          <h2 className="text-[17px] font-extrabold text-[#1A1D1B] mb-1">
            Halo, {displayName.charAt(0).toUpperCase() + displayName.slice(1)}
          </h2>
          <p className="text-[12px] text-slate-400 font-semibold leading-relaxed max-w-[200px]">
            Selesaikan produksi hari ini dengan tepat waktu!
          </p>

          <div className="w-full mt-6 bg-[#EAF4EF] rounded-2xl p-5 border border-[#3d6b5a]/10 flex items-center justify-between shadow-sm">
            <div className="text-left">
              <p className="text-[10px] font-extrabold text-[#347B5A] uppercase tracking-widest mb-1">Sudah Selesai</p>
              <p className="text-[13px] font-bold text-[#1A1D1B]">{packingOrders.length + readyOrders.length} Order</p>
            </div>
            <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-[#347B5A] shadow-sm">
              <CheckCircle2 size={18} strokeWidth={2.5} />
            </div>
          </div>
        </div>

        {/* Priority Packing List */}
        <div className="bg-white rounded-[2rem] p-7 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-50 relative flex-1 flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <h3 className="font-extrabold text-[#1A1D1B] text-[16px]">Siap Packing</h3>
            <div className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-400">
              <PackageCheck size={14} />
            </div>
          </div>

          <div className="space-y-4 flex-1">
            {priorityOrders.length === 0 ? (
              <div className="flex flex-col flex-1 items-center justify-center text-center py-6 opacity-60">
                <CheckCircle2 size={32} className="text-[#347B5A] mb-3 opacity-50" strokeWidth={1.5} />
                <p className="text-[13px] font-bold text-slate-500">Tidak ada packing tertunda!</p>
              </div>
            ) : priorityOrders.map(o => (
              <div key={o.id} className="flex items-center justify-between group gap-2 py-1">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-slate-100 overflow-hidden relative shrink-0">
                    <img src={`https://api.dicebear.com/7.x/notionists/svg?seed=${o.customer_name}`} alt="Ava" className="w-full h-full object-cover" />
                    <div className="absolute bottom-0 right-0 w-3 h-3 bg-white rounded-full flex items-center justify-center">
                      <div className="w-2 h-2 bg-orange-400 rounded-full" />
                    </div>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <h4 className="font-bold text-[13px] text-[#1A1D1B] truncate max-w-[120px]">{o.customer_name}</h4>
                    <p className="text-[10px] font-bold text-slate-400 truncate tracking-wide">{o.product_name?.substring(0, 18)}</p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedOrder(o)}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-100 text-[#3d6b5a] text-[10px] font-bold tracking-widest uppercase hover:bg-[#EAF4EF] hover:border-[#EAF4EF] transition-all"
                >
                  Cek
                </button>
              </div>
            ))}
          </div>

          {priorityOrders.length > 0 && (
            <button
              onClick={() => navigate('/produksi/proses')}
              className="w-full mt-6 bg-slate-50 hover:bg-slate-100 text-[#3d6b5a] font-bold text-[12px] py-3 rounded-xl transition-colors tracking-wide"
            >
              Lihat Proses Produksi
            </button>
          )}
        </div>

      </div> {/* End KANAN */}

      {/* Detail Modal */}
      <Modal open={!!selectedOrder} onClose={() => setSelectedOrder(null)} title="Detail Pesanan" size="md">
        {selectedOrder && (
          <div className="space-y-4">
            {/* Dual status badges */}
            <div className="flex items-center gap-2 flex-wrap">
              <StatusBadge status={selectedOrder.status} />
              <PaymentStatusBadge isPaid={isPaidOff(selectedOrder.total_price, selectedOrder.dp_amount)} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              {[
                ['Klien', selectedOrder.customer_name],
                ['No. HP', selectedOrder.customer_phone || '-'],
                ['Total', formatRupiah(selectedOrder.total_price)],
                ['DP', formatRupiah(selectedOrder.dp_amount || 0)],
                ['Tanggal', formatDate(selectedOrder.created_at)],
              ].map(([label, val]) => (
                <div key={label} className="bg-slate-50 rounded-xl p-3.5">
                  <p className="text-xs font-bold text-[#646A66] uppercase tracking-wider mb-1">{label}</p>
                  <p className="font-bold text-sm text-[#1A1D1B]">{val}</p>
                </div>
              ))}
            </div>

            {/* Items breakdown */}
            {selectedOrder.items && selectedOrder.items.length > 0 ? (
              <div>
                <p className="text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">Detail Item</p>
                <div className="space-y-2">
                  {selectedOrder.items.map((item, idx) => (
                    <div key={idx} className="bg-slate-50 rounded-xl p-3.5">
                      <div className="flex items-center justify-between mb-1">
                        <p className="font-bold text-sm text-[#1A1D1B]">{item.product_name}</p>
                        <p className="text-xs font-bold text-[#3d6b5a]">{item.quantity} {item.product_unit || 'pcs'}</p>
                      </div>
                      {item.file_name && <p className="text-xs text-slate-400 mb-1">File: {item.file_name}</p>}
                      {(item.panjang || item.lebar || item.width || item.height) && (
                        <p className="text-xs text-slate-500 mb-1">
                         {item.panjang || item.width || '-'} × {item.lebar || item.height || '-'} {item.unit || (item.product_jenis_ukuran === 'Centimeter (cm)' ? 'cm' : 'm')}
                          {(Number(item.panjang || item.width || 0) > 0 && Number(item.lebar || item.height || 0) > 0) && (
                            <span> ({Number((Number(item.panjang || item.width || 0) * Number(item.lebar || item.height || 0)).toFixed(2))} m²)</span>
                          )}
                        </p>
                      )}
                      {item.jasa_pasang_kayu && <p className="text-xs font-semibold text-indigo-600">+ Jasa Pasang Kayu</p>}
                      {item.jasa_lipat_press && <p className="text-xs font-semibold text-rose-600">+ Jasa Lipat/Press</p>}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-slate-50 rounded-xl p-3.5">
                <p className="text-xs font-bold text-[#646A66] uppercase tracking-wider mb-1">Produk</p>
                <p className="font-bold text-sm text-[#1A1D1B]">{selectedOrder.product_name}</p>
                <p className="text-xs text-[#3d6b5a] mt-0.5">{selectedOrder.quantity} {selectedOrder.product_unit}</p>
              </div>
            )}

            {selectedOrder.notes && (
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
                <p className="text-xs font-bold text-amber-700 mb-1 uppercase">Catatan</p>
                <p className="text-sm text-amber-800">{selectedOrder.notes}</p>
              </div>
            )}
            <div className="mt-4 pt-4 border-t border-slate-100 flex gap-3 justify-end">
              <button onClick={() => setSelectedOrder(null)} className="px-5 py-2.5 bg-slate-100 text-[#1A1D1B] font-bold rounded-xl text-sm hover:bg-slate-200 transition-colors">Tutup</button>
              <button onClick={() => { setSelectedOrder(null); navigate('/produksi/proses'); }} className="px-5 py-2.5 bg-[#3d6b5a] text-white font-bold rounded-xl text-sm hover:bg-[#346050] transition-colors">Ke Proses</button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
};
