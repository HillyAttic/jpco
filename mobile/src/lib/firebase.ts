import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import * as firebaseAuth from 'firebase/auth';
import { getAuth, initializeAuth, type Auth, type Persistence } from 'firebase/auth';

// firebase/auth re-exports @firebase/auth, whose React Native build has this.
// The umbrella package's type declarations don't expose it, hence the cast.
// ponytail: swap to @react-native-firebase/auth only if native background auth is needed.
const getReactNativePersistence = (
  firebaseAuth as unknown as {
    getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
  }
).getReactNativePersistence;

// Same public web config as src/lib/firebase.ts in the Next.js app.
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? 'AIzaSyBkxT1xMRCj2iAoig87tBkFXSGcoZyuQDw',
  authDomain: 'jpcopanel.firebaseapp.com',
  projectId: 'jpcopanel',
  storageBucket: 'jpcopanel.firebasestorage.app',
  messagingSenderId: '492450530050',
  appId: '1:492450530050:web:174cf5cec2a9bdaeb8381b',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

let auth: Auth;
try {
  auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
} catch {
  // Fast refresh / re-mount: auth is already initialized.
  auth = getAuth(app);
}

export { app, auth };
