export class HttpRequestBudget {
  private active = 0;
  private peak = 0;
  private completed = 0;
  private lastActiveAt = 0;
  private totalWaitMs = 0;
  private waitSamples = 0;
  private busyMs = 0;
  private busySince: number | null = null;
  private observedSince = Date.now();
  private readonly queue: Array<() => void> = [];

  constructor(private readonly limit: number) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('HTTP_BUDGET_INVALID');
  }

  async run<T>(operation: () => Promise<T>): Promise<T> {
    const requestedAt = Date.now();
    await this.acquire();
    const wait = Date.now() - requestedAt;
    this.totalWaitMs += wait;
    this.waitSamples += 1;
    try {
      return await operation();
    } finally {
      this.completed += 1;
      this.lastActiveAt = Date.now();
      this.active -= 1;
      if (this.active === 0 && this.busySince !== null) {
        this.busyMs += Date.now() - this.busySince;
        this.busySince = null;
      }
      this.queue.shift()?.();
    }
  }

  diagnostics() {
    return {
      limit: this.limit,
      active: this.active,
      peak: this.peak,
      queued: this.queue.length,
      completed: this.completed,
      lastActiveAt: this.lastActiveAt ? new Date(this.lastActiveAt).toISOString() : null,
      averageSemaphoreWaitMs: this.waitSamples ? Math.round(this.totalWaitMs / this.waitSamples) : 0,
      averageUtilization: this.averageUtilization(),
    };
  }

  private acquire() {
    if (this.active < this.limit) {
      if (this.active === 0) this.busySince = Date.now();
      this.active += 1;
      this.peak = Math.max(this.peak, this.active);
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => this.queue.push(() => {
      if (this.active === 0) this.busySince = Date.now();
      this.active += 1;
      this.peak = Math.max(this.peak, this.active);
      resolve();
    }));
  }

  private averageUtilization() {
    let busy = this.busyMs;
    if (this.busySince !== null) busy += Date.now() - this.busySince;
    const elapsed = Math.max(1, Date.now() - this.observedSince);
    if (this.busySince !== null && this.active === 0) this.busySince = null;
    return Number((Math.min(1, busy / elapsed)).toFixed(4));
  }
}
