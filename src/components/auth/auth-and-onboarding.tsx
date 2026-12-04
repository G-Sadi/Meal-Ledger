"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Crown,
  KeyRound,
  LogIn,
  Mail,
  MailCheck,
  Phone,
  Play,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCheck,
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
import { maskPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import {
  CURRENCY_OPTIONS,
  createMessSchema,
  handoverCodeSchema,
  joinInviteSchema,
} from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type { CurrencySymbol, ManagerTransfer } from "@/types/mess";

export function AuthScreen() {
  const {
    firebaseConfigured,
    authPortal,
    setAuthPortal,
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
    enterDemoMode,
  } = useAuth();

  const [authMethod, setAuthMethod] = useState<"phone" | "email">("phone");
  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const normalizedPhonePreview = phoneInput.trim()
    ? normalizePhoneNumber(phoneInput)
    : null;

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handlePortalSwitch = (next: "manager" | "member") => {
    setAuthPortal(next);
    clearAuthError();
    resetPhoneAuth();
    setOtpCode("");
    setResendCooldown(0);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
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

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const ok = await sendPhoneOtp(phoneInput, "recaptcha-container");
      if (ok) {
        setResendCooldown(60);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await verifyPhoneOtp(otpCode, tab === "signup" ? name : undefined);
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
            Transparent 31-day meal matrix, live meal rate & monthly rotation
          </p>
        </div>

        {/* Dual-Portal Selector: Manager Login vs. Member Login */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handlePortalSwitch("manager")}
            className={cn(
              "rounded-2xl border p-3.5 text-left transition cursor-pointer",
              authPortal === "manager"
                ? "border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-950/40"
                : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70",
            )}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <Crown className="h-3.5 w-3.5" />
              </span>
              {authPortal === "manager" ? (
                <Badge tone="indigo">Selected</Badge>
              ) : null}
            </div>
            <div className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              Manager Login
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Manage meals, bazar, deposits, bills & nominate next Manager.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handlePortalSwitch("member")}
            className={cn(
              "rounded-2xl border p-3.5 text-left transition cursor-pointer",
              authPortal === "member"
                ? "border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/20 dark:border-emerald-400 dark:bg-emerald-950/40"
                : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70",
            )}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <UserCheck className="h-3.5 w-3.5" />
              </span>
              {authPortal === "member" ? (
                <Badge tone="emerald">Selected</Badge>
              ) : null}
            </div>
            <div className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              Member Login
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              View live meal ledger, deposits, bazar feed & daily balance.
            </p>
          </button>
        </div>

        <Card className="p-6">
          {!firebaseConfigured ? (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
              Firebase keys are not set in <code>.env.local</code> yet. Launch
              the <strong>Interactive Demo Sandbox</strong> below or add your
              Firebase Web App keys to enable live Phone OTP, Email & Google
              auth.
            </div>
          ) : null}

          {authPortal === "manager" ? (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/60 px-3 py-2 text-[11px] text-indigo-800 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-300">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>Manager Governance:</strong> Joining an existing Mess as
                Manager requires an active assignment or explicit Promotion
                Invite from the current Manager.
              </span>
            </div>
          ) : null}

          <div className="space-y-4">
            {/* Sign In vs Create Account */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setTab("signin");
                }}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer",
                  tab === "signin"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-500",
                )}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setTab("signup");
                }}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer",
                  tab === "signup"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-500",
                )}
              >
                Create Account
              </button>
            </div>

            {/* Method Toggle: Phone OTP vs Email/Google */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setAuthMethod("phone");
                }}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition cursor-pointer",
                  authMethod === "phone"
                    ? "border-slate-900 bg-slate-900 text-white dark:border-indigo-500 dark:bg-indigo-500"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
                )}
              >
                <Smartphone className="h-3.5 w-3.5" />
                Phone (OTP)
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  resetPhoneAuth();
                  setAuthMethod("email");
                }}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition cursor-pointer",
                  authMethod === "email"
                    ? "border-slate-900 bg-slate-900 text-white dark:border-indigo-500 dark:bg-indigo-500"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
                )}
              >
                <Mail className="h-3.5 w-3.5" />
                Email / Google
              </button>
            </div>

            {authMethod === "phone" ? (
              !phoneOtpPending ? (
                <form
                  onSubmit={(e) => void handleSendOtp(e)}
                  className="space-y-3"
                >
                  {tab === "signup" ? (
                    <div>
                      <Label htmlFor="phone-auth-name">Full Name</Label>
                      <Input
                        id="phone-auth-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Rafiq Ahmed"
                        className="mt-1"
                        required
                      />
                    </div>
                  ) : null}

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="auth-phone">Phone Number</Label>
                      {normalizedPhonePreview ? (
                        <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          E.164: {normalizedPhonePreview}
                        </span>
                      ) : null}
                    </div>
                    <Input
                      id="auth-phone"
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="01712345678 or +8801712345678"
                      className="mt-1 font-mono"
                      required
                    />
                    <p className="mt-1 text-[11px] text-slate-400">
                      Local 11-digit BD numbers auto-normalize to +880. Or enter
                      any +country code.
                    </p>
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
                    <Phone className="h-4 w-4" />
                    {loading
                      ? "Sending OTP..."
                      : tab === "signup"
                        ? "Send OTP & Create Account"
                        : "Send 6-Digit OTP"}
                  </Button>
                </form>
              ) : (
                <form
                  onSubmit={(e) => void handleVerifyOtp(e)}
                  className="space-y-3"
                >
                  <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                    <span>
                      OTP sent to{" "}
                      <strong className="font-mono">
                        {pendingPhoneE164 ?? phoneInput}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        resetPhoneAuth();
                        setOtpCode("");
                        setResendCooldown(0);
                      }}
                      className="font-semibold underline hover:no-underline cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  {tab === "signup" ? (
                    <div>
                      <Label htmlFor="otp-auth-name">Full Name</Label>
                      <Input
                        id="otp-auth-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Rafiq Ahmed"
                        className="mt-1"
                        required
                      />
                    </div>
                  ) : null}

                  <div>
                    <Label htmlFor="auth-otp-code">6-Digit OTP Code</Label>
                    <Input
                      id="auth-otp-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) =>
                        setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                      }
                      placeholder="123456"
                      className="mt-1 text-center font-mono text-lg tracking-[0.4em]"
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
                    disabled={
                      !firebaseConfigured || loading || otpCode.length !== 6
                    }
                  >
                    {loading
                      ? "Verifying OTP..."
                      : tab === "signup"
                        ? "Verify OTP & Create Account"
                        : "Verify OTP & Sign In"}
                  </Button>

                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="text-slate-500">Didn&apos;t receive SMS?</span>
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || loading}
                      onClick={() => void handleSendOtp()}
                      className="font-semibold text-indigo-600 disabled:text-slate-400 hover:underline dark:text-indigo-400 cursor-pointer"
                    >
                      {resendCooldown > 0
                        ? `Resend OTP in ${resendCooldown}s`
                        : "Resend OTP"}
                    </button>
                  </div>
                </form>
              )
            ) : (
              <div className="space-y-3">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={!firebaseConfigured}
                  onClick={() => void signInWithGoogle()}
                >
                  <LogIn className="h-4 w-4 text-indigo-500" />
                  Continue with Google ({authPortal === "manager" ? "Manager" : "Member"})
                </Button>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  <span className="mx-3 shrink text-[11px] font-medium uppercase text-slate-400">
                    or email & password
                  </span>
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                </div>

                <form
                  onSubmit={(e) => void handleEmailSubmit(e)}
                  className="space-y-3"
                >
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
                        ? `Sign In as ${authPortal === "manager" ? "Manager" : "Member"}`
                        : "Create Account"}
                  </Button>
                </form>
              </div>
            )}

            {/* Invisible Firebase reCAPTCHA mount container */}
            <div id="recaptcha-container" />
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
                Test the 31-day matrix, live meal rate & Manager handover flow.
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

