import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyCfCTPRGo55BKOcd0zpmcFFyScE5Ilzt4o",
  authDomain: "trigaraprinting-f0aa8.firebaseapp.com",
  projectId: "trigaraprinting-f0aa8",
  storageBucket: "trigaraprinting-f0aa8.firebasestorage.app",
  messagingSenderId: "598230201866",
  appId: "1:598230201866:web:2dd88b709f6154be4c51f3",
  measurementId: "G-J3BYJCLQT3"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  });
} catch {
  // Fallback when already initialized (e.g. HMR) or IndexedDB is unavailable
  db = getFirestore(app);
}

export { db };
export const storage = getStorage(app);
