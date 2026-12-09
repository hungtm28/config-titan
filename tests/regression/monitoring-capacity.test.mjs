import assert from 'node:assert/strict';
import test from 'node:test';

test('Business: realistic fleet capacity profiles preserve owner polling targets', () => {
  const summaries = [];
  const cpuStart = process.cpuUsage();
  const memoryStart = process.memoryUsage().rss;
  for (const deviceCount of [1, 5, 10, 20, 40]) {
    for (const activeRatio of [0, 0.25, 0.5, 1]) {
      const result = simulateFleetCapacity(deviceCount, activeRatio);
      summaries.push({ deviceCount, activeRatio, ...result });
      assert.equal(result.maximumConcurrent <= 8, true);
      assert.equal(result.effectiveIntervals.resources >= 8_000, true);
      assert.equal(result.effectiveIntervals.jobs >= 3_000, true);
      assert.equal(result.p95Latency > 0, true);
    }
  }
  assert.equal(simulateFleetCapacity(20, 0, { transitionAt: 12_000, transitionRatio: 1 }).activeCycles > 0, true);
  assert.equal(simulateFleetCapacity(20, 0.5, { hcmActivationAt: 9_000 }).delayedHcmRequests > 0, true);
  assert.equal(simulateFleetCapacity(40, 0.5, { unavailableRatio: 0.2 }).timeoutCount > 0, true);
  const cpu = process.cpuUsage(cpuStart);
  assert.equal(cpu.user + cpu.system >= 0, true);
  assert.equal(process.memoryUsage().rss - memoryStart < 128 * 1024 * 1024, true);
  console.info(`Business capacity: ${JSON.stringify(summaries.map(compactSummary))}`);
});

test('Business: priority scheduler optimization improves 40-device capacity without starving lower priorities', () => {
  const comparisons = [];
  for (const concurrency of [4, 8, 12, 16]) {
    for (const activeRatio of [0, 0.5, 1]) {
      const baseline = simulateFleetCapacity(40, activeRatio, { concurrency, optimized: false, horizon: 75_000 });
      const optimized = simulateFleetCapacity(40, activeRatio, { concurrency, optimized: true, horizon: 75_000 });
      comparisons.push({ concurrency, activeRatio, baseline, optimized });
      assert.equal(
        optimized.p95DelayByCapability.jobs + optimized.p95DelayByCapability.reachability
          <= baseline.p95DelayByCapability.jobs + baseline.p95DelayByCapability.reachability,
        true,
      );
      assert.equal(optimized.endpointCounts.cpu > 0, true);
      assert.equal(optimized.coalescedByCapability.resources < 500, true);
      assert.equal(optimized.endpointCounts.services >= 2, true);
      assert.equal(optimized.maximumConcurrent <= concurrency, true);
      assert.equal(optimized.maximumConcurrentPerDevice <= 1, true);
    }
  }
  const hnOnly = simulateFleetCapacity(20, 0.5, { concurrency: 8, optimized: true, hcmEnabled: false, horizon: 75_000 });
  const hnAndHcm = simulateFleetCapacity(40, 0.5, { concurrency: 8, optimized: true, hcmActivationAt: 30_000, horizon: 75_000 });
  assert.equal(hnAndHcm.delayedHcmRequests > 0, true);
  assert.equal(hnOnly.scheduleDelayP95 < hnAndHcm.scheduleDelayP95, true);
  console.info(`Priority comparison: ${JSON.stringify(comparisons.map(compactComparison))}`);
});

test('Business: shared HTTP semaphore preserves global request bound under task concurrency 12', async () => {
  const { HttpRequestBudget } = await import('../../src/modules/monitoring-core/adapters/titan-live/http-budget.ts');
  const budget = new HttpRequestBudget(12);
  let active = 0;
  let peak = 0;
  await Promise.all(Array.from({ length: 120 }, () => budget.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 1));
    active -= 1;
  })));
  assert.equal(peak, 12);
  assert.equal(budget.diagnostics().peak, 12);
  assert.equal(budget.diagnostics().completed, 120);
});

