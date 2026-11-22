import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge Tailwind class names safely
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format numeric currency amount as USD ($XX.XX)
 */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Format ISO date string into human-readable date
 */
export function formatDate(dateString: string): string {
  try {
    const d = new Date(dateString);
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  } catch {
    return dateString;
  }
}

/**
 * Format ISO date string with time
 */
export function formatDateTime(dateString: string): string {
  try {
    const d = new Date(dateString);
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(d);
  } catch {
    return dateString;
  }
}

/**
 * Mask AWS resource IDs for public display (e.g. i-0a1b2c3d4e5f60001 -> i-****60001)
 */
export function maskResourceId(id: string): string {
  if (!id) return "unknown";
  if (id.length <= 8) return id;
  const prefix = id.split("-")[0] || "";
  const suffix = id.slice(-5);
  return `${prefix}-****${suffix}`;
}

/**
 * Mask AWS ARNs for public display
 */
export function maskArn(arn: string): string {
  if (!arn) return "";
  return arn.replace(/:\d{12}:/, ":****1234:");
}

/**
 * Return Tailwind color configuration for risk levels
 */
export function getRiskColor(level: "low" | "medium" | "high"): {
  bg: string;
  text: string;
  border: string;
} {
  switch (level) {
    case "low":
      return {
        bg: "rgba(34, 197, 94, 0.15)",
        text: "text-emerald-400",
        border: "border-emerald-500/30",
      };
    case "medium":
      return {
        bg: "rgba(245, 158, 11, 0.15)",
        text: "text-amber-400",
        border: "border-amber-500/30",
      };
    case "high":
      return {
        bg: "rgba(239, 68, 68, 0.15)",
        text: "text-rose-400",
        border: "border-rose-500/30",
      };
    default:
      return {
        bg: "rgba(148, 163, 184, 0.15)",
        text: "text-slate-400",
        border: "border-slate-500/30",
      };
  }
}
