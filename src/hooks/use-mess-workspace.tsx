"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/use-auth";
import type { ParsedMessCsv } from "@/lib/csv-parser";
import { createInitialDemoState, type DemoStoreState } from "@/lib/demo-seed";
import { getFirebaseClients } from "@/lib/firebase";
import {
  addBazarEntry as fsAddBazarEntry,
  addDepositEntry as fsAddDepositEntry,
  addRosterMember as fsAddRosterMember,
  assignEmailInvite as fsAssignEmailInvite,
  createMessWorkspace as fsCreateMessWorkspace,
  createMonthDocument as fsCreateMonthDocument,
  deleteBazarEntry as fsDeleteBazarEntry,
  deleteDepositEntry as fsDeleteDepositEntry,
  importCsvIntoMonth as fsImportCsvIntoMonth,
  joinMessByInviteCode as fsJoinMessByInviteCode,
  linkSelfMemberRow as fsLinkSelfMemberRow,
  setActiveMessOnProfile,
  timestampToMillis,
  updateBazarEntry as fsUpdateBazarEntry,
  updateMealCell as fsUpdateMealCell,
  updateMemberStatus as fsUpdateMemberStatus,
  updateMessSettings as fsUpdateMessSettings,
  updateUtilityConfig as fsUpdateUtilityConfig,
} from "@/lib/firestore-service";
import {
  computeMonthLedger,
  formatDateIso,
  formatMonthKey,
  formatMonthLabel,
  getDaysInMonth,
  parseMonthKey,
} from "@/lib/meal-math";
import { generateInviteCode, pickAvatarColor, slugifyMemberId } from "@/lib/utils";
import type {
  AuditActionType,
  AuditLogEntry,
  BazarEntry,
  ComputedMonthLedger,
  CurrencySymbol,
  DepositEntry,
  EmailInvite,
  MealDaysMap,
  MealType,
  MemberStatus,
  MessMembership,
  MessWorkspace,
  MonthDocument,
  RosterMember,
  UserRole,
  UtilityConfig,
} from "@/types/mess";

interface MessWorkspaceContextValue {
  loading: boolean;
  isDemoMode: boolean;
  mess: MessWorkspace | null;
  myMembership: MessMembership | null;
  memberships: MessMembership[];
  realRole: UserRole;
  effectiveRole: UserRole;
  isManagerEffective: boolean;
  previewAsMember: boolean;
  setPreviewAsMember: (val: boolean) => void;
  members: RosterMember[];
  emailInvites: EmailInvite[];
  months: MonthDocument[];
  activeMonth: MonthDocument | null;
  activeMonthKey: string;
  setActiveMonthKey: (monthKey: string) => void;
  bazarEntries: BazarEntry[];
  depositEntries: DepositEntry[];
  logs: AuditLogEntry[];
  ledger: ComputedMonthLedger | null;
  linkedMember: RosterMember | null;

  // Actions
  switchActiveMess: (messId: string) => Promise<void>;
  createMess: (params: {
    name: string;
    currency: CurrencySymbol;
    initialMemberNames?: string[];
  }) => Promise<void>;
  joinByInviteCode: (inviteCode: string) => Promise<void>;
  linkSelfMember: (memberId: string) => Promise<void>;
  createMonth: (year: number, month: number) => Promise<void>;
  updateMealCell: (params: {
    memberId: string;
    memberName: string;
    day: number;
    mealType: MealType;
    newValue: number;
    skipUndoToast?: boolean;
  }) => Promise<void>;
  addBazar: (params: {
    day: number;
    amount: number;
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
  }) => Promise<void>;
  editBazar: (params: {
    entryId: string;
    day: number;
    amount: number;
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
  }) => Promise<void>;
  removeBazar: (entry: BazarEntry) => Promise<void>;
  addDeposit: (params: {
    memberId: string;
    installmentLabel: string;
    amount: number;
    day: number;
    note: string;
  }) => Promise<void>;
  removeDeposit: (entry: DepositEntry) => Promise<void>;
  saveUtilityConfig: (utilityConfig: UtilityConfig) => Promise<void>;
  addMember: (params: {
    displayName: string;
    emailInvite?: string;
  }) => Promise<void>;
  toggleMemberStatus: (member: RosterMember) => Promise<void>;
  sendMemberEmailInvite: (memberId: string, email: string) => Promise<void>;
  saveMessSettings: (params: {
    name: string;
    currency: CurrencySymbol;
    inviteActive: boolean;
    rotateInviteCode: boolean;
  }) => Promise<void>;
  importCsv: (parsed: ParsedMessCsv) => Promise<void>;
  resetDemoData: () => void;
}

const MessContext = createContext<MessWorkspaceContextValue | null>(null);

const DEFAULT_UTILITY: UtilityConfig = {
  gasBill: 0,
  khalaBill: 0,
  otherBill: 0,
  otherBillLabel: "Other Bills",
  splitMode: "equal",
  activeMemberIds: [],
  customShares: {},
};

