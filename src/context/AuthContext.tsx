import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export type AuthStatus = 'loading' | 'signed-out' | 'authenticated' | 'unverified';

export interface VerificationState {
  email: string;
  sent: boolean;
  error: string | null;
  reason: 'registered' | 'unverified-login' | 'direct';
}

export type SignInOutcome =
  | { outcome: 'authenticated'; user: User }
  | { outcome: 'unverified'; email: string };

interface AuthContextValue {
  status: AuthStatus;
  firebaseUser: User | null;
  verificationState: VerificationState;
  setVerificationState: React.Dispatch<React.SetStateAction<VerificationState>>;
  signInWithEmail: (
    email: string,
    password: string,
    rememberMe: boolean
  ) => Promise<SignInOutcome>;
  registerWithEmail: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<VerificationState>;
  signInWithGoogle: () => Promise<SignInOutcome>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: (
    email: string,
    password: string
  ) => Promise<{ alreadyVerified: boolean; email: string }>;
  updateUserDisplayName: (fullName: string) => Promise<void>;
  profileVersion: number;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profileVersion, setProfileVersion] = useState(0);
  const [verificationState, setVerificationState] = useState<VerificationState>({
    email: '',
    sent: false,
    error: null,
    reason: 'direct',
  });

  // Guards transitional email/password signup/login verification checks so onAuthStateChanged
  // does not flash private routes or race while sending verification emails / signing out.
  const manualFlowActiveRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (manualFlowActiveRef.current) {
        return;
      }

      if (!fbUser) {
        setFirebaseUser(null);
        setStatus('signed-out');
        return;
      }

      if (fbUser.emailVerified) {
        setFirebaseUser(fbUser);
        setStatus('authenticated');
        return;
      }

      // Unverified email/password session restored or encountered outside active flow:
      // never grant dashboard access; sign out and surface verification screen.
      const unverifiedEmail = fbUser.email || '';
      setFirebaseUser(null);
      setStatus('unverified');
      setVerificationState((prev) => ({
        email: unverifiedEmail || prev.email,
        sent: prev.email === unverifiedEmail ? prev.sent : false,
        error: prev.error,
        reason: prev.reason === 'registered' ? 'registered' : 'unverified-login',
      }));
      void signOut(auth);
    });

    return () => unsubscribe();
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string, rememberMe: boolean): Promise<SignInOutcome> => {
      manualFlowActiveRef.current = true;
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await reload(cred.user);

        if (!cred.user.emailVerified) {
          const unverifiedEmail = cred.user.email || email;
          await signOut(auth);
          setFirebaseUser(null);
          setStatus('unverified');
          setVerificationState({
            email: unverifiedEmail,
            sent: false,
            error: null,
            reason: 'unverified-login',
          });
          return { outcome: 'unverified', email: unverifiedEmail };
        }

        setFirebaseUser(cred.user);
        setStatus('authenticated');
        return { outcome: 'authenticated', user: cred.user };
      } finally {
        manualFlowActiveRef.current = false;
      }
    },
    []
  );

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string): Promise<VerificationState> => {
      manualFlowActiveRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: fullName });

        let sent = false;
        let sendError: string | null = null;
        try {
          await sendEmailVerification(cred.user);
          sent = true;
        } catch {
          sendError =
            'Your account was created, but we could not send the verification email right now. Use Resend Verification Email below.';
        }

        await signOut(auth);
        setFirebaseUser(null);
        setStatus('unverified');

        const nextState: VerificationState = {
          email,
          sent,
          error: sendError,
          reason: 'registered',
        };
        setVerificationState(nextState);
        return nextState;
      } finally {
        manualFlowActiveRef.current = false;
      }
    },
    []
  );

  const signInWithGoogle = useCallback(async (): Promise<SignInOutcome> => {
    manualFlowActiveRef.current = true;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const googleUser = cred.user;

      if (!googleUser.emailVerified) {
        const unverifiedEmail = googleUser.email || '';
        await signOut(auth);
        setFirebaseUser(null);
        setStatus('unverified');
        setVerificationState({
          email: unverifiedEmail,
          sent: false,
          error: null,
          reason: 'unverified-login',
        });
        return { outcome: 'unverified', email: unverifiedEmail };
      }

      // Immediately synchronize verified Google user into AuthContext state so routing
      // transitions cleanly to the intended destination without bouncing back to /login.
      setFirebaseUser(googleUser);
      setStatus('authenticated');
      return { outcome: 'authenticated', user: googleUser };
    } finally {
      manualFlowActiveRef.current = false;
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<void> => {
    await sendPasswordResetEmail(auth, email);
  }, []);

  const resendVerificationEmail = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ alreadyVerified: boolean; email: string }> => {
      manualFlowActiveRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await reload(cred.user);

        if (cred.user.emailVerified) {
          await signOut(auth);
          setFirebaseUser(null);
          setStatus('signed-out');
          return { alreadyVerified: true, email: cred.user.email || email };
        }

        await sendEmailVerification(cred.user);
        await signOut(auth);
        setFirebaseUser(null);
        setStatus('unverified');
        setVerificationState({
          email,
          sent: true,
          error: null,
          reason: 'registered',
        });
        return { alreadyVerified: false, email };
      } finally {
        manualFlowActiveRef.current = false;
      }
    },
    []
  );

  const updateUserDisplayName = useCallback(async (fullName: string): Promise<void> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('Authentication required to update your profile.');
    }
    const cleanName = fullName.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      throw new Error('Full name must be at least 2 characters.');
    }
    await updateProfile(current, { displayName: cleanName });
    await reload(current);
    setFirebaseUser(auth.currentUser);
    setProfileVersion((v) => v + 1);
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    manualFlowActiveRef.current = false;
    await signOut(auth);
    setFirebaseUser(null);
    setStatus('signed-out');
    setVerificationState({
      email: '',
      sent: false,
      error: null,
      reason: 'direct',
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      firebaseUser,
      verificationState,
      setVerificationState,
      signInWithEmail,
      registerWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      updateUserDisplayName,
      profileVersion,
      logout,
    }),
    [
      status,
      firebaseUser,
      verificationState,
      signInWithEmail,
      registerWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      updateUserDisplayName,
      profileVersion,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
