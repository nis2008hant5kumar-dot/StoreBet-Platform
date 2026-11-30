import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyCocuyE0PSkhCEgfBC_3h_Kyui6kShXjJY',
  authDomain: 'storebet-9b198.firebaseapp.com',
  projectId: 'storebet-9b198',
  storageBucket: 'storebet-9b198.firebasestorage.app',
  messagingSenderId: '976546831878',
  appId: '1:976546831878:web:df43cd5cf9f6c91f826d87',
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });
