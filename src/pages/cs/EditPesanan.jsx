import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useOrderActions } from '../../hooks/useOrders';
import { collection, query, onSnapshot, doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase/firebaseConfig';
import { ChevronLeft, Save, Hammer, Layers, Ruler } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

const EMPTY_ORDER = {
  order_type: 'product',
  customer_name: '',
  customer_phone: '',
  kategori_produk: '',
  product_name: '',
  product_jenis_ukuran: '',
  product_satuan: '',
  file_name: '',
  harga_satuan: '',
  quantity: '',
  panjang: '',
  lebar: '',
  ongkos_potong: '',
  needs_design: false,
  designer_email: '',
  design_price: '',
  total_price: '',
  dp_amount: '',
  notes: '',
  items: [],
  services: [],
  service_type: 'Jasa Desain',
  custom_service_type: '',
  discount_type: 'nominal',
  discount_value: '',
};

const EMPTY_ITEM = {
  kategori_produk: '',
  product_name: '',
  product_jenis_ukuran: '',
  product_satuan: '',
  harga_satuan: '',
  quantity: 1,
  panjang: '',
  lebar: '',
  ongkos_potong: 0,
  product_cost_per_unit: 0,
  file_name: '',
  needs_design: false,
  designer_email: '',
  design_price: '',
  jasa_pasang_kayu: false,
  harga_pasang_kayu: '',
  jasa_lipat_press: false,
  harga_lipat_press: '',
};

const EMPTY_SERVICE = {
  item_type: 'service',
  service_type: 'Jasa Desain',
  custom_service_type: '',
  product_name: '',
  designer_email: '',
  harga_jasa: 0,
  file_name: '',
};

const DESIGN_ONLY_CATEGORY = 'Jasa Desain';
const DESIGN_ONLY_PRODUCT = 'Jasa Desain';

export const EditPesanan = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { editOrder, isUpdating } = useOrderActions();
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY_ORDER);
  const [currentItem, setCurrentItem] = useState(EMPTY_ITEM);
  const [editingIndex, setEditingIndex] = useState(null);
  const [currentService, setCurrentService] = useState(EMPTY_SERVICE);
  const [serviceEditingIndex, setServiceEditingIndex] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [designers, setDesigners] = useState([]);
  const [loadingCats, setLoadingCats] = useState(true);
  const [loadingOrder, setLoadingOrder] = useState(true);
  const [addMsg, setAddMsg] = useState('');

  const isDesignServiceItem = (item) => {
    const name = (item?.product_name || '').trim().toLowerCase();
    return item?.item_type === 'design_service' || (name === 'jasa desain' && item?.needs_design);
  };

  useEffect(() => {
    const fetchOrder = async () => {
      try {
        const orderSnap = await getDoc(doc(db, 'orders', id));
        if (orderSnap.exists()) {
          const data = orderSnap.data();
          
          let fetchedItems = data.items || [];
          if (fetchedItems.length === 0 && data.product_name) {
            fetchedItems = [{
              product_name: data.product_name,
              product_satuan: data.product_unit || 'Pcs',
              product_jenis_ukuran: data.product_jenis_ukuran || '',
              harga_satuan: data.product_sell_price || data.harga_satuan || 0,
              quantity: data.quantity || 0,
              panjang: data.panjang || '',
              lebar: data.lebar || '',
              ongkos_potong: data.ongkos_potong || 0,
              product_cost_per_unit: data.product_cost_per_unit || 0,
              product_id: data.product_id || null,
              file_name: data.file_name || '',
              needs_design: data.needs_design || false,
              designer_email: data.designer_email || '',
              design_price: data.design_price || '',
              jasa_pasang_kayu: data.jasa_pasang_kayu || false,
              harga_pasang_kayu: data.harga_pasang_kayu || '',
              jasa_lipat_press: data.jasa_lipat_press || false,
              harga_lipat_press: data.harga_lipat_press || '',
            }];
          } else if (fetchedItems.length > 0) {
            // ensure older items have these fields
            fetchedItems = fetchedItems.map(it => ({
              ...it,
              product_unit: it.product_unit || it.product_satuan || 'Pcs',
              file_name: it.file_name || '',
              needs_design: it.needs_design || false,
              designer_email: it.designer_email || '',
              design_price: it.design_price || '',
              jasa_pasang_kayu: it.jasa_pasang_kayu || false,
              harga_pasang_kayu: it.harga_pasang_kayu || '',
              jasa_lipat_press: it.jasa_lipat_press || false,
              harga_lipat_press: it.harga_lipat_press || '',
            }));
          }

          const inferredDesignOnly =
            data.order_type === 'design_only' ||
            (fetchedItems.length > 0 && fetchedItems.every(it => it.item_type === 'design_service' || it.item_type === 'service'));

          let serviceType = 'Jasa Desain';
          let customServiceType = '';
          let designPrice = data.design_price || '';
          let fetchedServices = [];
          
          if (inferredDesignOnly && fetchedItems.length > 0) {
            const firstItem = fetchedItems[0];
            if (isDesignServiceItem(firstItem)) {
              serviceType = 'Jasa Desain';
              designPrice = data.design_price || firstItem.design_price || '';
            } else if (['Jasa Lipat Press', 'Jasa Pasang Kayu', 'Jasa Cutting'].includes(firstItem.product_name)) {
              serviceType = firstItem.product_name;
              designPrice = firstItem.harga_satuan || '';
            } else {
              serviceType = 'Lainnya';
              customServiceType = firstItem.product_name || '';
              designPrice = firstItem.harga_satuan || '';
            }

            // Convert items array back to services array format for design_only orders
            fetchedServices = fetchedItems.map(item => {
              const isDesign = item.kategori_produk === 'Jasa Desain' || isDesignServiceItem(item) || item.needs_design;
              const knownService = ['Jasa Lipat Press', 'Jasa Pasang Kayu', 'Jasa Cutting'].includes(item.product_name);
              return {
                item_type: isDesign ? 'design_service' : (item.item_type || 'service'),
                service_type: isDesign ? 'Jasa Desain' : (knownService ? item.product_name : 'Lainnya'),
                custom_service_type: !isDesign && !knownService ? (item.product_name || '') : '',
                product_name: item.product_name || '',
                designer_email: item.designer_email || '',
                harga_jasa: isDesign ? (item.design_price || item.harga_jasa || 0) : (item.harga_satuan || item.harga_jasa || 0),
                file_name: item.file_name || '',
              };
            });
          }

          setForm({
            ...EMPTY_ORDER,
            ...data,
            order_type: inferredDesignOnly ? 'design_only' : (data.order_type || 'product'),
            kategori_produk: inferredDesignOnly ? DESIGN_ONLY_CATEGORY : (data.kategori_produk || ''),
            items: fetchedItems,
            quantity: data.quantity || '',
            panjang: data.panjang || '',
            lebar: data.lebar || '',
            ongkos_potong: data.ongkos_potong || '',
            design_price: designPrice,
            designer_email: data.designer_email || fetchedItems.find(it => isDesignServiceItem(it))?.designer_email || '',
            file_name: data.file_name || fetchedItems.find(it => isDesignServiceItem(it))?.file_name || '',
            dp_amount: data.dp_amount || '',
            harga_satuan: data.product_sell_price || data.harga_satuan || '',
            service_type: serviceType,
            custom_service_type: customServiceType,
            services: fetchedServices,
            discount_type: data.discount_type || 'nominal',
            discount_value: data.discount_value !== undefined ? data.discount_value : '',
          });
        } else {
          setAddMsg('Pesanan tidak ditemukan');
        }
      } catch (err) {
        console.error(err);
        setAddMsg('Gagal memuat pesanan');
      } finally {
        setLoadingOrder(false);
      }
    };
    if (id) fetchOrder();
  }, [id]);

  const isDesignOnly = form.order_type === 'design_only';

  const handleOrderTypeChange = (val) => {
    if (val === form.order_type) return;

    setForm(f => {
      const existingDesignItem = (f.items || []).find(it => isDesignServiceItem(it) || (it.needs_design && it.designer_email));
      if (val === 'design_only') {
        return {
          ...f,
          order_type: 'design_only',
          file_name: f.file_name || existingDesignItem?.file_name || '',
          designer_email: f.designer_email || existingDesignItem?.designer_email || '',
          design_price: f.design_price || existingDesignItem?.design_price || '',
        };
      }
      return { ...f, order_type: 'product' };
    });
    setAddMsg('');
  };

  useEffect(() => {
    const qCat = query(collection(db, 'kategori_produksi'));
    const unsubCat = onSnapshot(qCat, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      data.sort((a, b) => (a.is_default ? -1 : 1) - (b.is_default ? -1 : 1) || a.nama.localeCompare(b.nama));
      setCategories(data);
      setLoadingCats(false);
    });

    const qProd = query(collection(db, 'produk'));
    const unsubProd = onSnapshot(qProd, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => !p.deleted);
      setProducts(data);
    });

    const qDes = query(collection(db, 'users'));
    const unsubDes = onSnapshot(qDes, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(u => u.role === 'desainer' && u.status !== 'inactive');
      setDesigners(data);
    });

    return () => {
      unsubCat();
      unsubProd();
      unsubDes();
    };
  }, []);

  const handleCategoryChange = (val) => {
    setForm(f => ({
      ...f,
      kategori_produk: val,
      product_name: '',
      harga_satuan: '',
      total_price: (f.needs_design ? (Number(f.design_price) || 0) : 0) || ''
    }));
  };

  /**
   * Formula baru:
   *   - Jika ada dimensi (panjang & lebar): luas × hargaDasar × qty
   *   - Jika tidak ada dimensi: hargaDasar × qty
   *   + ongkos_potong (opsional, hanya satuan Lembar)
   *   + design_price (jika butuh desain)
   */
  const getItemPerimeter = (item) => {
    const p = Number(item.panjang) || 0;
    const l = Number(item.lebar) || 0;
    return p > 0 && l > 0 ? 2 * (p + l) : 0;
  };

  const calculateServiceTotal = (item, servicePrice) => {
    const price = Number(servicePrice) || 0;
    if (price <= 0) return 0;
    const qtyNum = Math.max(1, Number(item.quantity) || 1);
    const perimeter = getItemPerimeter(item);
    return price * qtyNum * (perimeter > 0 ? perimeter : 1);
  };

  const calculateItemTotal = (item) => {
    if (isDesignServiceItem(item)) return 0;

    const hargaDasarNum = Number(item.harga_satuan) || 0;
    const qtyNum = Number(item.quantity) || 0;
    const p = Number(item.panjang) || 0;
    const l = Number(item.lebar) || 0;

    let baseCost = 0;
    if (p > 0 && l > 0) {
      const luas = p * l;
      baseCost = luas * hargaDasarNum * qtyNum;
    } else {
      baseCost = hargaDasarNum * qtyNum;
    }

    return baseCost;
  };

  const calculateDisplayItemTotal = (item) => {
    if (isDesignServiceItem(item)) {
      return Number(item.design_price) || 0;
    }
    return calculateItemTotal(item);
  };

  const calculateOrderTotal = (items, services = []) => {
    const itemsTotal = (items || []).reduce((s, it) => {
      const itemBase = calculateItemTotal(it);
      const ongkos = Number(it.ongkos_potong) || 0;
      const design = it.needs_design ? (Number(it.design_price) || 0) : 0;
      const pasangKayu = it.jasa_pasang_kayu ? calculateServiceTotal(it, it.harga_pasang_kayu) : 0;
      const lipatPress = it.jasa_lipat_press ? calculateServiceTotal(it, it.harga_lipat_press) : 0;
      return s + itemBase + ongkos + design + pasangKayu + lipatPress;
    }, 0);

    const servicesTotal = (services || []).reduce((s, svc) => {
      return s + (Number(svc.harga_jasa) || 0);
    }, 0);

    return itemsTotal + servicesTotal;
  };

  const handleProductChange = (val) => {
    const selectedProd = products.find(p => p.nama === val && p.kategori === form.kategori_produk);
    const harga = selectedProd ? selectedProd.harga_jual : '';
    const modal = selectedProd ? selectedProd.harga_asli : '';
    const jenis = selectedProd ? selectedProd.jenis_ukuran : '';
    const satuan = selectedProd ? selectedProd.satuan : '';
    setCurrentItem(it => ({
      ...it,
      product_name: val,
      harga_satuan: harga,
      product_cost_per_unit: modal,
      product_jenis_ukuran: jenis,
      product_satuan: satuan,
      panjang: '',
      lebar: '',
      ongkos_potong: 0,
      product_id: selectedProd?.id || null,
    }));
  };

  const availableProducts = products.filter(p => p.kategori === form.kategori_produk);

  const needsDimensions = ['Meter (m)', 'Centimeter (cm)', 'Custom'].includes(currentItem.product_jenis_ukuran);
  const dimUnit = currentItem.product_jenis_ukuran === 'Centimeter (cm)' ? 'cm' : 'm';
  const isLembar = currentItem.product_satuan === 'Lembar';
  const isMeter = currentItem.product_jenis_ukuran === 'Meter (m)';

  // Derived values for display (use currentItem for preview)
  const p = Number(currentItem.panjang || form.panjang) || 0;
  const l = Number(currentItem.lebar || form.lebar) || 0;
  const luas = p > 0 && l > 0 ? p * l : 0;
  const keliling = p > 0 && l > 0 ? 2 * (p + l) : 0;

  const handleFieldChange = (field, value) => {
    const itemFields = ['product_name','harga_satuan','quantity','panjang','lebar','ongkos_potong','product_jenis_ukuran','product_satuan','product_cost_per_unit','file_name','needs_design','designer_email','design_price','jasa_pasang_kayu','harga_pasang_kayu','jasa_lipat_press','harga_lipat_press'];
    if (itemFields.includes(field)) {
      setCurrentItem(it => {
        const updated = { ...it, [field]: value };
        if (field === 'needs_design' && !value) {
          updated.designer_email = '';
          updated.design_price = '';
        }
        return updated;
      });
    } else {
      setForm(f => ({ ...f, [field]: value }));
    }
  };

  const addCurrentItem = () => {
    if (!currentItem.product_name || !currentItem.quantity) return;
    setForm(f => {
      let newItems = [...(f.items || [])];
      if (editingIndex !== null) {
        newItems[editingIndex] = { ...currentItem };
      } else {
        newItems.push({ ...currentItem });
      }
      return { ...f, items: newItems, total_price: calculateOrderTotal(newItems, f.services) };
    });
    setCurrentItem({ ...EMPTY_ITEM, kategori_produk: form.kategori_produk });
    setEditingIndex(null);
  };

  const removeItem = (index) => {
    setForm(f => {
      const newItems = [...(f.items || [])];
      newItems.splice(index, 1);
      return { ...f, items: newItems, total_price: calculateOrderTotal(newItems, f.services) };
    });
    if (editingIndex === index) {
      setEditingIndex(null);
      setCurrentItem(it => ({ ...it, product_name: '', quantity: 1, file_name: '', needs_design: false }));
    }
  };

  const addCurrentService = () => {
    if (currentService.service_type === 'Lainnya' && !currentService.custom_service_type) return;
    if (!currentService.harga_jasa) return;
    if (currentService.service_type === 'Jasa Desain' && !currentService.designer_email) return;

    const serviceName = currentService.service_type === 'Lainnya' 
      ? currentService.custom_service_type 
      : currentService.service_type;

    setForm(f => {
      let newServices = [...(f.services || [])];
      const serviceData = {
        ...currentService,
        product_name: serviceName,
      };
      
      if (serviceEditingIndex !== null) {
        newServices[serviceEditingIndex] = serviceData;
      } else {
        newServices.push(serviceData);
      }
      return { ...f, services: newServices, total_price: calculateOrderTotal(f.items, newServices) };
    });
    
    setCurrentService(EMPTY_SERVICE);
    setServiceEditingIndex(null);
  };

  const removeService = (index) => {
    setForm(f => {
      const newServices = [...(f.services || [])];
      newServices.splice(index, 1);
      return { ...f, services: newServices, total_price: calculateOrderTotal(f.items, newServices) };
    });
    if (serviceEditingIndex === index) {
      setServiceEditingIndex(null);
      setCurrentService(EMPTY_SERVICE);
    }
  };

  const editService = (index) => {
    const serviceToEdit = form.services[index];
    setCurrentService({ ...serviceToEdit });
    setServiceEditingIndex(index);
  };

  const editItem = (index) => {
    const itemToEdit = form.items[index];
    setCurrentItem({
      ...itemToEdit,
      product_jenis_ukuran: itemToEdit.product_jenis_ukuran || '',
      product_satuan: itemToEdit.product_satuan || '',
      product_cost_per_unit: itemToEdit.product_cost_per_unit || 0,
      ongkos_potong: itemToEdit.ongkos_potong || 0,
      file_name: itemToEdit.file_name || '',
      needs_design: itemToEdit.needs_design || false,
      designer_email: itemToEdit.designer_email || '',
      design_price: itemToEdit.design_price || '',
      jasa_pasang_kayu: itemToEdit.jasa_pasang_kayu || false,
      harga_pasang_kayu: itemToEdit.harga_pasang_kayu || '',
      jasa_lipat_press: itemToEdit.jasa_lipat_press || false,
      harga_lipat_press: itemToEdit.harga_lipat_press || '',
    });
    // Juga update kategori berdasarkan produk ini
    const prodRef = products.find(p => p.nama === itemToEdit.product_name);
    if (prodRef) {
      setForm(f => ({ ...f, kategori_produk: prodRef.kategori }));
    }
    setEditingIndex(index);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isDesignOnly) {
      let finalServices = [...(form.services || [])];
      if (serviceEditingIndex !== null) {
        const serviceName = currentService.service_type === 'Lainnya'
          ? currentService.custom_service_type
          : currentService.service_type;
        finalServices[serviceEditingIndex] = { ...currentService, product_name: serviceName };
      } else if (
        currentService.harga_jasa &&
        (currentService.service_type !== 'Jasa Desain' || currentService.designer_email) &&
        (currentService.service_type !== 'Lainnya' || currentService.custom_service_type)
      ) {
        const serviceName = currentService.service_type === 'Lainnya'
          ? currentService.custom_service_type
          : currentService.service_type;
        finalServices.push({ ...currentService, product_name: serviceName });
      }

      if (!form.customer_name || finalServices.length === 0) {
        setAddMsg('Pastikan nama klien dan jasa sudah terisi');
        return;
      }

      // Convert services to items format
      const items = finalServices.map((svc) => ({
        item_type: svc.service_type === 'Jasa Desain' ? 'design_service' : (svc.item_type || 'service'),
        kategori_produk: svc.service_type === 'Jasa Desain' ? 'Jasa Desain' : 'Jasa Lainnya',
        product_name: svc.product_name,
        product_satuan: 'Layanan',
        product_unit: 'Layanan',
        harga_satuan: svc.service_type === 'Jasa Desain' ? 0 : Number(svc.harga_jasa) || 0,
        product_cost_per_unit: 0,
        quantity: 1,
        panjang: null,
        lebar: null,
        keliling: 0,
        ongkos_potong: 0,
        file_name: svc.file_name || '-',
        needs_design: svc.service_type === 'Jasa Desain',
        designer_email: svc.designer_email || '',
        design_price: svc.service_type === 'Jasa Desain' ? Number(svc.harga_jasa) || 0 : 0,
        jasa_pasang_kayu: false,
        harga_pasang_kayu: 0,
        jasa_lipat_press: false,
        harga_lipat_press: 0,
      }));

      const subtotal = calculateOrderTotal(items, []);
      const discountVal = Number(form.discount_value) || 0;
      const discountAmount = form.discount_type === 'percent' ? Math.round(subtotal * (discountVal / 100)) : discountVal;
      const finalDiscountAmount = Math.min(discountAmount, subtotal);
      const totalPrice = subtotal - finalDiscountAmount;
      const isAnyDesign = items.some(it => it.needs_design);
      const sumDesignPrice = items.reduce((s, it) => s + (it.needs_design ? Number(it.design_price || 0) : 0), 0);
      const fallbackDesigner = items.find(it => it.needs_design && it.designer_email)?.designer_email || null;

      try {
        await editOrder(id, {
          customer_name: form.customer_name,
          customer_phone: form.customer_phone,
          order_type: 'design_only',
          kategori_produk: 'Jasa Desain',
          product_name: items[0]?.product_name || 'Layanan',
          product_id: null,
          product_unit: 'Layanan',
          file_name: items[0]?.file_name || '-',
          items,
          quantity: items.length,
          needs_design: isAnyDesign,
          designer_email: isAnyDesign ? fallbackDesigner : null,
          design_price: isAnyDesign ? sumDesignPrice : 0,
          discount_type: form.discount_type || 'nominal',
          discount_value: Number(form.discount_value) || 0,
          discount_amount: finalDiscountAmount,
          total_price: totalPrice,
          profit: totalPrice,
          dp_amount: form.dp_amount ? Number(form.dp_amount) : null,
          status: form.status === 'pending' || form.status === 'awaiting_dp'
                  ? ((Number(form.dp_amount) || 0) > 0 ? 'awaiting_dp' : 'pending')
                  : form.status,
          notes: form.notes,
          cs_email: user?.email || 'Unknown',
        });
        setAddMsg('✓ Pesanan berhasil diperbarui!');
        setTimeout(() => {
          navigate('/cs/dashboard');
        }, 1500);
      } catch (err) {
        setAddMsg('Error: ' + err.message);
      }
    } else {
      // For product orders, use existing logic
      let finalItems = [...(form.items || [])];
      if (editingIndex !== null) {
        finalItems[editingIndex] = { ...currentItem };
      } else if (currentItem.product_name) {
        finalItems.push({ ...currentItem });
      }

      if (!form.customer_name || finalItems.length === 0 || !form.kategori_produk) {
        setAddMsg('Pastikan barang pesanan sudah terisi');
        return;
      }

      try {
        const items = (finalItems && finalItems.length > 0) ? finalItems.map(it => {
          const pVal = it.panjang ? Number(it.panjang) : null;
          const lVal = it.lebar ? Number(it.lebar) : null;
          const kelilingVal = (pVal && lVal) ? 2 * (pVal + lVal) : 0;
          return {
            ...it,
            harga_satuan: Number(it.harga_satuan) || 0,
            quantity: Number(it.quantity) || 0,
            panjang: pVal,
            lebar: lVal,
            keliling: kelilingVal,
            ongkos_potong: Number(it.ongkos_potong) || 0,
            product_unit: it.product_unit || it.product_satuan || 'Pcs',
            design_price: it.needs_design ? Number(it.design_price || 0) : 0,
            jasa_pasang_kayu: it.jasa_pasang_kayu || false,
            harga_pasang_kayu: it.jasa_pasang_kayu ? (Number(it.harga_pasang_kayu) || 0) : 0,
            jasa_lipat_press: it.jasa_lipat_press || false,
            harga_lipat_press: it.jasa_lipat_press ? (Number(it.harga_lipat_press) || 0) : 0,
          };
        }) : [{
          product_name: form.product_name,
          harga_satuan: Number(form.harga_satuan) || 0,
          quantity: Number(form.quantity) || 0,
          panjang: form.panjang ? Number(form.panjang) : null,
          lebar: form.lebar ? Number(form.lebar) : null,
          ongkos_potong: Number(form.ongkos_potong) || 0,
          product_cost_per_unit: Number(form.product_cost_per_unit) || 0,
          product_id: form.product_id || null,
          product_satuan: form.product_satuan || null,
          product_unit: form.product_satuan || 'Pcs',
          file_name: form.file_name || '',
          needs_design: form.needs_design || false,
          designer_email: form.designer_email || '',
          design_price: form.needs_design ? Number(form.design_price || 0) : 0,
        }];

        const subtotal = calculateOrderTotal(items, []);
        const discountVal = Number(form.discount_value) || 0;
        const discountAmount = form.discount_type === 'percent' ? Math.round(subtotal * (discountVal / 100)) : discountVal;
        const finalDiscountAmount = Math.min(discountAmount, subtotal);
        const totalPrice = subtotal - finalDiscountAmount;

        let totalCost = 0;
        items.forEach(it => {
          const costPerUnit = Number(it.product_cost_per_unit || 0);
          const pVal = Number(it.panjang) || 0;
          const lVal = Number(it.lebar) || 0;
          const qty = Number(it.quantity) || 0;
          if (pVal > 0 && lVal > 0) {
            totalCost += (pVal * lVal) * costPerUnit * qty;
          } else {
            totalCost += costPerUnit * qty;
          }
        });
        const profit = totalPrice - totalCost;

        const isAnyDesign = items.some(it => it.needs_design);
        const sumDesignPrice = items.reduce((s, it) => s + (it.needs_design ? Number(it.design_price || 0) : 0), 0);
        const fallbackDesigner = items.find(it => it.needs_design && it.designer_email)?.designer_email || null;

        await editOrder(id, {
          customer_name: form.customer_name,
          customer_phone: form.customer_phone,
          order_type: 'product',
          kategori_produk: form.kategori_produk,
          product_name: items[0]?.product_name || form.product_name || '-',
          product_id: items[0]?.product_id || form.product_id || null,
          product_unit: items[0]?.product_unit || items[0]?.product_satuan || form.product_satuan || 'Pcs',
          file_name: items[0]?.file_name || form.file_name || '-',
          items,
          quantity: items.reduce((s, it) => s + Number(it.quantity || 0), 0),
          needs_design: isAnyDesign,
          designer_email: isAnyDesign ? fallbackDesigner : null,
          design_price: isAnyDesign ? sumDesignPrice : 0,
          discount_type: form.discount_type || 'nominal',
          discount_value: Number(form.discount_value) || 0,
          discount_amount: finalDiscountAmount,
          total_price: totalPrice,
          profit,
          dp_amount: form.dp_amount ? Number(form.dp_amount) : null,
          status: form.status === 'pending' || form.status === 'awaiting_dp'
                  ? ((Number(form.dp_amount) || 0) > 0 ? 'awaiting_dp' : 'pending')
                  : form.status,
          notes: form.notes,
          cs_email: user?.email || 'Unknown',
        });
        setAddMsg('✓ Pesanan berhasil diperbarui!');
        setTimeout(() => {
          navigate('/cs/dashboard');
        }, 1500);
      } catch (err) {
        setAddMsg('Error: ' + err.message);
      }
    }
  };

  if (loadingOrder) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-10 h-10 border-4 border-slate-100 border-t-[#607d6e] rounded-full animate-spin" />
      </div>
    );
  }

  const displayItems = [...(form.items || [])];
  if (editingIndex !== null) {
    displayItems[editingIndex] = { ...currentItem };
  } else if (currentItem.product_name) {
    displayItems.push({ ...currentItem });
  }
  const subtotal = isDesignOnly ? calculateOrderTotal([], form.services) : calculateOrderTotal(displayItems, []);
  const discountVal = Number(form.discount_value) || 0;
  const discountAmount = form.discount_type === 'percent' ? Math.round(subtotal * (discountVal / 100)) : discountVal;
  const finalDiscountAmount = Math.min(discountAmount, subtotal);
  const displayTotalPrice = subtotal - finalDiscountAmount;

  return (
    <div className="w-full max-w-[1400px] mx-auto mb-10 pb-20 md:pb-0 space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="p-2 rounded-full hover:bg-slate-100 transition-colors">
          <ChevronLeft size={24} className="text-[#1A1D1B]" />
        </button>
        <div>
          <h2 className="text-2xl font-extrabold text-[#1A1D1B]">{isDesignOnly ? 'Edit Jasa / Layanan' : 'Edit Pesanan'}</h2>
          <p className="text-[#646A66] font-medium mt-1">{isDesignOnly ? 'Perbarui detail jasa / layanan klien' : 'Perbarui formulir detail pesanan klien'}</p>
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-[0_4px_20px_rgb(0,0,0,0.04)] p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <FormField label="Nama Klien" value={form.customer_name} disabled required />
            <FormField label="No. WhatsApp" type="tel" value={form.customer_phone} disabled />
          </div>

          <div className="border-t border-slate-100 pt-6">
            <h3 className="text-sm font-extrabold text-[#1A1D1B] uppercase tracking-widest mb-4">Detail Pesanan</h3>

            <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3">
              <p className="text-xs font-bold text-[#646A66] uppercase tracking-wider sm:w-32">Tipe Pesanan</p>
              <div className="inline-flex w-full sm:w-auto rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => handleOrderTypeChange('product')}
                  className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-sm font-bold transition-all ${!isDesignOnly ? 'bg-white text-[#1A1D1B] shadow-sm' : 'text-slate-500 hover:text-[#1A1D1B]'}`}
                >
                  Produk / Cetak
                </button>
                <button
                  type="button"
                  onClick={() => handleOrderTypeChange('design_only')}
                  className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-sm font-bold transition-all ${isDesignOnly ? 'bg-white text-[#1A1D1B] shadow-sm' : 'text-slate-500 hover:text-[#1A1D1B]'}`}
                >
                  Jasa / Layanan
                </button>
              </div>
              <p className="text-xs font-semibold text-slate-400">
                {isDesignOnly ? 'Tanpa barang/cetak.' : 'Barang dengan opsi jasa tambahan.'}
              </p>
            </div>

            {isDesignOnly ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 mb-6">
                <p className="text-[11px] font-extrabold text-[#607d6e] uppercase tracking-widest mb-4">Editor Jasa / Layanan</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">Jenis Jasa *</label>
                    <select
                      value={currentService.service_type}
                      onChange={e => setCurrentService(s => ({ ...s, service_type: e.target.value, custom_service_type: '' }))}
                      className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 focus:border-[#607d6e] outline-none text-sm font-semibold text-[#1A1D1B] transition-all"
                    >
                      <option value="Jasa Desain">Jasa Desain</option>
                      <option value="Jasa Lipat Press">Jasa Lipat Press</option>
                      <option value="Jasa Pasang Kayu">Jasa Pasang Kayu</option>
                      <option value="Jasa Cutting">Jasa Cutting</option>
                      <option value="Lainnya">Lainnya (Tulis Manual)</option>
                    </select>
                  </div>
                  {currentService.service_type === 'Lainnya' && (
                    <FormField
                      label="Nama Jasa Lainnya *"
                      placeholder="Misal: Jasa Laminating"
                      value={currentService.custom_service_type}
                      onChange={v => setCurrentService(s => ({ ...s, custom_service_type: v }))}
                    />
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                  {currentService.service_type === 'Jasa Desain' ? (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">Desainer *</label>
                        <select
                          value={currentService.designer_email}
                          onChange={e => setCurrentService(s => ({ ...s, designer_email: e.target.value }))}
                          className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 focus:border-[#607d6e] outline-none text-sm font-semibold text-[#1A1D1B] transition-all"
                        >
                          <option value="">-- Pilih Desainer --</option>
                          {designers.map(d => (
                            <option key={d.id} value={d.email}>{d.email}</option>
                          ))}
                        </select>
                      </div>
                      <FormField
                        label="Harga Jasa Desain *"
                        isPrice
                        placeholder="Masukkan harga"
                        value={currentService.harga_jasa}
                        onChange={v => setCurrentService(s => ({ ...s, harga_jasa: v }))}
                      />
                      <FormField
                        label="Nama File / Brief"
                        placeholder="Misal: logo_baru, feed IG, revisi brosur"
                        value={currentService.file_name}
                        onChange={v => setCurrentService(s => ({ ...s, file_name: v }))}
                      />
                    </>
                  ) : (
                    <>
                      <FormField
                        label={`Harga ${currentService.service_type === 'Lainnya' ? (currentService.custom_service_type || 'Jasa') : currentService.service_type} *`}
                        isPrice
                        placeholder="Masukkan harga"
                        value={currentService.harga_jasa}
                        onChange={v => setCurrentService(s => ({ ...s, harga_jasa: v }))}
                      />
                      <FormField
                        label="Nama File"
                        placeholder="Misal: file_cetak.pdf, file_potong.cdr"
                        value={currentService.file_name}
                        onChange={v => setCurrentService(s => ({ ...s, file_name: v }))}
                      />
                    </>
                  )}
                </div>

                <div className="mb-4 flex items-center gap-3">
                  <button type="button" onClick={addCurrentService} className="px-4 py-2 bg-[#607d6e] text-white rounded-xl font-bold">
                    {serviceEditingIndex !== null ? 'Simpan Edit Jasa' : 'Tambah Jasa'}
                  </button>
                  <div className="text-sm text-slate-500">
                    Gunakan form di atas untuk {serviceEditingIndex !== null ? 'mengubah jasa ini' : 'menambahkan jasa ke pesanan'}.
                  </div>
                </div>

                {form.services && form.services.length > 0 && (
                  <div className="mb-6 bg-white border border-slate-200 rounded-xl p-4">
                    <p className="font-bold text-sm mb-3">Daftar Jasa</p>
                    <div className="space-y-2">
                      {form.services.map((svc, idx) => (
                        <div key={idx} className={serviceEditingIndex === idx ? "flex items-center justify-between opacity-50 pointer-events-none" : "flex items-center justify-between"}>
                          <div>
                            <div className="font-semibold">{svc.product_name}</div>
                            <div className="text-xs text-slate-400">{svc.service_type === 'Jasa Desain' && svc.designer_email ? `Desainer: ${svc.designer_email}` : ''}</div>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="font-bold">Rp {Number(svc.harga_jasa || 0).toLocaleString('id-ID')}</div>
                            <button type="button" onClick={() => editService(idx)} className="text-sm text-blue-600 font-bold">Edit</button>
                            <button type="button" onClick={() => removeService(idx)} className="text-sm text-red-600 font-bold">Hapus</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
            <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
              <div>
                <label className="block text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">Kategori Produk *</label>
                <select
                  value={form.kategori_produk}
                  onChange={e => handleCategoryChange(e.target.value)}
                  required
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#607d6e] focus:bg-white outline-none text-sm font-semibold text-[#1A1D1B] transition-all"
                >
                  <option value="">-- Pilih Kategori --</option>
                  {!loadingCats && categories.map(c => (
                    <option key={c.id} value={c.nama}>{c.nama}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">Nama Produk (Item editor)</label>
                <select
                  value={currentItem.product_name}
                  onChange={e => handleProductChange(e.target.value)}
                  disabled={!form.kategori_produk}
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#607d6e] focus:bg-white outline-none text-sm font-semibold text-[#1A1D1B] transition-all disabled:opacity-50"
                >
                  <option value="">-- Pilih Produk --</option>
                  {availableProducts.map(p => (
                    <option key={p.id} value={p.nama}>
                      {p.nama} {p.satuan && p.satuan !== '-' && p.satuan !== 'Pcs' ? `(${p.satuan})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Dimensi: hanya tampil untuk produk berbasis ukuran */}
            {needsDimensions && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
                <FormField label={`Panjang (${dimUnit})`} type="number" min="0" placeholder="Opsional" value={currentItem.panjang} onChange={v => handleFieldChange('panjang', v)} />
                <FormField label={`Lebar (${dimUnit})`} type="number" min="0" placeholder="Opsional" value={currentItem.lebar} onChange={v => handleFieldChange('lebar', v)} />
              </div>
            )}

            {/* Jasa Tambahan: hanya tampil untuk satuan Meter */}
            {isMeter && (
              <div className="mb-6">
                <p className="text-[11px] font-extrabold text-[#646A66] uppercase tracking-widest mb-3">Jasa Tambahan (Satuan Meter)</p>
                <div className="grid grid-cols-2 gap-3">

                  {/* Jasa Pasang Kayu */}
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentItem.jasa_pasang_kayu}
                        onChange={e => handleFieldChange('jasa_pasang_kayu', e.target.checked)}
                        className="w-4 h-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                      />
                      <Hammer size={14} className="text-amber-600 shrink-0" />
                      <span className="text-sm font-bold text-[#1A1D1B]">Jasa Pasang Kayu</span>
                    </label>
                    {currentItem.jasa_pasang_kayu && (
                      <div className="mt-3 space-y-2">
                        <FormField
                          label="Harga (Rp)"
                          isPrice
                          placeholder="Masukkan harga"
                          value={currentItem.harga_pasang_kayu}
                          onChange={v => handleFieldChange('harga_pasang_kayu', v)}
                        />
                        {keliling > 0 && (
                          <div className="flex items-center gap-1.5 bg-amber-100 px-2.5 py-2 rounded-xl">
                            <Ruler size={11} className="text-amber-700 shrink-0" />
                            <span className="text-[11px] text-amber-900 font-extrabold">Keliling: {keliling} m</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Jasa Lipat Press */}
                  <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentItem.jasa_lipat_press}
                        onChange={e => handleFieldChange('jasa_lipat_press', e.target.checked)}
                        className="w-4 h-4 rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                      />
                      <Layers size={14} className="text-blue-600 shrink-0" />
                      <span className="text-sm font-bold text-[#1A1D1B]">Jasa Lipat Press</span>
                    </label>
                    {currentItem.jasa_lipat_press && (
                      <div className="mt-3 space-y-2">
                        <FormField
                          label="Harga (Rp)"
                          isPrice
                          placeholder="Masukkan harga"
                          value={currentItem.harga_lipat_press}
                          onChange={v => handleFieldChange('harga_lipat_press', v)}
                        />
                        {keliling > 0 && (
                          <div className="flex items-center gap-1.5 bg-blue-100 px-2.5 py-2 rounded-xl">
                            <Ruler size={11} className="text-blue-700 shrink-0" />
                            <span className="text-[11px] text-blue-900 font-extrabold">Keliling: {keliling} m</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
              <FormField label="Harga Dasar Barang (Rp) *" isPrice value={currentItem.harga_satuan} onChange={v => handleFieldChange('harga_satuan', v)} required disabled />
              <FormField label="Jumlah Barang *" type="number" min="1" value={currentItem.quantity} onChange={v => handleFieldChange('quantity', v)} required />
            </div>

            {/* Ongkos Potong: hanya tampil untuk satuan Lembar */}
            {isLembar && (
              <div className="mb-6">
                <FormField
                  label="Ongkos Potong (Rp) - Opsional"
                  isPrice
                  placeholder="Kosongkan jika tidak ada"
                  value={currentItem.ongkos_potong}
                  onChange={v => handleFieldChange('ongkos_potong', v)}
                />
                <p className="text-[11px] text-slate-400 font-semibold mt-1.5">
                  ✂️ Ditambahkan karena satuan produk adalah <span className="text-[#607d6e] font-bold">Lembar</span>
                </p>
              </div>
            )}

            {/* File and Design inside Item Editor */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
              <FormField label="Nama File Cetak (Opsional)" placeholder="Misal: banner_budi_FINAL.cdr" value={currentItem.file_name} onChange={v => handleFieldChange('file_name', v)} />
              
              <div>
                <label className="flex items-center gap-3 cursor-pointer mb-2">
                  <input
                    type="checkbox"
                    checked={currentItem.needs_design}
                    onChange={e => handleFieldChange('needs_design', e.target.checked)}
                    className="w-5 h-5 rounded border-slate-300 text-[#607d6e] focus:ring-[#607d6e]"
                  />
                  <span className="text-sm font-bold text-[#1A1D1B]">Pesanan Perlu Jasa Desain?</span>
                </label>
                {currentItem.needs_design && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <select
                        value={currentItem.designer_email}
                        onChange={e => handleFieldChange('designer_email', e.target.value)}
                        required={currentItem.needs_design}
                        className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 focus:border-[#607d6e] outline-none text-sm font-semibold text-[#1A1D1B] transition-all"
                      >
                        <option value="">-- Pilih Desainer --</option>
                        {designers.map(d => (
                          <option key={d.id} value={d.email}>{d.email}</option>
                        ))}
                      </select>
                    </div>
                    <FormField
                      label=""
                      isPrice
                      placeholder="Harga Desain"
                      value={currentItem.design_price}
                      onChange={v => handleFieldChange('design_price', v)}
                      required={currentItem.needs_design}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="mb-4 flex items-center gap-3">
              <button type="button" onClick={addCurrentItem} className="px-4 py-2 bg-[#607d6e] text-white rounded-xl font-bold">
                {editingIndex !== null ? 'Simpan Edit Item' : 'Tambah Item'}
              </button>
              <div className="text-sm text-slate-500">
                Item editor: gunakan form di atas untuk {editingIndex !== null ? 'mengubah item ini' : 'menambahkan item ke pesanan'}.
              </div>
            </div>

            {form.items && form.items.length > 0 && (
              <div className="mb-6 bg-white border border-slate-200 rounded-xl p-4">
                <p className="font-bold text-sm mb-3">Daftar Item</p>
                <div className="space-y-2">
                  {form.items.map((it, idx) => (
                    <div key={idx} className={editingIndex === idx ? "flex items-center justify-between opacity-50 pointer-events-none" : "flex items-center justify-between"}>
                      <div>
                        <div className="font-semibold">{it.product_name} <span className="text-xs text-slate-500">{it.product_satuan || ''}</span></div>
                        <div className="text-xs text-slate-400">Qty: {it.quantity} {it.panjang && it.lebar ? `• ${it.panjang}×${it.lebar}` : ''}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="font-bold">Rp {Number(calculateDisplayItemTotal(it)).toLocaleString('id-ID')}</div>
                        <button type="button" onClick={() => editItem(idx)} className="text-sm text-blue-600 font-bold">Edit</button>
                        <button type="button" onClick={() => removeItem(idx)} className="text-sm text-red-600 font-bold">Hapus</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            </>
            )}

            <div className="mt-6 space-y-6">

              {/* EDITOR DISKON */}
              <div className="bg-slate-50/50 border border-slate-100 rounded-2xl p-5 space-y-4">
                <p className="text-[11px] font-extrabold text-[#607d6e] uppercase tracking-widest">Kalkulasi Diskon</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">Tipe Diskon</label>
                    <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
                      <button
                        type="button"
                        onClick={() => setForm(f => ({ ...f, discount_type: 'nominal', discount_value: '' }))}
                        className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${form.discount_type === 'nominal' ? 'bg-[#607d6e] text-white shadow-sm' : 'text-slate-500 hover:text-[#1A1D1B]'}`}
                      >
                        Nominal (Rp)
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm(f => ({ ...f, discount_type: 'percent', discount_value: '' }))}
                        className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${form.discount_type === 'percent' ? 'bg-[#607d6e] text-white shadow-sm' : 'text-slate-500 hover:text-[#1A1D1B]'}`}
                      >
                        Persentase (%)
                      </button>
                    </div>
                  </div>

                  {form.discount_type === 'percent' ? (
                    <FormField
                      label="Nilai Diskon (%)"
                      type="number"
                      min="0"
                      max="100"
                      placeholder="Contoh: 10"
                      value={form.discount_value}
                      onChange={v => {
                        const num = Math.min(100, Math.max(0, Number(v) || 0));
                        setForm(f => ({ ...f, discount_value: v === '' ? '' : num }));
                      }}
                    />
                  ) : (
                    <FormField
                      label="Nilai Diskon (Rp)"
                      isPrice
                      placeholder="Masukkan nominal diskon"
                      value={form.discount_value}
                      onChange={v => setForm(f => ({ ...f, discount_value: v }))}
                    />
                  )}
                </div>

                {discountAmount > subtotal && (
                  <p className="text-xs font-semibold text-red-500">
                    ⚠️ Jumlah diskon tidak boleh melebihi subtotal (Maksimal Rp {subtotal.toLocaleString('id-ID')})
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">Total Harga (Otomatis)</label>
                <div className="w-full px-4 py-3 rounded-xl bg-slate-100 border border-transparent text-sm font-extrabold text-[#1A1D1B]">
                  {displayTotalPrice ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(displayTotalPrice) : 'Rp 0'}
                </div>

                {/* Rincian Perhitungan */}
                {(subtotal > 0) && (
                  <div className="mt-3 bg-white border border-slate-200 rounded-xl p-4 text-[12px] font-medium text-slate-600 space-y-2.5 shadow-sm">
                    <p className="font-extrabold text-[#1A1D1B] text-[11px] uppercase tracking-widest mb-1 border-b border-slate-100 pb-2">Rincian Perhitungan</p>

                    {isDesignOnly && form.services.length > 0 ? (
                      <div className="space-y-2">
                        {form.services.map((svc, i) => (
                          <div key={i} className="flex justify-between items-center text-slate-500">
                            <div>
                              <div className="font-semibold text-slate-700">{i + 1}. {svc.product_name}</div>
                              <div className="text-xs">
                                {svc.service_type === 'Jasa Desain' && svc.designer_email ? `Desainer: ${svc.designer_email}` : ''}
                              </div>
                            </div>
                            <div className="font-bold text-slate-700">Rp {Number(svc.harga_jasa || 0).toLocaleString('id-ID')}</div>
                          </div>
                        ))}
                        <div className="pt-2.5 mt-2 border-t border-slate-100 space-y-1.5">
                          <div className="flex justify-between items-center text-slate-500 text-[11px] font-semibold">
                            <span>Subtotal</span>
                            <span>Rp {Number(subtotal).toLocaleString('id-ID')}</span>
                          </div>
                          {finalDiscountAmount > 0 && (
                            <div className="flex justify-between items-center text-red-500 text-[11px] font-semibold">
                              <span>Diskon {form.discount_type === 'percent' ? `(${form.discount_value}%)` : ''}</span>
                              <span>- Rp {Number(finalDiscountAmount).toLocaleString('id-ID')}</span>
                            </div>
                          )}
                          <div className="flex justify-between items-center pt-1.5 border-t border-slate-100 text-[#1A1D1B] font-extrabold text-[13px]">
                            <span>Total Keseluruhan</span>
                            <span className="text-[#347B5A]">Rp {Number(displayTotalPrice).toLocaleString('id-ID')}</span>
                          </div>
                        </div>
                      </div>
                    ) : !isDesignOnly && displayItems.length > 0 ? (
                      <div className="space-y-2">
                        {displayItems.filter(it => !isDesignServiceItem(it)).map((it, i) => {
                          const p = Number(it.panjang) || 0;
                          const l = Number(it.lebar) || 0;
                          const qty = Math.max(1, Number(it.quantity) || 1);
                          const harga = Number(it.harga_satuan) || 0;
                          const luas = p > 0 && l > 0 ? p * l : 0;
                          const itemTotal = Number(calculateItemTotal(it));
                          return (
                            <div key={i} className={`flex justify-between items-center text-slate-500 ${editingIndex === i ? "font-bold text-[#607d6e]" : ""}`}>
                              <div>
                                <div className="font-semibold text-slate-700">{i+1}. {it.product_name} {editingIndex === i ? '(Sedang diedit)' : ''}</div>
                                <div className="text-xs">
                                  {luas > 0
                                    ? `(${p}×${l}=${luas}) × Rp ${harga.toLocaleString('id-ID')} × ${qty} = Rp ${itemTotal.toLocaleString('id-ID')}`
                                    : `Rp ${harga.toLocaleString('id-ID')} × ${qty} = Rp ${itemTotal.toLocaleString('id-ID')}`}
                                </div>
                              </div>
                              <div className="font-bold text-slate-700">Rp {itemTotal.toLocaleString('id-ID')}</div>
                            </div>
                          );
                        })}

                        {(() => {
                          const totalCutting = displayItems.reduce((s, it) => s + (Number(it.ongkos_potong) || 0), 0);
                          const totalCuttingQty = displayItems.filter(it => Number(it.ongkos_potong) > 0).length;
                          if (totalCutting > 0) {
                            return (
                              <div className="flex justify-between items-center text-slate-500">
                                <span>Jasa Cutting ({totalCuttingQty}x)</span>
                                <span className="font-bold text-slate-700">Rp {totalCutting.toLocaleString('id-ID')}</span>
                              </div>
                            );
                          }
                          return null;
                        })()}

                        {(() => {
                          const totalDesign = displayItems.reduce((s, it) => s + (it.needs_design ? Number(it.design_price) || 0 : 0), 0);
                          const totalDesignQty = displayItems.filter(it => it.needs_design && Number(it.design_price) > 0).length;
                          if (totalDesign > 0) {
                            return (
                              <div className="flex justify-between items-center text-slate-500">
                                <span>Biaya Jasa Desain ({totalDesignQty}x)</span>
                                <span className="font-bold text-slate-700">Rp {totalDesign.toLocaleString('id-ID')}</span>
                              </div>
                            );
                          }
                          return null;
                        })()}

                        {(() => {
                          const breakdown = displayItems
                            .filter(it => it.jasa_pasang_kayu)
                            .map(it => {
                              const perimeter = it.panjang && it.lebar ? 2 * (Number(it.panjang) + Number(it.lebar)) : 0;
                              const qtyNum = Math.max(1, Number(it.quantity) || 1);
                              const price = Number(it.harga_pasang_kayu) || 0;
                              const itemTotal = price * qtyNum * (perimeter > 0 ? perimeter : 1);
                              return {
                                name: it.product_name,
                                price,
                                qtyNum,
                                perimeter: perimeter > 0 ? perimeter : 1,
                                itemTotal,
                              };
                            });
                          const totalPasangKayu = breakdown.reduce((s, it) => s + it.itemTotal, 0);
                          if (totalPasangKayu > 0) {
                            return (
                              <div className="space-y-2 rounded-lg border border-amber-100 bg-amber-50 p-3">
                                <div className="flex justify-between items-center text-amber-700">
                                  <span className="font-semibold flex items-center gap-1.5"><Hammer size={12} className="text-amber-600" /> Jasa Pasang Kayu</span>
                                  <span className="font-bold">Rp {totalPasangKayu.toLocaleString('id-ID')}</span>
                                </div>
                                {breakdown.map((item, idx) => (
                                  <div key={idx} className="text-[11px] text-amber-700">
                                    {item.name}: Rp {item.price.toLocaleString('id-ID')} × {item.qtyNum} × {item.perimeter} = Rp {item.itemTotal.toLocaleString('id-ID')}
                                  </div>
                                ))}
                              </div>
                            );
                          }
                          return null;
                        })()}

                        {(() => {
                          const breakdown = displayItems
                            .filter(it => it.jasa_lipat_press)
                            .map(it => {
                              const perimeter = it.panjang && it.lebar ? 2 * (Number(it.panjang) + Number(it.lebar)) : 0;
                              const qtyNum = Math.max(1, Number(it.quantity) || 1);
                              const price = Number(it.harga_lipat_press) || 0;
                              const itemTotal = price * qtyNum * (perimeter > 0 ? perimeter : 1);
                              return {
                                name: it.product_name,
                                price,
                                qtyNum,
                                perimeter: perimeter > 0 ? perimeter : 1,
                                itemTotal,
                              };
                            });
                          const totalLipatPress = breakdown.reduce((s, it) => s + it.itemTotal, 0);
                          if (totalLipatPress > 0) {
                            return (
                              <div className="space-y-2 rounded-lg border border-blue-100 bg-blue-50 p-3">
                                <div className="flex justify-between items-center text-blue-700">
                                  <span className="font-semibold flex items-center gap-1.5"><Layers size={12} className="text-blue-600" /> Jasa Lipat Press</span>
                                  <span className="font-bold">Rp {totalLipatPress.toLocaleString('id-ID')}</span>
                                </div>
                                {breakdown.map((item, idx) => (
                                  <div key={idx} className="text-[11px] text-blue-700">
                                    {item.name}: Rp {item.price.toLocaleString('id-ID')} × {item.qtyNum} × {item.perimeter} = Rp {item.itemTotal.toLocaleString('id-ID')}
                                  </div>
                                ))}
                              </div>
                            );
                          }
                          return null;
                        })()}

                        <div className="pt-2.5 mt-2 border-t border-slate-100 space-y-1.5">
                          <div className="flex justify-between items-center text-slate-500 text-[11px] font-semibold">
                            <span>Subtotal</span>
                            <span>Rp {Number(subtotal).toLocaleString('id-ID')}</span>
                          </div>
                          {finalDiscountAmount > 0 && (
                            <div className="flex justify-between items-center text-red-500 text-[11px] font-semibold">
                              <span>Diskon {form.discount_type === 'percent' ? `(${form.discount_value}%)` : ''}</span>
                              <span>- Rp {Number(finalDiscountAmount).toLocaleString('id-ID')}</span>
                            </div>
                          )}
                          <div className="flex justify-between items-center pt-1.5 border-t border-slate-100 text-[#1A1D1B] font-extrabold text-[13px]">
                            <span>Total Keseluruhan</span>
                            <span className="text-[#347B5A]">Rp {Number(displayTotalPrice).toLocaleString('id-ID')}</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      // fallback: single item preview (legacy)
                      <div>
                        {needsDimensions && luas > 0 && (
                          <div className="flex justify-between items-center text-slate-500">
                            <span>Luas ({form.panjang} × {form.lebar} {dimUnit})</span>
                            <span className="font-bold text-slate-700">{luas} {dimUnit}²</span>
                          </div>
                        )}

                        {needsDimensions && keliling > 0 && (
                          <div className="flex justify-between items-center text-slate-500">
                            <span className="flex items-center gap-1">
                              Keliling (2 × ({form.panjang} + {form.lebar}))
                              <span className="text-[10px] bg-blue-50 text-blue-500 font-bold px-1.5 py-0.5 rounded-md ml-1">Info</span>
                            </span>
                            <span className="font-bold text-blue-600">{keliling} {dimUnit}</span>
                          </div>
                        )}

                        <div className="flex justify-between items-center text-slate-500">
                          {needsDimensions && luas > 0 ? (
                            <>
                              <span>Harga (Luas × Harga Dasar × Jumlah)</span>
                              <span className="font-bold text-slate-700">
                                {luas} × Rp {(Number(form.harga_satuan) || 0).toLocaleString('id-ID')} × {form.quantity}
                              </span>
                            </>
                          ) : (
                            <>
                              <span>Harga Dasar × Jumlah</span>
                              <span className="font-bold text-slate-700">
                                Rp {(Number(form.harga_satuan) || 0).toLocaleString('id-ID')} × {form.quantity}
                              </span>
                            </>
                          )}
                        </div>

                        {isLembar && Number(form.ongkos_potong) > 0 && (
                          <div className="flex justify-between items-center text-slate-500">
                            <span>Ongkos Potong ✂️</span>
                            <span className="font-bold text-slate-700">Rp {(Number(form.ongkos_potong) || 0).toLocaleString('id-ID')}</span>
                          </div>
                        )}

                        {form.needs_design && (
                          <div className="flex justify-between items-center text-slate-500">
                            <span>Biaya Jasa Desain</span>
                            <span className="font-bold text-slate-700">Rp {(Number(form.design_price) || 0).toLocaleString('id-ID')}</span>
                          </div>
                        )}

                        <div className="pt-2.5 mt-2 border-t border-slate-100 space-y-1.5">
                          <div className="flex justify-between items-center text-slate-500 text-[11px] font-semibold">
                            <span>Subtotal</span>
                            <span>Rp {Number(subtotal).toLocaleString('id-ID')}</span>
                          </div>
                          {finalDiscountAmount > 0 && (
                            <div className="flex justify-between items-center text-red-500 text-[11px] font-semibold">
                              <span>Diskon {form.discount_type === 'percent' ? `(${form.discount_value}%)` : ''}</span>
                              <span>- Rp {Number(finalDiscountAmount).toLocaleString('id-ID')}</span>
                            </div>
                          )}
                          <div className="flex justify-between items-center pt-1.5 border-t border-slate-100 text-[#1A1D1B] font-extrabold text-[13px]">
                            <span>Total Keseluruhan</span>
                            <span className="text-[#347B5A]">Rp {Number(displayTotalPrice).toLocaleString('id-ID')}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6">
            <h3 className="text-sm font-extrabold text-[#1A1D1B] uppercase tracking-widest mb-4">Pembayaran & Catatan</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
              <FormField label="Down Payment (DP) - Opsional" placeholder="Kosongkan jika tidak ada DP" isPrice value={form.dp_amount} onChange={v => setForm(f => ({ ...f, dp_amount: v }))} />

              <div>
                <label className="block text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">Catatan</label>
                <textarea
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  placeholder="Instruksi khusus, deadline, dll..."
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#607d6e] focus:bg-white outline-none text-sm font-semibold text-[#1A1D1B] placeholder-slate-400 resize-none transition-all"
                />
              </div>
            </div>
          </div>

          {addMsg && (
            <div className={`text-sm font-bold px-4 py-3 rounded-xl text-center ${addMsg.startsWith('✓') ? 'bg-[#EAF4EF] text-[#347B5A]' : 'bg-red-50 text-red-600'}`}>
              {addMsg}
            </div>
          )}

          <div className="flex justify-end pt-4">
            <button
              type="submit"
              disabled={isUpdating}
              className="flex items-center gap-2 bg-[#607d6e] hover:bg-[#526b5e] text-white font-bold py-3.5 px-8 rounded-xl transition-all shadow-lg shadow-[#607d6e]/20 disabled:opacity-50 text-[15px]"
            >
              <Save size={18} /> {isUpdating ? 'Menyimpan...' : 'Simpan Pesanan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const FormField = ({ label, type = 'text', value, onChange, required, min, maxLength, placeholder, isPrice, disabled=false }) => {
  const displayValue = isPrice && value ? Number(value).toLocaleString('id-ID') : value;

  return (
    <div>
      <label className="block text-xs font-bold text-[#646A66] uppercase tracking-wider mb-2">{label}</label>
      <div className="relative">
        {isPrice && <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">Rp</span>}
        <input
          type={isPrice ? 'text' : type}
          step={type === 'number' && !isPrice ? "any" : undefined}
          value={displayValue}
          min={min}
          maxLength={maxLength}
          onChange={e => {
            if (isPrice) {
              const val = e.target.value.replace(/\D/g, '');
              onChange(val);
            } else {
              onChange(e.target.value);
            }
          }}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          className={`w-full ${isPrice ? 'pl-10 pr-4' : 'px-4'} py-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#607d6e] focus:bg-white focus:ring-0 outline-none text-sm font-semibold text-[#1A1D1B] transition-all placeholder-slate-400 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed`}
        />
      </div>
    </div>
  );
};
