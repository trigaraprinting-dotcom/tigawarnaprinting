import { useState, useEffect } from 'react';
import { collection, query, orderBy, where, limit } from 'firebase/firestore';
import { db } from '../firebase/firebaseConfig';
import { subscribeCachedQuery } from '../firebase/cacheStore';

const mapDocs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/**
 * Generic hook backed by the shared ref-counted Firestore listener cache.
 */
function useCachedSnapshot(cacheKey, buildQuery, transform = mapDocs, enabled = true) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = subscribeCachedQuery(
      cacheKey,
      buildQuery,
      transform,
      (docs) => {
        setData(docs);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err);
        setLoading(false);
      }
    );

    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, enabled]);

  return { data, loading, error };
}

/**
 * Shared listener for `activity_logs` filtered by date range at Firestore level.
 *
 * All admin pages default to "30 Hari Terakhir", so they share the exact same
 * cached listener instead of each reading 500–1000 historical logs independently.
 */
export function useActivityLogs(filterStart = '', filterEnd = '') {
  const cacheKey = `activity_logs|${filterStart || ''}|${filterEnd || ''}`;

  return useCachedSnapshot(cacheKey, () => {
    const constraints = [];
    if (filterStart) {
      constraints.push(where('created_at', '>=', new Date(`${filterStart}T00:00:00`)));
    }
    if (filterEnd) {
      constraints.push(where('created_at', '<=', new Date(`${filterEnd}T23:59:59.999`)));
    }
    constraints.push(orderBy('created_at', 'desc'));
    // Safety cap only when viewing unfiltered "Semua Waktu"
    if (!filterStart && !filterEnd) {
      constraints.push(limit(1000));
    }
    return query(collection(db, 'activity_logs'), ...constraints);
  });
}

/**
 * Shared listener for `pengeluaran` (used by AdminDashboard & PengeluaranPage).
 */
export function usePengeluaran() {
  return useCachedSnapshot('pengeluaran|all', () =>
    query(collection(db, 'pengeluaran'), orderBy('tanggal', 'desc'))
  );
}

/**
 * Shared listener for `kategori_produksi` (used by Kategori, Produk, InputPesanan, EditPesanan).
 */
export function useCategories() {
  return useCachedSnapshot('kategori_produksi|all', () =>
    query(collection(db, 'kategori_produksi'))
  );
}

/**
 * Shared listener for `produk` (used by Produk, InputPesanan, EditPesanan).
 */
export function useProducts() {
  return useCachedSnapshot('produk|all', () =>
    query(collection(db, 'produk'))
  );
}

/**
 * Shared listener for `users` (used by Users, KinerjaPekerja, InputPesanan, EditPesanan).
 */
export function useUsers() {
  return useCachedSnapshot('users|all', () =>
    query(collection(db, 'users'))
  );
}
