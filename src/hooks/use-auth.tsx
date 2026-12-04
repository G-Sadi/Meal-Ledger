"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type ConfirmationResult,
  type User,
} from "firebase/auth";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { getFirebaseClients, isFirebaseConfigured } from "@/lib/firebase";
import {
  findPendingEmailInvites,
  findPendingManagerTransfers,
  findPendingPhoneInvites,
  joinMessByEmailInvite,
  joinMessByPhoneInvite,
  syncUserContactDirectory,
  timestampToMillis,
  upsertUserProfile,
} from "@/lib/firestore-service";
import { assertUserNotInMess } from "@/lib/mess-lock";
import { normalizePhoneNumber } from "@/lib/phone";
import type {
  AuthPortalMode,
  EmailInvite,
  ManagerTransfer,
  PhoneInvite,
  UserMessRef,
} from "@/types/mess";

export type AppMode = "loading" | "auth" | "live" | "demo";

const PORTAL_STORAGE_KEY = "messledger_auth_portal";
const portalListeners = new Set<() => void>();

function subscribeAuthPortal(listener: () => void): () => void {
  portalListeners.add(listener);
  return () => {
    portalListeners.delete(listener);
  };
}

function getStoredAuthPortal(): AuthPortalMode {
  if (typeof window === "undefined") return "manager";
  const val = window.sessionStorage.getItem(PORTAL_STORAGE_KEY);
  return val === "member" ? "member" : "manager";
}

function writeStoredAuthPortal(next: AuthPortalMode) {
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(PORTAL_STORAGE_KEY, next);
  }
  portalListeners.forEach((l) => l());
}

