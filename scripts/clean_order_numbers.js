/**
 * Safe Firestore numeric field cleaner for `orders` collection.
 *
 * Usage:
 *  - Dry run (default):
 *      node scripts/clean_order_numbers.js /path/to/serviceAccount.json
 *  - Dry run via env var:
 *      FIREBASE_SERVICE_ACCOUNT=/path/to/serviceAccount.json node scripts/clean_order_numbers.js
 *  - Apply changes (commit updates):
 *      node scripts/clean_order_numbers.js /path/to/serviceAccount.json --apply
 *  - Optional flags: --limit=100 (limit documents processed)
 */

const fs = require('fs');
const path = require('path');

const parseArgs = (argv) => {
  const args = { apply: false, limit: null };
  argv.slice(2).forEach(a => {
    if (a === '--apply') args.apply = true;
    else if (a.startsWith('--limit=')) args.limit = Number(a.split('=')[1]) || null;
    else if (!args.serviceAccount) args.serviceAccount = a;
  });
  if (!args.serviceAccount && process.env.FIREBASE_SERVICE_ACCOUNT) args.serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  return args;
};

const { serviceAccount, apply, limit } = parseArgs(process.argv);

if (!serviceAccount) {
  console.error('Service account path required. Pass as first arg or set FIREBASE_SERVICE_ACCOUNT env var.');
  process.exit(1);
}

if (!fs.existsSync(serviceAccount)) {
  console.error('Service account file not found at:', serviceAccount);
  process.exit(1);
}

const admin = require('firebase-admin');
const service = require(serviceAccount);
admin.initializeApp({ credential: admin.credential.cert(service) });
const db = admin.firestore();

const parseNumber = (val) => {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return val || 0;
  try {
    const cleaned = String(val).replace(/[^0-9.\-]+/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  } catch (e) {
    return 0;
  }
};

const numericFields = [
  'total_price', 'dp_amount', 'dp_amount_received', 'final_amount_received',
  'design_price', 'dp_change_amount', 'final_change_amount',
  'ongkos_potong', 'harga_pasang_kayu', 'harga_lipat_press'
];

(async () => {
  console.log('Starting migration script (dry-run by default).');
  console.log('Service account:', serviceAccount);
  console.log('Apply changes:', apply ? 'YES' : 'NO (dry-run)');
  if (limit) console.log('Limit:', limit);

  try {
    let q = db.collection('orders').orderBy('created_at');
    if (limit) q = q.limit(limit);
    const snapshot = await q.get();
    console.log('Documents fetched:', snapshot.size);

    let batch = db.batch();
    let batchCount = 0;
    let totalUpdated = 0;
    const changedSamples = [];

    for (const doc of snapshot.docs) {
      const data = doc.data();
      const updates = {};
      numericFields.forEach((f) => {
        const raw = data[f];
        const parsed = parseNumber(raw);
        // Only update when parsed is different OR stored type is not number
        const needsUpdate = (typeof raw !== 'number') || (Number(raw) !== parsed && !(raw === undefined && parsed === 0));
        if (needsUpdate) {
          updates[f] = parsed;
        }
      });

      // also ensure total_price - dp_amount doesn't produce negative by sanitizing to 0 min (not stored)

      if (Object.keys(updates).length > 0) {
        totalUpdated++;
        changedSamples.push({ id: doc.id, updates });
        if (apply) {
          batch.update(doc.ref, updates);
          batchCount++;
          if (batchCount >= 400) { // commit in safe chunks
            await batch.commit();
            batch = db.batch();
            batchCount = 0;
            console.log('Committed a batch of updates.');
          }
        }
      }
    }

    if (apply && batchCount > 0) {
      await batch.commit();
      console.log('Committed final batch.');
    }

    console.log('Done scanning documents.');
    console.log('Documents with proposed updates:', totalUpdated);
    if (changedSamples.length > 0) {
      console.log('Sample changes (first 10):');
      changedSamples.slice(0, 10).forEach(s => console.log(JSON.stringify(s)));
    }

    if (!apply) {
      console.log('\nDry-run complete. To apply changes, re-run with `--apply` flag.');
    } else {
      console.log('\nApply complete. Verify a few orders in Firestore and in app.');
    }

    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(2);
  }
})();
