import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCocuyE0PSkhCEgfBC_3h_Kyui6kShXjJY',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'storebet-9b198.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'storebet-9b198',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'storebet-9b198.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '976546831878',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID || '1:976546831878:web:df43cd5cf9f6c91f826d87',
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
// Prevent Firebase Storage SDK from retrying failed/404 bucket requests for 10 minutes silently
storage.maxUploadRetryTime = 25000;
storage.maxOperationRetryTime = 15000;
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });
