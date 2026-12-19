import { DailyReport, Sider, IncentiveRule, CountConversion, SystemSettings, MachineEmData, FrozenMonthRecord, MachineMasterItem, User } from '@/types';

const API_GET_CACHE_TTL_MS = 45000;
const API_GET_TIMEOUT_MS = 15000;
const apiInFlightMap = new Map<string, Promise<any>>();
const apiCacheMap = new Map<string, { data: any; expiresAt: number }>();

function dedupedGetJson(url: string, fetchOptions: RequestInit, fallback: any) {
  if (typeof window === 'undefined') {
    return fetch(url, fetchOptions).then(r => r.json()).catch(() => fallback);
  }
  const key = url.replace(/([?&])_t=\d+(&?)/g, (_, sep, trail) => (trail ? sep : '')).replace(/[?&]$/, '');
  const cached = apiCacheMap.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.data);
  }
  const existing = apiInFlightMap.get(key);
  if (existing) {
    return existing;
  }
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), API_GET_TIMEOUT_MS);
  const promise = fetch(url, { ...fetchOptions, signal: controller.signal })
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      apiCacheMap.set(key, { data, expiresAt: Date.now() + API_GET_CACHE_TTL_MS });
      return data;
    })
    .catch(() => fallback)
    .finally(() => {
      window.clearTimeout(timeoutId);
      apiInFlightMap.delete(key);
    });
  apiInFlightMap.set(key, promise);
  return promise;
}

