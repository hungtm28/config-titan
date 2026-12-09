import type { MonitoringProvider, ProviderThrottle } from '../ports/provider';
import type { MonitoringCapabilityGroup, MonitoringPolicy, PollingTask, TaskDiagnostic } from '../domain/models';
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
  stagger?: boolean;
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
  private plannedTaskCount = 0;
  private skippedTasks = new Map<string, number>();
  private activeDevices = new Set<string>();
  private diagnosticsByTask = new Map<string, {
    requestCount: number;
    skippedCount: number;
    lastLatencyMs: number | null;
    collectionDurationMs: number | null;
    scheduleDelayMs: number;
    coalescedCycleCount: number;
    lastStartedAt: number | null;
    effectiveIntervalMs: number | null;
    queueWaitMs: number;
    deviceLockWaitMs: number;
    firstSeenAt: number;
    effectiveIntervals: number[];
    deadlineMissCount: number;
  }>();
  private queueSampleCount = 0;
  private queueDepthTotal = 0;
  private maximumActive = 0;
  private tickPromise?: Promise<void>;
  private dispatchNoopCount = 0;
  private deadlineMissCount = 0;
  private utilizationTotal = 0;
  private utilizationSamples = 0;

  constructor(
    private providers: ReadonlyMap<string, MonitoringProvider>,
    readonly cache = new MonitoringStateCache(),
    private readonly options: SchedulerOptions = defaultOptions,
    private readonly throttles: readonly ProviderThrottle[] = [],
  ) {}

  replaceProviders(providers: ReadonlyMap<string, MonitoringProvider>) {
    this.providers = providers;
  }

  private aggregateEffectiveIntervals() {
    const result: Partial<Record<MonitoringCapabilityGroup, { p50: number | null; p95: number | null; p99: number | null }>> = {};
    for (const task of this.tasks.values()) {
      const values = this.diagnosticsByTask.get(task.id)?.effectiveIntervals ?? [];
      if (!values.length) continue;
      const sorted = [...values].sort((left, right) => left - right);
      result[task.capability] = {
        p50: percentile(sorted, 0.5),
        p95: percentile(sorted, 0.95),
        p99: percentile(sorted, 0.99),
      };
    }
    return result;
  }

  configure(policies: readonly MonitoringPolicy[]) {
    const next = new Map<string, PollingTask>();
    let plannedTaskCount = 0;
    const skippedTasks = new Map<string, number>();
    for (const policy of policies) {
      this.cache.setStatus(policy.deviceId, policy.mode === 'not-monitored' || policy.mode === 'disabled' ? 'not-monitored' : 'enabled');
      if (policy.mode === 'not-monitored' || policy.mode === 'disabled') continue;
      for (const capability of policy.capabilities) {
        const intervalMs = policy.intervalsMs[capability];
        if (intervalMs === undefined || !Number.isFinite(intervalMs) || intervalMs <= 0) continue;
        plannedTaskCount += 1;
        const provider = this.providers.get(policy.providerId);
        if (!provider || !provider.supportedCapabilities.has(capability)) {
          const reason = !provider ? 'provider-unavailable' : 'capability-unsupported';
          skippedTasks.set(reason, (skippedTasks.get(reason) ?? 0) + 1);
          continue;
        }
        const id = `${policy.deviceId}|${policy.providerId}|${capability}`;
        const previous = this.tasks.get(id);
        next.set(id, {
          id,
          deviceId: policy.deviceId,
          providerId: policy.providerId,
          capability,
          intervalMs: intervalMs,
          priority: priorityFor(capability),
          nextRunAt: previous?.nextRunAt ?? this.options.now() + this.initialStagger(id, capability === 'identity' ? 1_000 : intervalMs),
          timeoutMs: this.options.timeoutMs,
          maxRetries: this.options.maxRetries,
        });
      }
    }
    this.tasks = next;
    this.plannedTaskCount = plannedTaskCount;
    this.skippedTasks = skippedTasks;
  }

  taskCount() {
    return this.tasks.size;
  }

  plannedTasks() {
    return this.plannedTaskCount;
  }

  skippedTaskSummary() {
    return Object.fromEntries(this.skippedTasks);
  }

  diagnostics(): TaskDiagnostic[] {
    return [...this.tasks.values()].map((task) => ({
      id: task.id,
      deviceId: task.deviceId,
      providerId: task.providerId,
      capability: task.capability,
      active: this.active.has(task.id),
      collectionMode: this.collectionMode(task.deviceId),
      nextRunAt: new Date(task.nextRunAt).toISOString(),
      backoffActive: (this.failures.get(task.id) ?? 0) > 0,
      ...(this.diagnosticsByTask.get(task.id) ?? emptyTaskDiagnostics()),
        effectiveIntervalMs: this.diagnosticsByTask.get(task.id)?.effectiveIntervalMs ?? null,
    })).sort((left, right) => left.id.localeCompare(right.id));
  }

  schedulerDiagnostics() {
    return {
      concurrency: this.options.concurrency,
      maximumActive: this.maximumActive,
      averageQueueDepth: this.queueSampleCount === 0
        ? 0
        : Number((this.queueDepthTotal / this.queueSampleCount).toFixed(2)),
      dispatchNoopCount: this.dispatchNoopCount,
      deadlineMissCount: this.deadlineMissCount,
      identityProgress: this.identityProgress(),
      averageWorkerUtilization: this.utilizationSamples
        ? Number((this.utilizationTotal / this.utilizationSamples).toFixed(4))
        : 0,
      effectiveIntervals: this.aggregateEffectiveIntervals(),
    };
  }

  private identityProgress() {
    const tasks = [...this.tasks.values()].filter((task) => task.capability === 'identity');
    const completed = tasks.filter((task) => this.cache.state(task.deviceId).latestByCapability.identity?.lastSuccessAt).length;
    return { total: tasks.length, completed, pending: tasks.length - completed };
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

  tick() {
    if (this.tickPromise) return this.tickPromise;
    this.tickPromise = this.drainEligibleTasks().finally(() => {
      this.tickPromise = undefined;
    });
    return this.tickPromise;
  }

  private async drainEligibleTasks() {
    let now = this.options.now();
    const running = new Set<Promise<void>>();
    do {
      now = this.options.now();
      const capacity = Math.max(this.options.concurrency - running.size, 0);
      const locked = new Set(this.activeDevices);
      const selected: PollingTask[] = [];
      const due = [...this.tasks.values()]
        .filter((task) => task.nextRunAt <= now && !this.active.has(task.id))
        .sort((left, right) => taskDeadlineScore(left, now) - taskDeadlineScore(right, now)
          || right.priority - left.priority
          || left.nextRunAt - right.nextRunAt
          || left.id.localeCompare(right.id));
      for (const task of due) {
        if (selected.length >= capacity) break;
        if (locked.has(task.deviceId)) {
          continue;
        }
        locked.add(task.deviceId);
        selected.push(task);
      }
      this.queueSampleCount += 1;
      this.queueDepthTotal += Math.max(0, due.length - selected.length);
      for (const task of selected) {
        const diagnostics = this.diagnosticsByTask.get(task.id) ?? emptyTaskDiagnostics(this.options.now());
        diagnostics.queueWaitMs = Math.max(0, this.options.now() - task.nextRunAt);
        this.diagnosticsByTask.set(task.id, diagnostics);
        const work = this.poll(task).finally(() => running.delete(work));
        running.add(work);
      }
      this.maximumActive = Math.max(this.maximumActive, running.size);
      this.utilizationTotal += running.size / this.options.concurrency;
      this.utilizationSamples += 1;
      if (running.size > 0 && (selected.length === 0 || running.size >= this.options.concurrency)) {
        await Promise.race(running);
      }
    } while (running.size > 0 || this.hasImmediatelyEligibleTasks());
  }

  private hasImmediatelyEligibleTasks() {
    const now = this.options.now();
    return [...this.tasks.values()].some((task) =>
      task.nextRunAt <= now && !this.active.has(task.id) && !this.activeDevices.has(task.deviceId),
    );
  }

  private async poll(task: PollingTask) {
    const dueAt = task.nextRunAt;
    const provider = this.providers.get(task.providerId);
    if (!provider || this.active.has(task.id) || this.activeDevices.has(task.deviceId)) {
      this.dispatchNoopCount += 1;
      if (!provider) task.nextRunAt = this.options.now() + task.intervalMs;
      return;
    }
    if (!provider.supportedCapabilities.has(task.capability)) {
      task.nextRunAt = this.options.now() + task.intervalMs;
      return;
    }
    if (this.isConditional(task.capability)) {
      const mode = this.collectionMode(task.deviceId);
      if (mode !== 'active') {
        const diagnostics = this.diagnosticsByTask.get(task.id) ?? emptyTaskDiagnostics(this.options.now());
        diagnostics.skippedCount += 1;
        diagnostics.scheduleDelayMs = Math.max(0, this.options.now() - task.nextRunAt);
        this.diagnosticsByTask.set(task.id, diagnostics);
        task.nextRunAt = nextFixedRun(dueAt, task.intervalMs, this.options.now());
        return;
      }
    }
    const throttle = this.throttles.find((item) => item.providerId === task.providerId)?.minimumIntervalMs ?? 0;
    const lastProviderRun = this.lastProviderAttempt.get(task.providerId) ?? 0;
    if (this.options.now() - lastProviderRun < throttle) return;

    this.active.add(task.id);
    this.activeDevices.add(task.deviceId);
    this.lastProviderAttempt.set(task.providerId, this.options.now());
    const controller = new AbortController();
    this.running.add(controller);
    const attemptedAt = new Date(this.options.now()).toISOString();
    const startedAt = this.options.now();
    const scheduledAt = task.nextRunAt;
    const diagnostics = this.diagnosticsByTask.get(task.id) ?? emptyTaskDiagnostics();
    const requestsBefore = provider.requestCount?.(task.deviceId) ?? diagnostics.requestCount;
    diagnostics.scheduleDelayMs = Math.max(0, startedAt - scheduledAt);
    diagnostics.deviceLockWaitMs = Math.max(0, startedAt - diagnostics.firstSeenAt);
    diagnostics.coalescedCycleCount += diagnostics.scheduleDelayMs > task.intervalMs
      ? Math.floor(diagnostics.scheduleDelayMs / task.intervalMs)
      : 0;
    if (diagnostics.scheduleDelayMs > task.intervalMs) this.deadlineMissCount += 1;
    if (diagnostics.scheduleDelayMs > task.intervalMs) diagnostics.deadlineMissCount += 1;
    diagnostics.effectiveIntervalMs = diagnostics.lastStartedAt === null ? null : startedAt - diagnostics.lastStartedAt;
    if (diagnostics.effectiveIntervalMs !== null) {
      diagnostics.effectiveIntervals.push(diagnostics.effectiveIntervalMs);
      diagnostics.effectiveIntervals = diagnostics.effectiveIntervals.slice(-100);
    }
    diagnostics.lastStartedAt = startedAt;
    this.diagnosticsByTask.set(task.id, diagnostics);
    this.cache.recordAttempt(task.deviceId, task.capability, attemptedAt);
    try {
      const observation = await withTimeout(
        provider.observe({ deviceId: task.deviceId, capability: task.capability, signal: controller.signal }),
        task.timeoutMs,
        controller,
      );
      this.cache.recordSuccess(normalizeObservation(observation));
      diagnostics.requestCount += provider.requestCount
        ? Math.max(0, provider.requestCount(task.deviceId) - requestsBefore)
        : 1;
      diagnostics.lastLatencyMs = Math.max(0, this.options.now() - startedAt);
      diagnostics.collectionDurationMs = diagnostics.lastLatencyMs;
      if (task.capability === 'jobs') {
        this.promoteConditionalTasks(task.deviceId, observation.workload);
      }
      this.failures.delete(task.id);
      task.nextRunAt = nextFixedRun(scheduledAt, task.intervalMs, this.options.now());
    } catch (error) {
      diagnostics.requestCount += provider.requestCount
        ? Math.max(0, provider.requestCount(task.deviceId) - requestsBefore)
        : 1;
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
      if (kind === 'auth') {
        const cooldownAt = this.options.now() + Math.min(15 * 60_000, this.options.maxBackoffMs);
        for (const pending of this.tasks.values()) {
          if (pending.providerId === task.providerId && pending.deviceId === task.deviceId) pending.nextRunAt = cooldownAt;
        }
        this.failures.set(task.id, failureCount);
        return;
      }
      if (failureCount > task.maxRetries) {
        task.nextRunAt = this.options.now() + task.intervalMs;
        this.failures.delete(task.id);
      } else {
        const exponential = Math.min(this.options.baseBackoffMs * 2 ** (failureCount - 1), this.options.maxBackoffMs);
        task.nextRunAt = this.options.now() + exponential + Math.floor(exponential * 0.25 * this.options.jitter());
      }
    } finally {
      diagnostics.lastLatencyMs = Math.max(0, this.options.now() - startedAt);
      diagnostics.collectionDurationMs = diagnostics.lastLatencyMs;
      this.running.delete(controller);
      this.active.delete(task.id);
      this.activeDevices.delete(task.deviceId);
    }
  }

  private isConditional(capability: MonitoringCapabilityGroup) {
    return capability === 'input-output' || capability === 'alarms';
  }

  private collectionMode(deviceId: string): TaskDiagnostic['collectionMode'] {
    const workload = this.cache.state(deviceId).workload;
    return workload === 'active' ? 'active' : workload === 'idle' ? 'idle' : 'unknown';
  }

  private promoteConditionalTasks(deviceId: string, workload: 'active' | 'idle' | 'unknown' | undefined) {
    if (workload !== 'active') return;
    const now = this.options.now();
    for (const task of this.tasks.values()) {
      if (task.deviceId === deviceId && this.isConditional(task.capability)) task.nextRunAt = now;
    }
  }

  private initialStagger(taskId: string, intervalMs: number) {
    if (this.options.stagger === false) return 0;
    let hash = 0;
    for (const character of taskId) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    return hash % Math.min(intervalMs, 3_000);
  }
}

