import { useState, useEffect } from 'react';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../firebase/firebaseConfig';
import { subscribeCachedQuery } from '../firebase/cacheStore';
import { createOrder, updateOrderStatus, logActivity, updateOrder } from '../firebase/firestore';
import { useAuth } from '../contexts/AuthContext';

const getOrderTime = (t) => {
  if (!t) return 0;
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (typeof t.getTime === 'function') return t.getTime();
  return new Date(t).getTime() || 0;
};

const getCanonicalOrdersKey = (filters = {}) => {
  const normalized = {};
  if (filters.status) {
    normalized.status = Array.isArray(filters.status)
      ? [...filters.status].sort()
      : filters.status;
  } else if (filters.cs_id) {
    normalized.cs_id = filters.cs_id;
  }
  return `orders|${JSON.stringify(normalized)}`;
};

const buildOrdersQuery = (filters = {}) => {
  let q = collection(db, 'orders');

  if (filters.status) {
    if (Array.isArray(filters.status)) {
      q = query(q, where('status', 'in', filters.status));
    } else {
      q = query(q, where('status', '==', filters.status));
    }
  } else if (filters.cs_id) {
    q = query(q, where('cs_id', '==', filters.cs_id));
  }

  return q;
};

const transformOrdersSnapshot = (snapshot) => {
  const orders = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  // Client-side sort by created_at (descending) to avoid requiring composite indexes
  orders.sort((a, b) => getOrderTime(b.created_at) - getOrderTime(a.created_at));
  return orders;
};

export const useOrdersSnapshot = (filters = {}) => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const cacheKey = getCanonicalOrdersKey(filters);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeCachedQuery(
      cacheKey,
      () => buildOrdersQuery(filters),
      transformOrdersSnapshot,
      (data) => {
        setOrders(data);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err);
        setLoading(false);
      }
    );

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  return { orders, loading, error };
};

export const useOrderActions = () => {
  const [isUpdating, setIsUpdating] = useState(false);
  const [actionError, setActionError] = useState(null);
  const { user, role } = useAuth();

  const addOrder = async (orderData) => {
    setIsUpdating(true);
    try {
      const id = await createOrder(orderData);
      // build readable summary for multi-item orders
      const summary = orderData.items && orderData.items.length > 0
        ? `${orderData.items.length} item - ${orderData.items.map(it => `${it.product_name} x${it.quantity}`).join(', ')}`
        : `${orderData.product_name} (${orderData.quantity} ${orderData.product_unit})`;
      await logActivity('CREATE_ORDER', `Membuat pesanan baru: ${summary} untuk ${orderData.customer_name}`, { email: user?.email, role });
      setIsUpdating(false);
      return id;
    } catch (err) {
      setActionError(err);
      setIsUpdating(false);
      throw err;
    }
  };

  const editOrder = async (orderId, orderData) => {
    setIsUpdating(true);
    try {
      await updateOrder(orderId, orderData);
      const summary = orderData.items && orderData.items.length > 0
        ? `${orderData.items.length} item - ${orderData.items.map(it => `${it.product_name} x${it.quantity}`).join(', ')}`
        : `${orderData.product_name} (${orderData.quantity} ${orderData.product_unit})`;
      await logActivity('UPDATE_ORDER', `Mengubah pesanan: ${summary} untuk ${orderData.customer_name}`, { email: user?.email, role });
      setIsUpdating(false);
      return true;
    } catch (err) {
      setActionError(err);
      setIsUpdating(false);
      throw err;
    }
  };

  const changeStatus = async (orderId, newStatus, additionalData = {}) => {
    setIsUpdating(true);
    try {
      await updateOrderStatus(orderId, newStatus, additionalData);
      await logActivity('UPDATE_STATUS', `Mengubah status pesanan menjadi: ${newStatus.replace(/_/g, ' ').toUpperCase()}`, { email: user?.email, role });
      setIsUpdating(false);
      return true;
    } catch (err) {
      setActionError(err);
      setIsUpdating(false);
      throw err;
    }
  };

  return { addOrder, editOrder, changeStatus, isUpdating, actionError };
};