export const apiClient = {
  async fetchInitialData(shed?: string) {
    const shedQuery = shed ? `?shed=${encodeURIComponent(shed)}` : '';
    const ts = Date.now();
    const addTs = (url: string) => `${url}${url.includes('?') ? '&' : '?'}_t=${ts}`;
    const fetchOptions: RequestInit = { cache: 'no-store' };

    const [reportRes, historyRes, workersRes, machinesRes, rulesRes, countsRes, settingsRes, emRes, frozenRes, usersRes] = await Promise.all([
      dedupedGetJson(addTs(`/api/reports${shedQuery}`), fetchOptions, { data: null }),
      dedupedGetJson(addTs(`/api/reports/history${shedQuery}`), fetchOptions, { data: [] }),
      dedupedGetJson(addTs('/api/workers'), fetchOptions, { data: [] }),
      dedupedGetJson(addTs('/api/machines'), fetchOptions, { data: [] }),
      dedupedGetJson(addTs('/api/rules'), fetchOptions, { data: [] }),
      dedupedGetJson(addTs('/api/counts'), fetchOptions, { data: [] }),
      dedupedGetJson(addTs('/api/settings'), fetchOptions, { data: null }),
      dedupedGetJson(addTs('/api/machine-em'), fetchOptions, { data: {} }),
      dedupedGetJson(addTs('/api/frozen-months'), fetchOptions, { data: {} }),
      dedupedGetJson(addTs('/api/users'), fetchOptions, { data: [] }),
    ]);

    return {
      dailyReport: reportRes?.data as DailyReport | null,
      history: (historyRes?.data || []) as DailyReport[],
      workers: (workersRes?.data || []) as Sider[],
      machines: (machinesRes?.data || []) as MachineMasterItem[],
      rules: (rulesRes?.data || []) as IncentiveRule[],
      counts: (countsRes?.data || []) as CountConversion[],
      settings: settingsRes?.data as SystemSettings | null,
      machineEm: (emRes?.data || {}) as MachineEmData,
      frozenMonths: (frozenRes?.data || {}) as Record<string, FrozenMonthRecord>,
      users: (usersRes?.data || []) as User[],
    };
  },


  async saveDailyReport(report: DailyReport): Promise<boolean> {
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report })
    });
    return res.ok;
  },

  async saveReportHistory(reports: DailyReport[]): Promise<boolean> {
    const res = await fetch('/api/reports/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'batch_save', reports })
    });
    return res.ok;
  },

  async seedHistoricalApril(): Promise<boolean> {
    const res = await fetch('/api/reports/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'seed_april' })
    });
    return res.ok;
  },

  async deleteHistoryRecord(date: string): Promise<boolean> {
    const res = await fetch(`/api/reports/history?date=${encodeURIComponent(date)}`, {
      method: 'DELETE'
    });
    return res.ok;
  },

  async clearAllHistory(): Promise<boolean> {
    const res = await fetch('/api/reports/history?all=true', {
      method: 'DELETE'
    });
    return res.ok;
  },

  async wipeEntireDatabase(): Promise<boolean> {
    try {
      const res = await fetch('/api/backup', {
        method: 'DELETE'
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async clearDateData(date: string): Promise<boolean> {
    const res = await fetch('/api/reports/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clear_date', date })
    });
    return res.ok;
  },

  async clearMonthData(month: string | number, year: string | number): Promise<boolean> {
    const res = await fetch('/api/reports/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clear_month', month, year })
    });
    return res.ok;
  },

  async rollbackData(cutoffDate: string, mode: string): Promise<boolean> {
    const res = await fetch('/api/reports/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rollback', cutoffDate, mode })
    });
    return res.ok;
  },

  async saveWorkers(workers: Sider[], shed?: string): Promise<boolean> {
    const res = await fetch('/api/workers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'batch', workers, shed })
    });
    return res.ok;
  },

  async saveWorker(worker: Sider): Promise<boolean> {
    const res = await fetch('/api/workers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_single', worker })
    });
    return res.ok;
  },

  async deleteWorker(id: string): Promise<boolean> {
    const res = await fetch(`/api/workers?id=${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    return res.ok;
  },

  async clearAllWorkers(shed?: string): Promise<boolean> {
    const query = shed ? `?all=true&shed=${encodeURIComponent(shed)}` : '?all=true';
    const res = await fetch(`/api/workers${query}`, {
      method: 'DELETE'
    });
    return res.ok;
  },

  async fetchMachines(shed?: string): Promise<MachineMasterItem[]> {
    const query = shed && shed !== 'All' ? `?shed=${encodeURIComponent(shed)}` : '';
    const res = await fetch(`/api/machines${query}`);
    const json = await res.json();
    return json?.data || [];
  },

  async saveMachines(machines: MachineMasterItem[], shed?: string): Promise<boolean> {
    const res = await fetch('/api/machines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'batch', machines, shed })
    });
    return res.ok;
  },

  async saveMachine(machine: MachineMasterItem): Promise<boolean> {
    const res = await fetch('/api/machines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ machine })
    });
    return res.ok;
  },

  async deleteMachine(id: string, frameNo?: string): Promise<boolean> {
    const param = frameNo ? `frameNo=${encodeURIComponent(frameNo)}` : `id=${encodeURIComponent(id)}`;
    const res = await fetch(`/api/machines?${param}`, {
      method: 'DELETE'
    });
    return res.ok;
  },

  async clearAllMachines(shed?: string): Promise<boolean> {
    const query = shed ? `?all=true&shed=${encodeURIComponent(shed)}` : '?all=true';
    const res = await fetch(`/api/machines${query}`, {
      method: 'DELETE'
    });
    return res.ok;
  },

  async fetchUsers(shed?: string): Promise<User[]> {
    const query = shed && shed !== 'All' ? `?shed=${encodeURIComponent(shed)}` : '';
    const res = await fetch(`/api/users${query}`);
    const json = await res.json();
    return json?.data || [];
  },

  async saveUser(user: User): Promise<boolean> {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user })
    });
    return res.ok;
  },

  async saveRules(rules: IncentiveRule[]): Promise<boolean> {
    const res = await fetch('/api/rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rules })
    });
    return res.ok;
  },

  async saveRule(rule: IncentiveRule): Promise<boolean> {
    const res = await fetch('/api/rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_rule', rule })
    });
    return res.ok;
  },

  async deleteRule(count: string, shed?: string): Promise<boolean> {
    const query = shed && shed !== 'All' && shed !== 'All Sheds'
      ? `?count=${encodeURIComponent(count)}&shed=${encodeURIComponent(shed)}`
      : `?count=${encodeURIComponent(count)}`;
    const res = await fetch(`/api/rules${query}`, {
      method: 'DELETE'
    });
    return res.ok;
  },


  async saveCountConversion(conversion: CountConversion): Promise<boolean> {
    const res = await fetch('/api/counts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversion })
    });
    return res.ok;
  },

  async saveCountConversions(counts: CountConversion[], shed?: string): Promise<boolean> {
    const res = await fetch('/api/counts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'batch', counts, shed })
    });
    return res.ok;
  },

  async deleteCountConversion(count: string, shed?: string): Promise<boolean> {
    const query = shed && shed !== 'All' && shed !== 'All Sheds'
      ? `?count=${encodeURIComponent(count)}&shed=${encodeURIComponent(shed)}`
      : `?count=${encodeURIComponent(count)}`;
    const res = await fetch(`/api/counts${query}`, {
      method: 'DELETE'
    });
    return res.ok;
  },

  async saveSettings(settings: SystemSettings): Promise<boolean> {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings })
    });
    return res.ok;
  },

  async saveMachineEm(data: MachineEmData, shed?: string): Promise<boolean> {
    const res = await fetch('/api/machine-em', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data, shed })
    });
    if (res.ok && typeof window !== 'undefined') {
      // Clear cached GET /api/machine-em responses so refreshes show the newly saved EM values immediately
      for (const k of Array.from(apiCacheMap.keys())) {
        if (k.startsWith('/api/machine-em')) {
          apiCacheMap.delete(k);
        }
      }
    }
    return res.ok;
  },

  async toggleFreezeMonth(record: FrozenMonthRecord, isFrozen: boolean): Promise<boolean> {
    if (isFrozen) {
      // Unfreeze
      const res = await fetch('/api/frozen-months', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', monthKey: record.monthKey })
      });
      return res.ok;
    } else {
      // Freeze
      const res = await fetch('/api/frozen-months', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ record })
      });
      return res.ok;
    }
  },

  async exportBackup(): Promise<any> {
    const res = await fetch('/api/backup');
    const json = await res.json();
    return json?.data;
  },

  async importBackup(data: any): Promise<boolean> {
    const res = await fetch('/api/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data })
    });
    return res.ok;
  }
};
