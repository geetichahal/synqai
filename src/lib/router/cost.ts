/**
 * Paid-lane money: what a request costs, and how much has been spent this month.
 */
import type { Pricing, Usage } from "../providers/types";

export function costUsd(pricing: Pricing, usage: Usage): number {
  const tier =
    pricing.longPrompt && usage.inputTokens > pricing.longPrompt.aboveInputTokens ? pricing.longPrompt : pricing;
  return (usage.inputTokens * tier.inputPerMillion + usage.outputTokens * tier.outputPerMillion) / 1_000_000;
}

export interface SpendState {
  /** "YYYY-MM" (UTC) the total belongs to. */
  month: string;
  spentUsd: number;
}

function monthOf(t: number): string {
  return new Date(t).toISOString().slice(0, 7);
}

/** Monthly paid spend. Starts again at 0 when the month changes. */
export class SpendTracker {
  private state: SpendState;
  private readonly now: () => number;

  constructor(opts: { state?: SpendState; now?: () => number } = {}) {
    this.now = opts.now ?? Date.now;
    this.state = opts.state ? { ...opts.state } : { month: monthOf(this.now()), spentUsd: 0 };
  }

  spentThisMonth(): number {
    return this.state.month === monthOf(this.now()) ? this.state.spentUsd : 0;
  }

  add(usd: number): void {
    const month = monthOf(this.now());
    if (this.state.month !== month) this.state = { month, spentUsd: 0 };
    this.state.spentUsd += usd;
  }

  getState(): SpendState {
    return { ...this.state };
  }
}
