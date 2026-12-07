import type { MonitoringProvider, ProviderThrottle } from '../ports/provider';
import type { MonitoringCapabilityGroup, MonitoringPolicy, PollingTask } from '../domain/models';
import { MonitoringStateCache } from './state-cache';
import { normalizeObservation } from './normalization';

type SchedulerOptions = {
  now: () => number;
  concurrency: number;
  timeoutMs: number;
  maxRetries: number;
  baseBackoffMs: number;
  maxBackoffMs: number;
  jitter: () => number;
  intervalScale?: (capability: MonitoringCapabilityGroup) => number;
};

const defaultOptions: SchedulerOptions = {
  now: () => Date.now(),
  concurrency: 4,
  timeoutMs: 10_000,
  maxRetries: 3,
  baseBackoffMs: 1_000,
  maxBackoffMs: 5 * 60_000,
  jitter: () => Math.random(),
};

export class PollingScheduler {
  private tasks = new Map<string, PollingTask>();
  private active = new Set<string>();
  private failures = new Map<string, number>();
  private timer?: ReturnType<typeof setInterval>;
  private stopped = true;
  private running = new Set<AbortController>();
  private lastProviderAttempt = new Map<string, number>();

  constructor(
    private readonly providers: ReadonlyMap<string, MonitoringProvider>,
    readonly cache = new MonitoringStateCache(),
    private readonly options: SchedulerOptions = defaultOptions,
    private readonly throttles: readonly ProviderThrottle[] = [],
  ) {}

  configure(policies: readonly MonitoringPolicy[]) {
    const next = new Map<string, PollingTask>();
    for (const policy of policies) {
      this.cache.setStatus(policy.deviceId, policy.mode === 'not-monitored' || policy.mode === 'disabled' ? 'not-monitored' : 'enabled');
      if (policy.mode === 'not-monitored' || policy.mode === 'disabled') continue;
      for (const capability of policy.capabilities) {
        const intervalMs = policy.intervalsMs[capability];
        if (intervalMs === undefined || !Number.isFinite(intervalMs) || intervalMs <= 0) continue;
        const id = `${policy.deviceId}|${policy.providerId}|${capability}`;
        const previous = this.tasks.get(id);
        next.set(id, {
          id,
          deviceId: policy.deviceId,
          providerId: policy.providerId,
          capability,
          intervalMs: intervalMs,
          priority: capability === 'alarms' ? 10 : capability === 'reachability' ? 8 : 5,
          nextRunAt: previous?.nextRunAt ?? this.options.now(),
          timeoutMs: this.options.timeoutMs,
          maxRetries: this.options.maxRetries,
        });
      }
    }
    this.tasks = next;
  }

  taskCount() {
    return this.tasks.size;
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.timer = setInterval(() => void this.tick(), 250);
    this.timer.unref?.();
    void this.tick();
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    for (const controller of this.running) controller.abort();
  }

  async tick() {
    const now = this.options.now();
    const due = [...this.tasks.values()]
      .filter((task) => task.nextRunAt <= now && !this.active.has(task.id))
      .sort((left, right) => right.priority - left.priority || left.nextRunAt - right.nextRunAt);
    const capacity = Math.max(this.options.concurrency - this.active.size, 0);
    await Promise.all(due.slice(0, capacity).map((task) => this.poll(task)));
  }

  private async poll(task: PollingTask) {
    const provider = this.providers.get(task.providerId);
    if (!provider || this.active.has(task.id)) {
      if (!provider) task.nextRunAt = this.options.now() + task.intervalMs;
      return;
    }
    if (!provider.supportedCapabilities.has(task.capability)) {
      task.nextRunAt = this.options.now() + task.intervalMs;
      return;
    }
    const throttle = this.throttles.find((item) => item.providerId === task.providerId)?.minimumIntervalMs ?? 0;
    const lastProviderRun = this.lastProviderAttempt.get(task.providerId) ?? 0;
    if (this.options.now() - lastProviderRun < throttle) return;

    this.active.add(task.id);
    this.lastProviderAttempt.set(task.providerId, this.options.now());
    const controller = new AbortController();
    this.running.add(controller);
    const attemptedAt = new Date(this.options.now()).toISOString();
    this.cache.recordAttempt(task.deviceId, task.capability, attemptedAt);
    try {
      const observation = await withTimeout(
        provider.observe({ deviceId: task.deviceId, capability: task.capability, signal: controller.signal }),
        task.timeoutMs,
        controller,
      );
      this.cache.recordSuccess(normalizeObservation(observation));
      this.failures.delete(task.id);
      task.nextRunAt = this.options.now() + task.intervalMs;
    } catch (error) {
      const kind = error instanceof Error && /timeout/i.test(error.message)
        ? 'timeout'
        : error instanceof Error && /auth/i.test(error.message)
          ? 'auth'
          : error instanceof Error && /schema/i.test(error.message)
            ? 'schema'
            : controller.signal.aborted
              ? 'cancelled'
              : 'network';
      this.cache.recordFailure(task.deviceId, task.capability, new Date(this.options.now()).toISOString(), kind, classifyError(error));
      const failureCount = (this.failures.get(task.id) ?? 0) + 1;
      this.failures.set(task.id, failureCount);
      if (failureCount > task.maxRetries) {
        task.nextRunAt = this.options.now() + task.intervalMs;
        this.failures.delete(task.id);
      } else {
        const exponential = Math.min(this.options.baseBackoffMs * 2 ** (failureCount - 1), this.options.maxBackoffMs);
        task.nextRunAt = this.options.now() + exponential + Math.floor(exponential * 0.25 * this.options.jitter());
      }
    } finally {
      this.running.delete(controller);
      this.active.delete(task.id);
    }
  }
}

function classifyError(error: unknown) {
  if (error instanceof Error) {
    if (/auth/i.test(error.message)) return 'PROVIDER_AUTH_ERROR';
    if (/timeout/i.test(error.message)) return 'PROVIDER_TIMEOUT';
    if (/schema/i.test(error.message)) return 'PROVIDER_SCHEMA_ERROR';
    return 'PROVIDER_NETWORK_ERROR';
  }
  return 'PROVIDER_UNKNOWN_ERROR';
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, controller: AbortController) {
  let timeout: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new Error('PROVIDER_TIMEOUT'));
    }, timeoutMs);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timeout));
}
