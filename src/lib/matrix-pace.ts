/** Stay under the Routes API cap of 3,000 elements per minute. */
const DEFAULT_BUDGET = 2_500;
const DEFAULT_WINDOW_MS = 60_000;

export class ElementPacer {
  private sent: { at: number; count: number }[] = [];
  private tail: Promise<void> = Promise.resolve();

  constructor(
    private readonly budget = DEFAULT_BUDGET,
    private readonly windowMs = DEFAULT_WINDOW_MS,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = delay,
  ) {}

  reserve(count: number): Promise<void> {
    if (count > this.budget) {
      return Promise.reject(
        new Error(`A drive-time batch of ${count} elements is larger than the per-minute budget.`),
      );
    }
    const run = this.tail.then(() => this.reserveUnlocked(count));
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async reserveUnlocked(count: number): Promise<void> {
    while (true) {
      const now = this.now();
      this.sent = this.sent.filter((item) => now - item.at < this.windowMs);
      const used = this.sent.reduce((sum, item) => sum + item.count, 0);
      if (used + count <= this.budget) {
        this.sent.push({ at: now, count });
        return;
      }
      const oldest = this.sent[0];
      const wait = oldest ? Math.max(50, this.windowMs - (now - oldest.at) + 25) : 50;
      await this.sleep(wait);
    }
  }
}

export function matrixErrorMessage(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const message = matrixErrorMessage(item);
      if (message) return message;
    }
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const error = (value as { error?: unknown }).error;
  if (typeof error === "string") return error.trim() || null;
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message.trim() || null;
  }
  return null;
}

export function isRetryableMatrixFailure(status: number, message: string | null): boolean {
  if (status === 429 || status >= 500) return true;
  if (!message) return false;
  return /quota|rate limit|resource has been exhausted|per minute/i.test(message);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