interface AuthContextValue {
  mode: AppMode;
  firebaseConfigured: boolean;
  user: User | null;
  authPortal: AuthPortalMode;
  setAuthPortal: (portal: AuthPortalMode) => void;
  demoActorRole: "manager" | "member";
  setDemoActorRole: (role: "manager" | "member") => void;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  messRefs: UserMessRef[];
  activeMessId: string | null;
  profileLoaded: boolean;
  pendingEmailInvites: EmailInvite[];
  pendingPhoneInvites: PhoneInvite[];
  pendingManagerTransfers: ManagerTransfer[];
  refreshPendingTransfers: () => Promise<void>;
  phoneOtpPending: boolean;
  pendingPhoneE164: string | null;
  sendPhoneOtp: (
    rawPhone: string,
    recaptchaContainerId?: string,
  ) => Promise<boolean>;
  verifyPhoneOtp: (code: string, fullName?: string) => Promise<boolean>;
  resetPhoneAuth: () => void;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    name: string,
    email: string,
    password: string,
  ) => Promise<void>;
  acceptEmailInvite: (invite: EmailInvite) => Promise<void>;
  acceptPhoneInvite: (invite: PhoneInvite) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(error: unknown): string {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code)
      : "";

  switch (code) {
    case "auth/unauthorized-domain":
      return "This domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains.";
    case "auth/popup-closed-by-user":
      return "Sign-in popup was closed before completing authentication.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password. Please check your credentials.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/invalid-phone-number":
    case "auth/missing-phone-number":
      return "Enter a valid phone number in international format (e.g. +8801712345678).";
    case "auth/invalid-verification-code":
      return "The 6-digit OTP verification code is incorrect. Please check and try again.";
    case "auth/code-expired":
    case "auth/session-expired":
      return "Your OTP verification code expired. Request a new code.";
    case "auth/too-many-requests":
      return "Too many SMS verification attempts. Please wait a few minutes and try again.";
    case "auth/quota-exceeded":
      return "SMS quota reached on this Firebase project. Try Firebase Console test numbers or Email login.";
    case "auth/captcha-check-failed":
      return "reCAPTCHA verification failed. Refresh the page and try again.";
    case "auth/operation-not-allowed":
      return "Phone sign-in is not enabled in Firebase Console → Authentication → Sign-in method.";
    default:
      return error instanceof Error
        ? error.message
        : "Authentication failed. Please try again.";
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const firebaseConfigured = isFirebaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseConfigured);
  const [isDemo, setIsDemo] = useState(!firebaseConfigured);
  const authPortal = useSyncExternalStore(
    subscribeAuthPortal,
    getStoredAuthPortal,
    () => "manager" as AuthPortalMode,
  );
  const setAuthPortal = useCallback((portal: AuthPortalMode) => {
    writeStoredAuthPortal(portal);
  }, []);
  const [demoActorRole, setDemoActorRole] = useState<"manager" | "member">(
    "manager",
  );
  const [messRefs, setMessRefs] = useState<UserMessRef[]>([]);
  const [activeMessId, setActiveMessId] = useState<string | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(!firebaseConfigured);
  const prevSyncedContactMessRef = useRef<{
    uid: string;
    activeMessId: string | null;
  } | null>(null);
  const [pendingEmailInvites, setPendingEmailInvites] = useState<EmailInvite[]>(
    [],
  );
  const [pendingPhoneInvites, setPendingPhoneInvites] = useState<PhoneInvite[]>(
    [],
  );
  const [pendingManagerTransfers, setPendingManagerTransfers] = useState<
    ManagerTransfer[]
  >([]);
  const [phoneOtpPending, setPhoneOtpPending] = useState(false);
  const [pendingPhoneE164, setPendingPhoneE164] = useState<string | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearRecaptcha = useCallback(() => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore already-disposed reCAPTCHA instances
      }
      recaptchaRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearRecaptcha();
    };
  }, [clearRecaptcha]);

  useEffect(() => {
    const clients = getFirebaseClients();
    if (!clients) {
      return;
    }

    const unsub = onAuthStateChanged(clients.auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setIsDemo(false);
        setProfileLoaded(false);
        prevSyncedContactMessRef.current = null;
        if (typeof window !== "undefined") {
          window.localStorage.setItem("messledger_has_account", "1");
        }
        void upsertUserProfile(clients.db, {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          phoneNumber: firebaseUser.phoneNumber,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL,
        });
        if (firebaseUser.email && firebaseUser.emailVerified) {
          void findPendingEmailInvites(clients.db, firebaseUser.email)
            .then(setPendingEmailInvites)
            .catch(() => setPendingEmailInvites([]));
        } else {
          setPendingEmailInvites([]);
        }
        if (firebaseUser.phoneNumber) {
          void findPendingPhoneInvites(clients.db, firebaseUser.phoneNumber)
            .then(setPendingPhoneInvites)
            .catch(() => setPendingPhoneInvites([]));
        } else {
          setPendingPhoneInvites([]);
        }
        void findPendingManagerTransfers(clients.db, {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          emailVerified: firebaseUser.emailVerified,
          phoneNumber: firebaseUser.phoneNumber,
        })
          .then(setPendingManagerTransfers)
          .catch(() => setPendingManagerTransfers([]));
      } else {
        setMessRefs([]);
        setActiveMessId(null);
        setProfileLoaded(true);
        prevSyncedContactMessRef.current = null;
        setPendingEmailInvites([]);
        setPendingPhoneInvites([]);
        setPendingManagerTransfers([]);
      }
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    const clients = getFirebaseClients();
    if (!clients || !user) return;

    const unsubProfile = onSnapshot(
      doc(clients.db, "users", user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const nextActiveMessId =
            typeof data.activeMessId === "string" ? data.activeMessId : null;
          setActiveMessId(nextActiveMessId);
          setProfileLoaded(true);

          const prevSync = prevSyncedContactMessRef.current;
          if (
            !prevSync ||
            prevSync.uid !== user.uid ||
            prevSync.activeMessId !== nextActiveMessId
          ) {
            prevSyncedContactMessRef.current = {
              uid: user.uid,
              activeMessId: nextActiveMessId,
            };
            const resolvedName =
              typeof data.displayName === "string" && data.displayName.trim()
                ? data.displayName.trim()
                : user.displayName || user.email?.split("@")[0] || "Mess User";
            const resolvedEmail =
              typeof data.email === "string" ? data.email : user.email;
            const resolvedPhone =
              typeof data.phoneNumber === "string"
                ? data.phoneNumber
                : user.phoneNumber;
            void syncUserContactDirectory(clients.db, {
              uid: user.uid,
              displayName: resolvedName,
              email: resolvedEmail,
              phoneNumber: resolvedPhone,
              activeMessId: nextActiveMessId,
            }).catch(() => {});
          }
        } else {
          setActiveMessId(null);
          setProfileLoaded(true);
        }
      },
      () => {
        setProfileLoaded(true);
      },
    );

    const unsubRefs = onSnapshot(
      collection(clients.db, "users", user.uid, "messRefs"),
      (snap) => {
        const list: UserMessRef[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            messId: String(data.messId ?? d.id),
            messName: String(data.messName ?? "Mess"),
            role: data.role === "manager" ? "manager" : "member",
            joinedAt: timestampToMillis(data.joinedAt),
          };
        });
        list.sort((a, b) => b.joinedAt - a.joinedAt);
        setMessRefs(list);
      },
    );

    return () => {
      unsubProfile();
      unsubRefs();
    };
  }, [user]);

  const enterDemoMode = useCallback(() => {
    setAuthError(null);
    setIsDemo(true);
  }, []);

  const exitDemoMode = useCallback(() => {
    setIsDemo(false);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const clients = getFirebaseClients();
    if (!clients) {
      setAuthError("Firebase environment keys are not configured yet.");
      return;
    }
    setAuthError(null);
    try {
      await signInWithPopup(clients.auth, clients.googleProvider);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    }
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const clients = getFirebaseClients();
      if (!clients) {
        setAuthError("Firebase environment keys are not configured yet.");
        return;
      }
      setAuthError(null);
      try {
        await signInWithEmailAndPassword(clients.auth, email.trim(), password);
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
      }
    },
    [],
  );

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const clients = getFirebaseClients();
      if (!clients) {
        setAuthError("Firebase environment keys are not configured yet.");
        return;
      }
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(
          clients.auth,
          email.trim(),
          password,
        );
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
        await upsertUserProfile(clients.db, {
          uid: cred.user.uid,
          email: cred.user.email,
          phoneNumber: cred.user.phoneNumber,
          displayName: name.trim() || cred.user.email,
          photoURL: cred.user.photoURL,
        });
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
      }
    },
    [],
  );

  const sendPhoneOtp = useCallback(
    async (
      rawPhone: string,
      recaptchaContainerId = "recaptcha-container",
    ): Promise<boolean> => {
      const clients = getFirebaseClients();
      if (!clients) {
        setAuthError("Firebase environment keys are not configured yet.");
        return false;
      }
      const normalized = normalizePhoneNumber(rawPhone);
      if (!normalized) {
        setAuthError(
          "Enter a valid phone number (e.g. 01712345678 or +8801712345678).",
        );
        return false;
      }

      setAuthError(null);
      clearRecaptcha();
      try {
        const verifier = new RecaptchaVerifier(
          clients.auth,
          recaptchaContainerId,
          { size: "invisible" },
        );
        recaptchaRef.current = verifier;
        const result = await signInWithPhoneNumber(
          clients.auth,
          normalized,
          verifier,
        );
        confirmationRef.current = result;
        setPendingPhoneE164(normalized);
        setPhoneOtpPending(true);
        return true;
      } catch (err) {
        clearRecaptcha();
        setAuthError(formatFirebaseAuthError(err));
        return false;
      }
    },
    [clearRecaptcha],
  );

  const verifyPhoneOtp = useCallback(
    async (code: string, fullName?: string): Promise<boolean> => {
      const clients = getFirebaseClients();
      if (!clients) {
        setAuthError("Firebase environment keys are not configured yet.");
        return false;
      }
      const confirmation = confirmationRef.current;
      if (!confirmation) {
        setAuthError("Request an OTP code first before verifying.");
        return false;
      }
      const cleanCode = code.trim();
      if (!/^\d{6}$/.test(cleanCode)) {
        setAuthError("Enter the 6-digit numeric OTP verification code.");
        return false;
      }

      setAuthError(null);
      try {
        const cred = await confirmation.confirm(cleanCode);
        const trimmedName = fullName?.trim();
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName });
        }
        await upsertUserProfile(clients.db, {
          uid: cred.user.uid,
          email: cred.user.email,
          phoneNumber: cred.user.phoneNumber ?? pendingPhoneE164,
          displayName: trimmedName || cred.user.displayName,
          photoURL: cred.user.photoURL,
        });
        confirmationRef.current = null;
        clearRecaptcha();
        setPendingPhoneE164(null);
        setPhoneOtpPending(false);
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      }
    },
    [clearRecaptcha, pendingPhoneE164],
  );

  const resetPhoneAuth = useCallback(() => {
    confirmationRef.current = null;
    clearRecaptcha();
    setPendingPhoneE164(null);
    setPhoneOtpPending(false);
    setAuthError(null);
  }, [clearRecaptcha]);

  const refreshPendingTransfers = useCallback(async () => {
    const clients = getFirebaseClients();
    if (!clients || !user) {
      setPendingManagerTransfers([]);
      return;
    }
    try {
      const list = await findPendingManagerTransfers(clients.db, {
        uid: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        phoneNumber: user.phoneNumber,
      });
      setPendingManagerTransfers(list);
    } catch {
      setPendingManagerTransfers([]);
    }
  }, [user]);

  const acceptEmailInvite = useCallback(
    async (invite: EmailInvite) => {
      const clients = getFirebaseClients();
      if (!clients || !user) return;
      const activeName =
        messRefs.find((r) => r.messId === activeMessId)?.messName ?? null;
      const check = assertUserNotInMess({
        activeMessId,
        activeMessName: activeName,
        actionLabel: "accept an email Mess invite",
      });
      if (!check.ok) {
        throw new Error(check.reason);
      }
      await joinMessByEmailInvite(clients.db, {
        uid: user.uid,
        displayName:
          user.displayName || user.email?.split("@")[0] || "Mess Member",
        invite,
      });
      setPendingEmailInvites((prev) =>
        prev.filter((item) => item.messId !== invite.messId),
      );
    },
    [activeMessId, messRefs, user],
  );

  const acceptPhoneInvite = useCallback(
    async (invite: PhoneInvite) => {
      const clients = getFirebaseClients();
      if (!clients || !user) return;
      const activeName =
        messRefs.find((r) => r.messId === activeMessId)?.messName ?? null;
      const check = assertUserNotInMess({
        activeMessId,
        activeMessName: activeName,
        actionLabel: "accept a phone Mess invite",
      });
      if (!check.ok) {
        throw new Error(check.reason);
      }
      await joinMessByPhoneInvite(clients.db, {
        uid: user.uid,
        displayName:
          user.displayName || user.email?.split("@")[0] || "Mess Member",
        invite,
      });
      setPendingPhoneInvites((prev) =>
        prev.filter((item) => item.messId !== invite.messId),
      );
    },
    [activeMessId, messRefs, user],
  );

  const signOut = useCallback(async () => {
    const clients = getFirebaseClients();
    confirmationRef.current = null;
    clearRecaptcha();
    setPendingPhoneE164(null);
    setPhoneOtpPending(false);
    if (clients && user) {
      await firebaseSignOut(clients.auth);
    }
    setIsDemo(false);
  }, [clearRecaptcha, user]);

  const mode: AppMode = !authReady
    ? "loading"
    : user
      ? "live"
      : isDemo
        ? "demo"
        : "auth";

  return (
    <AuthContext.Provider
      value={{
        mode,
        firebaseConfigured,
        user,
        authPortal,
        setAuthPortal,
        demoActorRole,
        setDemoActorRole,
        enterDemoMode,
        exitDemoMode,
        messRefs,
        activeMessId,
        profileLoaded,
        pendingEmailInvites: activeMessId ? [] : pendingEmailInvites,
        pendingPhoneInvites: activeMessId ? [] : pendingPhoneInvites,
        pendingManagerTransfers,
        refreshPendingTransfers,
        phoneOtpPending,
        pendingPhoneE164,
        sendPhoneOtp,
        verifyPhoneOtp,
        resetPhoneAuth,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        acceptEmailInvite,
        acceptPhoneInvite,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
