"use client";

import React, { useState } from "react";
import {
  ArrowRightLeft,
  BarChart3,
  CalendarPlus,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  LayoutGrid,
  Lock,
  LogOut,
  Plus,
  Printer,
  Settings,
  Shield,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  UtensilsCrossed,
  WalletCards,
} from "lucide-react";
import { AnalyticsTab } from "@/components/analytics/analytics-tab";
import { AuditLogTab } from "@/components/audit/audit-log-tab";
import {
  BazarFormDialog,
  BazarLedgerTab,
} from "@/components/bazar/bazar-ledger-tab";
import { KpiBentoGrid } from "@/components/dashboard/kpi-bento-grid";
import {
  DepositFormDialog,
  DepositsBillsTab,
} from "@/components/deposits/deposits-bills-tab";
import { MealMatrixTable } from "@/components/matrix/meal-matrix-table";
import { MobileMessView } from "@/components/mobile/mobile-mess-view";
import { CsvImportDialog } from "@/components/modals/csv-import-dialog";
import { PrintReportDialog } from "@/components/modals/print-report-dialog";
import { MessSettingsTab } from "@/components/settings/mess-settings-tab";
import {
  Badge,
  Button,
  DialogModal,
  Input,
  Label,
  Switch,
} from "@/components/ui/primitives";
import { useAuth } from "@/hooks/use-auth";
import { useMessWorkspace } from "@/hooks/use-mess-workspace";
import { exportMonthToCsv } from "@/lib/csv-exporter";
import { assertUserNotInMess } from "@/lib/mess-lock";
import { CURRENCY_OPTIONS, createMessSchema, joinInviteSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type {
  BazarEntry,
  BazarEntryKind,
  CurrencySymbol,
  DepositEntry,
  DepositEntryKind,
} from "@/types/mess";

type DashboardTab =
  | "matrix"
  | "bazar"
  | "deposits"
  | "analytics"
  | "audit"
  | "settings";

export function MessDashboard() {
  const {
    firebaseConfigured,
    user,
    activeMessId,
    demoActorRole,
    setDemoActorRole,
    exitDemoMode,
    signOut,
  } = useAuth();

  const {
    loading,
    isDemoMode,
    mess,
    myMembership,
    memberships,
    members,
    emailInvites,
    phoneInvites,
    managerTransfers,
    pendingTransfersForMe,
    months,
    activeMonth,
    activeMonthKey,
    setActiveMonthKey,
    bazarEntries,
    depositEntries,
    logs,
    ledger,
    linkedMember,
    realRole,
    isManagerEffective,
    previewAsMember,
    setPreviewAsMember,
    lookupContact,
    createMess,
    joinByInviteCode,
    linkSelfMember,
    createMonth,
    updateMealCell,
    addBazar,
    editBazar,
    removeBazar,
    addDeposit,
    editDeposit,
    removeDeposit,
    saveUtilityConfig,
    addMember,
    removeMember,
    leaveMess,
    toggleMemberStatus,
    sendMemberEmailInvite,
    sendMemberPhoneInvite,
    initiateTransfer,
    cancelTransfer,
    acceptTransfer,
    acceptTransferByCode,
    saveMessSettings,
    importCsv,
    resetDemoData,
  } = useMessWorkspace();

  const [activeTab, setActiveTab] = useState<DashboardTab>("matrix");
  const [forceMobilePreview, setForceMobilePreview] = useState(false);

  // Dialog states
  const [bazarDialogOpen, setBazarDialogOpen] = useState(false);
  const [editingBazar, setEditingBazar] = useState<BazarEntry | null>(null);
  const [bazarDefaultDay, setBazarDefaultDay] = useState(1);
  const [bazarDefaultKind, setBazarDefaultKind] =
    useState<BazarEntryKind>("expense");

  const [depositDialogOpen, setDepositDialogOpen] = useState(false);
  const [editingDeposit, setEditingDeposit] = useState<DepositEntry | null>(
    null,
  );
  const [depositDefaultMemberId, setDepositDefaultMemberId] = useState<
    string | undefined
  >(undefined);
  const [depositDefaultKind, setDepositDefaultKind] =
    useState<DepositEntryKind>("deposit");

  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [newMonthOpen, setNewMonthOpen] = useState(false);
  const [newMonthYear, setNewMonthYear] = useState("2027");
  const [newMonthNum, setNewMonthNum] = useState("1");
  const [rotateAfterCreate, setRotateAfterCreate] = useState(false);

  const [messModalOpen, setMessModalOpen] = useState(false);
  const [messModalTab, setMessModalTab] = useState<"create" | "join">("create");
  const [newMessName, setNewMessName] = useState("");
  const [newMessCurrency, setNewMessCurrency] = useState<CurrencySymbol>("৳");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [messModalError, setMessModalError] = useState<string | null>(null);

  if (loading || !mess || !activeMonth || !ledger) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="space-y-2 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <p className="text-sm text-slate-500">Loading MessLedger...</p>
        </div>
      </div>
    );
  }

  const openAddBazar = (day?: number, kind: BazarEntryKind = "expense") => {
    setEditingBazar(null);
    const todayDay =
      new Date().getFullYear() === ledger.year &&
      new Date().getMonth() + 1 === ledger.month
        ? Math.min(new Date().getDate(), ledger.daysInMonth)
        : 1;
    setBazarDefaultDay(day ?? todayDay);
    setBazarDefaultKind(kind);
    setBazarDialogOpen(true);
  };

  const openEditBazar = (entry: BazarEntry) => {
    setEditingBazar(entry);
    setBazarDefaultDay(entry.day);
    setBazarDefaultKind(entry.kind ?? "expense");
    setBazarDialogOpen(true);
  };

  const openAddDeposit = (
    memberId?: string,
    kind: DepositEntryKind = "deposit",
  ) => {
    setEditingDeposit(null);
    setDepositDefaultMemberId(memberId);
    setDepositDefaultKind(kind);
    setDepositDialogOpen(true);
  };

  const openEditDeposit = (entry: DepositEntry) => {
    setEditingDeposit(entry);
    setDepositDefaultMemberId(entry.memberId);
    setDepositDefaultKind(entry.kind ?? "deposit");
    setDepositDialogOpen(true);
  };

  const messModalLockCheck = assertUserNotInMess({
    activeMessId: isDemoMode ? mess.id : activeMessId ?? mess.id,
    activeMessName: mess.name,
    actionLabel: "create or join another Mess",
  });

  const sadiDemoRole =
    memberships.find((m) => m.uid === "demo-manager-uid")?.role ?? "manager";
  const rafiqDemoRole =
    memberships.find((m) => m.uid === "demo-member-uid")?.role ?? "member";

  const handleExportCsv = () => {
    const csv = exportMonthToCsv({
      messName: mess.name,
      monthLabel: activeMonth.label,
      monthManagerName: activeMonth.managerName,
      currency: mess.currency,
      ledger,
      bazarEntries,
      utilityConfig: activeMonth.utilityConfig,
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${mess.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${activeMonth.monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateMonth = async (e: React.FormEvent) => {
    e.preventDefault();
    const y = Number(newMonthYear);
    const m = Number(newMonthNum);
    if (!Number.isInteger(y) || y < 2020 || y > 2100 || m < 1 || m > 12) {
      return;
    }
    await createMonth(y, m);
    setNewMonthOpen(false);
    if (rotateAfterCreate) {
      setRotateAfterCreate(false);
      setActiveTab("settings");
    }
  };

  const handleCreateOrJoinMess = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessModalError(null);
    try {
      if (messModalTab === "create") {
        const parsed = createMessSchema.safeParse({
          name: newMessName,
          currency: newMessCurrency,
        });
        if (!parsed.success) {
          setMessModalError(parsed.error.issues[0]?.message ?? "Invalid input");
          return;
        }
        await createMess({
          name: parsed.data.name,
          currency: parsed.data.currency,
        });
        setNewMessName("");
        setMessModalOpen(false);
      } else {
        const parsed = joinInviteSchema.safeParse({ inviteCode: joinCodeInput });
        if (!parsed.success) {
          setMessModalError(parsed.error.issues[0]?.message ?? "Invalid code");
          return;
        }
        await joinByInviteCode(parsed.data.inviteCode);
        setJoinCodeInput("");
        setMessModalOpen(false);
      }
    } catch (err) {
      setMessModalError(
        err instanceof Error ? err.message : "Operation failed",
      );
    }
  };

  const tabs: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    {
      id: "matrix",
      label: "Meal Matrix",
      icon: <LayoutGrid className="h-4 w-4" />,
    },
    {
      id: "bazar",
      label: "Bazar & Expenses",
      icon: <ShoppingBasket className="h-4 w-4" />,
      count: bazarEntries.length,
    },
    {
      id: "deposits",
      label: "Deposits & Bills",
      icon: <WalletCards className="h-4 w-4" />,
    },
    {
      id: "analytics",
      label: "Analytics",
      icon: <BarChart3 className="h-4 w-4" />,
    },
    {
      id: "audit",
      label: "Audit Log",
      icon: <History className="h-4 w-4" />,
      count: logs.length,
    },
    {
      id: "settings",
      label: "Members & Settings",
      icon: <Settings className="h-4 w-4" />,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Demo Sandbox Banner */}
      {isDemoMode ? (
        <div className="no-print border-b border-indigo-200 bg-indigo-50/90 px-4 py-2 dark:border-indigo-900/60 dark:bg-indigo-950/40">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-indigo-900 dark:text-indigo-200">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>
                <strong>Interactive Demo Sandbox</strong> — edits are stored in
                memory for preview.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                Simulate User:
              </span>
              <div className="inline-flex rounded-lg border border-indigo-200 bg-white p-0.5 dark:border-indigo-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setDemoActorRole("manager")}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-semibold transition",
                    demoActorRole === "manager"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 dark:text-slate-300",
                  )}
                >
                  Sadi ({sadiDemoRole === "manager" ? "Manager" : "Read-Only"})
                </button>
                <button
                  type="button"
                  onClick={() => setDemoActorRole("member")}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-semibold transition",
                    demoActorRole === "member"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 dark:text-slate-300",
                  )}
                >
                  Rafiq ({rafiqDemoRole === "manager" ? "Manager" : "Read-Only"})
                </button>
              </div>
              {firebaseConfigured ? (
                <Button size="sm" variant="secondary" onClick={exitDemoMode}>
                  Sign in with Firebase
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Top Command Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Brand, Mess & Month Selector */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <UtensilsCrossed className="h-4 w-4" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold tracking-tight">
                    MessLedger
                  </span>
                  <Badge
                    tone={isManagerEffective ? "indigo" : "neutral"}
                    className="gap-1"
                  >
                    <Shield className="h-3 w-3" />
                    {isManagerEffective
                      ? "Meal Manager"
                      : previewAsMember
                        ? "Previewing as Member"
                        : "Member • Read-Only"}
                  </Badge>
                </div>

                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {mess.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMessModalError(null);
                      setMessModalOpen(true);
                    }}
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
                  >
                    + Mess
                  </button>
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

            {/* Month Selector + Active Manager Attribution */}
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Select month"
                value={activeMonthKey}
                onChange={(e) => setActiveMonthKey(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              >
                {months.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.label}
                  </option>
                ))}
              </select>

              <Badge tone="neutral" className="hidden h-7 gap-1 sm:inline-flex">
                <Crown className="h-3 w-3 text-amber-500" />
                Managed by: {activeMonth.managerName}
              </Badge>

              {isManagerEffective ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setNewMonthOpen(true)}
                  title="Create or switch to a new month"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Month</span>
                </Button>
              ) : null}
            </div>
          </div>

          {/* Right: Role Preview, CSV/PDF Actions & Auth */}
          <div className="flex flex-wrap items-center gap-2">
            {realRole === "manager" ? (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-800 dark:bg-slate-950">
                {previewAsMember ? (
                  <EyeOff className="h-3.5 w-3.5 text-amber-500" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span className="hidden text-xs font-medium text-slate-600 lg:inline dark:text-slate-300">
                  Preview as Member
                </span>
                <Switch
                  checked={previewAsMember}
                  onCheckedChange={setPreviewAsMember}
                  aria-label="Preview UI as read-only Member"
                />
              </div>
            ) : null}

            {isManagerEffective ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setCsvImportOpen(true)}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                <span className="hidden sm:inline">Import CSV</span>
              </Button>
            ) : null}

            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">CSV</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPrintOpen(true)}
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">PDF</span>
            </Button>

            {user ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void signOut()}
                title={`Signed in as ${user.email || user.phoneNumber || user.displayName || "Account"}`}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Sign Out</span>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6">
        {isDemoMode && !myMembership ? (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
            <span>
              <strong>Demo Account Left Mess:</strong> This Demo account left{" "}
              <strong>{mess.name}</strong>. Switch back to Manager (Sadi) or
              reset the Demo Sandbox to restore membership.
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDemoActorRole("manager")}
              >
                Switch to Sadi
              </Button>
              <Button variant="primary" size="sm" onClick={resetDemoData}>
                Reset Demo Sandbox
              </Button>
            </div>
          </div>
        ) : null}

        {/* Pending Incoming Manager Promotion Banner */}
        {pendingTransfersForMe.length > 0 ? (
          <div className="no-print space-y-2">
            {pendingTransfersForMe.map((tr) => (
              <div
                key={`${tr.messId}:${tr.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-300 bg-indigo-50/80 px-4 py-3 text-xs dark:border-indigo-800 dark:bg-indigo-950/40"
              >
                <div className="flex items-center gap-2.5 text-indigo-950 dark:text-indigo-100">
                  <Crown className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <div>
                    <strong>Manager Promotion Invite ({tr.messName}):</strong>{" "}
                    {tr.fromName} nominated you as Manager for{" "}
                    <span className="font-mono font-semibold">
                      {tr.targetMonthKey}
                    </span>
                    . Accepting demotes the outgoing Manager to Read-Only.
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void acceptTransfer(tr)}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Accept Manager Role
                </Button>
              </div>
            ))}
          </div>
        ) : null}
        {/* Top Bento KPIs */}
        <div className="no-print">
          <KpiBentoGrid
            ledger={ledger}
            currency={mess.currency}
            bazarCount={bazarEntries.length}
            depositCount={depositEntries.length}
            canEdit={isManagerEffective}
            onAddBazarClick={() => openAddBazar(undefined, "expense")}
            onDeductBazarClick={() => openAddBazar(undefined, "deduction")}
            onManageBazarEntries={() => setActiveTab("bazar")}
            onAddDepositClick={() => openAddDeposit(undefined, "deposit")}
            onEditDepositsClick={() => setActiveTab("deposits")}
          />
        </div>

        {/* Navigation Tabs + Desktop/Mobile Toggle */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Workspace views"
            className="flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                    active
                      ? "bg-slate-900 text-white dark:bg-indigo-500 dark:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100",
                  )}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.count !== undefined ? (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-px text-[10px] tabular-nums",
                        active
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
                      )}
                    >
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {activeTab === "matrix" ? (
            <div className="hidden items-center gap-2 md:flex">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setForceMobilePreview((v) => !v)}
              >
                <Smartphone className="h-3.5 w-3.5" />
                {forceMobilePreview
                  ? "Show Desktop 31-Day Matrix"
                  : "Preview Mobile Card View"}
              </Button>
            </div>
          ) : null}
        </div>

        {/* Active Tab Panels */}
        <div className="no-print">
          {activeTab === "matrix" ? (
            forceMobilePreview ? (
              <div className="mx-auto max-w-lg">
                <MobileMessView
                  ledger={ledger}
                  currency={mess.currency}
                  bazarEntries={bazarEntries}
                  canEdit={isManagerEffective}
                  linkedMemberId={linkedMember?.id ?? null}
                  onLinkSelfMember={linkSelfMember}
                  onUpdateMealCell={updateMealCell}
                  onOpenAddBazar={(day) => openAddBazar(day, "expense")}
                  onOpenDeductBazar={(day) => openAddBazar(day, "deduction")}
                  onOpenEditBazar={openEditBazar}
                  onDeleteBazar={removeBazar}
                />
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <MealMatrixTable
                    ledger={ledger}
                    currency={mess.currency}
                    canEdit={isManagerEffective}
                    linkedMemberId={linkedMember?.id ?? null}
                    onUpdateMealCell={updateMealCell}
                    onQuickBazarDay={(day) => openAddBazar(day, "expense")}
                  />
                </div>
                <div className="md:hidden">
                  <MobileMessView
                    ledger={ledger}
                    currency={mess.currency}
                    bazarEntries={bazarEntries}
                    canEdit={isManagerEffective}
                    linkedMemberId={linkedMember?.id ?? null}
                    onLinkSelfMember={linkSelfMember}
                    onUpdateMealCell={updateMealCell}
                    onOpenAddBazar={(day) => openAddBazar(day, "expense")}
                    onOpenDeductBazar={(day) => openAddBazar(day, "deduction")}
                    onOpenEditBazar={openEditBazar}
                    onDeleteBazar={removeBazar}
                  />
                </div>
              </>
            )
          ) : null}

          {activeTab === "bazar" ? (
            <BazarLedgerTab
              bazarEntries={bazarEntries}
              members={members}
              currency={mess.currency}
              daysInMonth={ledger.daysInMonth}
              totalBazarCost={ledger.totalBazarCost}
              canEdit={isManagerEffective}
              onOpenAdd={(day) => openAddBazar(day, "expense")}
              onOpenDeduct={(day) => openAddBazar(day, "deduction")}
              onOpenEdit={openEditBazar}
              onDelete={removeBazar}
            />
          ) : null}

          {activeTab === "deposits" ? (
            <DepositsBillsTab
              ledger={ledger}
              members={members}
              utilityConfig={activeMonth.utilityConfig}
              currency={mess.currency}
              canEdit={isManagerEffective}
              onOpenAddDeposit={(memberId) => openAddDeposit(memberId, "deposit")}
              onOpenDeductDeposit={(memberId) =>
                openAddDeposit(memberId, "refund")
              }
              onOpenEditDeposit={openEditDeposit}
              onDeleteDeposit={removeDeposit}
              onSaveUtilityConfig={saveUtilityConfig}
            />
          ) : null}

          {activeTab === "analytics" ? (
            <AnalyticsTab ledger={ledger} currency={mess.currency} />
          ) : null}

          {activeTab === "audit" ? <AuditLogTab logs={logs} /> : null}

          {activeTab === "settings" ? (
            <MessSettingsTab
              mess={mess}
              members={members}
              memberships={memberships}
              ledger={ledger}
              emailInvites={emailInvites}
              phoneInvites={phoneInvites}
              managerTransfers={managerTransfers}
              pendingTransfersForMe={pendingTransfersForMe}
              months={months}
              activeMonthKey={activeMonthKey}
              canEdit={isManagerEffective}
              isRealManager={realRole === "manager"}
              isDemoMode={isDemoMode}
              linkedMemberId={linkedMember?.id ?? null}
              onLookupContact={lookupContact}
              onAddMember={addMember}
              onRemoveMember={removeMember}
              onLeaveMess={leaveMess}
              onToggleMemberStatus={toggleMemberStatus}
              onSendEmailInvite={sendMemberEmailInvite}
              onSendPhoneInvite={sendMemberPhoneInvite}
              onInitiateTransfer={initiateTransfer}
              onCancelTransfer={cancelTransfer}
              onAcceptTransfer={acceptTransfer}
              onAcceptTransferByCode={acceptTransferByCode}
              onSaveMessSettings={saveMessSettings}
              onLinkSelfMember={linkSelfMember}
              onResetDemoData={resetDemoData}
            />
          ) : null}
        </div>
      </main>

      {/* Modals */}
      <BazarFormDialog
        open={bazarDialogOpen}
        onOpenChange={setBazarDialogOpen}
        daysInMonth={ledger.daysInMonth}
        members={members}
        currency={mess.currency}
        initialEntry={editingBazar}
        defaultDay={bazarDefaultDay}
        defaultKind={bazarDefaultKind}
        totalBazarCost={ledger.totalBazarCost}
        onManageEntries={() => setActiveTab("bazar")}
        onSubmit={async (payload) => {
          if (payload.entryId) {
            await editBazar({
              entryId: payload.entryId,
              day: payload.day,
              amount: payload.amount,
              kind: payload.kind,
              items: payload.items,
              shopperMemberId: payload.shopperMemberId,
              shopperName: payload.shopperName,
            });
          } else {
            await addBazar({
              day: payload.day,
              amount: payload.amount,
              kind: payload.kind,
              items: payload.items,
              shopperMemberId: payload.shopperMemberId,
              shopperName: payload.shopperName,
            });
          }
        }}
      />

      <DepositFormDialog
        open={depositDialogOpen}
        onOpenChange={setDepositDialogOpen}
        ledger={ledger}
        currency={mess.currency}
        initialEntry={editingDeposit}
        defaultMemberId={depositDefaultMemberId}
        defaultKind={depositDefaultKind}
        onSubmit={async (payload) => {
          if (payload.depositId) {
            await editDeposit({
              depositId: payload.depositId,
              memberId: payload.memberId,
              installmentLabel: payload.installmentLabel,
              amount: payload.amount,
              kind: payload.kind,
              day: payload.day,
              note: payload.note,
            });
          } else {
            await addDeposit({
              memberId: payload.memberId,
              installmentLabel: payload.installmentLabel,
              amount: payload.amount,
              kind: payload.kind,
              day: payload.day,
              note: payload.note,
            });
          }
        }}
      />

      <CsvImportDialog
        open={csvImportOpen}
        onOpenChange={setCsvImportOpen}
        year={ledger.year}
        month={ledger.month}
        monthLabel={activeMonth.label}
        currency={mess.currency}
        onImport={importCsv}
      />

      <PrintReportDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        messName={mess.name}
        monthLabel={activeMonth.label}
        monthManagerName={activeMonth.managerName}
        currency={mess.currency}
        ledger={ledger}
        bazarEntries={bazarEntries}
        utilityConfig={activeMonth.utilityConfig}
      />

      <DialogModal
        open={newMonthOpen}
        onOpenChange={setNewMonthOpen}
        title="Create / Switch Month"
        description="Initialize a fresh monthly meal matrix with automatic 28/29/30/31-day handling."
        maxWidth="max-w-sm"
      >
        <form onSubmit={(e) => void handleCreateMonth(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="month-select">Month</Label>
              <select
                id="month-select"
                value={newMonthNum}
                onChange={(e) => setNewMonthNum(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950"
              >
                {[
                  "January",
                  "February",
                  "March",
                  "April",
                  "May",
                  "June",
                  "July",
                  "August",
                  "September",
                  "October",
                  "November",
                  "December",
                ].map((name, idx) => (
                  <option key={name} value={String(idx + 1)}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="year-input">Year</Label>
              <Input
                id="year-input"
                type="number"
                min={2020}
                max={2100}
                value={newMonthYear}
                onChange={(e) => setNewMonthYear(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
          </div>
          <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-700 cursor-pointer dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
            <input
              type="checkbox"
              checked={rotateAfterCreate}
              onChange={(e) => setRotateAfterCreate(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              <strong>Nominate a new Manager?</strong> Open the Manager
              Handover panel immediately after initializing this month.
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setNewMonthOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              <Plus className="h-3.5 w-3.5" />
              Open Month
            </Button>
          </div>
        </form>
      </DialogModal>

      <DialogModal
        open={messModalOpen}
        onOpenChange={setMessModalOpen}
        title="Add or Join Mess Workspace"
        maxWidth="max-w-md"
      >
        {!messModalLockCheck.ok ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="space-y-1">
                  <p className="font-bold">Strict One-Mess-Per-User Limit</p>
                  <p>{messModalLockCheck.reason}</p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setMessModalOpen(false)}
              >
                Close
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setMessModalOpen(false);
                  setActiveTab("settings");
                }}
              >
                <Settings className="h-3.5 w-3.5" />
                Go to Members &amp; Settings
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  setMessModalError(null);
                  setMessModalTab("create");
                }}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-semibold",
                  messModalTab === "create"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-500",
                )}
              >
                Create New Mess
              </button>
              <button
                type="button"
                onClick={() => {
                  setMessModalError(null);
                  setMessModalTab("join");
                }}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-semibold",
                  messModalTab === "join"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-500",
                )}
              >
                Join via Invite Code
              </button>
            </div>

            <form
              onSubmit={(e) => void handleCreateOrJoinMess(e)}
              className="space-y-3"
            >
              {messModalTab === "create" ? (
                <>
                  <div>
                    <Label htmlFor="modal-mess-name">Mess Name</Label>
                    <Input
                      id="modal-mess-name"
                      value={newMessName}
                      onChange={(e) => setNewMessName(e.target.value)}
                      placeholder="e.g. Banani Mess"
                      className="mt-1"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="modal-mess-currency">Currency</Label>
                    <select
                      id="modal-mess-currency"
                      value={newMessCurrency}
                      onChange={(e) =>
                        setNewMessCurrency(e.target.value as CurrencySymbol)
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
                </>
              ) : (
                <div>
                  <Label htmlFor="modal-join-code">Invite Code</Label>
                  <Input
                    id="modal-join-code"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="ML-XXXXXX"
                    className="mt-1 font-mono uppercase"
                    required
                  />
                </div>
              )}

              {messModalError ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {messModalError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setMessModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary">
                  {messModalTab === "create" ? "Create Mess" : "Join Mess"}
                </Button>
              </div>
            </form>
          </div>
        )}
      </DialogModal>
    </div>
  );
}