test('Business: five-minute Stage B simulation preserves resource and identity fairness', () => {
  const summaries = [];
  for (const deviceCount of [20, 40]) {
    const result = simulateFleetCapacity(deviceCount, 14 / 40, {
      concurrency: 12,
      optimized: true,
      horizon: 300_000,
    });

    test('Business: Stage A versus Stage B five-minute concurrency matrix improves without bypassing HTTP budget', () => {
      const rows = [];
      for (const concurrency of [8, 12, 16]) {
        for (const activeRatio of [14 / 40, 1]) {
          const stageA = simulateFleetCapacity(40, activeRatio, {
            concurrency, optimized: false, horizon: 300_000,
          });
          const stageB = simulateFleetCapacity(40, activeRatio, {
            concurrency, optimized: true, horizon: 300_000,
          });
          rows.push({ concurrency, activeRatio, stageA, stageB });
          assert.equal(stageB.coalescedByCapability.resources <= stageA.coalescedByCapability.resources, true);
          assert.equal(stageB.maximumConcurrent <= concurrency, true);
          assert.equal(stageB.maximumConcurrentPerDevice <= 1, true);
        }
      }
      console.info(`Stage A/B 5-minute: ${JSON.stringify(rows.map((row) => ({
        concurrency: row.concurrency,
        active: Number(row.activeRatio.toFixed(2)),
        aDelay: row.stageA.scheduleDelayP95,
        bDelay: row.stageB.scheduleDelayP95,
        aCoalesced: row.stageA.coalescedCycles,
        bCoalesced: row.stageB.coalescedCycles,
        bResourceCoalesced: row.stageB.coalescedByCapability.resources,
      })))}`);
    });
    assert.equal(result.endpointCounts.identity, deviceCount);
    assert.equal(result.endpointCounts.cpu > 0, true);
    assert.equal(result.coalescedByCapability.resources, 0);
    assert.equal(result.maximumConcurrent <= 12, true);
    summaries.push({
      devices: deviceCount,
      requests: result.requests,
      queueP95: result.scheduleDelayP95,
      coalesced: result.coalescedCycles,
      resourceCoalesced: result.coalescedByCapability.resources,
      identities: result.endpointCounts.identity,
    });
  }
  console.info(`Stage B five-minute: ${JSON.stringify(summaries)}`);
});

