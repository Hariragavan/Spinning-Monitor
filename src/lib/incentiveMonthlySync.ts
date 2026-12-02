import type { Db } from 'mongodb';
import { getDb } from '@/lib/mongodb';
import { getMachineShed, normalizeShed, parseUniversalDateParts } from '@/lib/utils';
import type { IncentivePayout, IncentiveRule, Shed } from '@/types';

const TRACKING_DOC_ID = 'incentive_master_monthly_sync';
const STANDARD_SHEDS: Shed[] = ['Shed 1', 'Shed 2', 'Shed 3', 'KTTM'];

const DEFAULT_STARTER_PAYOUTS: IncentivePayout[] = [
  { gpsThreshold: 140, amount: 100, fromGps: 140, toGps: 140, conditionText: 'for GPSS 140', ruleText: 'Rs 100 for GPSS 140' },
  { gpsThreshold: 135, amount: 90, fromGps: 135, toGps: 140, conditionText: 'for GPS 135 to 140', ruleText: 'Rs 90 for GPS 135 to 140' },
  { gpsThreshold: 130, amount: 80, fromGps: 130, toGps: 135, conditionText: 'for 130 to 135', ruleText: 'Rs 80 for 130 to 135' },
  { gpsThreshold: 125, amount: 70, fromGps: 125, toGps: 130, conditionText: 'for 125 to 130', ruleText: 'Rs 70 for 125 to 130' },
  { gpsThreshold: 120, amount: 60, fromGps: 120, toGps: 125, conditionText: 'for 120 to 125', ruleText: 'Rs 60 for 120 to 125' },
  { gpsThreshold: 115, amount: 50, fromGps: 115, toGps: 120, conditionText: 'for 115 to 120', ruleText: 'Rs 50 for 115 to 120' }
];

export interface MonthlyIncentiveSyncResult {
  ran: boolean;
  alreadyChecked: boolean;
  monthKey: string;
  added: Array<{ shed: string; count: string }>;
  checkedSheds: string[];
}

declare global {
  // eslint-disable-next-line no-var
  var __incentive_monthly_sync_done_month: string | undefined;
  // eslint-disable-next-line no-var
  var __incentive_monthly_sync_promise: Promise<MonthlyIncentiveSyncResult> | undefined;
  // eslint-disable-next-line no-var
  var __incentive_monthly_sync_promise_month: string | undefined;
}

function getCurrentIstMonth(): { monthKey: string; month: number; year: number } {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth() + 1;
  return {
    monthKey: `${year}-${String(month).padStart(2, '0')}`,
    month,
    year
  };
}

function normalizeRuleCountKey(count: string): string {
  return count.trim().toLowerCase().replace(/[-/\s_]/g, '');
}

function isIgnoredCountName(rawCount: unknown): boolean {
  if (typeof rawCount !== 'string') return true;
  const trimmed = rawCount.trim();
  if (!trimmed || trimmed === '-' || trimmed === '--') return true;
  const lower = trimmed.toLowerCase();
  return lower === 'all' || lower === 'ai linkconer' || lower === 'gaiter' || lower === 'fitter';
}

function isSameYearMonth(dateStr: unknown, targetMonth: number, targetYear: number): boolean {
  if (typeof dateStr !== 'string' || !dateStr.trim()) return false;
  const parts = parseUniversalDateParts(dateStr);
  return Boolean(parts && parts.month === targetMonth && parts.year === targetYear);
}

function addCountToShedMap(
  shedCountsMap: Map<Shed, Map<string, string>>,
  shed: Shed,
  rawCount: unknown
) {
  if (isIgnoredCountName(rawCount)) return;
  const cleanCount = String(rawCount).trim();
  const normKey = normalizeRuleCountKey(cleanCount);
  if (!normKey) return;

  let countMap = shedCountsMap.get(shed);
  if (!countMap) {
    countMap = new Map<string, string>();
    shedCountsMap.set(shed, countMap);
  }
  if (!countMap.has(normKey)) {
    countMap.set(normKey, cleanCount);
  }
}