function priorityFor(capability: MonitoringCapabilityGroup) {
  if (capability === 'reachability') return 55;
  if (capability === 'jobs') return 50;
  if (capability === 'input-output' || capability === 'alarms') return 40;
  if (capability === 'resources' || capability === 'channels' || capability === 'redundancy') return 30;
  if (capability === 'temperature') return 20;
  return 10;
}

function taskDeadlineScore(task: PollingTask, now: number) {
  const overdue = Math.max(0, now - task.nextRunAt);
  return task.nextRunAt - Math.min(overdue, task.intervalMs) * 2;
}

function percentile(values: readonly number[], fraction: number) {
  return values.length ? values[Math.min(values.length - 1, Math.floor(values.length * fraction))] : null;
}

function nextFixedRun(scheduledAt: number, intervalMs: number, completedAt: number) {
  const elapsed = Math.max(0, completedAt - scheduledAt);
  return scheduledAt + (Math.floor(elapsed / intervalMs) + 1) * intervalMs;
}

function emptyTaskDiagnostics(now = 0) {
  return {
    requestCount: 0,
    skippedCount: 0,
    lastLatencyMs: null,
    collectionDurationMs: null,
    scheduleDelayMs: 0,
    coalescedCycleCount: 0,
    lastStartedAt: null,
    effectiveIntervalMs: null,
    queueWaitMs: 0,
    deviceLockWaitMs: 0,
    firstSeenAt: now,
    effectiveIntervals: [],
    deadlineMissCount: 0,
  };
}

function classifyError(error: unknown) {
  if (error instanceof Error) {
    if (/PROVIDER_HTTP_\d+/.test(error.message)) return error.message;
    if (/auth/i.test(error.message)) return 'PROVIDER_AUTH_ERROR';
    if (/timeout/i.test(error.message)) return 'PROVIDER_TIMEOUT';
    if (/schema/i.test(error.message)) return error.message.replace(/[^A-Za-z0-9_.:=;-]/g, '_').slice(0, 160);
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
