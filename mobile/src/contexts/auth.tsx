import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { api } from '@/lib/api';
import { auth } from '@/lib/firebase';
import type { Profile, Role } from '@/lib/types';

interface Session {
  user: User;
  role: Role;
  profile: Profile | null;
}

interface AuthContextValue {
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = async (user: User) => {
    try {
      const res = await api.get<{ success: boolean; data: Profile }>('/api/auth/profile');
      setSession((s) => (s && s.user.uid === user.uid ? { ...s, profile: res.data } : s));
    } catch {
      // Profile is optional — role from token claims is enough to use the app.
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setSession(null);
        setLoading(false);
        return;
      }

      let role: Role = 'employee';
      try {
        const token = await user.getIdTokenResult();
        role = (token.claims.role as Role) || 'employee';
      } catch {
        // Keep the default role.
      }

      setSession({ user, role, profile: null });
      setLoading(false);
      void loadProfile(user);
    });

    return unsubscribe;
  }, []);

  const signIn = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const signOut = async () => {
    if (session) {
      // The remembered map password is per-user; don't leak it across accounts.
      await AsyncStorage.removeItem(`map-unlock:${session.user.uid}`).catch(() => {});
    }
    await firebaseSignOut(auth);
  };

  const reloadProfile = async () => {
    if (session) await loadProfile(session.user);
  };

  return (
    <AuthContext.Provider value={{ session, loading, signIn, signOut, reloadProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useSession must be used inside AuthProvider');
  return ctx;
}
