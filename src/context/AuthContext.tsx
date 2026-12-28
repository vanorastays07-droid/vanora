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
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return result.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      const host = typeof window !== 'undefined' ? window.location.hostname : 'your domain';
      if (code === 'auth/unauthorized-domain') {
        throw new Error(
          `Domain "${host}" is not authorized in Firebase Authentication yet. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`
        );
      }
      if (code === 'auth/popup-blocked') {
        throw new Error(
          'Your browser blocked the Google sign-in popup. Please allow popups for this site and click Sign In again.'
        );
      }
      if (code === 'auth/popup-closed-by-user') {
        throw new Error(
          'The Google sign-in popup was closed before completing login. Please try again.'
        );
      }
      if (code === 'auth/cancelled-popup-request') {
        throw new Error(
          'A sign-in popup is already open or was interrupted. Please close any open login window and try again.'
        );
      }
      if (code === 'auth/operation-not-allowed') {
        throw new Error(
          'Google Sign-In is disabled for this Firebase project. Enable Google under Firebase Console → Authentication → Sign-in method.'
        );
      }
      if (code === 'auth/network-request-failed') {
        throw new Error(
          'Network error while connecting to Google Sign-In. Check your internet connection or browser blockers and try again.'
        );
      }
      const message = err instanceof Error ? err.message : 'Google sign-in failed.';
      throw new Error(code ? `${message} (${code})` : message);
    }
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
