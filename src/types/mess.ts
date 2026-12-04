export type CurrencySymbol = "৳" | "$" | "₹" | "€" | "£";

export type UserRole = "manager" | "member";

export type AuthPortalMode = "manager" | "member";

export type MemberStatus = "active" | "archived";

export type MealType = "l" | "d";

export type AvatarColor =
  | "emerald"
  | "indigo"
  | "amber"
  | "rose"
  | "sky"
  | "violet";

export interface DayMealCount {
  l: number;
  d: number;
}

export type MealDaysMap = Record<string, DayMealCount>;

export interface UserProfile {
  uid: string;
  email: string | null;
  phoneNumber: string | null;
  displayName: string;
  photoURL: string | null;
  activeMessId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface UserMessRef {
  messId: string;
  messName: string;
  role: UserRole;
  joinedAt: number;
}

export interface MessWorkspace {
  id: string;
  name: string;
  currency: CurrencySymbol;
  managerUid: string;
  managerName: string;
  inviteCode: string;
  inviteActive: boolean;
  lastTransferId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MessMembership {
  uid: string;
  role: UserRole;
  displayName: string;
  linkedMemberId: string | null;
  joinSource:
    | "creator"
    | "invite_code"
    | "email_invite"
    | "phone_invite"
    | "manager_transfer"
    | "manager_added";
  inviteCodeUsed: string | null;
  joinedAt: number;
}

export interface RosterMember {
  id: string;
  displayName: string;
  avatarColor: AvatarColor;
  status: MemberStatus;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface EmailInvite {
  email: string;
  memberId: string;
  messId: string;
  messName: string;
  createdAt: number;
}

export type ContactType = "email" | "phone";

export interface ContactDirectoryEntry {
  contactKey: string;
  uid: string;
  displayName: string;
  contactType: ContactType;
  activeMessId: string | null;
  updatedAt: number;
}

export interface InitialRoommateInput {
  displayName: string;
  email?: string;
  phone?: string;
  registeredUid?: string;
  contactKey?: string;
}

export interface PhoneInvite {
  phoneNumber: string;
  memberId: string;
  messId: string;
  messName: string;
  createdAt: number;
}

export type ManagerTransferStatus = "pending" | "accepted" | "cancelled";

export interface ManagerTransfer {
  id: string;
  messId: string;
  messName: string;
  fromUid: string;
  fromName: string;
  targetUid: string | null;
  targetEmail: string | null;
  targetPhone: string | null;
  targetMemberId: string | null;
  targetName: string;
  targetMonthKey: string;
  handoverCode: string;
  status: ManagerTransferStatus;
  acceptedByUid: string | null;
  createdAt: number;
  expiresAt: number;
  acceptedAt: number | null;
}

export interface ManagerTransferCodeLookup {
  code: string;
  messId: string;
  transferId: string;
  messName: string;
  targetMonthKey: string;
  active: boolean;
  createdAt: number;
}

export type UtilitySplitMode = "equal" | "custom";

export interface UtilityConfig {
  gasBill: number;
  khalaBill: number;
  otherBill: number;
  otherBillLabel: string;
  splitMode: UtilitySplitMode;
  activeMemberIds: string[];
  customShares: Record<string, number>;
}

export interface MonthDocument {
  monthKey: string;
  year: number;
  month: number;
  label: string;
  managerUid: string;
  managerName: string;
  utilityConfig: UtilityConfig;
  isLocked: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface MemberMonthMeals {
  memberId: string;
  monthKey: string;
  days: MealDaysMap;
  updatedAt: number;
}

export type BazarEntryKind = "expense" | "deduction";

export interface BazarEntry {
  id: string;
  monthKey: string;
  day: number;
  dateIso: string;
  amount: number;
  kind?: BazarEntryKind;
  items: string;
  shopperMemberId: string | null;
  shopperName: string;
  createdByUid: string;
  createdAt: number;
  updatedAt: number;
}

export type DepositEntryKind = "deposit" | "refund";

export interface DepositEntry {
  id: string;
  monthKey: string;
  memberId: string;
  installmentLabel: string;
  amount: number;
  kind?: DepositEntryKind;
  day: number;
  note: string;
  createdByUid: string;
  createdAt: number;
  updatedAt: number;
}

export type AuditActionType =
  | "meal_updated"
  | "bazar_added"
  | "bazar_deducted"
  | "bazar_updated"
  | "bazar_deleted"
  | "deposit_added"
  | "deposit_refunded"
  | "deposit_updated"
  | "deposit_deleted"
  | "bills_updated"
  | "member_added"
  | "member_updated"
  | "member_removed"
  | "member_left"
  | "csv_imported"
  | "month_created"
  | "settings_updated"
  | "manager_transfer_initiated"
  | "manager_transfer_cancelled"
  | "manager_transferred";

export interface AuditLogEntry {
  id: string;
  monthKey: string;
  action: AuditActionType;
  summary: string;
  actorUid: string;
  actorName: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: number;
}

export interface DailyAggregate {
  day: number;
  dateIso: string;
  lunchTotal: number;
  dinnerTotal: number;
  mealTotal: number;
  bazarCost: number;
  bazarMinor: number;
  bazarCount: number;
  cumulativeMeals: number;
  cumulativeBazarCost: number;
  cumulativeMealRate: number;
}

export interface MemberComputedRow {
  member: RosterMember;
  days: MealDaysMap;
  lunchCount: number;
  dinnerCount: number;
  mealCount: number;
  mealCost: number;
  mealCostMinor: number;
  utilityShare: number;
  utilityShareMinor: number;
  totalCost: number;
  totalCostMinor: number;
  deposits: DepositEntry[];
  totalDeposit: number;
  totalDepositMinor: number;
  remaining: number;
  remainingMinor: number;
}

export interface ComputedMonthLedger {
  year: number;
  month: number;
  monthKey: string;
  daysInMonth: number;
  totalLunch: number;
  totalDinner: number;
  totalMeals: number;
  totalBazarCost: number;
  totalBazarMinor: number;
  mealRate: number;
  totalUtilityCost: number;
  totalUtilityMinor: number;
  totalMessCost: number;
  totalMessCostMinor: number;
  totalDepositsCollected: number;
  totalDepositsMinor: number;
  messCashRemaining: number;
  messCashRemainingMinor: number;
  netBalanceAfterBills: number;
  netBalanceAfterBillsMinor: number;
  unallocatedBazarWarning: boolean;
  dailyAggregates: DailyAggregate[];
  memberRows: MemberComputedRow[];
}
