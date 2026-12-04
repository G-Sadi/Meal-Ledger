import { z } from "zod";
import { normalizePhoneNumber } from "@/lib/phone";

export const CURRENCY_OPTIONS = ["৳", "$", "₹", "€", "£"] as const;

export const currencySchema = z.enum(CURRENCY_OPTIONS);

export const monthKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must use YYYY-MM format");

export const e164PhoneSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    const normalized = normalizePhoneNumber(val);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message:
          "Enter a valid phone number (e.g. 01712345678 or +8801712345678)",
      });
      return z.NEVER;
    }
    return normalized;
  });

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit OTP verification code");

export const mealCountSchema = z
  .number()
  .int("Meal count must be a whole number")
  .min(0, "Meal count cannot be negative")
  .max(50, "Meal count cannot exceed 50 per meal slot");

export const moneyAmountSchema = z
  .number()
  .finite("Amount must be a finite number")
  .positive("Amount must be greater than zero")
  .max(10_000_000, "Amount exceeds maximum allowed limit");

export const nonNegativeMoneySchema = z
  .number()
  .finite("Amount must be a finite number")
  .min(0, "Amount cannot be negative")
  .max(10_000_000, "Amount exceeds maximum allowed limit");

export const createMessSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Mess name must be at least 2 characters")
    .max(80, "Mess name must be under 80 characters"),
  currency: currencySchema.default("৳"),
  initialMembers: z
    .array(z.string().trim().min(1).max(60))
    .max(50)
    .optional(),
});

export const joinInviteSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{6,16}$/, "Enter a valid 6–16 character invite code"),
});

export const handoverCodeSchema = z.object({
  handoverCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{6,16}$/, "Enter a valid 6–16 character handover code"),
});

export const bazarEntryInputSchema = z.object({
  day: z.number().int().min(1).max(31),
  amount: moneyAmountSchema,
  kind: z.enum(["expense", "deduction"]).default("expense"),
  items: z
    .string()
    .trim()
    .min(1, "Enter at least one bazar item or note")
    .max(300, "Bazar notes must be 300 characters or fewer"),
  shopperMemberId: z.string().trim().max(64).nullable(),
  shopperName: z
    .string()
    .trim()
    .min(1, "Shopper name is required")
    .max(80, "Shopper name must be under 80 characters"),
});

export const depositEntryInputSchema = z.object({
  memberId: z.string().trim().min(1, "Select a member").max(64),
  installmentLabel: z
    .string()
    .trim()
    .min(1, "Installment label is required")
    .max(40, "Label must be 40 characters or fewer"),
  amount: moneyAmountSchema,
  kind: z.enum(["deposit", "refund"]).default("deposit"),
  day: z.number().int().min(1).max(31),
  note: z.string().trim().max(200, "Note must be 200 characters or fewer"),
});

export const utilityConfigSchema = z.object({
  gasBill: nonNegativeMoneySchema,
  khalaBill: nonNegativeMoneySchema,
  otherBill: nonNegativeMoneySchema,
  otherBillLabel: z.string().trim().max(50),
  splitMode: z.enum(["equal", "custom"]),
  activeMemberIds: z.array(z.string().trim().min(1).max(64)).max(100),
  customShares: z.record(z.string(), nonNegativeMoneySchema),
});

export const memberInputSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Member name is required")
    .max(60, "Name must be 60 characters or fewer"),
  emailInvite: z
    .union([
      z.literal(""),
      z.string().trim().email("Enter a valid email address").max(120),
    ])
    .optional(),
  phoneInvite: z
    .union([z.literal(""), e164PhoneSchema])
    .optional(),
});

export const managerTransferInitiateSchema = z
  .object({
    targetUid: z.string().trim().max(128).nullable(),
    targetEmail: z
      .union([
        z.null(),
        z.string().trim().email("Enter a valid target email").max(120),
      ]),
    targetPhone: z.union([z.null(), e164PhoneSchema]),
    targetMemberId: z.string().trim().max(64).nullable(),
    targetName: z
      .string()
      .trim()
      .min(1, "Nominee name is required")
      .max(80, "Name must be 80 characters or fewer"),
    targetMonthKey: monthKeySchema,
  })
  .refine(
    (data) =>
      Boolean(data.targetUid || data.targetEmail || data.targetPhone),
    {
      message:
        "Specify a joined member account, an email address, or a phone number for the nominee.",
    },
  );

export const contactInputSchema = z.object({
  contact: z
    .string()
    .trim()
    .min(3, "Enter a registered email address or phone number")
    .max(120, "Input is too long"),
});