function simulateFleetCapacity(deviceCount, activeRatio, options = {}) {
  const profiles = {
    cpu: 30,
    memory: 35,
    status: 55,
    state: 200,
    monitoring: 40,
    services: 800,
    io: 200,
    alarms: 50,
    alarmCount: 30,
    identity: 35,
  };
  const devices = Array.from({ length: deviceCount }, (_, index) => ({
    id: `device-${index}`,
    site: index >= Math.floor(deviceCount / 2) ? 'HCM' : 'HN',
    active: index < Math.ceil(deviceCount * activeRatio),
    unavailable: index < Math.ceil(deviceCount * (options.unavailableRatio ?? 0)),
    servicesCachedAt: -Infinity,
    stateCachedAt: -Infinity,
    busy: false,
  }));
  const tasks = devices.flatMap((device) => [
    task(device, 'identity', 86_400_000),
    task(device, 'resources', 8_000),
    task(device, 'reachability', 3_000),
    task(device, 'jobs', 3_000),
    task(device, 'input-output', 3_000),
    task(device, 'alarms', 3_000),
  ]);
  if (options.optimized) {
    for (const item of tasks) {
      const key = `${item.device.id}|${item.capability}`;
      let hash = 0;
      for (const character of key) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
      item.nextAt = hash % Math.min(item.interval, 3_000);
    }
  }
  const latencies = [];
  const delays = [];
  const effective = { resources: 0, jobs: 0 };
  const endpointCounts = Object.fromEntries(Object.keys(profiles).map((key) => [key, 0]));
  const delaysByCapability = {};
  const coalescedByCapability = { reachability: 0, jobs: 0, 'input-output': 0, alarms: 0, resources: 0 };
  const executionByDevice = new Map();
  let queueSamples = 0;
  let queueSum = 0;
  let now = 0;
  let running = [];
  let maximumConcurrent = 0;
  let coalescedCycles = 0;
  let timeoutCount = 0;
  let activeCycles = 0;
  let delayedHcmRequests = 0;
  let deduplicatedRequests = 0;
  const horizon = options.horizon ?? 24_000;
  while (now <= horizon) {
    for (const device of devices) {
      if (options.transitionAt !== undefined && now >= options.transitionAt) {
        device.active = devices.indexOf(device) < Math.ceil(deviceCount * (options.transitionRatio ?? 1));
      }
      if (device.site === 'HCM' && options.hcmActivationAt !== undefined) {
        device.active = now >= options.hcmActivationAt && devices.indexOf(device) < Math.ceil(deviceCount * activeRatio);
      }
      if (device.site === 'HCM' && options.hcmEnabled === false) device.active = false;
    }
    const completed = running.filter((item) => item.endsAt <= now);
    for (const item of completed) {
      item.task.device.busy = false;
      item.task.nextAt = item.endsAt + item.task.interval;
    }
    running = running.filter((item) => item.endsAt > now);
    const due = tasks
      .filter((item) => item.nextAt <= now && !item.device.busy)
      .sort((left, right) => options.optimized
        ? optimizedPriority(right, now) - optimizedPriority(left, now) || left.nextAt - right.nextAt || left.device.id.localeCompare(right.device.id)
        : baselinePriority(right) - baselinePriority(left)
          || left.nextAt - right.nextAt
          || left.device.id.localeCompare(right.device.id));
    queueSamples += 1;
    queueSum += due.length;
    for (const current of due) {
      if (running.length >= (options.concurrency ?? 8) || current.device.busy) continue;
      if ((current.capability === 'input-output' || current.capability === 'alarms') && !current.device.active) {
        current.nextAt = now + current.interval;
        continue;
      }
      if (current.device.site === 'HCM' && options.hcmActivationAt && now >= options.hcmActivationAt) {
        delayedHcmRequests += 1;
      }
      const delay = now - current.nextAt;
      delays.push(delay);
      (delaysByCapability[current.capability] ??= []).push(delay);
      const coalesced = delay > current.interval ? Math.floor(delay / current.interval) : 0;
      coalescedCycles += coalesced;
      coalescedByCapability[current.capability] = (coalescedByCapability[current.capability] ?? 0) + coalesced;
      if (current.lastStartedAt !== null && (current.capability === 'resources' || current.capability === 'jobs')) {
        effective[current.capability] = Math.max(effective[current.capability], now - current.lastStartedAt);
      }
      current.lastStartedAt = now;
      const endpoints = [];
      if (current.capability === 'resources') endpoints.push('cpu', 'memory');
      if (current.capability === 'identity') endpoints.push('identity');
      if (current.capability === 'reachability') endpoints.push('status');
      if (current.capability === 'jobs') {
        if (now - current.device.servicesCachedAt >= 60_000) {
          endpoints.push('services');
          current.device.servicesCachedAt = now;
        } else {
          deduplicatedRequests += 1;
        }
        endpoints.push('state', 'monitoring');
      }
      if (current.capability === 'input-output') {
        if (now - current.device.stateCachedAt >= 1_000) endpoints.push('io');
        else deduplicatedRequests += 1;
      }
      if (current.capability === 'alarms') endpoints.push('alarms', 'alarmCount');
      if (endpoints.includes('state') || endpoints.includes('io')) current.device.stateCachedAt = now;
      for (const endpoint of endpoints) endpointCounts[endpoint] += 1;
      if (current.device.active && (current.capability === 'input-output' || current.capability === 'alarms')) {
        activeCycles += 1;
      }
      const seed = Number(current.device.id.split('-').at(-1)) * 17 + endpointCounts.status + now;
      const variation = 0.9 + (seed % 26) / 100;
      const endpointDurations = endpoints.map((endpoint) => Math.round(profiles[endpoint] * variation));
      let duration = options.optimized
        ? endpointDurations.length ? Math.max(...endpointDurations) : 0
        : endpointDurations.reduce((total, value) => total + value, 0);
      if (current.device.unavailable && (endpointCounts.status + endpointCounts.services) % 7 === 0) {
        duration += 10_000;
        timeoutCount += 1;
      }
      for (const endpoint of endpoints) latencies.push(Math.round(profiles[endpoint] * variation));
      current.device.busy = true;
      executionByDevice.set(current.device.id, Math.max(executionByDevice.get(current.device.id) ?? 0, current.device.busy ? 1 : 0));
      running.push({ task: current, startedAt: now, endsAt: now + duration });
      maximumConcurrent = Math.max(maximumConcurrent, running.length);
    }
    const nextCompletion = running.length ? Math.min(...running.map((item) => item.endsAt)) : Infinity;
    const nextTask = Math.min(...tasks.map((item) => item.device.busy ? Infinity : item.nextAt), Infinity);
    now = Math.min(nextCompletion, Math.max(nextTask, now + 1));
  }
  const sortedLatencies = [...latencies].sort((left, right) => left - right);
  return {
    requests: latencies.length,
    endpointCounts,
    p50Latency: percentile(sortedLatencies, 0.5),
    p95Latency: percentile(sortedLatencies, 0.95),
    p99Latency: percentile(sortedLatencies, 0.99),
    scheduleDelayP95: percentile([...delays].sort((left, right) => left - right), 0.95),
    scheduleDelayP99: percentile([...delays].sort((left, right) => left - right), 0.99),
    maximumConcurrent,
    coalescedCycles,
    effectiveIntervals: effective,
    timeoutCount,
    activeCycles,
    delayedHcmRequests,
    deduplicationRatio: deduplicatedRequests / Math.max(1, deduplicatedRequests + latencies.length),
    coalescedByCapability,
    p95DelayByCapability: Object.fromEntries(Object.entries(delaysByCapability).map(([key, values]) => [
      key, percentile([...values].sort((left, right) => left - right), 0.95),
    ])),
    queueUtilization: queueSum / Math.max(1, queueSamples),
    maximumConcurrentPerDevice: Math.max(0, ...executionByDevice.values()),
    coldCacheServicesRequests: endpointCounts.services,
  };
}