export function MessWorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { mode, user, activeMessId, messRefs, demoActorRole } = useAuth();
  const { pushToast } = useToast();

  const isDemoMode = mode === "demo";

  // Demo sandbox state
  const [demoState, setDemoState] = useState<DemoStoreState>(() =>
    createInitialDemoState(),
  );
  const [demoActiveMonthKey, setDemoActiveMonthKey] = useState<string>("2026-12");

  // Live Firestore state
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveMess, setLiveMess] = useState<MessWorkspace | null>(null);
  const [liveMemberships, setLiveMemberships] = useState<MessMembership[]>([]);
  const [liveMembers, setLiveMembers] = useState<RosterMember[]>([]);
  const [liveEmailInvites, setLiveEmailInvites] = useState<EmailInvite[]>([]);
  const [liveMonths, setLiveMonths] = useState<MonthDocument[]>([]);
  const [liveActiveMonthKey, setLiveActiveMonthKey] = useState<string>("");
  const [liveMealsByMember, setLiveMealsByMember] = useState<
    Record<string, MealDaysMap>
  >({});
  const [liveBazar, setLiveBazar] = useState<BazarEntry[]>([]);
  const [liveDeposits, setLiveDeposits] = useState<DepositEntry[]>([]);
  const [liveLogs, setLiveLogs] = useState<AuditLogEntry[]>([]);

  const [previewAsMember, setPreviewAsMember] = useState(false);

  // Determine current effective activeMessId in live mode
  const resolvedMessId = activeMessId ?? messRefs[0]?.messId ?? null;

  const hasLiveMessScope = !isDemoMode && Boolean(user) && Boolean(resolvedMessId);

  useEffect(() => {
    if (!hasLiveMessScope || !user || !resolvedMessId) {
      return;
    }

    const clients = getFirebaseClients();
    if (!clients) return;

    const db = clients.db;
    const loadingTimer = setTimeout(() => setLiveLoading(true), 0);

    const unsubMess = onSnapshot(doc(db, "messes", resolvedMessId), (snap) => {
      clearTimeout(loadingTimer);
      if (!snap.exists()) {
        setLiveMess(null);
        setLiveLoading(false);
        return;
      }
      const d = snap.data();
      setLiveMess({
        id: snap.id,
        name: String(d.name ?? "Mess Workspace"),
        currency: (d.currency as CurrencySymbol) || "৳",
        managerUid: String(d.managerUid ?? ""),
        managerName: String(d.managerName ?? "Manager"),
        inviteCode: String(d.inviteCode ?? ""),
        inviteActive: Boolean(d.inviteActive ?? true),
        createdAt: timestampToMillis(d.createdAt),
        updatedAt: timestampToMillis(d.updatedAt),
      });
      setLiveLoading(false);
    });

    const unsubMemberships = onSnapshot(
      collection(db, "messes", resolvedMessId, "memberships"),
      (snap) => {
        setLiveMemberships(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              uid: String(d.uid ?? docSnap.id),
              role: d.role === "manager" ? "manager" : "member",
              displayName: String(d.displayName ?? "Member"),
              linkedMemberId:
                typeof d.linkedMemberId === "string" ? d.linkedMemberId : null,
              joinSource:
                (d.joinSource as MessMembership["joinSource"]) ?? "invite_code",
              inviteCodeUsed:
                typeof d.inviteCodeUsed === "string" ? d.inviteCodeUsed : null,
              joinedAt: timestampToMillis(d.joinedAt),
            };
          }),
        );
      },
    );

    const unsubMembers = onSnapshot(
      query(
        collection(db, "messes", resolvedMessId, "members"),
        orderBy("sortOrder", "asc"),
      ),
      (snap) => {
        setLiveMembers(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              displayName: String(d.displayName ?? "Member"),
              avatarColor: (d.avatarColor as RosterMember["avatarColor"]) ?? "indigo",
              status: d.status === "archived" ? "archived" : "active",
              sortOrder: Number(d.sortOrder ?? 0),
              createdAt: timestampToMillis(d.createdAt),
              updatedAt: timestampToMillis(d.updatedAt),
            };
          }),
        );
      },
    );

    const unsubMonths = onSnapshot(
      query(
        collection(db, "messes", resolvedMessId, "months"),
        orderBy("monthKey", "desc"),
      ),
      (snap) => {
        const list: MonthDocument[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const util = (d.utilityConfig ?? {}) as Partial<UtilityConfig>;
          return {
            monthKey: String(d.monthKey ?? docSnap.id),
            year: Number(d.year ?? 2026),
            month: Number(d.month ?? 12),
            label: String(d.label ?? docSnap.id),
            utilityConfig: {
              gasBill: Number(util.gasBill ?? 0),
              khalaBill: Number(util.khalaBill ?? 0),
              otherBill: Number(util.otherBill ?? 0),
              otherBillLabel: String(util.otherBillLabel ?? "Other Bills"),
              splitMode: util.splitMode === "custom" ? "custom" : "equal",
              activeMemberIds: Array.isArray(util.activeMemberIds)
                ? util.activeMemberIds.map(String)
                : [],
              customShares:
                util.customShares && typeof util.customShares === "object"
                  ? Object.fromEntries(
                      Object.entries(util.customShares).map(([k, v]) => [
                        k,
                        Number(v ?? 0),
                      ]),
                    )
                  : {},
            },
            isLocked: Boolean(d.isLocked ?? false),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
          };
        });
        setLiveMonths(list);
        setLiveActiveMonthKey((prev) => {
          if (prev && list.some((m) => m.monthKey === prev)) return prev;
          return list[0]?.monthKey ?? "";
        });
      },
    );

    return () => {
      clearTimeout(loadingTimer);
      unsubMess();
      unsubMemberships();
      unsubMembers();
      unsubMonths();
    };
  }, [hasLiveMessScope, resolvedMessId, user]);

  const hasLiveManagerInviteScope =
    hasLiveMessScope && Boolean(liveMess) && liveMess?.managerUid === user?.uid;

  // Listen to emailInvites only if user is the live Manager
  useEffect(() => {
    if (!hasLiveManagerInviteScope || !resolvedMessId || !liveMess) {
      return;
    }
    const clients = getFirebaseClients();
    if (!clients) return;

    const unsub = onSnapshot(
      collection(clients.db, "messes", resolvedMessId, "emailInvites"),
      (snap) => {
        setLiveEmailInvites(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              email: String(data.email ?? d.id),
              memberId: String(data.memberId ?? ""),
              messId: String(data.messId ?? resolvedMessId),
              messName: String(data.messName ?? liveMess.name),
              createdAt: timestampToMillis(data.createdAt),
            };
          }),
        );
      },
    );
    return () => unsub();
  }, [hasLiveManagerInviteScope, liveMess, resolvedMessId]);

  const hasLiveMonthScope = hasLiveMessScope && Boolean(liveActiveMonthKey);

  // Listen to active month subcollections (meals, bazar, deposits, logs)
  useEffect(() => {
    if (!hasLiveMonthScope || !resolvedMessId || !liveActiveMonthKey) {
      return;
    }

    const clients = getFirebaseClients();
    if (!clients) return;
    const db = clients.db;

    const base = ["messes", resolvedMessId, "months", liveActiveMonthKey] as const;

    const unsubMeals = onSnapshot(
      collection(db, ...base, "meals"),
      (snap) => {
        const next: Record<string, MealDaysMap> = {};
        snap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          const days = (data.days ?? {}) as Record<string, { l?: number; d?: number }>;
          const normalized: MealDaysMap = {};
          for (const [k, v] of Object.entries(days)) {
            normalized[k] = {
              l: Number(v?.l ?? 0),
              d: Number(v?.d ?? 0),
            };
          }
          next[docSnap.id] = normalized;
        });
        setLiveMealsByMember(next);
      },
    );

    const unsubBazar = onSnapshot(
      collection(db, ...base, "bazar"),
      (snap) => {
        const list: BazarEntry[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            monthKey: String(d.monthKey ?? liveActiveMonthKey),
            day: Number(d.day ?? 1),
            dateIso: String(d.dateIso ?? ""),
            amount: Number(d.amount ?? 0),
            items: String(d.items ?? ""),
            shopperMemberId:
              typeof d.shopperMemberId === "string" ? d.shopperMemberId : null,
            shopperName: String(d.shopperName ?? "Member"),
            createdByUid: String(d.createdByUid ?? ""),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
          };
        });
        list.sort((a, b) => b.day - a.day || b.createdAt - a.createdAt);
        setLiveBazar(list);
      },
    );

    const unsubDeposits = onSnapshot(
      collection(db, ...base, "deposits"),
      (snap) => {
        const list: DepositEntry[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            monthKey: String(d.monthKey ?? liveActiveMonthKey),
            memberId: String(d.memberId ?? ""),
            installmentLabel: String(d.installmentLabel ?? "Deposit"),
            amount: Number(d.amount ?? 0),
            day: Number(d.day ?? 1),
            note: String(d.note ?? ""),
            createdByUid: String(d.createdByUid ?? ""),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
          };
        });
        list.sort((a, b) => a.day - b.day || a.createdAt - b.createdAt);
        setLiveDeposits(list);
      },
    );

    const unsubLogs = onSnapshot(
      query(collection(db, ...base, "logs"), orderBy("createdAt", "desc"), limit(100)),
      (snap) => {
        setLiveLogs(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              monthKey: String(d.monthKey ?? liveActiveMonthKey),
              action: (d.action as AuditActionType) ?? "meal_updated",
              summary: String(d.summary ?? ""),
              actorUid: String(d.actorUid ?? ""),
              actorName: String(d.actorName ?? "Manager"),
              metadata:
                d.metadata && typeof d.metadata === "object"
                  ? (d.metadata as Record<string, string | number | boolean | null>)
                  : undefined,
              createdAt: timestampToMillis(d.createdAt),
            };
          }),
        );
      },
    );

    return () => {
      unsubMeals();
      unsubBazar();
      unsubDeposits();
      unsubLogs();
    };
  }, [hasLiveMonthScope, liveActiveMonthKey, resolvedMessId]);

  // Unified selectors across Demo & Live
  const mess = isDemoMode ? demoState.mess : hasLiveMessScope ? liveMess : null;
  const memberships = useMemo(
    () =>
      isDemoMode
        ? demoState.memberships
        : hasLiveMessScope
          ? liveMemberships
          : [],
    [demoState.memberships, hasLiveMessScope, isDemoMode, liveMemberships],
  );
  const members = useMemo(
    () =>
      isDemoMode
        ? demoState.members
        : hasLiveMessScope
          ? liveMembers
          : [],
    [demoState.members, hasLiveMessScope, isDemoMode, liveMembers],
  );
  const emailInvites = useMemo(
    () =>
      isDemoMode
        ? demoState.emailInvites
        : hasLiveManagerInviteScope
          ? liveEmailInvites
          : [],
    [
      demoState.emailInvites,
      hasLiveManagerInviteScope,
      isDemoMode,
      liveEmailInvites,
    ],
  );
  const months = useMemo(
    () =>
      isDemoMode
        ? demoState.months
        : hasLiveMessScope
          ? liveMonths
          : [],
    [demoState.months, hasLiveMessScope, isDemoMode, liveMonths],
  );
  const activeMonthKey = isDemoMode ? demoActiveMonthKey : liveActiveMonthKey;

  const activeMonth = useMemo(
    () => months.find((m) => m.monthKey === activeMonthKey) ?? months[0] ?? null,
    [activeMonthKey, months],
  );

  const myMembership = useMemo(() => {
    if (isDemoMode) {
      const targetUid =
        demoActorRole === "manager" ? "demo-manager-uid" : "demo-member-uid";
      return memberships.find((m) => m.uid === targetUid) ?? memberships[0] ?? null;
    }
    if (!user) return null;
    return memberships.find((m) => m.uid === user.uid) ?? null;
  }, [demoActorRole, isDemoMode, memberships, user]);

  const realRole: UserRole = useMemo(() => {
    if (isDemoMode) return demoActorRole;
    if (!user || !mess) return "member";
    if (mess.managerUid === user.uid || myMembership?.role === "manager") {
      return "manager";
    }
    return "member";
  }, [demoActorRole, isDemoMode, mess, myMembership?.role, user]);

  const effectivePreviewAsMember = realRole === "manager" && previewAsMember;

  const effectiveRole: UserRole = effectivePreviewAsMember
    ? "member"
    : realRole;
  const isManagerEffective = effectiveRole === "manager";

  const mealsByMember = useMemo(() => {
    if (isDemoMode) {
      return demoState.mealsByMonth[activeMonth?.monthKey ?? ""] ?? {};
    }
    return hasLiveMonthScope ? liveMealsByMember : {};
  }, [activeMonth?.monthKey, demoState.mealsByMonth, hasLiveMonthScope, isDemoMode, liveMealsByMember]);

  const bazarEntries = useMemo(() => {
    if (isDemoMode) {
      return [...(demoState.bazarByMonth[activeMonth?.monthKey ?? ""] ?? [])].sort(
        (a, b) => b.day - a.day || b.createdAt - a.createdAt,
      );
    }
    return hasLiveMonthScope ? liveBazar : [];
  }, [activeMonth?.monthKey, demoState.bazarByMonth, hasLiveMonthScope, isDemoMode, liveBazar]);

  const depositEntries = useMemo(() => {
    if (isDemoMode) {
      return [...(demoState.depositsByMonth[activeMonth?.monthKey ?? ""] ?? [])].sort(
        (a, b) => a.day - b.day || a.createdAt - b.createdAt,
      );
    }
    return hasLiveMonthScope ? liveDeposits : [];
  }, [activeMonth?.monthKey, demoState.depositsByMonth, hasLiveMonthScope, isDemoMode, liveDeposits]);

  const logs = useMemo(() => {
    if (isDemoMode) {
      return [...(demoState.logsByMonth[activeMonth?.monthKey ?? ""] ?? [])].sort(
        (a, b) => b.createdAt - a.createdAt,
      );
    }
    return hasLiveMonthScope ? liveLogs : [];
  }, [activeMonth?.monthKey, demoState.logsByMonth, hasLiveMonthScope, isDemoMode, liveLogs]);

  const ledger = useMemo(() => {
    if (!activeMonth) return null;
    const { year, month } = parseMonthKey(activeMonth.monthKey);
    return computeMonthLedger({
      year,
      month,
      members,
      mealsByMember,
      bazarEntries,
      depositEntries,
      utilityConfig: activeMonth.utilityConfig ?? DEFAULT_UTILITY,
    });
  }, [activeMonth, bazarEntries, depositEntries, mealsByMember, members]);

  const linkedMember = useMemo(() => {
    const linkedId = myMembership?.linkedMemberId;
    if (!linkedId) return null;
    return members.find((m) => m.id === linkedId) ?? null;
  }, [members, myMembership?.linkedMemberId]);

  const appendDemoLog = useCallback(
    (
      prev: DemoStoreState,
      monthKey: string,
      action: AuditActionType,
      summary: string,
    ): Record<string, AuditLogEntry[]> => {
      const existing = prev.logsByMonth[monthKey] ?? [];
      const newEntry: AuditLogEntry = {
        id: `demo-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        monthKey,
        action,
        summary,
        actorUid: "demo-manager-uid",
        actorName: "Sadi (Manager)",
        createdAt: Date.now(),
      };
      return {
        ...prev.logsByMonth,
        [monthKey]: [newEntry, ...existing],
      };
    },
    [],
  );

  const assertManagerWrite = useCallback((): boolean => {
    if (realRole !== "manager" || !isManagerEffective) {
      pushToast({
        variant: "error",
        title: "Read-only Member access",
        description: "Only the Meal Manager can modify mess records.",
      });
      return false;
    }
    return true;
  }, [isManagerEffective, pushToast, realRole]);

  const setActiveMonthKey = useCallback(
    (monthKey: string) => {
      if (isDemoMode) {
        setDemoActiveMonthKey(monthKey);
      } else {
        setLiveActiveMonthKey(monthKey);
      }
    },
    [isDemoMode],
  );

  const switchActiveMess = useCallback(
    async (messId: string) => {
      if (isDemoMode || !user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await setActiveMessOnProfile(clients.db, user.uid, messId);
    },
    [isDemoMode, user],
  );

  const createMess = useCallback(
    async (params: {
      name: string;
      currency: CurrencySymbol;
      initialMemberNames?: string[];
    }) => {
      if (isDemoMode || !user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsCreateMessWorkspace(clients.db, {
        uid: user.uid,
        managerName:
          user.displayName || user.email?.split("@")[0] || "Mess Manager",
        ...params,
      });
      pushToast({
        variant: "success",
        title: "Mess workspace created",
        description: `${params.name} is ready for meal tracking.`,
      });
    },
    [isDemoMode, pushToast, user],
  );

  const joinByInviteCode = useCallback(
    async (inviteCode: string) => {
      if (isDemoMode || !user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      const res = await fsJoinMessByInviteCode(clients.db, {
        uid: user.uid,
        displayName:
          user.displayName || user.email?.split("@")[0] || "Mess Member",
        inviteCode,
      });
      pushToast({
        variant: "success",
        title: `Joined ${res.messName}`,
        description: "You have real-time read-only access to the mess ledger.",
      });
    },
    [isDemoMode, pushToast, user],
  );

  const linkSelfMember = useCallback(
    async (memberId: string) => {
      if (isDemoMode) {
        const targetUid =
          demoActorRole === "manager" ? "demo-manager-uid" : "demo-member-uid";
        setDemoState((prev) => ({
          ...prev,
          memberships: prev.memberships.map((m) =>
            m.uid === targetUid ? { ...m, linkedMemberId: memberId } : m,
          ),
        }));
        pushToast({
          variant: "success",
          title: "Profile linked",
          description: "Your personal summary card is now synced to this row.",
        });
        return;
      }
      if (!user || !mess) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsLinkSelfMemberRow(clients.db, {
        messId: mess.id,
        uid: user.uid,
        memberId,
      });
      pushToast({
        variant: "success",
        title: "Profile linked",
        description: "Your personal summary card is now synced to this row.",
      });
    },
    [demoActorRole, isDemoMode, mess, pushToast, user],
  );

  const createMonth = useCallback(
    async (year: number, month: number) => {
      if (!assertManagerWrite() || !mess) return;
      const monthKey = formatMonthKey(year, month);
      const label = formatMonthLabel(year, month);

      if (isDemoMode) {
        setDemoState((prev) => {
          if (prev.months.some((m) => m.monthKey === monthKey)) {
            return prev;
          }
          const daysInMonth = getDaysInMonth(year, month);
          const emptyDays: MealDaysMap = {};
          for (let d = 1; d <= daysInMonth; d += 1) {
            emptyDays[String(d)] = { l: 0, d: 0 };
          }
          const newMeals: Record<string, MealDaysMap> = {};
          prev.members
            .filter((m) => m.status === "active")
            .forEach((m) => {
              newMeals[m.id] = { ...emptyDays };
            });

          const newMonth: MonthDocument = {
            monthKey,
            year,
            month,
            label,
            utilityConfig: {
              ...DEFAULT_UTILITY,
              activeMemberIds: prev.members
                .filter((m) => m.status === "active")
                .map((m) => m.id),
            },
            isLocked: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          return {
            ...prev,
            months: [newMonth, ...prev.months].sort((a, b) =>
              b.monthKey.localeCompare(a.monthKey),
            ),
            mealsByMonth: { ...prev.mealsByMonth, [monthKey]: newMeals },
            bazarByMonth: { ...prev.bazarByMonth, [monthKey]: [] },
            depositsByMonth: { ...prev.depositsByMonth, [monthKey]: [] },
            logsByMonth: appendDemoLog(
              prev,
              monthKey,
              "month_created",
              `Initialized month ${label}`,
            ),
          };
        });
        setDemoActiveMonthKey(monthKey);
        pushToast({ variant: "success", title: `Created ${label}` });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsCreateMonthDocument(clients.db, {
        messId: mess.id,
        year,
        month,
        members,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      setLiveActiveMonthKey(monthKey);
      pushToast({ variant: "success", title: `Switched to ${label}` });
    },
    [
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const commitMealWrite = useCallback(
    async (params: {
      memberId: string;
      memberName: string;
      day: number;
      mealType: MealType;
      oldValue: number;
      newValue: number;
      existingMemberDays: MealDaysMap;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const mealLabel = params.mealType === "l" ? "Lunch" : "Dinner";

      if (isDemoMode) {
        setDemoState((prev) => {
          const monthMeals = prev.mealsByMonth[activeMonth.monthKey] ?? {};
          const memberDays = { ...(monthMeals[params.memberId] ?? {}) };
          const currentSlot = memberDays[String(params.day)] ?? { l: 0, d: 0 };
          memberDays[String(params.day)] = {
            ...currentSlot,
            [params.mealType]: params.newValue,
          };

          return {
            ...prev,
            mealsByMonth: {
              ...prev.mealsByMonth,
              [activeMonth.monthKey]: {
                ...monthMeals,
                [params.memberId]: memberDays,
              },
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "meal_updated",
              `Updated ${params.memberName}'s Day ${params.day} ${mealLabel}: ${params.oldValue} → ${params.newValue}`,
            ),
          };
        });
      } else {
        if (!user) return;
        const clients = getFirebaseClients();
        if (!clients) return;
        await fsUpdateMealCell(clients.db, {
          messId: mess.id,
          monthKey: activeMonth.monthKey,
          year: activeMonth.year,
          month: activeMonth.month,
          memberId: params.memberId,
          memberName: params.memberName,
          day: params.day,
          mealType: params.mealType,
          oldValue: params.oldValue,
          newValue: params.newValue,
          actorUid: user.uid,
          actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
          existingDays: params.existingMemberDays,
        });
      }
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      user,
    ],
  );

  const updateMealCell = useCallback(
    async (params: {
      memberId: string;
      memberName: string;
      day: number;
      mealType: MealType;
      newValue: number;
      skipUndoToast?: boolean;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const cleanNew = Math.max(0, Math.min(50, Math.floor(params.newValue)));
      const existingMemberDays = mealsByMember[params.memberId] ?? {};
      const oldValue =
        existingMemberDays[String(params.day)]?.[params.mealType] ?? 0;
      if (oldValue === cleanNew) return;

      const mealLabel = params.mealType === "l" ? "Lunch" : "Dinner";

      await commitMealWrite({
        memberId: params.memberId,
        memberName: params.memberName,
        day: params.day,
        mealType: params.mealType,
        oldValue,
        newValue: cleanNew,
        existingMemberDays,
      });

      if (!params.skipUndoToast) {
        pushToast({
          variant: "success",
          title: `Updated ${params.memberName} (Day ${params.day} ${mealLabel})`,
          description: `${oldValue} → ${cleanNew}`,
          action: {
            label: "Undo",
            onClick: () =>
              commitMealWrite({
                memberId: params.memberId,
                memberName: params.memberName,
                day: params.day,
                mealType: params.mealType,
                oldValue: cleanNew,
                newValue: oldValue,
                existingMemberDays: {
                  ...existingMemberDays,
                  [String(params.day)]: {
                    ...(existingMemberDays[String(params.day)] ?? {
                      l: 0,
                      d: 0,
                    }),
                    [params.mealType]: cleanNew,
                  },
                },
              }),
          },
        });
      }
    },
    [
      activeMonth,
      assertManagerWrite,
      commitMealWrite,
      mealsByMember,
      mess,
      pushToast,
    ],
  );

  const addBazar = useCallback(
    async (params: {
      day: number;
      amount: number;
      items: string;
      shopperMemberId: string | null;
      shopperName: string;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      if (isDemoMode) {
        setDemoState((prev) => {
          const list = prev.bazarByMonth[activeMonth.monthKey] ?? [];
          const newEntry: BazarEntry = {
            id: `demo-bazar-${Date.now()}`,
            monthKey: activeMonth.monthKey,
            day: params.day,
            dateIso: formatDateIso(activeMonth.year, activeMonth.month, params.day),
            amount: Number(params.amount.toFixed(2)),
            items: params.items.trim(),
            shopperMemberId: params.shopperMemberId,
            shopperName: params.shopperName.trim(),
            createdByUid: "demo-manager-uid",
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          return {
            ...prev,
            bazarByMonth: {
              ...prev.bazarByMonth,
              [activeMonth.monthKey]: [newEntry, ...list],
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "bazar_added",
              `Added Bazar ${mess.currency}${params.amount.toFixed(2)} (Day ${params.day}): ${params.items.trim()}`,
            ),
          };
        });
        pushToast({ variant: "success", title: "Bazar expense logged" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsAddBazarEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        year: activeMonth.year,
        month: activeMonth.month,
        ...params,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "success", title: "Bazar expense logged" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const editBazar = useCallback(
    async (params: {
      entryId: string;
      day: number;
      amount: number;
      items: string;
      shopperMemberId: string | null;
      shopperName: string;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      if (isDemoMode) {
        setDemoState((prev) => {
          const list = prev.bazarByMonth[activeMonth.monthKey] ?? [];
          return {
            ...prev,
            bazarByMonth: {
              ...prev.bazarByMonth,
              [activeMonth.monthKey]: list.map((b) =>
                b.id === params.entryId
                  ? {
                      ...b,
                      day: params.day,
                      dateIso: formatDateIso(
                        activeMonth.year,
                        activeMonth.month,
                        params.day,
                      ),
                      amount: Number(params.amount.toFixed(2)),
                      items: params.items.trim(),
                      shopperMemberId: params.shopperMemberId,
                      shopperName: params.shopperName.trim(),
                      updatedAt: Date.now(),
                    }
                  : b,
              ),
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "bazar_updated",
              `Updated Day ${params.day} Bazar to ${mess.currency}${params.amount.toFixed(2)}: ${params.items.trim()}`,
            ),
          };
        });
        pushToast({ variant: "success", title: "Bazar entry updated" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateBazarEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        year: activeMonth.year,
        month: activeMonth.month,
        ...params,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "success", title: "Bazar entry updated" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const removeBazar = useCallback(
    async (entry: BazarEntry) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          bazarByMonth: {
            ...prev.bazarByMonth,
            [activeMonth.monthKey]: (
              prev.bazarByMonth[activeMonth.monthKey] ?? []
            ).filter((b) => b.id !== entry.id),
          },
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "bazar_deleted",
            `Removed Day ${entry.day} Bazar ${mess.currency}${entry.amount.toFixed(2)} (${entry.items})`,
          ),
        }));
        pushToast({ variant: "info", title: "Bazar entry deleted" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsDeleteBazarEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        entryId: entry.id,
        day: entry.day,
        amount: entry.amount,
        items: entry.items,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "info", title: "Bazar entry deleted" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const addDeposit = useCallback(
    async (params: {
      memberId: string;
      installmentLabel: string;
      amount: number;
      day: number;
      note: string;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const memberName =
        members.find((m) => m.id === params.memberId)?.displayName ?? "Member";

      if (isDemoMode) {
        setDemoState((prev) => {
          const list = prev.depositsByMonth[activeMonth.monthKey] ?? [];
          const created: DepositEntry = {
            id: `demo-dep-${Date.now()}`,
            monthKey: activeMonth.monthKey,
            memberId: params.memberId,
            installmentLabel: params.installmentLabel.trim(),
            amount: Number(params.amount.toFixed(2)),
            day: params.day,
            note: params.note.trim(),
            createdByUid: "demo-manager-uid",
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          return {
            ...prev,
            depositsByMonth: {
              ...prev.depositsByMonth,
              [activeMonth.monthKey]: [...list, created],
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "deposit_added",
              `Recorded ${params.installmentLabel} ${mess.currency}${params.amount.toFixed(2)} for ${memberName}`,
            ),
          };
        });
        pushToast({
          variant: "success",
          title: `Deposit recorded for ${memberName}`,
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsAddDepositEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        ...params,
        memberName,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "success",
        title: `Deposit recorded for ${memberName}`,
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const removeDeposit = useCallback(
    async (entry: DepositEntry) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const memberName =
        members.find((m) => m.id === entry.memberId)?.displayName ?? "Member";

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          depositsByMonth: {
            ...prev.depositsByMonth,
            [activeMonth.monthKey]: (
              prev.depositsByMonth[activeMonth.monthKey] ?? []
            ).filter((d) => d.id !== entry.id),
          },
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "deposit_deleted",
            `Deleted ${entry.installmentLabel} ${mess.currency}${entry.amount.toFixed(2)} for ${memberName}`,
          ),
        }));
        pushToast({ variant: "info", title: "Deposit deleted" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsDeleteDepositEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        depositId: entry.id,
        memberName,
        installmentLabel: entry.installmentLabel,
        amount: entry.amount,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "info", title: "Deposit deleted" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const saveUtilityConfig = useCallback(
    async (utilityConfig: UtilityConfig) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const total =
        utilityConfig.gasBill +
        utilityConfig.khalaBill +
        utilityConfig.otherBill;

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          months: prev.months.map((m) =>
            m.monthKey === activeMonth.monthKey
              ? { ...m, utilityConfig, updatedAt: Date.now() }
              : m,
          ),
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "bills_updated",
            `Updated Utility Bills (${utilityConfig.splitMode} split, total ${mess.currency}${total.toFixed(2)})`,
          ),
        }));
        pushToast({ variant: "success", title: "Utility bills updated" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateUtilityConfig(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        utilityConfig,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "success", title: "Utility bills updated" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const addMember = useCallback(
    async (params: { displayName: string; emailInvite?: string }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      if (isDemoMode) {
        setDemoState((prev) => {
          const used = new Set(prev.members.map((m) => m.id));
          const base = slugifyMemberId(params.displayName);
          let memberId = base;
          let idx = 2;
          while (used.has(memberId)) {
            memberId = `${base}-${idx}`;
            idx += 1;
          }
          const newMember: RosterMember = {
            id: memberId,
            displayName: params.displayName.trim(),
            avatarColor: pickAvatarColor(prev.members.length),
            status: "active",
            sortOrder: prev.members.length,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          const daysInMonth = getDaysInMonth(activeMonth.year, activeMonth.month);
          const emptyDays: MealDaysMap = {};
          for (let d = 1; d <= daysInMonth; d += 1) {
            emptyDays[String(d)] = { l: 0, d: 0 };
          }
          const currentMeals = prev.mealsByMonth[activeMonth.monthKey] ?? {};

          return {
            ...prev,
            members: [...prev.members, newMember],
            mealsByMonth: {
              ...prev.mealsByMonth,
              [activeMonth.monthKey]: {
                ...currentMeals,
                [memberId]: emptyDays,
              },
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "member_added",
              `Added member ${params.displayName.trim()}`,
            ),
          };
        });
        pushToast({
          variant: "success",
          title: `Added ${params.displayName.trim()}`,
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsAddRosterMember(clients.db, {
        messId: mess.id,
        messName: mess.name,
        monthKey: activeMonth.monthKey,
        year: activeMonth.year,
        month: activeMonth.month,
        displayName: params.displayName,
        emailInvite: params.emailInvite,
        existingMembers: members,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "success",
        title: `Added ${params.displayName.trim()}`,
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const toggleMemberStatus = useCallback(
    async (member: RosterMember) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const nextStatus: MemberStatus =
        member.status === "active" ? "archived" : "active";

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          members: prev.members.map((m) =>
            m.id === member.id ? { ...m, status: nextStatus } : m,
          ),
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "member_updated",
            `${nextStatus === "archived" ? "Archived" : "Reactivated"} member ${member.displayName}`,
          ),
        }));
        pushToast({
          variant: "info",
          title: `${member.displayName} ${nextStatus}`,
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateMemberStatus(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        memberId: member.id,
        displayName: member.displayName,
        status: nextStatus,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "info",
        title: `${member.displayName} ${nextStatus}`,
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const sendMemberEmailInvite = useCallback(
    async (memberId: string, email: string) => {
      if (!assertManagerWrite() || !mess) return;
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          emailInvites: [
            ...prev.emailInvites.filter(
              (i) => i.email !== email.trim().toLowerCase(),
            ),
            {
              email: email.trim().toLowerCase(),
              memberId,
              messId: mess.id,
              messName: mess.name,
              createdAt: Date.now(),
            },
          ],
        }));
        pushToast({
          variant: "success",
          title: "Email pre-invite saved (Demo)",
        });
        return;
      }
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsAssignEmailInvite(clients.db, {
        messId: mess.id,
        messName: mess.name,
        memberId,
        email,
      });
      pushToast({
        variant: "success",
        title: "Email pre-invite saved",
        description: `${email.trim().toLowerCase()} will auto-link on sign-in.`,
      });
    },
    [assertManagerWrite, isDemoMode, mess, pushToast],
  );

  const saveMessSettings = useCallback(
    async (params: {
      name: string;
      currency: CurrencySymbol;
      inviteActive: boolean;
      rotateInviteCode: boolean;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      if (isDemoMode) {
        const nextCode = params.rotateInviteCode
          ? generateInviteCode()
          : mess.inviteCode;
        setDemoState((prev) => ({
          ...prev,
          mess: {
            ...prev.mess,
            name: params.name.trim(),
            currency: params.currency,
            inviteActive: params.inviteActive,
            inviteCode: nextCode,
            updatedAt: Date.now(),
          },
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "settings_updated",
            `Updated mess settings (${params.name.trim()}, ${params.currency})`,
          ),
        }));
        pushToast({ variant: "success", title: "Mess settings saved" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateMessSettings(clients.db, {
        mess,
        monthKey: activeMonth.monthKey,
        ...params,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "success", title: "Mess settings saved" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const importCsv = useCallback(
    async (parsed: ParsedMessCsv) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;

      if (isDemoMode) {
        setDemoState((prev) => {
          const nextMembers = [...prev.members];
          const byName = new Map(
            nextMembers.map((m) => [m.displayName.toLowerCase(), m]),
          );
          const usedIds = new Set(nextMembers.map((m) => m.id));
          const nextMeals = {
            ...(prev.mealsByMonth[activeMonth.monthKey] ?? {}),
          };
          const nextDeposits = [
            ...(prev.depositsByMonth[activeMonth.monthKey] ?? []),
          ];
          const idByParsedName = new Map<string, string>();

          for (const pm of parsed.members) {
            const existing = byName.get(pm.displayName.toLowerCase());
            let memberId = existing?.id;
            if (!memberId) {
              const base = slugifyMemberId(pm.displayName);
              memberId = base;
              let s = 2;
              while (usedIds.has(memberId)) {
                memberId = `${base}-${s}`;
                s += 1;
              }
              usedIds.add(memberId);
              const created: RosterMember = {
                id: memberId,
                displayName: pm.displayName,
                avatarColor: pickAvatarColor(nextMembers.length),
                status: "active",
                sortOrder: nextMembers.length,
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
              nextMembers.push(created);
              byName.set(pm.displayName.toLowerCase(), created);
            }
            idByParsedName.set(pm.displayName, memberId);
            nextMeals[memberId] = pm.days;

            pm.deposits.forEach((dep, idx) => {
              nextDeposits.push({
                id: `csv-dep-${memberId}-${idx}-${Date.now()}`,
                monthKey: activeMonth.monthKey,
                memberId: memberId!,
                installmentLabel: dep.installmentLabel,
                amount: dep.amount,
                day: Math.min(idx * 10 + 1, getDaysInMonth(activeMonth.year, activeMonth.month)),
                note: "Imported from CSV",
                createdByUid: "demo-manager-uid",
                createdAt: Date.now(),
                updatedAt: Date.now(),
              });
            });
          }

          const nextBazar: BazarEntry[] = [
            ...(prev.bazarByMonth[activeMonth.monthKey] ?? []),
            ...parsed.bazarEntries.map((b, idx) => ({
              id: `csv-bazar-${idx}-${Date.now()}`,
              monthKey: activeMonth.monthKey,
              day: b.day,
              dateIso: b.dateIso,
              amount: b.amount,
              items: b.items,
              shopperMemberId: null,
              shopperName: b.shopperName,
              createdByUid: "demo-manager-uid",
              createdAt: Date.now() + idx,
              updatedAt: Date.now() + idx,
            })),
          ];

          const mappedCustom: Record<string, number> = {};
          for (const [name, amt] of Object.entries(
            parsed.utilityConfig.customShares,
          )) {
            const id = idByParsedName.get(name);
            if (id) mappedCustom[id] = amt;
          }

          const updatedMonths = prev.months.map((m) =>
            m.monthKey === activeMonth.monthKey
              ? {
                  ...m,
                  utilityConfig: {
                    ...parsed.utilityConfig,
                    activeMemberIds: Array.from(idByParsedName.values()),
                    customShares: mappedCustom,
                  },
                  updatedAt: Date.now(),
                }
              : m,
          );

          return {
            ...prev,
            members: nextMembers,
            months: updatedMonths,
            mealsByMonth: {
              ...prev.mealsByMonth,
              [activeMonth.monthKey]: nextMeals,
            },
            bazarByMonth: {
              ...prev.bazarByMonth,
              [activeMonth.monthKey]: nextBazar,
            },
            depositsByMonth: {
              ...prev.depositsByMonth,
              [activeMonth.monthKey]: nextDeposits,
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "csv_imported",
              `Imported CSV: ${parsed.members.length} members and ${parsed.bazarEntries.length} daily bazar entries`,
            ),
          };
        });
        pushToast({
          variant: "success",
          title: "Spreadsheet imported",
          description: `Imported ${parsed.members.length} members & ${parsed.bazarEntries.length} bazar records.`,
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsImportCsvIntoMonth(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        year: activeMonth.year,
        month: activeMonth.month,
        parsed,
        existingMembers: members,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "success",
        title: "Spreadsheet imported",
        description: `Imported ${parsed.members.length} members & ${parsed.bazarEntries.length} bazar records.`,
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const resetDemoData = useCallback(() => {
    setDemoState(createInitialDemoState());
    setDemoActiveMonthKey("2026-12");
    pushToast({ variant: "info", title: "Demo sandbox reset to defaults" });
  }, [pushToast]);

  return (
    <MessContext.Provider
      value={{
        loading: isDemoMode ? false : liveLoading,
        isDemoMode,
        mess,
        myMembership,
        memberships,
        realRole,
        effectiveRole,
        isManagerEffective,
        previewAsMember,
        setPreviewAsMember,
        members,
        emailInvites,
        months,
        activeMonth,
        activeMonthKey: activeMonth?.monthKey ?? "",
        setActiveMonthKey,
        bazarEntries,
        depositEntries,
        logs,
        ledger,
        linkedMember,
        switchActiveMess,
        createMess,
        joinByInviteCode,
        linkSelfMember,
        createMonth,
        updateMealCell,
        addBazar,
        editBazar,
        removeBazar,
        addDeposit,
        removeDeposit,
        saveUtilityConfig,
        addMember,
        toggleMemberStatus,
        sendMemberEmailInvite,
        saveMessSettings,
        importCsv,
        resetDemoData,
      }}
    >
      {children}
    </MessContext.Provider>
  );
}

export function useMessWorkspace() {
  const ctx = useContext(MessContext);
  if (!ctx) {
    throw new Error(
      "useMessWorkspace must be used within a MessWorkspaceProvider",
    );
  }
  return ctx;
}
