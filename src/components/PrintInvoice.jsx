import React from 'react';
import { parseNumber, getRemainingBill } from '../utils/number';

const formatRupiah = (val) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);

const COL = { width: '125px', minWidth: '125px', flexShrink: 0, whiteSpace: 'nowrap' };
const SEP = { width: '8px', flexShrink: 0 };

const Row = ({ label, val }) => (
  <div style={{ display: 'flex', lineHeight: '1.3', marginBottom: '2px' }}>
    <span style={COL}>{label}</span>
    <span style={SEP}>:</span>
    <span style={{ flex: 1, wordBreak: 'break-word' }}>{val}</span>
  </div>
);

const PayRow = ({ label, val, bold }) => (
  <div style={{ display: 'flex', fontWeight: bold ? '700' : 'normal', lineHeight: '1.3', marginBottom: '2px' }}>
    <span style={COL}>{label}</span>
    <span style={SEP}>:</span>
    <span style={{ flex: 1, wordBreak: 'break-word' }}>{val}</span>
  </div>
);

export const PrintInvoice = React.forwardRef(({ orderToPrint, displayName }, ref) => {
  if (!orderToPrint) return null;

  const d = orderToPrint.created_at?.toDate
    ? orderToPrint.created_at.toDate()
    : new Date(orderToPrint.created_at);

  const tanggal = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const jam     = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const isDone   = orderToPrint.status === 'done';
  const hasDP    = parseNumber(orderToPrint.dp_amount) > 0;
  const discount = parseNumber(orderToPrint.discount_amount);
  const total    = parseNumber(orderToPrint.total_price);
  const subtotal = total + discount;
  const dp       = parseNumber(orderToPrint.dp_amount);
  const sisa     = getRemainingBill(total, dp);
  const printTotal   = total - Number(orderToPrint.design_price || 0);
  const unitPrice    = Math.round(printTotal / Math.max(1, orderToPrint.quantity || 1));
  const isDesignOnlyOrder = orderToPrint.order_type === 'design_only';

  const getItemLinePrice = (it) => {
    if (it.needs_design && Number(it.design_price || 0) > 0) {
      return Number(it.design_price);
    }
    return Number(it.harga_satuan || it.product_sell_price || 0);
  };

  const isStandaloneServiceItem = (it) =>
    it.item_type === 'design_service' ||
    (it.needs_design && Number(it.design_price || 0) > 0 && Number(it.harga_satuan || 0) === 0) ||
    (isDesignOnlyOrder && (it.product_unit === 'Layanan' || it.product_satuan === 'Layanan'));

  const printableItems = isDesignOnlyOrder
    ? []
    : (orderToPrint.items?.filter(it => !isStandaloneServiceItem(it)) || []);

  const calcItemTotal = (it) => {
    const harga = Number(it.harga_satuan || it.product_sell_price || 0);
    const qty = Number(it.quantity || 0) || 1;
    const p = Number(it.panjang || it.width || 0) || 0;
    const l = Number(it.lebar || it.height || 0) || 0;
    if (p > 0 && l > 0) {
      return (p * l) * harga * qty;
    }
    return harga * qty;
  };

  const calcPerimeter = (it) => {
    const p = Number(it.panjang || it.width || 0) || 0;
    const l = Number(it.lebar || it.height || 0) || 0;
    return p > 0 && l > 0 ? 2 * (p + l) : 0;
  };

  const calcServiceTotal = (it, servicePrice) => {
    const price = Number(servicePrice) || 0;
    if (price <= 0) return 0;
    const qty = Math.max(1, Number(it.quantity || 0) || 1);
    const perimeter = calcPerimeter(it);
    return price * qty * (perimeter > 0 ? perimeter : 1);
  };

  const S = {
    wrap:    { fontSize: '8pt', fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif", fontWeight: 'normal', lineHeight: '1.3', color: 'black', WebkitFontSmoothing: 'none', paddingRight: '2mm' },
    center:  { textAlign: 'center' },
    dash:    { borderBottom: '1px dashed black', margin: '5px 0' },
    section: { marginBottom: '3px' },
    tiny:    { fontSize: '10pt', fontWeight: 'normal' },
  };

  let seqIndex = 0;

  return (
    <div className="screen-hidden-print-only">
      <div className="thermal-receipt" style={S.wrap} ref={ref}>

        {/* HEADER */}
        <div style={{ ...S.center, marginBottom: '6px' }}>
          <div style={{ fontWeight: 'bold', fontSize: '10pt', letterSpacing: '0.5px' }}>TIGA WARNA ADV</div>
          <div style={{ ...S.tiny, lineHeight: '1.2', marginTop: '4px' }}>
            Jl. Sultan Agung No. 52, Cokoleo,<br />Kepanjen, Kab. Malang Jawa Timur
          </div>
        </div>

        <div style={S.dash} />

        {/* METADATA */}
        <div style={{ ...S.section, fontSize: '12pt', marginBottom: '4px' }}>
          <Row label="Tanggal" val={tanggal} />
          <Row label="Jam"     val={jam} />
          <Row label="Customer" val={(orderToPrint.customer_name || '').toUpperCase()} />
          <Row label="Telp"   val={orderToPrint.customer_phone || '-'} />
          <Row label="Invoice" val={(orderToPrint.invoice_number || `INV${orderToPrint.id?.slice(-6) || '-'}`).toString().toUpperCase()} />
          {orderToPrint.deadline && (
            <Row
              label="Deadline"
              val={
                orderToPrint.deadline?.toDate
                  ? orderToPrint.deadline.toDate().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
                  : String(orderToPrint.deadline)
              }
            />
          )}
          {orderToPrint.cs_email && (
            <Row label="CS" val={(orderToPrint.cs_name || orderToPrint.cs_email.split('@')[0]).toUpperCase()} />
          )}
          <Row label="Kasir"  val={(displayName || 'Kasir/CS').toUpperCase()} />
        </div>

        <div style={S.dash} />

        {/* ITEMS */}
        <div style={S.section}>
          {orderToPrint.items && orderToPrint.items.length > 0 ? (
            orderToPrint.items.map((it, idx) => {
              seqIndex++;
              const isService = isStandaloneServiceItem(it);
              const linePrice = isService ? getItemLinePrice(it) : Number(it.harga_satuan || it.product_sell_price || 0);
              const qty = Number(it.quantity) || 1;
              const p = Number(it.panjang || it.width || 0) || 0;
              const l = Number(it.lebar || it.height || 0) || 0;
              const hasDim = p > 0 && l > 0;
              const dimUnit = it.unit || (it.product_jenis_ukuran === 'Centimeter (cm)' ? 'cm' : 'm');
              const luas = hasDim ? p * l : 0;
              const luasText = hasDim ? Number(luas.toFixed(2)).toString() : '';
              const unitLabel = it.product_unit || it.product_satuan || '';
              const lineTotal = isService ? (linePrice * qty) : calcItemTotal(it);
              const itemLabel = it.file_name && it.file_name !== '-' ? `${it.file_name} | ${it.product_name}` : it.product_name;

              return (
                <div key={idx} style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. {itemLabel}
                  </div>
                  {hasDim && (
                    <div style={{ paddingLeft: '16px' }}>
                      {p} x {l} {dimUnit} ({luasText} m2)
                    </div>
                  )}
                  {it.notes && it.notes.trim() && (
                    <div style={{ paddingLeft: '16px' }}>
                      Ket: {it.notes}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(linePrice)} x{qty}</span>
                    <span>{formatRupiah(lineTotal)}</span>
                  </div>
                </div>
              );
            })
          ) : (
            (() => {
              seqIndex++;
              const p = Number(orderToPrint.panjang || orderToPrint.width || 0) || 0;
              const l = Number(orderToPrint.lebar || orderToPrint.height || 0) || 0;
              const hasDim = p > 0 && l > 0;
              const dimUnit = orderToPrint.unit || (orderToPrint.product_jenis_ukuran === 'Centimeter (cm)' ? 'cm' : 'm');
              const luas = hasDim ? p * l : 0;
              const luasText = hasDim ? Number(luas.toFixed(2)).toString() : '';
              const itemLabel = orderToPrint.file_name && orderToPrint.file_name !== '-' ? `${orderToPrint.file_name} | ${orderToPrint.product_name}` : orderToPrint.product_name;
              const qty = Number(orderToPrint.quantity) || 1;

              return (
                <div style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. {itemLabel}
                  </div>
                  {hasDim && (
                    <div style={{ paddingLeft: '16px' }}>
                     {p} x {l} {dimUnit} ({luasText} m2)
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(unitPrice)} x{qty}</span>
                    <span>{formatRupiah(printTotal)}</span>
                  </div>
                </div>
              );
            })()
          )}

          {/* Jasa Desain (Aggregated) — hanya untuk desainer add-on pada item produk */}
          {(() => {
            const designItems = orderToPrint.items?.filter(it => it.needs_design && Number(it.design_price) > 0 && !isStandaloneServiceItem(it)) || [];
            const legacyDesign = (!orderToPrint.items || orderToPrint.items.length === 0) && orderToPrint.needs_design ? Number(orderToPrint.design_price) : 0;
            const totalDesign = designItems.length > 0 
                ? designItems.reduce((s, it) => s + Number(it.design_price), 0)
                : legacyDesign;
            
            const qty = designItems.length > 0 ? designItems.length : (legacyDesign > 0 ? 1 : 0);

            if (totalDesign > 0) {
              seqIndex++;
              const unitPriceDesign = Math.round(totalDesign / qty);
              const designFileName = designItems[0]?.file_name || orderToPrint.file_name;
              const designLabel = designFileName && designFileName !== '-'
                ? `${designFileName} | Jasa Desain`
                : 'Jasa Desain';
              return (
                <div style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. {designLabel}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(unitPriceDesign)} x{qty}</span>
                    <span>{formatRupiah(totalDesign)}</span>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* Multi-item ongkos_potong */}
          {!isDesignOnlyOrder && (() => {
            const cuttingItems = orderToPrint.items?.filter(it => Number(it.ongkos_potong) > 0) || [];
            const totalCutting = cuttingItems.reduce((s, it) => s + Number(it.ongkos_potong), 0);
            if (totalCutting > 0) {
              seqIndex++;
              const qty = cuttingItems.length;
              const unitPriceCutting = Math.round(totalCutting / qty);
              return (
                <div style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. Jasa Cutting
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(unitPriceCutting)} x{qty}</span>
                    <span>{formatRupiah(totalCutting)}</span>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* Jasa Pasang Kayu (Aggregated) */}
          {!isDesignOnlyOrder && (() => {
            const pasangKayuItems = orderToPrint.items?.filter(it => it.jasa_pasang_kayu && Number(it.harga_pasang_kayu) > 0) || [];
            const totalPasangKayu = pasangKayuItems.reduce((s, it) => s + calcServiceTotal(it, it.harga_pasang_kayu), 0);
            if (totalPasangKayu > 0) {
              seqIndex++;
              const qty = pasangKayuItems.length;
              const unitPricePasangKayu = Math.round(totalPasangKayu / qty);
              return (
                <div style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. Jasa Pasang Kayu
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(unitPricePasangKayu)} x{qty}</span>
                    <span>{formatRupiah(totalPasangKayu)}</span>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* Jasa Lipat Press (Aggregated) */}
          {!isDesignOnlyOrder && (() => {
            const lipatPressItems = orderToPrint.items?.filter(it => it.jasa_lipat_press && Number(it.harga_lipat_press) > 0) || [];
            const totalLipatPress = lipatPressItems.reduce((s, it) => s + calcServiceTotal(it, it.harga_lipat_press), 0);
            if (totalLipatPress > 0) {
              seqIndex++;
              const qty = lipatPressItems.length;
              const unitPriceLipatPress = Math.round(totalLipatPress / qty);
              return (
                <div style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. JASA LIPAT PRESS
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(unitPriceLipatPress)} x{qty}</span>
                    <span>{formatRupiah(totalLipatPress)}</span>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* Legacy order-level ongkos_potong fallback */}
          {(() => {
            const hasNoItems = !orderToPrint.items || orderToPrint.items.length === 0;
            const cuttingPrice = Number(orderToPrint.ongkos_potong || 0);
            if (hasNoItems && cuttingPrice > 0) {
              seqIndex++;
              return (
                <div style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. Jasa Cutting
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(cuttingPrice)} x1</span>
                    <span>{formatRupiah(cuttingPrice)}</span>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* Legacy order-level jasa_pasang_kayu fallback */}
          {(() => {
            const hasNoItems = !orderToPrint.items || orderToPrint.items.length === 0;
            const price = Number(orderToPrint.harga_pasang_kayu || 0);
            if (hasNoItems && orderToPrint.jasa_pasang_kayu && price > 0) {
              seqIndex++;
              const totalService = calcServiceTotal(orderToPrint, orderToPrint.harga_pasang_kayu);
              return (
                <div style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. Jasa Pasang Kayu
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(totalService)} x1</span>
                    <span>{formatRupiah(totalService)}</span>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* Legacy order-level jasa_lipat_press fallback */}
          {(() => {
            const hasNoItems = !orderToPrint.items || orderToPrint.items.length === 0;
            const price = Number(orderToPrint.harga_lipat_press || 0);
            if (hasNoItems && orderToPrint.jasa_lipat_press && price > 0) {
              seqIndex++;
              const totalService = calcServiceTotal(orderToPrint, orderToPrint.harga_lipat_press);
              return (
                <div style={{ marginBottom: '6px' }}>
                  <div style={{ fontWeight: 'normal' }}>
                    {seqIndex}. JASA LIPAT PRESS
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: '16px', marginTop: '2px' }}>
                    <span>{formatRupiah(totalService)} x1</span>
                    <span>{formatRupiah(totalService)}</span>
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* Catatan Pesanan */}
          {/* {orderToPrint.notes && orderToPrint.notes.trim() && (
            <div style={{ margin: '6px 0 2px 0', border: '1px dashed black', padding: '4px 6px', fontSize: '8.5pt' }}>
              <span style={{ fontWeight: 'bold' }}>Catatan: </span>
              <span style={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>{orderToPrint.notes}</span>
            </div>
          )} */}
        </div>

        <div style={S.dash} />

        {/* PAYMENT */}
        <div style={{ ...S.section, fontSize: '12pt' }}>
          <PayRow label="Subtotal" val={formatRupiah(discount > 0 ? subtotal : total)} />
          {discount > 0 && (
            <PayRow
              label={orderToPrint.discount_type === 'percent' ? `Diskon (${orderToPrint.discount_value}%)` : 'Diskon'}
              val={`-${formatRupiah(discount)}`}
            />
          )}
          <PayRow label="Total"    val={formatRupiah(total)} bold />

          {isDone || sisa <= 0 ? (
            (hasDP && sisa > 0) ? (
              <>
                <PayRow label="DP"              val={formatRupiah(dp)} />
                <PayRow label="Pelunasan"       val={formatRupiah(sisa)} />
                <PayRow label="Terima"          val={formatRupiah(orderToPrint.final_amount_received || 0)} />
                <PayRow label="Kembali"         val={formatRupiah(Math.max(0, orderToPrint.final_change_amount || 0))} />
                <PayRow label="Tipe Bayar"      val={(orderToPrint.final_payment_type || 'TRF').toUpperCase()} />
              </>
            ) : (hasDP && sisa <= 0) ? (
              <>
                <PayRow label="Bayar Lunas"     val={formatRupiah(dp)} />
                <PayRow label="Terima"          val={formatRupiah(orderToPrint.dp_amount_received || orderToPrint.final_amount_received || 0)} />
                <PayRow label="Kembali"         val={formatRupiah(Math.max(0, orderToPrint.dp_change_amount || orderToPrint.final_change_amount || 0))} />
                <PayRow label="Tipe Bayar"      val={(orderToPrint.dp_payment_type || orderToPrint.final_payment_type || 'TRF').toUpperCase()} />
                <PayRow label="Status"          val="LUNAS" bold />
              </>
            ) : (
              <>
                <PayRow label="Terima"     val={formatRupiah(orderToPrint.final_amount_received || 0)} />
                <PayRow label="Kembali"    val={formatRupiah(Math.max(0, orderToPrint.final_change_amount || 0))} />
                <PayRow label="Tipe Bayar" val={(orderToPrint.final_payment_type || 'TRF').toUpperCase()} />
                <PayRow label="Status"     val="LUNAS" bold />
              </>
            )
          ) : (
            <>
              <PayRow label="DP"          val={formatRupiah(dp)} />
              <PayRow label="Terima"      val={formatRupiah(orderToPrint.dp_amount_received || 0)} />
              <PayRow label="Kembali"     val={formatRupiah(Math.max(0, orderToPrint.dp_change_amount || 0))} />
              <PayRow label="Sisa Tagihan" val={formatRupiah(sisa)} />
              <PayRow label="Tipe Bayar"  val={(orderToPrint.dp_payment_type || '-').toUpperCase()} />
              <PayRow label="Status"      val="BELUM LUNAS" bold />
            </>
          )}
        </div>

        <div style={S.dash} />

        {/* FOOTER */}
        <div style={{ ...S.center, ...S.tiny, marginTop: '8px' }}>
          <div>Telp/wa : </div>
          <div>082132418501/085385298224</div>
          <div style={{ margin: '8px 0' }}>- TERIMA KASIH -</div>
        </div>

        {/* STRUK UANG MUKA warning */}
        {(!isDone && sisa > 0) && (
          <div style={{
            padding: '3px 0',
            margin: '4px 0',
            textAlign: 'center',
          }}>
            <div style={{ fontWeight: 'bold', fontSize: '9pt' }}>⚠ STRUK UANG MUKA</div>
            <div style={{ ...S.tiny }}>
              Belum lunas. Sisa: {formatRupiah(sisa)}
            </div>
          </div>
        )}

        {/* DISCLAIMER */}
        <div style={{ ...S.center, ...S.tiny, lineHeight: '1.20', marginTop: '3px' }}>
          periksa kembali pesanan anda. kesalahan pemesanan
          karena kelalaian customer tidak dapat dikembalikan.
          invoice hilang dikenakan biaya cetak ulang struk
          Rp. 2.000 saat pengambilan.
        </div>

      </div>
    </div>
  );
});

PrintInvoice.displayName = 'PrintInvoice';