function PendingTransfersPanel({
  transfers,
  onAccept,
  onAcceptByCode,
}: {
  transfers: ManagerTransfer[];
  onAccept: (transfer: ManagerTransfer) => Promise<boolean>;
  onAcceptByCode: (code: string) => Promise<boolean>;
}) {
  const [handoverCode, setHandoverCode] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = handoverCodeSchema.safeParse({ handoverCode });
    if (!parsed.success) {
      setCodeError(parsed.error.issues[0]?.message ?? "Invalid handover code");
      return;
    }
    setCodeError(null);
    setSubmittingId("code");
    try {
      const ok = await onAcceptByCode(parsed.data.handoverCode);
      if (ok) setHandoverCode("");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <Card className="border-indigo-300 bg-indigo-50/70 p-4 dark:border-indigo-800/80 dark:bg-indigo-950/40">
      <div className="flex items-center gap-2 text-sm font-bold text-indigo-900 dark:text-indigo-200">
        <Crown className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        Accept Manager Role Promotion
      </div>
      <p className="mt-1 text-xs text-indigo-800/90 dark:text-indigo-300">
        Accepting transfers full Manager authority to you and atomically demotes
        the previous Manager to Read-Only Member.
      </p>

      {transfers.length > 0 ? (
        <div className="mt-3 space-y-2">
          {transfers.map((tr) => (
            <div
              key={`${tr.messId}:${tr.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-2.5 dark:border-indigo-900 dark:bg-slate-900"
            >
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {tr.messName}
                </div>
                <div className="text-xs text-slate-500">
                  Nominated by <strong>{tr.fromName}</strong> • Effective month{" "}
                  <span className="font-mono font-semibold">
                    {tr.targetMonthKey}
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                variant="primary"
                disabled={submittingId !== null}
                onClick={async () => {
                  setSubmittingId(tr.id);
                  try {
                    await onAccept(tr);
                  } finally {
                    setSubmittingId(null);
                  }
                }}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {submittingId === tr.id ? "Promoting..." : "Accept Promotion"}
              </Button>
            </div>
          ))}
        </div>
      ) : null}

      <form
        onSubmit={(e) => void handleCodeSubmit(e)}
        className="mt-3 flex flex-wrap items-center gap-2 border-t border-indigo-200/70 pt-3 dark:border-indigo-900/50"
      >
        <Input
          value={handoverCode}
          onChange={(e) => setHandoverCode(e.target.value.toUpperCase())}
          placeholder="Or enter handover code (e.g. HM-XXXXXX)"
          className="flex-1 font-mono text-xs uppercase tracking-wider"
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          disabled={submittingId !== null || !handoverCode.trim()}
        >
          {submittingId === "code" ? "Verifying..." : "Accept Code"}
        </Button>
        {codeError ? (
          <p className="w-full text-xs text-rose-600">{codeError}</p>
        ) : null}
      </form>
    </Card>
  );
}

export function ManagerPortalGuardScreen() {
  const { user, messRefs, pendingManagerTransfers, setAuthPortal, signOut } =
    useAuth();
  const {
    mess,
    switchActiveMess,
    createMess,
    acceptTransfer,
    acceptTransferByCode,
  } = useMessWorkspace();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [messName, setMessName] = useState("");
  const [currency, setCurrency] = useState<CurrencySymbol>("৳");
  const [membersText, setMembersText] = useState(
    user?.displayName?.trim() || "Manager, Member 2",
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const managedOtherMess = messRefs.find((r) => r.role === "manager");
  const userIdentity =
    user?.email ||
    (user?.phoneNumber ? maskPhoneNumber(user.phoneNumber) : user?.displayName) ||
    "Signed-in user";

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

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-lg space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Badge tone="indigo">{userIdentity}</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Manager Portal Access Check
            </h1>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            Sign Out
          </Button>
        </div>

        <PendingTransfersPanel
          transfers={pendingManagerTransfers}
          onAccept={acceptTransfer}
          onAcceptByCode={acceptTransferByCode}
        />

        <Card className="border-amber-200/90 p-5 dark:border-amber-900/60">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Read-Only Member Access on {mess?.name ?? "Your Mess"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Only the current Manager can promote/invite you as Manager. You
                currently have Read-Only Member access.
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {managedOtherMess ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => void switchActiveMess(managedOtherMess.messId)}
              >
                <Crown className="h-3.5 w-3.5" />
                Open Managed Mess ({managedOtherMess.messName})
              </Button>
            ) : null}

            <Button
              variant="emerald"
              size="sm"
              onClick={() => setAuthPortal("member")}
            >
              <ArrowRight className="h-3.5 w-3.5" />
              Continue as Read-Only Member
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowCreateForm((v) => !v)}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              {showCreateForm ? "Hide Create Form" : "Create a New Mess"}
            </Button>
          </div>

          {showCreateForm ? (
            <form
              onSubmit={(e) => void handleCreate(e)}
              className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <AlertTriangle className="h-3.5 w-3.5 text-indigo-500" />
                Become initial Manager of a brand-new Mess Workspace
              </div>
              <div>
                <Label htmlFor="guard-mess-name">Mess / Apartment Name</Label>
                <Input
                  id="guard-mess-name"
                  value={messName}
                  onChange={(e) => setMessName(e.target.value)}
                  placeholder="e.g. Banani Apt 5A"
                  className="mt-1"
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label htmlFor="guard-currency">Currency</Label>
                  <select
                    id="guard-currency"
                    value={currency}
                    onChange={(e) =>
                      setCurrency(e.target.value as CurrencySymbol)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm dark:border-slate-800 dark:bg-slate-950"
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <Label htmlFor="guard-members">Starter Members</Label>
                  <Input
                    id="guard-members"
                    value={membersText}
                    onChange={(e) => setMembersText(e.target.value)}
                    className="mt-1"
                  />
                </div>
              </div>
              {error ? (
                <p className="text-xs text-rose-600">{error}</p>
              ) : null}
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? "Creating..." : "Create New Mess as Manager"}
              </Button>
            </form>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

export function MessOnboardingScreen() {
  const {
    user,
    authPortal,
    pendingEmailInvites,
    pendingPhoneInvites,
    pendingManagerTransfers,
    acceptEmailInvite,
    acceptPhoneInvite,
    signOut,
    enterDemoMode,
  } = useAuth();
  const {
    createMess,
    joinByInviteCode,
    acceptTransfer,
    acceptTransferByCode,
  } = useMessWorkspace();

  const [mode, setMode] = useState<"create" | "join">(
    authPortal === "member" ? "join" : "create",
  );
  const [messName, setMessName] = useState("");
  const [currency, setCurrency] = useState<CurrencySymbol>("৳");
  const [membersText, setMembersText] = useState("Sadi, Rafiq, Tanvir");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const identityLabel =
    user?.email ||
    (user?.phoneNumber ? maskPhoneNumber(user.phoneNumber) : user?.displayName) ||
    "Member";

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
            <Badge tone="indigo">Signed in as {identityLabel}</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Welcome to MessLedger
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {authPortal === "manager"
                ? "Create a new Mess as Manager or accept a Manager Promotion invite."
                : "Join an existing Mess via invite code or create a new workspace."}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            Sign Out
          </Button>
        </div>

        {(pendingManagerTransfers.length > 0 || authPortal === "manager") ? (
          <PendingTransfersPanel
            transfers={pendingManagerTransfers}
            onAccept={acceptTransfer}
            onAcceptByCode={acceptTransferByCode}
          />
        ) : null}

        {pendingEmailInvites.length > 0 || pendingPhoneInvites.length > 0 ? (
          <Card className="border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              <MailCheck className="h-4 w-4" />
              Pending Member Invitations
            </div>
            <div className="mt-2 space-y-2">
              {pendingEmailInvites.map((inv) => (
                <div
                  key={`email-${inv.messId}`}
                  className="flex items-center justify-between rounded-xl border border-emerald-200 bg-white px-3 py-2 dark:border-emerald-900 dark:bg-slate-900"
                >
                  <div>
                    <div className="text-sm font-semibold">{inv.messName}</div>
                    <div className="text-xs text-slate-500">
                      Email invite • Linked row: {inv.memberId}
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
              {pendingPhoneInvites.map((inv) => (
                <div
                  key={`phone-${inv.messId}`}
                  className="flex items-center justify-between rounded-xl border border-emerald-200 bg-white px-3 py-2 dark:border-emerald-900 dark:bg-slate-900"
                >
                  <div>
                    <div className="text-sm font-semibold">{inv.messName}</div>
                    <div className="text-xs text-slate-500">
                      Phone invite • Linked row: {inv.memberId}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="emerald"
                    onClick={() => void acceptPhoneInvite(inv)}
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
