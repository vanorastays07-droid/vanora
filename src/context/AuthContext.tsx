import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { auth, googleProvider, OWNER_EMAIL } from '../lib/firebase';
import { ensureOwnerAdminRecord } from '../lib/firestoreService';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isOwner: boolean;
  signInWithGoogle: () => Promise<User>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const isOwner = Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase().trim() === OWNER_EMAIL.toLowerCase()
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (
        nextUser &&
        nextUser.emailVerified &&
        nextUser.email?.toLowerCase().trim() === OWNER_EMAIL.toLowerCase()
      ) {
        try {
          await ensureOwnerAdminRecord();
        } catch (err) {
          console.error('Owner record sync failed:', err);
        }
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  async function signInWithGoogle(): Promise<User> {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  }

  async function logout(): Promise<void> {
    await signOut(auth);
  }

  async function getIdToken(): Promise<string | null> {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }

  return (
    <AuthContext.Provider value={{ user, authReady, isOwner, signInWithGoogle, logout, getIdToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
