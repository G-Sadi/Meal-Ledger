"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Crown,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  MailCheck,
  Phone,
  Play,
  PlusCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCheck,
  UserPlus,
  UtensilsCrossed,
  X,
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
import type { ParsedContactLookup } from "@/lib/contact-directory";
import { assertUserNotInMess, canAddRegisteredUserToMess } from "@/lib/mess-lock";
import { maskPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import {
  CURRENCY_OPTIONS,
  createMessSchema,
  handoverCodeSchema,
  joinInviteSchema,
} from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type {
  ContactDirectoryEntry,
  CurrencySymbol,
  InitialRoommateInput,
  ManagerTransfer,
} from "@/types/mess";

function subscribeHasAccount(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === "messledger_has_account") listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
  };
}

function getHasAccountSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem("messledger_has_account") === "1";
}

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

  const hasAccountHint = useSyncExternalStore(
    subscribeHasAccount,
    getHasAccountSnapshot,
    () => false,
  );
  const [authMethod, setAuthMethod] = useState<"phone" | "email">("phone");
  const [tabOverride, setTabOverride] = useState<"signin" | "signup" | null>(
    null,
  );
  const tab = tabOverride ?? (hasAccountHint ? "signin" : "signup");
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
            <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              {tab === "signup" ? (
                <span>
                  <strong>Step 1 — Register First:</strong> Create your personal
                  MessLedger account with Phone OTP, Email, or Google, then
                  create or join your Mess group.
                </span>
              ) : (
                <span>
                  <strong>Step 2 — Sign In:</strong> Open your Mess workspace.{" "}
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthError();
                      setTabOverride("signup");
                    }}
                    className="font-semibold text-indigo-600 underline hover:no-underline dark:text-indigo-400 cursor-pointer"
                  >
                    New here? Create an account first
                  </button>
                </span>
              )}
            </div>

            {/* Sign In vs Create Account */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setTabOverride("signup");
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
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setTabOverride("signin");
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
  lockedToMessId,
  onAccept,
  onAcceptByCode,
}: {
  transfers: ManagerTransfer[];
  lockedToMessId?: string | null;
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
          {transfers.map((tr) => {
            const blockedByOtherMess =
              Boolean(lockedToMessId) && tr.messId !== lockedToMessId;
            return (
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
                  {blockedByOtherMess ? (
                    <div className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      Leave your current Mess first before accepting promotion in
                      another Mess.
                    </div>
                  ) : null}
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={submittingId !== null || blockedByOtherMess}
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
            );
          })}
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
  const { user, activeMessId, pendingManagerTransfers, setAuthPortal, signOut } =
    useAuth();
  const { mess, acceptTransfer, acceptTransferByCode } = useMessWorkspace();

  const userIdentity =
    user?.email ||
    (user?.phoneNumber ? maskPhoneNumber(user.phoneNumber) : user?.displayName) ||
    "Signed-in user";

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
          lockedToMessId={activeMessId}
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
                Only the current Manager can promote you as Manager of{" "}
                <strong>{mess?.name ?? "this Mess"}</strong>. You currently have
                Read-Only Member access.
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>
              <strong>One-Mess-Per-User Lock:</strong> You are currently active in{" "}
              <strong>{mess?.name ?? "this Mess"}</strong>. Leave or be removed in{" "}
              <strong>Members &amp; Settings</strong> before creating or joining
              another Mess.
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="emerald"
              size="sm"
              onClick={() => setAuthPortal("member")}
            >
              <ArrowRight className="h-3.5 w-3.5" />
              Continue as Read-Only Member
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

interface DraftRoommateItem extends InitialRoommateInput {
  draftId: string;
  sourceKind: "registered" | "preinvite" | "manual";
}

export function MessOnboardingScreen() {
  const {
    user,
    authPortal,
    activeMessId,
    messRefs,
    pendingEmailInvites,
    pendingPhoneInvites,
    pendingManagerTransfers,
    acceptEmailInvite,
    acceptPhoneInvite,
    signOut,
    enterDemoMode,
  } = useAuth();
  const {
    lookupContact,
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

  // Flow A interactive roommate lookup & roster builder
  const [roommates, setRoommates] = useState<DraftRoommateItem[]>([]);
  const [contactQuery, setContactQuery] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<{
    parsed: ParsedContactLookup;
    entry: ContactDirectoryEntry | null;
  } | null>(null);
  const [preInviteName, setPreInviteName] = useState("");
  const [manualSlotName, setManualSlotName] = useState("");

  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const identityLabel =
    user?.email ||
    (user?.phoneNumber ? maskPhoneNumber(user.phoneNumber) : user?.displayName) ||
    "Member";

  const activeMessName =
    messRefs.find((r) => r.messId === activeMessId)?.messName ?? null;
  const activeLockCheck = assertUserNotInMess({
    activeMessId,
    activeMessName,
    actionLabel: "create or join another Mess",
  });

  const handleLookupRoommate = async () => {
    setLookupError(null);
    setLookupResult(null);
    if (!contactQuery.trim()) return;
    setLookupLoading(true);
    try {
      const res = await lookupContact(contactQuery);
      setLookupResult(res);
      if (res.entry) {
        setPreInviteName(res.entry.displayName);
      } else {
        setPreInviteName("");
      }
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : "Could not look up contact.",
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleAddLookupResult = () => {
    if (!lookupResult) return;
    const { parsed, entry } = lookupResult;

    if (entry) {
      if (entry.uid === user?.uid) {
        setLookupError(
          "This is your own account — you are already added as Manager (Slot 1).",
        );
        return;
      }
      const lockCheck = canAddRegisteredUserToMess(entry);
      if (!lockCheck.ok) {
        setLookupError(lockCheck.reason);
        return;
      }
      if (roommates.some((r) => r.registeredUid === entry.uid)) {
        setLookupError(`${entry.displayName} is already in your roommate list.`);
        return;
      }
      const cleanedName =
        preInviteName.trim() || entry.displayName || "Roommate";
      setRoommates((prev) => [
        ...prev,
        {
          draftId: `reg-${entry.uid}`,
          sourceKind: "registered",
          displayName: cleanedName,
          email:
            parsed.contactType === "email" ? parsed.normalizedValue : undefined,
          phone:
            parsed.contactType === "phone" ? parsed.normalizedValue : undefined,
          registeredUid: entry.uid,
          contactKey: entry.contactKey,
        },
      ]);
    } else {
      const cleanedName = preInviteName.trim();
      if (!cleanedName) {
        setLookupError("Enter a display name for this roommate slot.");
        return;
      }
      if (roommates.some((r) => r.contactKey === parsed.contactKey)) {
        setLookupError("This contact is already queued in your roommate list.");
        return;
      }
      setRoommates((prev) => [
        ...prev,
        {
          draftId: `inv-${Date.now()}-${prev.length}`,
          sourceKind: "preinvite",
          displayName: cleanedName,
          email:
            parsed.contactType === "email" ? parsed.normalizedValue : undefined,
          phone:
            parsed.contactType === "phone" ? parsed.normalizedValue : undefined,
          contactKey: parsed.contactKey,
        },
      ]);
    }

    setContactQuery("");
    setPreInviteName("");
    setLookupResult(null);
    setLookupError(null);
  };

  const handleAddManualSlot = () => {
    const cleaned = manualSlotName.trim();
    if (!cleaned) return;
    setRoommates((prev) => [
      ...prev,
      {
        draftId: `manual-${Date.now()}-${prev.length}`,
        sourceKind: "manual",
        displayName: cleaned,
      },
    ]);
    setManualSlotName("");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLockCheck.ok) {
      setError(activeLockCheck.reason);
      return;
    }

    const parsed = createMessSchema.safeParse({
      name: messName,
      currency,
      initialMembers: roommates.map((r) => r.displayName),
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
        initialRoommates: roommates.map((r) => ({
          displayName: r.displayName,
          email: r.email,
          phone: r.phone,
          registeredUid: r.registeredUid,
          contactKey: r.contactKey,
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create mess");
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLockCheck.ok) {
      setError(activeLockCheck.reason);
      return;
    }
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
      <div className="w-full max-w-xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <Badge tone="indigo">Signed in as {identityLabel}</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Welcome to MessLedger
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {authPortal === "manager"
                ? "Create a new Mess as Manager and add registered roommates directly."
                : "Join an existing Mess via invite code or start your own apartment Mess."}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void signOut()}>
            Sign Out
          </Button>
        </div>

        {!activeLockCheck.ok ? (
          <Card className="border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900/60 dark:bg-rose-950/30">
            <div className="flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{activeLockCheck.reason}</span>
            </div>
          </Card>
        ) : null}

        {pendingManagerTransfers.length > 0 || authPortal === "manager" ? (
          <PendingTransfersPanel
            transfers={pendingManagerTransfers}
            lockedToMessId={activeMessId}
            onAccept={acceptTransfer}
            onAcceptByCode={acceptTransferByCode}
          />
        ) : null}

        {activeLockCheck.ok &&
        (pendingEmailInvites.length > 0 || pendingPhoneInvites.length > 0) ? (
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
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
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
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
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
              </div>

              {/* Flow A: Registered Roommate Lookup & Initial Roster Builder */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Roommates &amp; Initial Roster ({roommates.length + 1} total)
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Look up registered roommates by email or phone to link them
                    immediately, or add manual slots / invites.
                  </p>
                </div>

                {/* Slot 1: Manager (Self) */}
                <div className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/30">
                  <div className="flex items-center gap-2 font-semibold text-indigo-950 dark:text-indigo-100">
                    <Crown className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      {user?.displayName ||
                        user?.email?.split("@")[0] ||
                        "You"}
                    </span>
                  </div>
                  <Badge tone="indigo">Manager (Slot 1)</Badge>
                </div>

                {/* Registered Email/Phone Lookup Row */}
                <div className="space-y-2">
                  <Label htmlFor="onboard-lookup-contact">
                    Find Registered User by Email or Phone
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="onboard-lookup-contact"
                      type="text"
                      value={contactQuery}
                      onChange={(e) => {
                        setContactQuery(e.target.value);
                        setLookupError(null);
                      }}
                      placeholder="rafiq@gmail.com or 01712345678"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={lookupLoading || !contactQuery.trim()}
                      onClick={() => void handleLookupRoommate()}
                    >
                      <Search className="h-3.5 w-3.5" />
                      {lookupLoading ? "Checking..." : "Look Up"}
                    </Button>
                  </div>

                  {lookupError ? (
                    <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                      {lookupError}
                    </p>
                  ) : null}

                  {lookupResult ? (
                    lookupResult.entry ? (
                      (() => {
                        const isSelf = lookupResult.entry.uid === user?.uid;
                        const availability = canAddRegisteredUserToMess(
                          lookupResult.entry,
                        );
                        if (isSelf) {
                          return (
                            <p className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs text-indigo-800 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-200">
                              That contact belongs to your own account (already Manager).
                            </p>
                          );
                        }
                        if (!availability.ok) {
                          return (
                            <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                              {availability.reason}
                            </p>
                          );
                        }
                        return (
                          <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                            <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Registered User Available:{" "}
                              {lookupResult.entry.displayName}
                            </div>
                            <div className="flex gap-2">
                              <Input
                                value={preInviteName}
                                onChange={(e) => setPreInviteName(e.target.value)}
                                placeholder="Roster display name"
                                className="flex-1 bg-white dark:bg-slate-900"
                              />
                              <Button
                                type="button"
                                variant="emerald"
                                size="sm"
                                onClick={handleAddLookupResult}
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                Add
                              </Button>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                        <div className="text-amber-900 dark:text-amber-200">
                          <strong>Not registered yet:</strong>{" "}
                          <span className="font-mono">
                            {lookupResult.parsed.normalizedValue}
                          </span>
                          . Enter their name to save a pre-invite roster slot:
                        </div>
                        <div className="flex gap-2">
                          <Input
                            value={preInviteName}
                            onChange={(e) => setPreInviteName(e.target.value)}
                            placeholder="Roommate full name"
                            className="flex-1 bg-white dark:bg-slate-900"
                          />
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={handleAddLookupResult}
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            Queue Pre-Invite
                          </Button>
                        </div>
                      </div>
                    )
                  ) : null}
                </div>

                {/* Quick Manual Name Slot */}
                <div className="flex gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                  <Input
                    value={manualSlotName}
                    onChange={(e) => setManualSlotName(e.target.value)}
                    placeholder="Or add roommate name only (e.g. Tanvir)"
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!manualSlotName.trim()}
                    onClick={handleAddManualSlot}
                  >
                    + Add Slot
                  </Button>
                </div>

                {/* Added Roommates List */}
                {roommates.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {roommates.map((rm) => (
                      <span
                        key={rm.draftId}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <span>{rm.displayName}</span>
                        <Badge
                          tone={
                            rm.sourceKind === "registered"
                              ? "emerald"
                              : rm.sourceKind === "preinvite"
                                ? "amber"
                                : "neutral"
                          }
                        >
                          {rm.sourceKind === "registered"
                            ? "Linked"
                            : rm.sourceKind === "preinvite"
                              ? "Pre-Invite"
                              : "Manual"}
                        </Badge>
                        <button
                          type="button"
                          onClick={() =>
                            setRoommates((prev) =>
                              prev.filter((item) => item.draftId !== rm.draftId),
                            )
                          }
                          aria-label={`Remove ${rm.displayName}`}
                          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              {error ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={submitting || !activeLockCheck.ok}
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
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={submitting || !activeLockCheck.ok}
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
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
          >
            Or open the Interactive Demo Sandbox without modifying live data →
          </button>
        </div>
      </div>
    </div>
  );
}
