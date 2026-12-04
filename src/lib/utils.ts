import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { AvatarColor } from "@/types/mess";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const AVATAR_COLORS: AvatarColor[] = [
  "emerald",
  "indigo",
  "amber",
  "rose",
  "sky",
  "violet",
];

export function pickAvatarColor(index: number): AvatarColor {
  const color = AVATAR_COLORS[Math.abs(index) % AVATAR_COLORS.length];
  return color ?? "indigo";
}

export function slugifyMemberId(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return base || `member-${Math.random().toString(36).slice(2, 7)}`;
}

export function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `ML-${suffix}`;
}

export function generateHandoverCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `HM-${suffix}`;
}
