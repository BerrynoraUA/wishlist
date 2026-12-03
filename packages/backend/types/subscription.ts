export enum SubscriptionPlan {
  Free = "free",
  Pro = "pro",
}

export enum BillingInterval {
  Monthly = "monthly",
  Yearly = "yearly",
}

export interface SubscriptionStatus {
  plan: SubscriptionPlan;
  isActive: boolean;
  expiresAt: string | null;
  revenuecatCustomerId: string | null;
  paddleSubscriptionId: string | null;
}

export interface PricingTier {
  plan: SubscriptionPlan;
  name: string;
  description: string;
  monthlyPrice: number;
  yearlyPrice: number;
  features: PricingFeature[];
  highlighted?: boolean;
}

export interface PricingFeature {
  label: string;
  included: boolean;
  highlight?: boolean;
}

// The database enforces the same numbers (migration 20261203120000); change both together.
export const FREE_LIMITS = {
  maxWishlists: 5,
  maxItemsPerWishlist: 10,
  maxSecretSantaEvents: 1,
} as const;

/** Whether the database refused a write because it would pass a free plan limit. */
export function isPlanLimitError(error: unknown) {
  return (
    typeof error === "object" && error !== null && "hint" in error && error.hint === "plan_limit"
  );
}

export const PRICING = {
  monthly: 3.99,
  yearly: 24.99,
  get yearlySavingsPercent() {
    return Math.round((1 - this.yearly / (this.monthly * 12)) * 100);
  },
} as const;
