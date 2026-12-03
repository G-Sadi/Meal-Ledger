"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  KeyRound,
  LogIn,
  MailCheck,
  Play,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/use-auth";
import { useMessWorkspace } from "@/hooks/use-mess-workspace";
import { CURRENCY_OPTIONS, createMessSchema, joinInviteSchema } from "@/lib/schemas";
import type { CurrencySymbol } from "@/types/mess";

export function AuthScreen() {
  const {
    firebaseConfigured,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    enterDemoMode,
  } = useAuth();

  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (tab === "signin") {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(name, email, password);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-md">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            MessLedger
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Transparent 31-day meal matrix, live meal rate & bazar ledger
          </p>
        </div>

        <Card className="p-6">
          {!firebaseConfigured ? (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
              Firebase keys are not set in <code>.env.local</code> yet. Launch
              the <strong>Interactive Demo Sandbox</strong> below or add your
              Firebase Web App keys to enable live Google/Email auth.
            </div>
          ) : null}

          <div className="space-y-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={!firebaseConfigured}
              onClick={() => void signInWithGoogle()}
            >
              <LogIn className="h-4 w-4 text-indigo-500" />
              Continue with Google
            </Button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="mx-3 shrink text-[11px] font-medium uppercase text-slate-400">
                or email
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setTab("signin");
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  tab === "signin"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-500"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setTab("signup");
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  tab === "signup"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-500"
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              {tab === "signup" ? (
                <div>
                  <Label htmlFor="auth-name">Full Name</Label>
                  <Input
                    id="auth-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sadi"
                    className="mt-1"
                    required
                  />
                </div>
              ) : null}

              <div>
                <Label htmlFor="auth-email">Email</Label>
                <Input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1"
                  required
                />
              </div>

              <div>
                <Label htmlFor="auth-password">Password</Label>
                <Input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1"
                  required
                />
              </div>

              {authError ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                  {authError}
                </p>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={!firebaseConfigured || loading}
              >
                {loading
                  ? "Authenticating..."
                  : tab === "signin"
                    ? "Sign In"
                    : "Create Account"}
              </Button>
            </form>
          </div>
        </Card>

        <Card className="border-indigo-200/80 bg-indigo-50/40 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/20">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Sparkles className="h-4 w-4 text-indigo-500" />
                Interactive Demo Sandbox
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Try the live 31-day matrix, charts & CSV importer instantly.
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={enterDemoMode}>
              <Play className="h-3.5 w-3.5" />
              Launch Demo
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function MessOnboardingScreen() {
  const { user, pendingEmailInvites, acceptEmailInvite, signOut, enterDemoMode } =
    useAuth();
  const { createMess, joinByInviteCode } = useMessWorkspace();

  const [mode, setMode] = useState<"create" | "join">("create");
  const [messName, setMessName] = useState("");
  const [currency, setCurrency] = useState<CurrencySymbol>("৳");
  const [membersText, setMembersText] = useState("Sadi, Rafiq, Tanvir");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const initialMembers = membersText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed = createMessSchema.safeParse({
      name: messName,
      currency,
      initialMembers,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid mess details");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createMess({
        name: parsed.data.name,
        currency: parsed.data.currency,
        initialMemberNames: parsed.data.initialMembers,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create mess");
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = joinInviteSchema.safeParse({ inviteCode });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid invite code");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await joinByInviteCode(parsed.data.inviteCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join mess");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <Badge tone="indigo">Signed in as {user?.email}</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Welcome to MessLedger
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Create a new Mess as Manager or join an existing one as Member.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            Sign Out
          </Button>
        </div>

        {pendingEmailInvites.length > 0 ? (
          <Card className="border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              <MailCheck className="h-4 w-4" />
              Pending Email Invitations
            </div>
            <div className="mt-2 space-y-2">
              {pendingEmailInvites.map((inv) => (
                <div
                  key={inv.messId}
                  className="flex items-center justify-between rounded-xl border border-emerald-200 bg-white px-3 py-2 dark:border-emerald-900 dark:bg-slate-900"
                >
                  <div>
                    <div className="text-sm font-semibold">{inv.messName}</div>
                    <div className="text-xs text-slate-500">
                      Linked member row: {inv.memberId}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="emerald"
                    onClick={() => void acceptEmailInvite(inv)}
                  >
                    Join Mess
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        ) : null}

        <Card className="p-6">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("create");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === "create"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-500"
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Create Mess (Manager)
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("join");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === "join"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-500"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Join via Code (Member)
            </button>
          </div>

          {mode === "create" ? (
            <form
              onSubmit={(e) => void handleCreate(e)}
              className="mt-5 space-y-4"
            >
              <div>
                <Label htmlFor="new-mess-name">Mess / Apartment Name</Label>
                <Input
                  id="new-mess-name"
                  placeholder="e.g. GreenView Mess • Apt 4B"
                  value={messName}
                  onChange={(e) => setMessName(e.target.value)}
                  className="mt-1"
                  required
                />
              </div>

              <div>
                <Label htmlFor="new-mess-currency">Currency</Label>
                <select
                  id="new-mess-currency"
                  value={currency}
                  onChange={(e) =>
                    setCurrency(e.target.value as CurrencySymbol)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label htmlFor="initial-members">
                  Starter Member Names (comma separated)
                </Label>
                <Input
                  id="initial-members"
                  placeholder="Sadi, Rafiq, Tanvir"
                  value={membersText}
                  onChange={(e) => setMembersText(e.target.value)}
                  className="mt-1"
                />
              </div>

              {error ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={submitting}
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting ? "Creating Mess..." : "Create Mess as Manager"}
              </Button>
            </form>
          ) : (
            <form
              onSubmit={(e) => void handleJoin(e)}
              className="mt-5 space-y-4"
            >
              <div>
                <Label htmlFor="join-invite-code">Mess Invite Code</Label>
                <Input
                  id="join-invite-code"
                  placeholder="e.g. ML-4B2026"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  className="mt-1 font-mono uppercase tracking-widest"
                  required
                />
              </div>

              {error ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? "Joining..." : "Join Mess (Read-Only Member)"}
              </Button>
            </form>
          )}
        </Card>

        <div className="text-center">
          <button
            type="button"
            onClick={enterDemoMode}
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Or open the Interactive Demo Sandbox without modifying live data →
          </button>
        </div>
      </div>
    </div>
  );
}
