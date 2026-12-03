"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { getFirebaseClients, isFirebaseConfigured } from "@/lib/firebase";
import {
  findPendingEmailInvites,
  joinMessByEmailInvite,
  timestampToMillis,
  upsertUserProfile,
} from "@/lib/firestore-service";
import type { EmailInvite, UserMessRef } from "@/types/mess";

export type AppMode = "loading" | "auth" | "live" | "demo";

interface AuthContextValue {
  mode: AppMode;
  firebaseConfigured: boolean;
  user: User | null;
  demoActorRole: "manager" | "member";
  setDemoActorRole: (role: "manager" | "member") => void;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  messRefs: UserMessRef[];
  activeMessId: string | null;
  pendingEmailInvites: EmailInvite[];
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
  const [demoActorRole, setDemoActorRole] = useState<"manager" | "member">(
    "manager",
  );
  const [messRefs, setMessRefs] = useState<UserMessRef[]>([]);
  const [activeMessId, setActiveMessId] = useState<string | null>(null);
  const [pendingEmailInvites, setPendingEmailInvites] = useState<EmailInvite[]>(
    [],
  );
  const [authError, setAuthError] = useState<string | null>(null);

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
        void upsertUserProfile(clients.db, {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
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
      } else {
        setMessRefs([]);
        setActiveMessId(null);
        setPendingEmailInvites([]);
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
          setActiveMessId(
            typeof data.activeMessId === "string" ? data.activeMessId : null,
          );
        }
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
          displayName: name.trim() || cred.user.email,
          photoURL: cred.user.photoURL,
        });
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
      }
    },
    [],
  );

  const acceptEmailInvite = useCallback(
    async (invite: EmailInvite) => {
      const clients = getFirebaseClients();
      if (!clients || !user) return;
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
    [user],
  );

  const signOut = useCallback(async () => {
    const clients = getFirebaseClients();
    if (clients && user) {
      await firebaseSignOut(clients.auth);
    }
    setIsDemo(false);
  }, [user]);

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
        demoActorRole,
        setDemoActorRole,
        enterDemoMode,
        exitDemoMode,
        messRefs,
        activeMessId,
        pendingEmailInvites,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        acceptEmailInvite,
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