async function runMonthlySyncOnce(
  db: Db,
  monthKey: string,
  month: number,
  year: number
): Promise<MonthlyIncentiveSyncResult> {
  // Ensure tracking doc exists before attempting atomic monthly claim.
  await db.collection('settings').updateOne(
    { _id: TRACKING_DOC_ID as any },
    { $setOnInsert: { checkedMonths: [], history: {}, createdAt: new Date() } },
    { upsert: true }
  );

  // Atomically claim execution rights strictly once for this YYYY-MM monthKey.
  const claim = await db.collection('settings').updateOne(
    {
      _id: TRACKING_DOC_ID as any,
      checkedMonths: { $ne: monthKey }
    },
    {
      $addToSet: { checkedMonths: monthKey },
      $set: { lastCheckedMonth: monthKey, lastCheckedAt: new Date() }
    }
  );

  if (claim.modifiedCount === 0) {
    globalThis.__incentive_monthly_sync_done_month = monthKey;
    return {
      ran: false,
      alreadyChecked: true,
      monthKey,
      added: [],
      checkedSheds: [...STANDARD_SHEDS]
    };
  }

  try {
    const [machines, conversions, monthCandidatesReports, monthLogs, existingRules] = await Promise.all([
      db.collection('machines').find({}, { projection: { _id: 0, rfNo: 1, frameNo: 1, shed: 1, count: 1 } }).toArray(),
      db.collection('count_conversions').find({}, { projection: { _id: 0, shed: 1, count: 1 } }).toArray(),
      db.collection('reports').find({}, {
        projection: {
          _id: 0,
          date: 1,
          shed: 1,
          'entries.frameNo': 1,
          'entries.shed': 1,
          'entries.count': 1,
          'frameSummaries.frameNo': 1,
          'frameSummaries.shed': 1,
          'frameSummaries.count': 1,
          'summaries.shed': 1,
          'summaries.count': 1
        }
      }).toArray(),
      db.collection('dailyproductionlogs').find({}, { projection: { _id: 0, date: 1, shed: 1, count: 1 } }).toArray(),
      db.collection<IncentiveRule>('incentive_rules').find({}, { projection: { _id: 0, count: 1, shed: 1, department: 1 } }).toArray()
    ]);

    const shedCountsMap = new Map<Shed, Map<string, string>>();
    for (const s of STANDARD_SHEDS) {
      shedCountsMap.set(s, new Map<string, string>());
    }

    // 1. Registered counts in count_conversions per shed
    for (const c of conversions as any[]) {
      if (!c?.shed || String(c.shed).trim().toLowerCase() === 'all sheds') continue;
      const shed = normalizeShed(c.shed);
      addCountToShedMap(shedCountsMap, shed, c.count);
    }

    // 2. Active master machines per shed
    for (const m of machines as any[]) {
      const rf = m?.rfNo || m?.frameNo || '';
      const shed = getMachineShed(rf, m?.shed || 'Shed 1');
      addCountToShedMap(shedCountsMap, shed, m?.count);
    }

    // 3. Current-month uploaded daily production reports per shed
    for (const r of monthCandidatesReports as any[]) {
      if (!isSameYearMonth(r?.date, month, year)) continue;
      const reportShed = r?.shed ? normalizeShed(r.shed) : 'Shed 1';
      for (const e of [...(r?.entries || []), ...(r?.frameSummaries || [])]) {
        const shed = getMachineShed(e?.frameNo, e?.shed || reportShed);
        addCountToShedMap(shedCountsMap, shed, e?.count);
      }
      for (const s of (r?.summaries || [])) {
        const shed = s?.shed ? normalizeShed(s.shed) : reportShed;
        addCountToShedMap(shedCountsMap, shed, s?.count);
      }
    }

    // 4. Current-month daily production logs per shed
    for (const l of monthLogs as any[]) {
      if (!isSameYearMonth(l?.date, month, year)) continue;
      const shed = l?.shed ? normalizeShed(l.shed) : 'Shed 1';
      addCountToShedMap(shedCountsMap, shed, l?.count);
    }

    // 5. Index existing Incentive Master Sider rules strictly per individual shed
    const existingByShed = new Map<Shed, Set<string>>();
    for (const r of existingRules) {
      if (!r?.count) continue;
      const dept = (r.department || 'Sider').trim();
      if (dept !== 'Sider') continue;
      const rawShed = (r.shed || 'Shed 1').trim();
      if (rawShed === 'All Sheds') continue;

      const shed = normalizeShed(rawShed);
      let set = existingByShed.get(shed);
      if (!set) {
        set = new Set<string>();
        existingByShed.set(shed, set);
      }
      set.add(normalizeRuleCountKey(r.count));
    }

    // 6. Check each shed individually and insert any non-registered count once
    const added: Array<{ shed: string; count: string }> = [];
    const checkedSheds: string[] = [];
    const nowIso = new Date().toISOString();

    for (const [shed, countsMap] of shedCountsMap.entries()) {
      checkedSheds.push(shed);
      const existingSet = existingByShed.get(shed) || new Set<string>();

      for (const [normKey, canonicalCount] of countsMap.entries()) {
        if (existingSet.has(normKey)) continue;

        const newRule: IncentiveRule & {
          lastUpdated?: string;
          autoRegistered?: boolean;
          autoRegisteredMonth?: string;
          createdAt?: Date;
        } = {
          count: canonicalCount,
          payouts: DEFAULT_STARTER_PAYOUTS.map(p => ({ ...p })),
          department: 'Sider',
          shed,
          lastUpdated: nowIso,
          autoRegistered: true,
          autoRegisteredMonth: monthKey,
          createdAt: new Date()
        };

        await db.collection('incentive_rules').updateOne(
          { count: canonicalCount, shed, department: 'Sider' },
          { $setOnInsert: newRule },
          { upsert: true }
        );

        existingSet.add(normKey);
        added.push({ shed, count: canonicalCount });
      }
    }

    await db.collection('settings').updateOne(
      { _id: TRACKING_DOC_ID as any },
      {
        $set: {
          [`history.${monthKey}`]: {
            checkedAt: new Date(),
            checkedSheds,
            addedCount: added.length,
            added
          }
        }
      }
    );

    globalThis.__incentive_monthly_sync_done_month = monthKey;
    console.log(
      `[Incentive Monthly Sync] Completed once-only check for ${monthKey} across [${checkedSheds.join(', ')}]. Added ${added.length} rule(s).`
    );

    return {
      ran: true,
      alreadyChecked: false,
      monthKey,
      added,
      checkedSheds
    };
  } catch (err) {
    // Release claim if execution failed before completion so the monthly check isn't permanently lost.
    await db.collection('settings').updateOne(
      { _id: TRACKING_DOC_ID as any },
      { $pull: { checkedMonths: monthKey } as any }
    ).catch(() => {});
    throw err;
  }
}