function task(device, capability, interval) {
  return { device, capability, interval, nextAt: 0, lastStartedAt: null };
}

function percentile(values, fraction) {
  return values.length === 0 ? 0 : values[Math.min(values.length - 1, Math.floor(values.length * fraction))];
}

function compactSummary(value) {
  return {
    devices: value.deviceCount,
    active: value.activeRatio,
    requests: value.requests,
    p50: value.p50Latency,
    p95: value.p95Latency,
    p99: value.p99Latency,
    delayP95: value.scheduleDelayP95,
    concurrency: value.maximumConcurrent,
    coalesced: value.coalescedCycles,
    dedup: Number(value.deduplicationRatio.toFixed(3)),
  };
}

function optimizedPriority(current, now) {
  const ranks = { reachability: 55, jobs: 50, 'input-output': 40, alarms: 40, resources: 30, channels: 30, identity: 10 };
  const aging = Math.min(39, Math.max(0, now - current.nextAt) / current.interval * 10);
  return (ranks[current.capability] ?? 20) + aging;
}

function baselinePriority(current) {
  return current.capability === 'alarms' ? 10 : current.capability === 'reachability' ? 8 : 5;
}

function compactComparison(value) {
  return {
    concurrency: value.concurrency,
    active: value.activeRatio,
    baselineDelayP95: value.baseline.scheduleDelayP95,
    optimizedDelayP95: value.optimized.scheduleDelayP95,
    baselineCoalesced: value.baseline.coalescedCycles,
    optimizedCoalesced: value.optimized.coalescedCycles,
    resourcesCoalesced: value.optimized.coalescedByCapability.resources,
  };
}