/**
 * Checks each shed individually for yarn counts not yet registered in Incentive Master
 * and adds missing rules once per IST calendar month (YYYY-MM).
 */
export async function ensureMonthlyIncentiveCountsRegistered(
  existingDb?: Db
): Promise<MonthlyIncentiveSyncResult> {
  if (typeof window !== 'undefined') {
    throw new Error('ensureMonthlyIncentiveCountsRegistered must only run on the server');
  }

  const { monthKey, month, year } = getCurrentIstMonth();

  if (globalThis.__incentive_monthly_sync_done_month === monthKey) {
    return {
      ran: false,
      alreadyChecked: true,
      monthKey,
      added: [],
      checkedSheds: [...STANDARD_SHEDS]
    };
  }

  if (
    globalThis.__incentive_monthly_sync_promise &&
    globalThis.__incentive_monthly_sync_promise_month === monthKey
  ) {
    return globalThis.__incentive_monthly_sync_promise;
  }

  const runPromise = (async () => {
    const db = existingDb || (await getDb());
    return runMonthlySyncOnce(db, monthKey, month, year);
  })();

  globalThis.__incentive_monthly_sync_promise = runPromise;
  globalThis.__incentive_monthly_sync_promise_month = monthKey;

  try {
    return await runPromise;
  } finally {
    if (globalThis.__incentive_monthly_sync_promise === runPromise) {
      globalThis.__incentive_monthly_sync_promise = undefined;
      globalThis.__incentive_monthly_sync_promise_month = undefined;
    }
  }
}
