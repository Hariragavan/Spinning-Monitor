'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import {
  Employee,
  Machine,
  Shift,
  EmployeeMetric,
  EmployeeTapDetail,
  EmployeeHourlyMetric,
  EmployeeMachineTelemetry,
  DeviceHealth,
  ProductionReportRow,
  MachineMapping,
  SpinfoOverviewResponse
} from '@/types/iot';
import { iotApi } from '@/lib/iot/iotApi';
import {
  employeeDisplayName,
  employeeLabel,
  employeeInitials
} from '@/lib/iot/employeeDisplay';
import { getTodayDateString, parseUniversalDateParts, resolveEffectiveMappingForDate } from '@/lib/utils';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const TARGETS_STORAGE_KEY = 'scm_iot_employee_shift_targets_v1';

interface ShiftTargetsConfig {
  roundsPerHr: number;
  targetGapMin: number;
  targetEmMin: number;
  idleLimitMin: number;
  goalScore: number;
}

const DEFAULT_SHIFT_TARGETS: ShiftTargetsConfig = {
  roundsPerHr: 4,
  targetGapMin: 10,
  targetEmMin: 3.0,
  idleLimitMin: 15,
  goalScore: 75
};

function getIstNowComponents(nowMs: number = Date.now()) {
  const istDate = new Date(nowMs + IST_OFFSET_MS);
  const hour = istDate.getUTCHours();
  const minute = istDate.getUTCMinutes();
  const shiftNum: 1 | 2 | 3 = hour >= 6 && hour < 14 ? 1 : hour >= 14 && hour < 22 ? 2 : 3;
  return { hour, minute, shiftNum };
}

function getIstHourStartMs(epochMs: number): number {
  return Math.floor((epochMs + IST_OFFSET_MS) / 3600000) * 3600000 - IST_OFFSET_MS;
}

function getIstClockHour(hourStartMs: number): number {
  return new Date(hourStartMs + IST_OFFSET_MS).getUTCHours();
}

function formatIstTime(raw: string | Date | null | undefined, withSeconds = false): string {
  if (!raw) return '—';
  const d = raw instanceof Date ? raw : new Date(raw);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hour12: false
  });
}

function getOrdinalLabel(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function getShiftOrdinalFromHourStart(
  hourStartMs: number,
  shiftLabel?: string,
  fallbackIndex?: number
): { index: number; label: string; timeRange: string; shortTime: string } {
  const istDate = new Date(hourStartMs + IST_OFFSET_MS);
  const istHour = istDate.getUTCHours();
  const endHour = (istHour + 1) % 24;
  const fmtHr = (h: number) => {
    const suffix = h >= 12 ? 'pm' : 'am';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, '0')}:00 ${suffix}`;
  };
  const shortTime = `${String(istHour).padStart(2, '0')}:00`;
  const timeRange = `${fmtHr(istHour)} – ${fmtHr(endHour)}`;

  const sMatch = shiftLabel ? String(shiftLabel).match(/\d+/) : null;
  let shiftNum = sMatch ? Number(sMatch[0]) : 0;
  if (!shiftNum) {
    if (istHour >= 6 && istHour < 14) shiftNum = 1;
    else if (istHour >= 14 && istHour < 22) shiftNum = 2;
    else shiftNum = 3;
  }

  let idx = fallbackIndex ?? 1;
  if (shiftNum === 1 && istHour >= 6 && istHour < 14) idx = istHour - 6 + 1;
  else if (shiftNum === 2 && istHour >= 14 && istHour < 22) idx = istHour - 14 + 1;
  else if (shiftNum === 3 && (istHour >= 22 || istHour < 6)) idx = istHour >= 22 ? istHour - 22 + 1 : istHour + 2 + 1;

  return {
    index: idx,
    label: `${getOrdinalLabel(idx)} Hour`,
    timeRange,
    shortTime
  };
}

function resolveHourOrdinals(
  sortedHourStartMs: number[],
  shiftFilter?: string,
  empShift?: string
): Map<number, { index: number; label: string; timeRange: string; shortTime: string }> {
  const result = new Map<number, { index: number; label: string; timeRange: string; shortTime: string }>();
  if (!sortedHourStartMs.length) return result;

  const sFilterMatch = shiftFilter ? String(shiftFilter).match(/\d+/) : null;
  const sEmpMatch = empShift ? String(empShift).match(/\d+/) : null;
  const explicitShift = sFilterMatch ? Number(sFilterMatch[0]) : sEmpMatch ? Number(sEmpMatch[0]) : 0;

  const detectedShifts = new Set<1 | 2 | 3>(
    sortedHourStartMs.map(ms => {
      const h = getIstClockHour(ms);
      if (h >= 6 && h < 14) return 1;
      if (h >= 14 && h < 22) return 2;
      return 3;
    })
  );

  const singleShift =
    (explicitShift === 1 || explicitShift === 2 || explicitShift === 3) &&
    detectedShifts.size === 1 &&
    detectedShifts.has(explicitShift)
      ? explicitShift
      : detectedShifts.size === 1
      ? Array.from(detectedShifts)[0]
      : 0;

  sortedHourStartMs.forEach((hMs, idx) => {
    const info = getShiftOrdinalFromHourStart(hMs, singleShift ? `Shift ${singleShift}` : undefined, idx + 1);
    if (!singleShift) {
      const seqIdx = idx + 1;
      result.set(hMs, {
        ...info,
        index: seqIdx,
        label: `${getOrdinalLabel(seqIdx)} Hour`
      });
    } else {
      result.set(hMs, info);
    }
  });

  return result;
}

function countSortedInWindow(sortedMs: number[], startMs: number, endMs: number): number {
  if (!sortedMs.length || endMs <= startMs) return 0;
  let count = 0;
  for (let i = 0; i < sortedMs.length; i++) {
    const t = sortedMs[i];
    if (t >= endMs) break;
    if (t >= startMs) count++;
  }
  return count;
}

function computeComponentScores(
  roundsDone: number,
  expectedPerOp: number,
  avgGap: number,
  _avgEm: number,
  cfg: ShiftTargetsConfig
) {
  if (roundsDone <= 0) {
    return { roundsPart: 0, gapPart: 0, total: 0 };
  }
  const roundsPart = expectedPerOp > 0 ? Math.min(100, (roundsDone / expectedPerOp) * 100) : 0;
  // Require at least 3 rounds before crediting gap speed, so 1-2 taps can never score 100
  const hasMeasurableGap = roundsDone >= 3 && avgGap > 0;
  const gapPart = hasMeasurableGap ? Math.min(100, (cfg.targetGapMin / avgGap) * 100) : 0;
  const total = hasMeasurableGap
    ? Math.round(0.5 * roundsPart + 0.5 * gapPart)
    : Math.round(roundsPart);
  return {
    roundsPart: Math.round(roundsPart),
    gapPart: Math.round(gapPart),
    total: Math.max(0, Math.min(100, total))
  };
}

function detectSideFromRaw(raw?: string | null): 'LH' | 'RH' | '' {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return '';
  if (
    clean.includes('D1') ||
    clean.includes('01') ||
    clean.endsWith('_1') ||
    clean.endsWith('-1') ||
    clean.includes('M1') ||
    clean.includes('LH') ||
    clean.includes('LEFT')
  ) {
    return 'LH';
  }
  if (
    clean.includes('D2') ||
    clean.includes('02') ||
    clean.endsWith('_2') ||
    clean.endsWith('-2') ||
    clean.includes('M2') ||
    clean.includes('RH') ||
    clean.includes('RIGHT')
  ) {
    return 'RH';
  }
  return '';
}

export interface EnrichedTapRow extends EmployeeTapDetail {
  spindleBreaks: number;
  resolvedDeviceId: string;
  side: 'LH' | 'RH' | '';
  nextTapTime?: string | null;
}

export interface TapHourGroup {
  hourStartMs: number;
  hourIso: string;
  ordinalLabel: string;
  timeRange: string;
  shortTime: string;
  taps: EnrichedTapRow[];
  spindleBreaks: number;
  em: number;
}

export interface TapModalState {
  employeeId: string;
  employeeName?: string | null;
  machineId: string;
  sideLabel: string;
  sideShort: string;
  hourLabel?: string;
  taps: EnrichedTapRow[];
  hourGroups: TapHourGroup[];
  avgGap: number;
  totalSpindleBreaks: number;
  avgEm: number;
  startTime?: string | Date | null;
  endTime?: string | Date | null;
}

interface ConsolidatedOperatorRow {
  employeeId: string;
  displayName: string;
  initials: string;
  frames: string[];
  rawMachineIds: string[];
  deviceBadges: string[];
  lhRounds: number;
  rhRounds: number;
  otherRounds: number;
  totalRounds: number;
  avgGap: number;
  emL: number;
  emR: number;
  brkL: number;
  brkR: number;
  productionKg: number;
  targetKg: number;
  lastTapMs: number;
  lastTapStr: string;
  idleMins: number;
  isIdleWarning: boolean;
  score: number;
  subMetrics: EmployeeMetric[];
}

export interface IotEmployeeDashboardProps {
  selectedDate?: string;
}

export const IotEmployeeDashboard: React.FC<IotEmployeeDashboardProps> = ({ selectedDate: propDate }) => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [employeeMetrics, setEmployeeMetrics] = useState<EmployeeMetric[]>([]);
  const [productionRows, setProductionRows] = useState<ProductionReportRow[]>([]);
  const [mappings, setMappings] = useState<MachineMapping[]>([]);
  const [devices, setDevices] = useState<DeviceHealth[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [overview, setOverview] = useState<SpinfoOverviewResponse | null>(null);
  const [breakTelemetry, setBreakTelemetry] = useState<Record<string, EmployeeMachineTelemetry>>({});

  const [employeeId, setEmployeeId] = useState('');
  const [machineId, setMachineId] = useState('');
  const [shiftName, setShiftName] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(() => new Date());
  const [isTvMode, setIsTvMode] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);

  const [targets, setTargets] = useState<ShiftTargetsConfig>(() => {
    if (typeof window === 'undefined') return DEFAULT_SHIFT_TARGETS;
    try {
      const saved = localStorage.getItem(TARGETS_STORAGE_KEY);
      if (saved) return { ...DEFAULT_SHIFT_TARGETS, ...JSON.parse(saved) };
    } catch {}
    return DEFAULT_SHIFT_TARGETS;
  });
  const [draftTargets, setDraftTargets] = useState<ShiftTargetsConfig>(targets);

  const todayStr = useMemo(() => getTodayDateString(), []);

  const [selectedDate, setSelectedDate] = useState(() => {
    if (propDate) {
      const parts = parseUniversalDateParts(propDate);
      if (parts) return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
      return propDate;
    }
    return todayStr;
  });

  useEffect(() => {
    if (propDate) {
      const parts = parseUniversalDateParts(propDate);
      const formatted = parts ? `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}` : propDate;
      setSelectedDate(formatted);
    }
  }, [propDate]);

  // Production Report Dialog
  const [productionReportOpen, setProductionReportOpen] = useState(false);
  const [reportDate, setReportDate] = useState(() => todayStr);
  const [reportShiftId, setReportShiftId] = useState('');
  const [reportEmployeeId, setReportEmployeeId] = useState('');
  const [reportMachineId, setReportMachineId] = useState('');
  const [reportRows, setReportRows] = useState<ProductionReportRow[]>([]);
  const [reportLoading, setReportLoading] = useState(false);

  // Date-Range Report Export Dialog (all shifts per day)
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'excel' | 'pdf'>('excel');
  const [exportFromDate, setExportFromDate] = useState(() => todayStr);
  const [exportToDate, setExportToDate] = useState(() => todayStr);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportProgress, setExportProgress] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);

  const fetchSettingsAndOverview = useCallback(async (targetDate: string, targetShift?: string) => {
    try {
      const [stRes, ovRes] = await Promise.all([
        fetch('/api/settings').then(r => (r.ok ? r.json() : null)).catch(() => null),
        iotApi.getSpinfoOverview({ fromDate: targetDate, toDate: targetDate, shift: targetShift }).catch(() => null)
      ]);
      const safeSettings = stRes?.data || stRes;
      if (safeSettings) setSettings(safeSettings);
      if (ovRes?.machines?.length) {
        const hasHourlyProd = ovRes.machines.some((m: any) => Array.isArray(m.hourWiseProduction) && m.hourWiseProduction.length > 0);
        if (!hasHourlyProd && targetDate === todayStr) {
          try {
            const cRes = await fetch(`/api/iot/common?limit=5&_t=${Date.now()}`);
            if (cRes.ok) {
              const cJson = await cRes.json();
              const rec = Array.isArray(cJson) ? cJson[0] : cJson.data?.[0] || cJson.data;
              if (rec?.machines?.length) {
                const hpMap = new Map<string, any[]>();
                rec.machines.forEach((rm: any) => {
                  const id = String(rm.machine || rm.machineId || '').toUpperCase();
                  if (id && Array.isArray(rm.hourWiseProduction)) hpMap.set(id, rm.hourWiseProduction);
                });
                ovRes.machines = ovRes.machines.map((m: any) => {
                  const id = String(m.machine || m.machineId || '').toUpperCase();
                  return { ...m, hourWiseProduction: m.hourWiseProduction?.length ? m.hourWiseProduction : (hpMap.get(id) || []) };
                });
              }
            }
          } catch (_) {}
        }
        setOverview(ovRes);
      } else if (targetDate === todayStr) {
        try {
          const cRes = await fetch(`/api/iot/common?limit=10&_t=${Date.now()}`);
          if (cRes.ok) {
            const cJson = await cRes.json();
            const rec = Array.isArray(cJson) ? cJson[0] : cJson.data?.[0] || cJson.data;
            if (rec?.machines) {
              setOverview({
                shiftDate: rec.shiftDate,
                shift: rec.shift,
                dataTime: rec.dataTime,
                totalShiftHours: rec.totalShiftHours || 8,
                stdEndMendingTime: rec.stdEndMendingTime,
                machines: rec.machines.map((m: any) => ({
                  machineId: m.machine || m.machineId,
                  machine: m.machine || m.machineId,
                  runStatus: m.runStatus || 'STOP',
                  count: m.count || '',
                  spindleSpeedCurrent: m.spindleSpeedCurrent || 0,
                  shiftWaste: m.shiftWaste || 0,
                  shiftProduction: m.shiftProduction || 0,
                  shiftTargetProduction: m.shiftTargetProduction || m.shiftProduction || 0,
                  productionUnit: m.productionUnit || 'kg',
                  totalEndBreakCount: m.totalEndBreakCount || 0,
                  hourWiseProduction: Array.isArray(m.hourWiseProduction) ? m.hourWiseProduction : [],
                  sides: m.sides || []
                })),
                keyFigures: {
                  productionYield: {
                    value: `${rec.machines.reduce((acc: number, m: any) => acc + (m.shiftProduction || 0), 0).toFixed(2)} kg`
                  }
                }
              } as any);
            }
          }
        } catch (_) {}
      } else {
        setOverview(null);
      }
    } catch (_) {}
  }, [todayStr]);

  const loadMasters = async () => {
    try {
      const [emps, machs, shfs, maps, devs] = await Promise.all([
        iotApi.getEmployees(),
        iotApi.getMachines(),
        iotApi.getShifts(),
        iotApi.getMachineMappings().catch(() => []),
        iotApi.getDevices().catch(() => [])
      ]);
      setEmployees(emps || []);
      setMachines(machs || []);
      setShifts(shfs || []);
      setMappings(maps || []);
      setDevices(devs || []);
      await fetchSettingsAndOverview(selectedDate, shiftName);
    } catch (err) {
      console.error('Failed to load masters:', err);
    }
  };

  const refreshSeqRef = useRef(0);
  const lastFilterKeyRef = useRef('');

  const refresh = async (showLoading: boolean = false) => {
    const selectedShift = shifts.find(s => (s.name || s.shiftName) === shiftName);
    const resolvedShiftId = selectedShift?.shiftId || '';
    setShiftId(resolvedShiftId);

    const filterKey = `${selectedDate}__${shiftName}`;
    if (lastFilterKeyRef.current !== filterKey) {
      lastFilterKeyRef.current = filterKey;
      setBreakTelemetry({});
    }
    const seq = ++refreshSeqRef.current;

    if (showLoading) setLoading(true);
    try {
      const isBackendDeviceId = machines.some(m => m.machineId === machineId);
      const backendMachineFilter = isBackendDeviceId ? machineId : undefined;

      iotApi
        .getEmployeeBreakTelemetry({ date: selectedDate, shift: shiftName || undefined })
        .then(telMap => {
          if (seq !== refreshSeqRef.current) return;
          setBreakTelemetry(telMap && Object.keys(telMap).length > 0 ? telMap : {});
        })
        .catch(() => {});

      const [metrics, prod] = await Promise.all([
        iotApi.getEmployeePerformance({
          date: selectedDate,
          shiftName: shiftName || undefined,
          shiftId: resolvedShiftId || undefined
        }),
        iotApi
          .getProductionReport({
            date: selectedDate,
            shiftId: resolvedShiftId || undefined,
            machineId: backendMachineFilter
          })
          .catch(() => []),
        fetchSettingsAndOverview(selectedDate, shiftName)
      ]);

      let latestEmps = employees;
      try {
        const freshEmps = await iotApi.getEmployees();
        if (freshEmps && freshEmps.length > 0) {
          latestEmps = freshEmps;
          setEmployees(freshEmps);
        }
      } catch (_) {}

      const empNameMap = new Map<string, string>();
      (latestEmps || []).forEach(e => {
        if (!e.employeeId || !e.employeeName) return;
        const cleanId = String(e.employeeId).trim();
        const cleanName = String(e.employeeName).trim();
        if (cleanName && cleanName.toUpperCase() !== cleanId.toUpperCase()) {
          empNameMap.set(cleanId, cleanName);
          empNameMap.set(cleanId.toUpperCase(), cleanName);
        }
      });

      const resolveMappedName = (rawId?: string | null) => {
        if (!rawId) return undefined;
        const clean = String(rawId).trim();
        return empNameMap.get(clean) || empNameMap.get(clean.toUpperCase());
      };

      const enrichedMetrics = (metrics || []).map(m => {
        const mapped = resolveMappedName(m.employeeId);
        return mapped ? { ...m, employeeName: mapped } : m;
      });
      const enrichedProd = (prod || []).map(r => {
        const mapped = resolveMappedName(r.employeeId);
        return mapped ? { ...r, employeeName: mapped } : r;
      });

      setEmployeeMetrics(enrichedMetrics);
      setProductionRows(enrichedProd);
      setLastSyncedAt(new Date());
    } catch (err) {
      console.error('Failed to refresh employee performance:', err);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    loadMasters();
  }, []);

  useEffect(() => {
    refresh(true);
  }, [shiftName, selectedDate]);

  useEffect(() => {
    const isTodayView = selectedDate === todayStr;
    const AUTO_REFRESH_INTERVAL_MS = isTodayView ? 45 * 1000 : 5 * 60 * 1000;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshRef.current(false);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [shiftName, selectedDate, todayStr]);

  // Resolve standard EM from overview if configured and user kept default
  const effectiveTargets = useMemo<ShiftTargetsConfig>(() => {
    if (
      targets.targetEmMin === DEFAULT_SHIFT_TARGETS.targetEmMin &&
      overview?.stdEndMendingTime &&
      overview.stdEndMendingTime > 0
    ) {
      return { ...targets, targetEmMin: Number(overview.stdEndMendingTime.toFixed(1)) };
    }
    return targets;
  }, [targets, overview?.stdEndMendingTime]);

  // Machine resolution
  const resolveMachineInfo = useCallback(
    (rawId: string) => {
      if (!rawId) {
        return {
          rawId: '',
          frameNo: '',
          rfNo: '',
          profileName: '',
          side: '' as 'LH' | 'RH' | '',
          telemetry: null as any,
          liveProduction: 0,
          targetProduction: 0,
          yieldPercent: 100,
          runStatus: 'OFFLINE' as 'RUN' | 'DOFF' | 'STOP' | 'OFFLINE',
          speed: 0,
          count: '',
          waste: 0,
          breaks: 0
        };
      }

      const clean = String(rawId).trim().toUpperCase();
      const cleanNorm = clean.replace(/[\s\-_]/g, '');
      const side = detectSideFromRaw(clean);

      let frameNo = '';
      let rfNo = '';
      let profileName = '';

      if (clean.startsWith('SP') || clean.startsWith('K')) {
        frameNo = clean;
      } else if (clean.startsWith('RF')) {
        rfNo = clean;
      } else {
        for (const m of mappings) {
          const stations = (m.stationIds || []).map(s => s.toUpperCase());
          const stationNorms = stations.map(s => s.replace(/[\s\-_]/g, ''));
          const mNorm = String(m.name || '').replace(/[\s\-_]/g, '').toUpperCase();
          const idNorm = String(m.mappingId || '').replace(/[\s\-_]/g, '').toUpperCase();

          if (
            stations.includes(clean) ||
            stationNorms.includes(cleanNorm) ||
            stations.some(s => s.replace('_D', '_').replace('_0', '_') === clean.replace('_D', '_').replace('_0', '_')) ||
            cleanNorm === mNorm ||
            cleanNorm === idNorm
          ) {
            profileName = m.name;
            break;
          }
        }

        const normProf = profileName ? profileName.replace(/[\s\-_]/g, '').toUpperCase() : cleanNorm;

        if (settings?.iotProfileToFrameMapping) {
          for (const [p, f] of Object.entries(settings.iotProfileToFrameMapping)) {
            const pNorm = String(p).replace(/[\s\-_]/g, '').toUpperCase();
            if (pNorm === normProf || (profileName && pNorm === profileName.replace(/[\s\-_]/g, '').toUpperCase())) {
              frameNo = String(f).trim().toUpperCase();
              if (!profileName) profileName = p;
              break;
            }
          }
        }

        if (!frameNo && settings?.frameToIotProfileMapping) {
          for (const [f, p] of Object.entries(settings.frameToIotProfileMapping)) {
            const pNorm = String(p).replace(/[\s\-_]/g, '').toUpperCase();
            if (pNorm === normProf || (profileName && pNorm === profileName.replace(/[\s\-_]/g, '').toUpperCase())) {
              frameNo = String(f).trim().toUpperCase();
              if (!profileName) profileName = String(p);
              break;
            }
          }
        }

        if (!frameNo && settings?.iotProfileToFrameMapping) {
          const entries = Object.entries(settings.iotProfileToFrameMapping);
          if (entries.length === 1) {
            profileName = profileName || entries[0][0];
            frameNo = String(entries[0][1]).trim().toUpperCase();
          }
        }
        if (!frameNo && settings?.frameToIotProfileMapping) {
          const entries = Object.entries(settings.frameToIotProfileMapping);
          if (entries.length === 1) {
            frameNo = String(entries[0][0]).trim().toUpperCase();
            profileName = profileName || String(entries[0][1]);
          }
        }
      }

      if (frameNo && !rfNo) {
        const eff = resolveEffectiveMappingForDate(
          selectedDate,
          settings?.iotMachineAllocationPeriods || [],
          settings?.iotMachineMappingByDate || {},
          settings?.iotMachineMapping || {}
        );
        if (eff[frameNo]) {
          rfNo = eff[frameNo];
        } else if (settings?.iotMachineMapping?.[frameNo]) {
          rfNo = settings.iotMachineMapping[frameNo];
        } else if (settings?.machineToMachineMapping?.[frameNo]) {
          rfNo = settings.machineToMachineMapping[frameNo];
        } else {
          const num = parseInt(frameNo.replace(/\D/g, ''), 10);
          if (!isNaN(num)) rfNo = `RF${num}`;
        }
      }

      if (rfNo && !frameNo) {
        for (const [f, r] of Object.entries(settings?.iotMachineMapping || {})) {
          if (r === rfNo || r === `RF${parseInt(rfNo.replace(/\D/g, ''), 10)}`) {
            frameNo = f;
            break;
          }
        }
        if (!frameNo) {
          const num = parseInt(rfNo.replace(/\D/g, ''), 10);
          if (!isNaN(num)) frameNo = `SP${String(num).padStart(3, '0')}`;
        }
      }

      const liveMachines = overview?.machines || [];
      let telemetry: any = null;
      if (rfNo) {
        const pInt = parseInt(rfNo.replace(/\D/g, ''), 10);
        telemetry = liveMachines.find((m: any) => {
          const mId = String(m.machine || m.machineId || '').trim().toUpperCase();
          const mInt = parseInt(mId.replace(/\D/g, ''), 10);
          return mId === rfNo || (!isNaN(mInt) && !isNaN(pInt) && mInt === pInt);
        });
      }

      const liveProd = telemetry ? Number((telemetry.shiftProduction || 0).toFixed(2)) : 0;
      const targetProd = telemetry ? Number((telemetry.shiftTargetProduction || telemetry.shiftProduction || 0).toFixed(2)) : 0;
      const yieldPct = telemetry
        ? Number((telemetry.yieldPercent || (targetProd > 0 ? (liveProd / targetProd) * 100 : 100)).toFixed(1))
        : 100;
      const waste = telemetry ? Number((telemetry.shiftWaste || 0).toFixed(2)) : 0;
      const breaks = telemetry ? Number(telemetry.totalEndBreakCount || 0) : 0;

      return {
        rawId,
        frameNo: frameNo || clean,
        rfNo: rfNo || telemetry?.machineId || telemetry?.machine || clean,
        profileName: profileName || '',
        side,
        telemetry,
        liveProduction: liveProd,
        targetProduction: targetProd,
        yieldPercent: yieldPct,
        runStatus: (telemetry?.runStatus || 'STOP') as 'RUN' | 'DOFF' | 'STOP' | 'OFFLINE',
        speed: telemetry?.spindleSpeedCurrent || telemetry?.speed || 0,
        count: telemetry?.count || '',
        waste,
        breaks
      };
    },
    [mappings, settings, overview, selectedDate]
  );

  const deviceToStationMap = useMemo(() => {
    const map = new Map<string, string>();
    devices.forEach(d => {
      const devId = String(d.deviceId || '').trim().toUpperCase();
      const machId = String(d.machineId || '').trim().toUpperCase();
      if (devId && machId) map.set(devId, machId);
      else if (devId) map.set(devId, devId);
    });
    return map;
  }, [devices]);

  const resolveTapStationNode = useCallback(
    (rawTapDeviceId?: string, operatorMachineId?: string, singleDistinctRawNode?: boolean): string => {
      const devClean = String(rawTapDeviceId || '').trim().toUpperCase();
      const opClean = String(operatorMachineId || '').trim().toUpperCase();
      if (singleDistinctRawNode && /^IOT_D\d+$/i.test(opClean)) {
        return opClean;
      }
      if (devClean) {
        const mapped = deviceToStationMap.get(devClean);
        if (mapped && /^IOT_D/i.test(mapped)) return mapped;
        if (/^IOT_D/i.test(devClean)) return devClean;
        if (devClean.startsWith('IOT_M')) {
          if (mapped) return mapped;
          return devClean.replace(/^IOT_M(\d+)$/i, 'IOT_D$1');
        }
        return mapped || devClean;
      }
      return opClean || '—';
    },
    [deviceToStationMap]
  );

  const getOperatorSideTelemetry = useCallback(
    (m: EmployeeMetric) => {
      const info = resolveMachineInfo(m.machineId);
      const rfKey = (info.rfNo || '').toUpperCase();
      const side = info.side;
      const tel = rfKey ? breakTelemetry[rfKey] : undefined;

      const isTodayView = selectedDate === todayStr;
      const ovDate = overview?.shiftDate ? String(overview.shiftDate).slice(0, 10) : '';
      const overviewMatchesSelected = isTodayView || (!!ovDate && ovDate === selectedDate);

      let sideBreakTimes: number[] = [];
      let totalSideBreaks = 0;
      let avgSideEm = 0;

      if (tel) {
        if (side === 'LH') {
          sideBreakTimes = tel.leftBreakTimes || [];
          totalSideBreaks = tel.leftTotalBreaks || sideBreakTimes.length;
          avgSideEm = isTodayView ? tel.latestEmLeft || tel.avgEmLeft || 0 : tel.avgEmLeft || tel.latestEmLeft || 0;
        } else if (side === 'RH') {
          sideBreakTimes = tel.rightBreakTimes || [];
          totalSideBreaks = tel.rightTotalBreaks || sideBreakTimes.length;
          avgSideEm = isTodayView ? tel.latestEmRight || tel.avgEmRight || 0 : tel.avgEmRight || tel.latestEmRight || 0;
        } else {
          sideBreakTimes = [...(tel.leftBreakTimes || []), ...(tel.rightBreakTimes || [])].sort((a, b) => a - b);
          totalSideBreaks = (tel.leftTotalBreaks || 0) + (tel.rightTotalBreaks || 0);
          avgSideEm = Number(
            (tel.avgEmLeft > 0 && tel.avgEmRight > 0
              ? (tel.avgEmLeft + tel.avgEmRight) / 2
              : tel.avgEmLeft || tel.avgEmRight || 0
            ).toFixed(2)
          );
        }
      } else if (overviewMatchesSelected && info.telemetry?.sides) {
        const sideL = info.telemetry.sides.find((s: any) => String(s.side).toUpperCase() === 'L');
        const sideR = info.telemetry.sides.find((s: any) => String(s.side).toUpperCase() === 'R');
        if (side === 'LH' && sideL) {
          totalSideBreaks = Number(sideL.endBreakCount || 0);
          avgSideEm = Number(sideL.endMendingTime || 0);
        } else if (side === 'RH' && sideR) {
          totalSideBreaks = Number(sideR.endBreakCount || 0);
          avgSideEm = Number(sideR.endMendingTime || 0);
        } else {
          totalSideBreaks = Number(info.breaks || 0);
          const lEm = Number(sideL?.endMendingTime || 0);
          const rEm = Number(sideR?.endMendingTime || 0);
          avgSideEm = lEm > 0 && rEm > 0 ? Number(((lEm + rEm) / 2).toFixed(2)) : lEm || rEm || 0;
        }
      }

      const getHourStats = (hourIso: string) => {
        const hMs = Date.parse(hourIso);
        const hKey = !isNaN(hMs) ? new Date(getIstHourStartMs(hMs)).toISOString() : hourIso;
        const hBucket = tel?.hourly?.[hKey];
        if (!hBucket) {
          const cnt = !isNaN(hMs) ? countSortedInWindow(sideBreakTimes, hMs, hMs + 3600000) : 0;
          return { breaks: cnt, em: avgSideEm };
        }
        if (side === 'LH') return { breaks: hBucket.breaksLeft, em: hBucket.emLeft };
        if (side === 'RH') return { breaks: hBucket.breaksRight, em: hBucket.emRight };
        const bothEm =
          hBucket.emLeft > 0 && hBucket.emRight > 0
            ? Number(((hBucket.emLeft + hBucket.emRight) / 2).toFixed(2))
            : hBucket.emLeft || hBucket.emRight || avgSideEm;
        return { breaks: hBucket.breaksLeft + hBucket.breaksRight, em: bothEm };
      };

      return {
        info,
        side,
        sideLabel: side === 'LH' ? 'LH (Left)' : side === 'RH' ? 'RH (Right)' : 'All Sides',
        sideShort: side || 'L/R',
        sideBreakTimes,
        totalSideBreaks,
        avgSideEm,
        getHourStats,
        tel
      };
    },
    [resolveMachineInfo, breakTelemetry, overview?.shiftDate, selectedDate, todayStr]
  );

  // Determine current shift timeline (start hour, elapsed, live status)
  const shiftTimeline = useMemo(() => {
    const nowIst = getIstNowComponents();
    const isToday = selectedDate === todayStr;

    const sMatch = shiftName ? shiftName.match(/\d+/) : null;
    const explicitShift = sMatch ? (Number(sMatch[0]) as 1 | 2 | 3) : null;
    const ovShift = overview?.shift === 1 || overview?.shift === 2 || overview?.shift === 3 ? overview.shift : null;

    const activeShiftNum: 1 | 2 | 3 = explicitShift || (isToday ? nowIst.shiftNum : ovShift || 1);
    const startHour = activeShiftNum === 1 ? 6 : activeShiftNum === 2 ? 14 : 22;
    const windowText =
      activeShiftNum === 1 ? '06:00 – 14:00' : activeShiftNum === 2 ? '14:00 – 22:00' : '22:00 – 06:00';
    const displayLabel = shiftName ? `${shiftName} (${windowText})` : `Shift ${activeShiftNum} ${windowText}`;
    const headingLabel = shiftName ? `${shiftName} ${windowText}` : `Shift ${activeShiftNum} ${windowText}`;

    const isLiveShift = isToday && (!explicitShift || explicitShift === nowIst.shiftNum);
    let elapsedMinutes = 480;
    let liveHourIndex = -1;

    if (isLiveShift) {
      let diffHours = nowIst.hour - startHour;
      if (diffHours < 0) diffHours += 24;
      if (diffHours >= 0 && diffHours < 8) {
        elapsedMinutes = Math.max(15, diffHours * 60 + nowIst.minute);
        liveHourIndex = diffHours;
      }
    }

    const remainingMinutes = Math.max(0, 480 - elapsedMinutes);
    const hours = Array.from({ length: 8 }, (_, idx) => {
      const hStart = (startHour + idx) % 24;
      const hEnd = (hStart + 1) % 24;
      return {
        index: idx,
        code: `H${idx + 1}`,
        clockHour: hStart,
        range: `${String(hStart).padStart(2, '0')}–${String(hEnd).padStart(2, '0')}`,
        isLiveHour: isLiveShift && idx === liveHourIndex,
        isPending: isLiveShift && idx > liveHourIndex
      };
    });

    return {
      activeShiftNum,
      startHour,
      windowText,
      displayLabel,
      headingLabel,
      isLiveShift,
      elapsedMinutes,
      totalMinutes: 480,
      remainingMinutes,
      elapsedHours: elapsedMinutes / 60,
      liveHourIndex,
      hours
    };
  }, [shiftName, selectedDate, todayStr, overview?.shift]);

  // Step 1: Consolidate employeeMetrics to ONE ROW PER OPERATOR (Single Source of Truth)
  const consolidatedOperators = useMemo<ConsolidatedOperatorRow[]>(() => {
    const grouped = new Map<string, EmployeeMetric[]>();
    employeeMetrics.forEach(m => {
      const key = String(m.employeeId || m.employeeName || 'UNKNOWN').trim();
      const arr = grouped.get(key) || [];
      arr.push(m);
      grouped.set(key, arr);
    });

    // Determine how many distinct operators share each RF frame so frame production is never double-counted
    const rfSharers = new Map<string, Set<string>>();
    grouped.forEach((list, empKey) => {
      list.forEach(m => {
        const info = resolveMachineInfo(m.machineId);
        const rf = (info.rfNo || '').toUpperCase();
        if (rf) {
          const s = rfSharers.get(rf) || new Set<string>();
          s.add(empKey);
          rfSharers.set(rf, s);
        }
      });
    });

    const expectedPerOp = Math.max(1, effectiveTargets.roundsPerHr * shiftTimeline.elapsedHours);
    const nowMs = Date.now();
    const rows: ConsolidatedOperatorRow[] = [];

    grouped.forEach((list, empKey) => {
      const first = list[0];
      const displayName = employeeDisplayName(first.employeeId, first.employeeName);
      const initials = employeeInitials(first.employeeId, first.employeeName);

      const frameSet = new Set<string>();
      const rawIdSet = new Set<string>();
      const deviceBadgeSet = new Set<string>();
      const rfMapForEmAndBreaks = new Map<string, ReturnType<typeof resolveMachineInfo>>();

      let lhRounds = 0;
      let rhRounds = 0;
      let otherRounds = 0;
      let weightedGapSum = 0;
      let totalRoundsForGap = 0;
      let gapFallbackSum = 0;
      let lastTapMs = 0;
      let maxReportedIdle = 0;

      list.forEach(m => {
        const info = resolveMachineInfo(m.machineId);
        const rCount = m.roundsCompleted ?? m.rounds ?? 0;
        const side = info.side;

        if (m.machineId) rawIdSet.add(m.machineId.toUpperCase());
        if (info.rfNo) {
          const rfUpper = info.rfNo.toUpperCase();
          frameSet.add(rfUpper);
          rfMapForEmAndBreaks.set(rfUpper, info);
        }

        const stationBase = resolveTapStationNode(undefined, m.machineId, true);
        if (stationBase && stationBase !== '—') {
          deviceBadgeSet.add(side ? `${stationBase} · ${side}` : stationBase);
        }

        if (side === 'LH') {
          lhRounds += rCount;
        } else if (side === 'RH') {
          rhRounds += rCount;
        } else if (m.taps && m.taps.length > 0) {
          let tLh = 0;
          let tRh = 0;
          let tOther = 0;
          m.taps.forEach(t => {
            const dSide = detectSideFromRaw(t.deviceId || m.machineId);
            if (dSide === 'LH') tLh++;
            else if (dSide === 'RH') tRh++;
            else tOther++;
          });
          lhRounds += tLh;
          rhRounds += tRh;
          otherRounds += Math.max(0, rCount - tLh - tRh);
          if (tOther > 0 && rCount === 0) otherRounds += tOther;
        } else {
          otherRounds += rCount;
        }

        const gap = Number(m.avgGapMinutes || 0);
        if (rCount > 0 && gap > 0) {
          weightedGapSum += gap * rCount;
          totalRoundsForGap += rCount;
        }
        gapFallbackSum += gap;

        if (m.idleMinutes && m.idleMinutes > maxReportedIdle) {
          maxReportedIdle = m.idleMinutes;
        }

        const candTimes: Array<string | null | undefined> = [
          m.lastTapTime,
          m.lastActiveTime,
          ...(m.taps || []).map(t => t.time),
          ...(m.hourly || []).flatMap(h => (h.taps || []).map(t => t.time))
        ];
        candTimes.forEach(ts => {
          if (!ts) return;
          const ms = Date.parse(ts);
          if (!isNaN(ms) && ms > lastTapMs) lastTapMs = ms;
        });
      });

      const totalRounds = lhRounds + rhRounds + otherRounds;
      const avgGap =
        totalRoundsForGap > 0
          ? Number((weightedGapSum / totalRoundsForGap).toFixed(1))
          : list.length
          ? Number((gapFallbackSum / list.length).toFixed(1))
          : 0;

      // Deduplicated EM (L · R), Breaks (L · R), and Production across unique assigned RF frames
      const emLValues: number[] = [];
      const emRValues: number[] = [];
      let brkL = 0;
      let brkR = 0;
      let prodKg = 0;
      let targetKg = 0;
      const isTodayView = selectedDate === todayStr;

      rfMapForEmAndBreaks.forEach((info, rfKey) => {
        const sharerCount = Math.max(1, rfSharers.get(rfKey)?.size || 1);
        prodKg += (info.liveProduction || 0) / sharerCount;
        targetKg += (info.targetProduction || 0) / sharerCount;

        const tel = breakTelemetry[rfKey];
        if (tel) {
          brkL += tel.leftTotalBreaks || tel.leftBreakTimes?.length || 0;
          brkR += tel.rightTotalBreaks || tel.rightBreakTimes?.length || 0;
          const eL = isTodayView ? tel.latestEmLeft || tel.avgEmLeft || 0 : tel.avgEmLeft || tel.latestEmLeft || 0;
          const eR = isTodayView ? tel.latestEmRight || tel.avgEmRight || 0 : tel.avgEmRight || tel.latestEmRight || 0;
          if (eL > 0) emLValues.push(eL);
          if (eR > 0) emRValues.push(eR);
        } else if (info.telemetry?.sides) {
          const sL = info.telemetry.sides.find((s: any) => String(s.side).toUpperCase() === 'L');
          const sR = info.telemetry.sides.find((s: any) => String(s.side).toUpperCase() === 'R');
          if (sL) {
            brkL += Number(sL.endBreakCount || 0);
            if (Number(sL.endMendingTime || 0) > 0) emLValues.push(Number(sL.endMendingTime));
          }
          if (sR) {
            brkR += Number(sR.endBreakCount || 0);
            if (Number(sR.endMendingTime || 0) > 0) emRValues.push(Number(sR.endMendingTime));
          }
        }
      });

      const emL = emLValues.length ? Number((emLValues.reduce((a, b) => a + b, 0) / emLValues.length).toFixed(1)) : 0;
      const emR = emRValues.length ? Number((emRValues.reduce((a, b) => a + b, 0) / emRValues.length).toFixed(1)) : 0;
      const emAvg = emL > 0 && emR > 0 ? (emL + emR) / 2 : emL || emR || 0;

      const computedIdleMins =
        shiftTimeline.isLiveShift && lastTapMs > 0
          ? Math.max(0, Math.floor((nowMs - lastTapMs) / 60000))
          : Math.round(maxReportedIdle);

      const isIdleWarning = shiftTimeline.isLiveShift && computedIdleMins > effectiveTargets.idleLimitMin;

      // Performance Score: 50% Rounds Pace + 50% Round Gap Speed
      // Operators with fewer than 3 rounds only receive their Rounds Pace % (never 100 for 1-2 taps)
      const expectedPerOp = Math.max(1, Math.round(effectiveTargets.roundsPerHr * shiftTimeline.elapsedHours));
      const { total: score } = computeComponentScores(
        totalRounds,
        expectedPerOp,
        avgGap,
        emAvg,
        effectiveTargets
      );

      const sortedFrames = Array.from(frameSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      rows.push({
        employeeId: empKey,
        displayName,
        initials,
        frames: sortedFrames,
        rawMachineIds: Array.from(rawIdSet),
        deviceBadges: Array.from(deviceBadgeSet),
        lhRounds,
        rhRounds,
        otherRounds,
        totalRounds,
        avgGap,
        emL,
        emR,
        brkL,
        brkR,
        productionKg: Number(prodKg.toFixed(0)),
        targetKg: Number(targetKg.toFixed(0)),
        lastTapMs,
        lastTapStr: lastTapMs > 0 ? formatIstTime(new Date(lastTapMs), false) : '—',
        idleMins: computedIdleMins,
        isIdleWarning,
        score,
        subMetrics: list
      });
    });

    return rows.sort((a, b) => b.totalRounds - a.totalRounds || a.displayName.localeCompare(b.displayName));
  }, [
    employeeMetrics,
    resolveMachineInfo,
    resolveTapStationNode,
    breakTelemetry,
    selectedDate,
    todayStr,
    effectiveTargets,
    shiftTimeline.elapsedHours,
    shiftTimeline.isLiveShift
  ]);

  // Machine & Operator filter options derived cleanly
  const machineOptions = useMemo(() => {
    const list: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    consolidatedOperators.forEach(op => {
      op.frames.forEach(rf => {
        if (!seen.has(rf)) {
          seen.add(rf);
          list.push({ value: rf, label: rf });
        }
      });
    });
    machines.forEach(m => {
      if (m.machineId && !seen.has(m.machineId)) {
        seen.add(m.machineId);
        list.push({ value: m.machineId, label: m.machineName || m.machineId });
      }
    });
    return list.sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true }));
  }, [consolidatedOperators, machines]);

  const filteredOperators = useMemo(() => {
    return consolidatedOperators.filter(op => {
      if (employeeId && op.employeeId !== employeeId) return false;
      if (machineId) {
        const upper = machineId.toUpperCase();
        const matchFrame = op.frames.some(f => f.toUpperCase() === upper);
        const matchRaw = op.rawMachineIds.some(r => r.toUpperCase() === upper);
        if (!matchFrame && !matchRaw) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const hit =
          op.displayName.toLowerCase().includes(q) ||
          op.employeeId.toLowerCase().includes(q) ||
          op.frames.some(f => f.toLowerCase().includes(q)) ||
          op.deviceBadges.some(d => d.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [consolidatedOperators, employeeId, machineId, searchQuery]);

  // Single-source-of-truth shift totals (drives KPIs + Shift Total Footer + Hour-by-Hour summary)
  const shiftSummary = useMemo(() => {
    const ops = filteredOperators;
    const opCount = ops.length;
    const lhRounds = ops.reduce((s, o) => s + o.lhRounds, 0);
    const rhRounds = ops.reduce((s, o) => s + o.rhRounds, 0);
    const totalRounds = ops.reduce((s, o) => s + o.totalRounds, 0);

    const expectedPerOp = Math.max(1, Math.round(effectiveTargets.roundsPerHr * shiftTimeline.elapsedHours));
    const expectedTotal = Math.max(opCount, expectedPerOp * opCount);
    const pacePct = expectedTotal > 0 ? Math.round((totalRounds / expectedTotal) * 100) : 0;
    const avgPerOp = opCount > 0 ? Math.round(totalRounds / opCount) : 0;

    const avgGap =
      opCount > 0 ? Number((ops.reduce((s, o) => s + o.avgGap, 0) / opCount).toFixed(1)) : 0;
    const withinGapCount = ops.filter(o => o.avgGap > 0 && o.avgGap <= effectiveTargets.targetGapMin).length;

    const emLList = ops.map(o => o.emL).filter(v => v > 0);
    const emRList = ops.map(o => o.emR).filter(v => v > 0);
    const avgEmL = emLList.length ? Number((emLList.reduce((a, b) => a + b, 0) / emLList.length).toFixed(2)) : 0;
    const avgEmR = emRList.length ? Number((emRList.reduce((a, b) => a + b, 0) / emRList.length).toFixed(2)) : 0;
    const avgEmBoth = avgEmL > 0 && avgEmR > 0 ? (avgEmL + avgEmR) / 2 : avgEmL || avgEmR || 0;

    const brkL = ops.reduce((s, o) => s + o.brkL, 0);
    const brkR = ops.reduce((s, o) => s + o.brkR, 0);

    // Operator assigned production vs total live machine floor stats
    const assignedProdKg = ops.reduce((s, o) => s + o.productionKg, 0);
    const assignedTargetKg = ops.reduce((s, o) => s + o.targetKg, 0);

    const floorMachines = overview?.machines || [];
    const floorProdKg = Math.round(floorMachines.reduce((s: number, m: any) => s + Number(m.shiftProduction || 0), 0));
    const floorTargetKg = Math.round(
      floorMachines.reduce((s: number, m: any) => s + Number(m.shiftTargetProduction || m.shiftProduction || 0), 0)
    );
    const fallbackProdRowsKg = Math.round(productionRows.reduce((s, r) => s + (Number(r.productionOutput) || 0), 0));

    const prodKg = assignedProdKg > 0 ? assignedProdKg : floorProdKg || fallbackProdRowsKg;
    const prodTargetKg = assignedTargetKg > 0 ? assignedTargetKg : floorTargetKg || prodKg;
    const prodPct = prodTargetKg > 0 ? Math.round((prodKg / prodTargetKg) * 100) : 0;

    const runningCount = floorMachines.filter((m: any) => String(m.runStatus || '').toUpperCase() === 'RUN').length;
    const doffingCount = floorMachines.filter((m: any) => String(m.runStatus || '').toUpperCase() === 'DOFF').length;
    const stoppedCount = floorMachines.filter((m: any) => String(m.runStatus || '').toUpperCase() === 'STOP').length;

    const compParts = computeComponentScores(
      opCount > 0 ? totalRounds / opCount : 0,
      expectedPerOp,
      avgGap,
      avgEmBoth,
      effectiveTargets
    );
    const avgOperatorScore = opCount > 0 ? Math.round(ops.reduce((s, o) => s + o.score, 0) / opCount) : 0;
    const avgIdleMins = opCount > 0 ? Math.round(ops.reduce((s, o) => s + o.idleMins, 0) / opCount) : 0;
    const idlePct = Math.max(0, Math.min(100, 100 - avgOperatorScore));
    const scoreParts = {
      ...compParts,
      total: avgOperatorScore,
      avgIdleMins,
      idlePct
    };

    return {
      opCount,
      lhRounds,
      rhRounds,
      totalRounds,
      expectedTotal,
      pacePct,
      avgPerOp,
      avgGap,
      withinGapCount,
      avgEmL,
      avgEmR,
      brkL,
      brkR,
      prodKg,
      prodTargetKg,
      prodPct,
      runningCount,
      doffingCount,
      stoppedCount,
      scoreParts
    };
  }, [filteredOperators, effectiveTargets, shiftTimeline.elapsedHours, overview?.machines, productionRows]);

  // Unique live machine summary for Production Dialog
  const assignedMachineMetrics = useMemo(() => {
    const rfMap = new Map<string, any>();
    employeeMetrics.forEach(m => {
      const info = resolveMachineInfo(m.machineId);
      if (info.rfNo && !rfMap.has(info.rfNo)) {
        rfMap.set(info.rfNo, {
          ...info,
          operatorId: m.employeeId,
          operatorName: m.employeeName
        });
      }
    });
    return Array.from(rfMap.values());
  }, [employeeMetrics, resolveMachineInfo]);

  const totalLiveProduction = shiftSummary.prodKg;
  const totalAssignedTarget = shiftSummary.prodTargetKg;
  const avgAssignedYield = shiftSummary.prodPct || 100;

  // Alerts for "NEEDS ATTENTION" panel: operators only (no machines) — show operator name, missed next tap, and last tap time
  const attentionAlerts = useMemo(() => {
    const items: Array<{ tone: 'error' | 'warning'; title: string; detail: string }> = [];

    const idleOperators = [...filteredOperators]
      .filter(op => op.isIdleWarning || (shiftTimeline.isLiveShift && op.totalRounds === 0))
      .sort((a, b) => b.idleMins - a.idleMins);

    idleOperators.forEach(op => {
      items.push({
        tone: 'error',
        title: `${op.displayName} (${op.employeeId}) has not tapped next tap`,
        detail:
          op.lastTapMs > 0
            ? `No tap for ${op.idleMins} min (limit ${effectiveTargets.idleLimitMin} min) · Last tap at ${op.lastTapStr}`
            : `No tap recorded yet this shift · Limit ${effectiveTargets.idleLimitMin} min`
      });
    });

    return items.slice(0, 6);
  }, [filteredOperators, effectiveTargets.idleLimitMin, shiftTimeline.isLiveShift]);

  // Hour-by-Hour (H1..H8) Aggregated Matrix
  const hourlyMatrix = useMemo(() => {
    const activeRfSet = new Set<string>();
    filteredOperators.forEach(op => op.frames.forEach(rf => activeRfSet.add(rf.toUpperCase())));

    const mappedBreakRfs = Array.from(activeRfSet).filter(rf => Boolean(breakTelemetry[rf]));
    const uniqueBreakRfs = mappedBreakRfs.length > 0 ? mappedBreakRfs : Object.keys(breakTelemetry);

    const allOverviewMachines = overview?.machines || [];
    const matchedMachines = allOverviewMachines.filter((m: any) => {
      if (activeRfSet.size === 0) return true;
      const rf = String(m.machine || m.machineId || '').toUpperCase();
      return activeRfSet.has(rf);
    });
    const liveMachines = matchedMachines.length > 0 ? matchedMachines : allOverviewMachines;

    // Compute per-clock-hour and per-shift-hour-index rounds across filteredOperators
    const clockRounds = new Map<number, number>();
    const shiftIdxRounds = new Map<number, number>();
    filteredOperators.forEach(op => {
      op.subMetrics.forEach(m => {
        if (m.taps && m.taps.length > 0) {
          m.taps.forEach(t => {
            const ms = Date.parse(t.time);
            if (!isNaN(ms)) {
              const hr = getIstClockHour(getIstHourStartMs(ms));
              clockRounds.set(hr, (clockRounds.get(hr) || 0) + 1);
            }
          });
        } else if (m.hourly && m.hourly.length > 0) {
          m.hourly.forEach((h, hIdx) => {
            const ms = Date.parse(h.hour);
            if (!isNaN(ms)) {
              const hr = getIstClockHour(getIstHourStartMs(ms));
              clockRounds.set(hr, (clockRounds.get(hr) || 0) + (h.rounds || 0));
            } else {
              const numMatch = String(h.hour || '').match(/\d+/);
              const idx1 = numMatch ? Number(numMatch[0]) : hIdx + 1;
              shiftIdxRounds.set(idx1, (shiftIdxRounds.get(idx1) || 0) + (h.rounds || 0));
            }
          });
        }
      });
    });

    // Compute per-clock-hour EM & breaks from breakTelemetry
    const clockTel = new Map<number, { emL: number[]; emR: number[]; brkL: number; brkR: number }>();
    uniqueBreakRfs.forEach(rf => {
      const tel = breakTelemetry[rf];
      if (!tel?.hourly) return;
      Object.values(tel.hourly).forEach(bucket => {
        const hr = getIstClockHour(bucket.hourStartMs);
        const cur = clockTel.get(hr) || { emL: [], emR: [], brkL: 0, brkR: 0 };
        if (bucket.emLeft > 0) cur.emL.push(bucket.emLeft);
        if (bucket.emRight > 0) cur.emR.push(bucket.emRight);
        cur.brkL += bucket.breaksLeft || 0;
        cur.brkR += bucket.breaksRight || 0;
        clockTel.set(hr, cur);
      });
    });

    // Fallback production rows grouped by IST clock hour if hourWiseProduction isn't populated
    const clockProdRows = new Map<number, number>();
    productionRows.forEach(pr => {
      const ms = pr.enteredAt ? Date.parse(pr.enteredAt) : NaN;
      if (!isNaN(ms)) {
        const hr = getIstClockHour(getIstHourStartMs(ms));
        clockProdRows.set(hr, (clockProdRows.get(hr) || 0) + (Number(pr.productionOutput) || 0));
      }
    });

    const liveDoffCount = liveMachines.filter((m: any) => String(m.runStatus || '').toUpperCase() === 'DOFF').length;
    const liveStopCount = liveMachines.filter((m: any) => String(m.runStatus || '').toUpperCase() === 'STOP').length;

    return shiftTimeline.hours.map((hInfo, idx) => {
      const shiftHrNumber = idx + 1;
      const roundsVal = hInfo.isPending
        ? null
        : (clockRounds.get(hInfo.clockHour) ?? 0) + (shiftIdxRounds.get(shiftHrNumber) ?? 0);
      const telBucket = clockTel.get(hInfo.clockHour);
      const emLVal = hInfo.isPending
        ? null
        : telBucket && telBucket.emL.length
        ? Number((telBucket.emL.reduce((a, b) => a + b, 0) / telBucket.emL.length).toFixed(1))
        : 0;
      const emRVal = hInfo.isPending
        ? null
        : telBucket && telBucket.emR.length
        ? Number((telBucket.emR.reduce((a, b) => a + b, 0) / telBucket.emR.length).toFixed(1))
        : 0;
      const brkLVal = hInfo.isPending ? null : telBucket?.brkL ?? 0;
      const brkRVal = hInfo.isPending ? null : telBucket?.brkR ?? 0;

      let prodSum = 0;
      let zeroProdMachines = 0;
      liveMachines.forEach((m: any) => {
        const hp = (m.hourWiseProduction || []).find((x: any) => Number(x.hour) === shiftHrNumber);
        const val = hp ? Number(hp.production || 0) : 0;
        prodSum += val;
        if (hp && val <= 0) zeroProdMachines++;
      });
      if (prodSum === 0 && clockProdRows.has(hInfo.clockHour)) {
        prodSum = clockProdRows.get(hInfo.clockHour) || 0;
      }
      const prodVal = hInfo.isPending ? null : Math.round(prodSum);

      let statusNote = '—';
      if (!hInfo.isPending) {
        if (hInfo.isLiveHour) {
          const parts: string[] = [];
          if (liveDoffCount > 0) parts.push(`${liveDoffCount} doff`);
          if (liveStopCount > 0) parts.push(`${liveStopCount} stop`);
          statusNote = parts.length > 0 ? parts.join(' · ') : 'All running';
        } else if (zeroProdMachines > 0) {
          statusNote = `${zeroProdMachines} stop/idle`;
        } else if (prodVal && prodVal > 0) {
          statusNote = 'Running';
        }
      }

      return {
        ...hInfo,
        rounds: roundsVal,
        emL: emLVal,
        emR: emRVal,
        brkL: brkLVal,
        brkR: brkRVal,
        prod: prodVal,
        hasDoffOrStop: hInfo.isLiveHour ? (liveDoffCount > 0 || liveStopCount > 0) : zeroProdMachines > 0,
        statusNote
      };
    });
  }, [filteredOperators, overview?.machines, breakTelemetry, shiftTimeline.hours, productionRows]);

  // Tap Details Modal Target (supports combined consolidated operator OR single metric)
  const [tapModalOperator, setTapModalOperator] = useState<ConsolidatedOperatorRow | null>(null);

  const openTapDetailsModal = (op: ConsolidatedOperatorRow) => {
    setTapModalOperator(op);
  };
  const closeTapModal = () => setTapModalOperator(null);

  const selectedTapModal: TapModalState | null = useMemo(() => {
    if (!tapModalOperator) return null;
    const mList = tapModalOperator.subMetrics;
    const rawAllTaps: Array<EmployeeTapDetail & { machineIdContext: string }> = [];

    mList.forEach(m => {
      let taps = m.taps ? [...m.taps] : [];
      if (!taps.length && m.hourly?.length) {
        taps = m.hourly.flatMap(h => h.taps || []);
      }
      taps.forEach(t => rawAllTaps.push({ ...t, machineIdContext: m.machineId }));
    });

    const tapSeen = new Set<string>();
    const dedupedRaw = rawAllTaps.filter(t => {
      const key = `${t.time || ''}|${t.tapNumber ?? ''}|${t.deviceId || t.machineIdContext || ''}`;
      if (tapSeen.has(key)) return false;
      tapSeen.add(key);
      return true;
    });

    const sortedAll = [...dedupedRaw].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    const allHourStarts = Array.from(
      new Set(
        sortedAll
          .map(t => Date.parse(t.time))
          .filter(ms => !isNaN(ms))
          .map(ms => getIstHourStartMs(ms))
      )
    ).sort((a, b) => a - b);

    const ordinalMap = resolveHourOrdinals(allHourStarts, shiftName, mList[0]?.shift);

    // Build combined break timestamps across operator's frames (sorted)
    const combinedBreaks: number[] = [];
    tapModalOperator.frames.forEach(rf => {
      const tel = breakTelemetry[rf.toUpperCase()];
      if (tel) {
        if (tel.leftBreakTimes) combinedBreaks.push(...tel.leftBreakTimes);
        if (tel.rightBreakTimes) combinedBreaks.push(...tel.rightBreakTimes);
      }
    });
    combinedBreaks.sort((a, b) => a - b);

    const enrichedAll: EnrichedTapRow[] = sortedAll.map((tap, idx) => {
      const tapMs = Date.parse(tap.time);
      const nextTap = idx < sortedAll.length - 1 ? sortedAll[idx + 1] : null;
      const nextTapMs = nextTap ? Date.parse(nextTap.time) : NaN;
      const lastBrkEnd = combinedBreaks.length ? combinedBreaks[combinedBreaks.length - 1] + 1000 : tapMs + 3600000;
      const windowEndMs = !isNaN(nextTapMs) && nextTapMs > tapMs ? nextTapMs : Math.max(tapMs + 1, lastBrkEnd);
      const spindleBreaks = !isNaN(tapMs) ? countSortedInWindow(combinedBreaks, tapMs, windowEndMs) : 0;
      const resolvedDeviceId = resolveTapStationNode(tap.deviceId, tap.machineIdContext, true);
      const side = detectSideFromRaw(tap.deviceId || tap.machineIdContext);
      return {
        ...tap,
        spindleBreaks,
        resolvedDeviceId,
        side,
        nextTapTime: nextTap?.time || null
      };
    });

    const groupMap = new Map<number, EnrichedTapRow[]>();
    enrichedAll.forEach(t => {
      const ms = Date.parse(t.time);
      const hStart = !isNaN(ms) ? getIstHourStartMs(ms) : 0;
      const list = groupMap.get(hStart) || [];
      list.push(t);
      groupMap.set(hStart, list);
    });

    const sortedGroupKeys = Array.from(groupMap.keys()).sort((a, b) => a - b);
    const hourGroups: TapHourGroup[] = sortedGroupKeys.map((hStartMs, idx) => {
      const hIso = hStartMs > 0 ? new Date(hStartMs).toISOString() : '';
      const ord =
        hStartMs > 0
          ? ordinalMap.get(hStartMs) || getShiftOrdinalFromHourStart(hStartMs, shiftName || mList[0]?.shift, idx + 1)
          : { index: idx + 1, label: `${getOrdinalLabel(idx + 1)} Hour`, timeRange: '—', shortTime: '—' };
      const gTaps = groupMap.get(hStartMs) || [];
      const hKey = hStartMs > 0 ? new Date(hStartMs).toISOString() : '';
      let hBreaks = 0;
      const hEms: number[] = [];
      tapModalOperator.frames.forEach(rf => {
        const b = breakTelemetry[rf.toUpperCase()]?.hourly?.[hKey];
        if (b) {
          hBreaks += (b.breaksLeft || 0) + (b.breaksRight || 0);
          if (b.emLeft > 0) hEms.push(b.emLeft);
          if (b.emRight > 0) hEms.push(b.emRight);
        }
      });
      return {
        hourStartMs: hStartMs,
        hourIso: hIso,
        ordinalLabel: ord.label,
        timeRange: ord.timeRange,
        shortTime: ord.shortTime,
        taps: gTaps,
        spindleBreaks: hBreaks || gTaps.reduce((s, t) => s + t.spindleBreaks, 0),
        em: hEms.length ? Number((hEms.reduce((a, b) => a + b, 0) / hEms.length).toFixed(2)) : 0
      };
    });

    const startTime = enrichedAll.length ? enrichedAll[0].time : null;
    const endTime = enrichedAll.length ? enrichedAll[enrichedAll.length - 1].time : null;
    const avgEmBoth =
      tapModalOperator.emL > 0 && tapModalOperator.emR > 0
        ? (tapModalOperator.emL + tapModalOperator.emR) / 2
        : tapModalOperator.emL || tapModalOperator.emR || 0;

    return {
      employeeId: tapModalOperator.employeeId,
      employeeName: tapModalOperator.displayName,
      machineId: tapModalOperator.frames.join(' · ') || tapModalOperator.rawMachineIds.join(' · '),
      sideLabel: tapModalOperator.deviceBadges.join(' / ') || 'LH + RH Combined',
      sideShort: 'L/R',
      taps: enrichedAll,
      hourGroups,
      avgGap: tapModalOperator.avgGap,
      totalSpindleBreaks: tapModalOperator.brkL + tapModalOperator.brkR,
      avgEm: avgEmBoth,
      startTime,
      endTime
    };
  }, [tapModalOperator, breakTelemetry, resolveTapStationNode, shiftName]);

  // Production Dialog Handlers
  const loadDialogProductionRows = async (d: string, sId: string, mId: string, eId: string) => {
    setReportLoading(true);
    try {
      const res = await iotApi.getProductionReport({
        date: d,
        shiftId: sId || undefined,
        machineId: mId || undefined,
        employeeId: eId || undefined
      });
      setReportRows(res || []);
    } catch {
      setReportRows([]);
    } finally {
      setReportLoading(false);
    }
  };

  const openProductionReportDialog = () => {
    setReportDate(selectedDate);
    setReportShiftId(shiftId);
    setReportMachineId(machineId);
    setReportEmployeeId(employeeId);
    setProductionReportOpen(true);
    loadDialogProductionRows(selectedDate, shiftId, machineId, employeeId);
  };

  const openExportModal = (format: 'excel' | 'pdf') => {
    setExportFormat(format);
    setExportFromDate(selectedDate);
    setExportToDate(selectedDate);
    setExportError(null);
    setExportProgress('');
    setExportModalOpen(true);
  };

  const formatDisplayDateDmy = (iso: string) => {
    const parts = iso.split('-');
    return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : iso;
  };

  const buildDateRangeList = (fromIso: string, toIso: string): string[] => {
    const start = new Date(`${fromIso}T00:00:00`);
    const end = new Date(`${toIso}T00:00:00`);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];
    const list: string[] = [];
    const cur = new Date(start);
    let guard = 0;
    while (cur <= end && guard < 31) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, '0');
      const d = String(cur.getDate()).padStart(2, '0');
      list.push(`${y}-${m}-${d}`);
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return list;
  };

  const runDateRangeExport = async () => {
    setExportError(null);
    if (!exportFromDate || !exportToDate) {
      setExportError('Please select both From Date and To Date.');
      return;
    }
    if (exportFromDate > exportToDate) {
      setExportError('From Date cannot be after To Date.');
      return;
    }
    const dates = buildDateRangeList(exportFromDate, exportToDate);
    if (dates.length === 0) {
      setExportError('Invalid date range selected.');
      return;
    }

    setExportLoading(true);
    try {
      // Load latest employee name mappings once for the whole report
      let latestEmps = employees;
      try {
        const fresh = await iotApi.getEmployees();
        if (fresh && fresh.length > 0) {
          latestEmps = fresh;
          setEmployees(fresh);
        }
      } catch {}

      const nameMap = new Map<string, string>();
      (latestEmps || []).forEach(e => {
        if (!e.employeeId || !e.employeeName) return;
        const cid = String(e.employeeId).trim();
        const cname = String(e.employeeName).trim();
        if (cname && cname.toUpperCase() !== cid.toUpperCase()) {
          nameMap.set(cid, cname);
          nameMap.set(cid.toUpperCase(), cname);
        }
      });

      const resolveName = (rawId: string, fallback?: string | null) => {
        const cid = String(rawId || '').trim();
        return nameMap.get(cid) || nameMap.get(cid.toUpperCase()) || (fallback ? String(fallback).trim() : '') || cid;
      };

      type ExportRow = {
        date: string;
        displayDate: string;
        shiftNum: number;
        shiftLabel: string;
        employeeId: string;
        operator: string;
        frames: string;
        devices: string;
        totalRounds: number;
        lhRounds: number;
        rhRounds: number;
        avgGap: number;
        activeHours: number;
        idleMinutes: number;
        idleLabel: string;
        score: number;
        lastTap: string;
        status: string;
      };

      const allRows: ExportRow[] = [];
      const expectedFullShift = Math.max(1, Math.round(effectiveTargets.roundsPerHr * 8));

      for (let di = 0; di < dates.length; di++) {
        const dIso = dates[di];
        const dDisplay = formatDisplayDateDmy(dIso);
        setExportProgress(`Loading ${dDisplay} (all 3 shifts) — ${di + 1} of ${dates.length}...`);

        const shiftResults = await Promise.all(
          [1, 2, 3].map(async sNum => {
            const data = await iotApi
              .getEmployeePerformance({ date: dIso, shiftName: `Shift ${sNum}` })
              .catch(() => []);
            return { sNum, data: Array.isArray(data) ? data : [] };
          })
        );

        for (const { sNum, data } of shiftResults) {
          if (!data.length) continue;

          // Group by operator within this Date + Shift (LH and RH combined)
          const grouped = new Map<string, EmployeeMetric[]>();
          for (const m of data) {
            const eId = String(m.employeeId || '').trim();
            if (!eId) continue;
            if (employeeId && eId !== employeeId) continue;
            const info = resolveMachineInfo(m.machineId);
            if (machineId) {
              const targetUp = machineId.toUpperCase();
              const hit =
                (info.frameNo && info.frameNo.toUpperCase() === targetUp) ||
                String(m.machineId || '').toUpperCase() === targetUp;
              if (!hit) continue;
            }
            const list = grouped.get(eId) || [];
            list.push(m);
            grouped.set(eId, list);
          }

          const shiftRows: ExportRow[] = [];
          grouped.forEach((mList, eId) => {
            const dispName = resolveName(eId, mList.find(x => x.employeeName)?.employeeName);
            const frameSet = new Set<string>();
            const deviceSet = new Set<string>();
            let lhRounds = 0;
            let rhRounds = 0;
            let totalRounds = 0;
            let weightedGapSum = 0;
            let weightedGapDen = 0;
            let lastTapMs = 0;
            const activeHourSet = new Set<number>();
            const allTapMsList: number[] = [];
            let maxReportedIdle = 0;

            mList.forEach(m => {
              const info = resolveMachineInfo(m.machineId);
              if (info.frameNo) frameSet.add(info.frameNo);
              else if (m.machineId) frameSet.add(String(m.machineId).toUpperCase());

              const badge = resolveTapStationNode('', m.machineId, false);
              if (badge) deviceSet.add(badge);

              const rCnt = Number(m.roundsCompleted ?? m.rounds ?? 0);
              const side = detectSideFromRaw(m.machineId);
              if (side === 'LH') lhRounds += rCnt;
              else if (side === 'RH') rhRounds += rCnt;
              totalRounds += rCnt;

              const g = Number(m.avgGapMinutes || 0);
              if (g > 0 && rCnt > 0) {
                weightedGapSum += g * rCnt;
                weightedGapDen += rCnt;
              }

              const repIdle = Number(m.idleMinutes || 0);
              if (!isNaN(repIdle) && repIdle > maxReportedIdle) {
                maxReportedIdle = repIdle;
              }

              const taps = Array.isArray(m.taps) ? m.taps : [];
              taps.forEach(t => {
                const ms = Date.parse(t.time);
                if (!isNaN(ms)) {
                  if (ms > lastTapMs) lastTapMs = ms;
                  activeHourSet.add(getIstHourStartMs(ms));
                  allTapMsList.push(ms);
                }
              });
            });

            // Active hours = distinct IST clock hours in which the operator tapped at least once
            const activeHours = activeHourSet.size;
            // Idle minutes = sum of excess gaps (> 5 min) between consecutive taps, falling back to reported idleMinutes
            let computedGapIdle = 0;
            if (allTapMsList.length >= 2) {
              const sortedTaps = [...allTapMsList].sort((a, b) => a - b);
              for (let i = 1; i < sortedTaps.length; i++) {
                const gapMin = (sortedTaps[i] - sortedTaps[i - 1]) / 60000;
                if (gapMin > 5) computedGapIdle += gapMin - 5;
              }
            }
            const idleMinutes = Math.round(maxReportedIdle > 0 ? maxReportedIdle : computedGapIdle);
            const idleLabel =
              idleMinutes >= 60
                ? `${Math.floor(idleMinutes / 60)}h ${idleMinutes % 60}m`
                : `${idleMinutes} min`;

            const avgGap = weightedGapDen > 0 ? Number((weightedGapSum / weightedGapDen).toFixed(1)) : 0;
            const { total: score } = computeComponentScores(
              totalRounds,
              expectedFullShift,
              avgGap,
              0,
              effectiveTargets
            );

            shiftRows.push({
              date: dIso,
              displayDate: dDisplay,
              shiftNum: sNum,
              shiftLabel: `Shift ${sNum}`,
              employeeId: eId,
              operator: dispName,
              frames: Array.from(frameSet).sort().join(', ') || '-',
              devices: Array.from(deviceSet).sort().join(', ') || '-',
              totalRounds,
              lhRounds,
              rhRounds,
              avgGap,
              activeHours,
              idleMinutes,
              idleLabel,
              score,
              lastTap: lastTapMs > 0 ? formatIstTime(new Date(lastTapMs), false) : '-',
              status: totalRounds > 0 ? 'Active' : 'No Taps'
            });
          });

          shiftRows.sort((a, b) => b.totalRounds - a.totalRounds || a.operator.localeCompare(b.operator));
          allRows.push(...shiftRows);
        }
      }

      if (allRows.length === 0) {
        setExportError(`No records found from ${formatDisplayDateDmy(exportFromDate)} to ${formatDisplayDateDmy(exportToDate)} for any shift.`);
        return;
      }

      setExportProgress(`Aligning ${allRows.length} rows and downloading ${exportFormat.toUpperCase()}...`);
      const rangeSlug =
        exportFromDate === exportToDate
          ? exportFromDate
          : `${exportFromDate}_to_${exportToDate}`;
      const opSlug = employeeId
        ? `_${resolveName(employeeId).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`
        : '';
      const fileBase = `Employee_Report_${rangeSlug}_AllShifts${opSlug}`;

      if (exportFormat === 'excel') {
        const wb = XLSX.utils.book_new();
        const aoa: any[][] = [
          [`EMPLOYEE DASHBOARD REPORT — ALL SHIFTS`],
          [`Date Range: ${formatDisplayDateDmy(exportFromDate)} to ${formatDisplayDateDmy(exportToDate)}`, '', '', `Total Records: ${allRows.length}`],
          []
        ];
        const merges: XLSX.Range[] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 14 } }];

        let lastDate = '';
        const summaryMap = new Map<string, { displayDate: string; shiftLabel: string; ops: number; rounds: number; lh: number; rh: number; scoreSum: number }>();

        allRows.forEach(r => {
          if (r.date !== lastDate) {
            if (lastDate !== '') aoa.push([]);
            const dateRowIdx = aoa.length;
            aoa.push([`DATE: ${r.displayDate}`]);
            merges.push({ s: { r: dateRowIdx, c: 0 }, e: { r: dateRowIdx, c: 14 } });
            aoa.push([
              'Date',
              'Shift',
              'Operator',
              'RFID / ID',
              'Frames',
              'Devices',
              'Total Rounds (Taps)',
              'LH Rounds',
              'RH Rounds',
              'Avg Gap (min)',
              'Active Hours',
              'Idle Time',
              'Score',
              'Last Tap',
              'Status'
            ]);
            lastDate = r.date;
          }
          aoa.push([
            r.displayDate,
            r.shiftLabel,
            r.operator,
            r.employeeId,
            r.frames,
            r.devices,
            r.totalRounds,
            r.lhRounds,
            r.rhRounds,
            r.avgGap,
            `${r.activeHours} hrs`,
            r.idleLabel,
            r.score,
            r.lastTap,
            r.status
          ]);

          const sKey = `${r.date}__${r.shiftNum}`;
          const prev = summaryMap.get(sKey) || { displayDate: r.displayDate, shiftLabel: r.shiftLabel, ops: 0, rounds: 0, lh: 0, rh: 0, scoreSum: 0 };
          prev.ops += 1;
          prev.rounds += r.totalRounds;
          prev.lh += r.lhRounds;
          prev.rh += r.rhRounds;
          prev.scoreSum += r.score;
          summaryMap.set(sKey, prev);
        });

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws['!merges'] = merges;
        ws['!cols'] = [
          { wch: 13 }, { wch: 10 }, { wch: 24 }, { wch: 14 },
          { wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 11 },
          { wch: 11 }, { wch: 14 }, { wch: 13 }, { wch: 12 },
          { wch: 9 }, { wch: 11 }, { wch: 10 }
        ];
        XLSX.utils.book_append_sheet(wb, ws, 'All Shifts Report');

        const summaryRows = Array.from(summaryMap.values()).map(s => ({
          Date: s.displayDate,
          Shift: s.shiftLabel,
          Operators: s.ops,
          'Total Rounds (Taps)': s.rounds,
          'LH Rounds': s.lh,
          'RH Rounds': s.rh,
          'Avg Score': s.ops > 0 ? Math.round(s.scoreSum / s.ops) : 0
        }));
        const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
        wsSummary['!cols'] = [
          { wch: 13 }, { wch: 10 }, { wch: 11 }, { wch: 19 }, { wch: 11 }, { wch: 11 }, { wch: 11 }
        ];
        XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

        XLSX.writeFile(wb, `${fileBase}.xlsx`);
      } else {
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const margin = 10;
        let y = 14;

        // Top Report Banner
        doc.setFillColor(15, 23, 42);
        doc.rect(margin, y - 6, pageW - margin * 2, 16, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text('Employee Dashboard Report — All Shifts', margin + 4, y + 1);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.text(
          `Date Range: ${formatDisplayDateDmy(exportFromDate)} to ${formatDisplayDateDmy(exportToDate)}   |   Shifts: Shift 1, Shift 2, Shift 3   |   Rows: ${allRows.length}`,
          margin + 4,
          y + 6.5
        );
        y += 15;

        const cols = [
          { label: 'Shift', w: 15 },
          { label: 'Operator', w: 44 },
          { label: 'RFID / ID', w: 25 },
          { label: 'Frames', w: 25 },
          { label: 'Devices', w: 26 },
          { label: 'Taps', w: 15 },
          { label: 'LH / RH', w: 19 },
          { label: 'Avg Gap', w: 17 },
          { label: 'Active Hrs', w: 18 },
          { label: 'Idle Time', w: 19 },
          { label: 'Score', w: 14 },
          { label: 'Last Tap', w: 20 },
          { label: 'Status', w: 20 }
        ];

        const drawTableHeader = () => {
          doc.setFillColor(241, 245, 249);
          doc.setDrawColor(203, 213, 225);
          doc.rect(margin, y, pageW - margin * 2, 6.8, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.2);
          doc.setTextColor(51, 65, 85);
          let x = margin + 2;
          cols.forEach(c => {
            doc.text(c.label, x, y + 4.6);
            x += c.w;
          });
          y += 6.8;
        };

        const drawDateBanner = (dDisplay: string) => {
          if (y > pageH - 28) {
            doc.addPage();
            y = 14;
          }
          doc.setFillColor(220, 252, 231);
          doc.setDrawColor(134, 239, 172);
          doc.rect(margin, y, pageW - margin * 2, 7, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.setTextColor(6, 95, 70);
          doc.text(`DATE: ${dDisplay}  (All Shifts)`, margin + 3, y + 4.8);
          y += 7;
          drawTableHeader();
        };

        let currentDate = '';
        allRows.forEach((r, idx) => {
          if (r.date !== currentDate) {
            if (currentDate !== '') y += 4;
            currentDate = r.date;
            drawDateBanner(r.displayDate);
          }
          if (y > pageH - 14) {
            doc.addPage();
            y = 14;
            drawDateBanner(`${r.displayDate} (cont.)`);
          }
          if (idx % 2 === 1) {
            doc.setFillColor(248, 250, 252);
            doc.rect(margin, y, pageW - margin * 2, 6.2, 'F');
          }
          doc.setDrawColor(226, 232, 240);
          doc.line(margin, y + 6.2, pageW - margin, y + 6.2);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.2);
          doc.setTextColor(15, 23, 42);
          const vals = [
            r.shiftLabel,
            r.operator.slice(0, 22),
            r.employeeId.slice(0, 12),
            r.frames.slice(0, 13),
            r.devices.slice(0, 13),
            String(r.totalRounds),
            `${r.lhRounds}L/${r.rhRounds}R`,
            `${r.avgGap.toFixed(1)}m`,
            `${r.activeHours} hrs`,
            r.idleLabel,
            String(r.score),
            r.lastTap,
            r.status
          ];
          let x = margin + 2;
          cols.forEach((c, ci) => {
            doc.text(vals[ci], x, y + 4.3);
            x += c.w;
          });
          y += 6.2;
        });

        doc.save(`${fileBase}.pdf`);
      }

      setExportModalOpen(false);
    } catch (err: any) {
      setExportError(err?.message || 'Failed to generate report. Please try again.');
    } finally {
      setExportLoading(false);
      setExportProgress('');
    }
  };

  const getExportFileSlug = () => {
    const selectedEmp = employeeId ? filteredOperators.find(o => o.employeeId === employeeId) : null;
    const empSlug = selectedEmp
      ? `_${selectedEmp.displayName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`
      : '';
    return `Employee_Dashboard_${selectedDate}_Shift${shiftTimeline.activeShiftNum}${empSlug}`;
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const shiftLabel = `Shift ${shiftTimeline.activeShiftNum}`;
    const opSheetRows = filteredOperators.map(op => ({
      Date: selectedDate,
      Shift: shiftLabel,
      Operator: op.displayName,
      'Employee ID': op.employeeId,
      Frames: op.frames.join(', '),
      Devices: op.deviceBadges.join(', '),
      'Total Rounds (Taps)': op.totalRounds,
      'LH Rounds': op.lhRounds,
      'RH Rounds': op.rhRounds,
      'Avg Gap (min)': op.avgGap,
      'LH EM (min)': op.emL,
      'RH EM (min)': op.emR,
      'LH Breaks': op.brkL,
      'RH Breaks': op.brkR,
      'Production (kg)': op.productionKg,
      Score: op.score,
      'Last Tap': op.lastTapStr,
      Status: op.isIdleWarning ? 'Idle Warning' : 'Active'
    }));
    const ws1 = XLSX.utils.json_to_sheet(opSheetRows);
    XLSX.utils.book_append_sheet(wb, ws1, 'Operators');

    const hrSheetRows = hourlyMatrix.map(h => ({
      Date: selectedDate,
      Shift: shiftLabel,
      Hour: h.code,
      Window: h.range,
      'Rounds (Taps)': h.rounds ?? '',
      'LH EM (min)': h.emL ?? '',
      'RH EM (min)': h.emR ?? '',
      'LH Breaks': h.brkL ?? '',
      'RH Breaks': h.brkR ?? '',
      'Production (kg)': h.prod ?? ''
    }));
    const ws2 = XLSX.utils.json_to_sheet(hrSheetRows);
    XLSX.utils.book_append_sheet(wb, ws2, 'Hour By Hour');

    XLSX.writeFile(wb, `${getExportFileSlug()}.xlsx`);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 10;
    let y = 14;

    // Header
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y - 6, pageW - margin * 2, 16, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('Employee Dashboard Report', margin + 4, y + 1);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const filterSummary = [
      `Date: ${selectedDate}`,
      `Shift: ${shiftTimeline.headingLabel}`,
      employeeId ? `Operator: ${filteredOperators[0]?.displayName || employeeId}` : 'Operators: All',
      machineId ? `Machine: ${machineId}` : 'Machines: All'
    ].join('   |   ');
    doc.text(filterSummary, margin + 4, y + 6.5);
    y += 16;

    // KPI Strip
    const kpis = [
      { label: 'Total Rounds', value: `${shiftSummary.totalRounds} / ${shiftSummary.expectedTotal}` },
      { label: 'Avg Round Gap', value: `${shiftSummary.avgGap.toFixed(1)} min` },
      { label: 'Perf. Score', value: `${shiftSummary.scoreParts.total}` },
      { label: 'Production', value: `${shiftSummary.prodKg.toLocaleString()} kg` }
    ];
    const kpiW = (pageW - margin * 2 - 9) / 4;
    kpis.forEach((k, i) => {
      const x = margin + i * (kpiW + 3);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, y, kpiW, 13, 2, 2, 'FD');
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text(k.label.toUpperCase(), x + 3, y + 4.5);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(11);
      doc.text(k.value, x + 3, y + 10);
    });
    y += 19;

    // Operators Table
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Operators On Duty (${filteredOperators.length})`, margin, y);
    y += 4;

    const cols = [
      { label: 'Operator', w: 52 },
      { label: 'Frames', w: 38 },
      { label: 'Rounds', w: 22 },
      { label: 'Avg Gap', w: 22 },
      { label: 'EM (L / R)', w: 28 },
      { label: 'Breaks (L/R)', w: 26 },
      { label: 'Prod (kg)', w: 24 },
      { label: 'Score', w: 18 },
      { label: 'Last Tap', w: 23 },
      { label: 'Status', w: 24 }
    ];

    const drawHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, pageW - margin * 2, 7, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      let x = margin + 2;
      cols.forEach(c => {
        doc.text(c.label, x, y + 4.8);
        x += c.w;
      });
      y += 7;
    };

    drawHeader();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);

    filteredOperators.forEach((op, idx) => {
      if (y > pageH - 16) {
        doc.addPage();
        y = 14;
        drawHeader();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, pageW - margin * 2, 6.5, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 6.5, pageW - margin, y + 6.5);
      doc.setTextColor(15, 23, 42);
      const vals = [
        `${op.displayName}`.slice(0, 28),
        op.frames.join(', ').slice(0, 20) || '-',
        `${op.totalRounds} (${op.lhRounds}L/${op.rhRounds}R)`,
        `${op.avgGap.toFixed(1)}m`,
        `${op.emL.toFixed(1)} / ${op.emR.toFixed(1)}`,
        `${op.brkL} / ${op.brkR}`,
        `${op.productionKg.toFixed(1)}`,
        `${op.score}`,
        op.lastTapStr || '-',
        op.isIdleWarning ? 'Idle Warn' : 'Active'
      ];
      let x = margin + 2;
      cols.forEach((c, ci) => {
        doc.text(vals[ci], x, y + 4.4);
        x += c.w;
      });
      y += 6.5;
    });

    // Hour-by-Hour Summary
    if (hourlyMatrix.length > 0) {
      if (y > pageH - 42) {
        doc.addPage();
        y = 14;
      } else {
        y += 8;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text('Hour-by-Hour Summary', margin, y);
      y += 4;

      const hCols = [
        { label: 'Hour', w: 28 },
        { label: 'Window', w: 42 },
        { label: 'Rounds', w: 28 },
        { label: 'LH EM', w: 28 },
        { label: 'RH EM', w: 28 },
        { label: 'LH Breaks', w: 30 },
        { label: 'RH Breaks', w: 30 },
        { label: 'Production (kg)', w: 63 }
      ];
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, pageW - margin * 2, 7, 'FD');
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85);
      let hx = margin + 2;
      hCols.forEach(c => {
        doc.text(c.label, hx, y + 4.8);
        hx += c.w;
      });
      y += 7;
      doc.setFont('helvetica', 'normal');
      hourlyMatrix.forEach((h, idx) => {
        if (y > pageH - 12) {
          doc.addPage();
          y = 14;
        }
        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, pageW - margin * 2, 6, 'F');
        }
        doc.setTextColor(15, 23, 42);
        const hVals = [
          h.code,
          h.range,
          h.rounds !== null && h.rounds !== undefined ? String(h.rounds) : '-',
          h.emL !== null && h.emL !== undefined ? `${h.emL}` : '-',
          h.emR !== null && h.emR !== undefined ? `${h.emR}` : '-',
          h.brkL !== null && h.brkL !== undefined ? String(h.brkL) : '-',
          h.brkR !== null && h.brkR !== undefined ? String(h.brkR) : '-',
          h.prod !== null && h.prod !== undefined ? `${h.prod}` : '-'
        ];
        let x = margin + 2;
        hCols.forEach((c, ci) => {
          doc.text(hVals[ci], x, y + 4.1);
          x += c.w;
        });
        y += 6;
      });
    }

    doc.save(`${getExportFileSlug()}.pdf`);
  };

  const elH = Math.floor(shiftTimeline.elapsedMinutes / 60);
  const elM = shiftTimeline.elapsedMinutes % 60;
  const remH = Math.floor(shiftTimeline.remainingMinutes / 60);
  const remM = shiftTimeline.remainingMinutes % 60;
  const elapsedPct = Math.min(100, (shiftTimeline.elapsedMinutes / shiftTimeline.totalMinutes) * 100);
  const syncedDisplay = overview?.dataTime
    ? String(overview.dataTime).slice(-8)
    : formatIstTime(lastSyncedAt, true);

  // Gauge SVG math
  const ringCircumference = 2 * Math.PI * 30;
  const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, shiftSummary.scoreParts.total)) / 100);
  const gapDiff = Number((shiftSummary.avgGap - effectiveTargets.targetGapMin).toFixed(1));
  const maxGapScale = Math.max(20, effectiveTargets.targetGapMin * 2);

  return (
    <div className="w-full min-w-0 space-y-4 text-slate-900 pb-6">
      {/* 1. HEADER + SHIFT PROGRESS + FILTERS */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
              IOT DASHBOARD · EMPLOYEE DASHBOARD
            </div>
            <div className="flex flex-wrap items-center gap-2.5 mt-1">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
                Current shift: {shiftTimeline.headingLabel}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  shiftTimeline.isLiveShift
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {shiftTimeline.isLiveShift && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
                {shiftTimeline.isLiveShift ? 'Live' : 'Shift Closed'}
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              {shiftTimeline.isLiveShift ? 'Live' : 'Historical'} · {shiftSummary.opCount} operator
              {shiftSummary.opCount === 1 ? '' : 's'} on duty · synced {syncedDisplay} · every number below is
              calculated once and reused on every screen
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            <button
              type="button"
              onClick={() => refresh(true)}
              disabled={loading}
              className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer flex items-center gap-1.5"
              title="Refresh live telemetry"
            >
              <span className={loading ? 'animate-spin inline-block' : ''}>↻</span>
              <span>{loading ? 'Syncing' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftTargets(effectiveTargets);
                setConfigOpen(true);
              }}
              className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Shift Targets
            </button>
            <button
              type="button"
              onClick={() => openExportModal('excel')}
              className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => openExportModal('pdf')}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer shadow-xs"
            >
              Export PDF
            </button>
            <button
              type="button"
              onClick={() => setIsTvMode(prev => !prev)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                isTvMode
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              {isTvMode ? 'Exit TV mode' : 'TV mode'}
            </button>
          </div>
        </div>

        {/* Shift Elapsed Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span className="num-tabular text-slate-800 font-bold">
              {elH} h {String(elM).padStart(2, '0')} m of 8 h
            </span>
            <span className="num-tabular">
              {shiftTimeline.remainingMinutes > 0
                ? `${remH} h ${String(remM).padStart(2, '0')} m left`
                : 'Shift complete'}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-500"
              style={{ width: `${elapsedPct}%` }}
            />
          </div>
        </div>

        {/* Compact Filter Bar (hidden in TV Mode) */}
        {!isTvMode && (
          <>
            <div className="flex items-center justify-between sm:hidden pt-1 no-print">
              <span className="text-xs font-bold text-slate-600">Shift Filters</span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(prev => !prev)}
                className="text-xs font-bold text-blue-700 px-2.5 py-1 rounded-lg border border-slate-200"
              >
                {mobileFiltersOpen ? 'Hide' : 'Show'} Filters
              </button>
            </div>
            <div
              className={`${
                mobileFiltersOpen ? 'grid' : 'hidden sm:grid'
              } grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 no-print`}
            >
              <label className="flex flex-col gap-1 text-xs font-bold text-slate-500">
                Date
                <input
                  type="date"
                  value={selectedDate}
                  onChange={e => setSelectedDate(e.target.value)}
                  id="emp-date-input"
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 text-xs font-bold outline-none focus:bg-white focus:border-blue-500"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs font-bold text-slate-500">
                Shift
                <select
                  value={shiftName}
                  onChange={e => setShiftName(e.target.value)}
                  id="emp-shift-select"
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 text-xs font-bold outline-none focus:bg-white focus:border-blue-500 cursor-pointer"
                >
                  <option value="">All / Auto ({shiftTimeline.isLiveShift ? `Shift ${shiftTimeline.activeShiftNum} · live` : `Shift ${shiftTimeline.activeShiftNum}`})</option>
                  {shifts.map(s => {
                    const sName = s.name || s.shiftName || 'Shift';
                    return (
                      <option key={s.shiftId || sName} value={sName}>
                        {sName} {s.startTime && s.endTime ? `(${s.startTime} – ${s.endTime})` : ''}
                      </option>
                    );
                  })}
                  {shifts.length === 0 && (
                    <>
                      <option value="Shift 1">Shift 1 (06:00 – 14:00)</option>
                      <option value="Shift 2">Shift 2 (14:00 – 22:00)</option>
                      <option value="Shift 3">Shift 3 (22:00 – 06:00)</option>
                    </>
                  )}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-bold text-slate-500">
                Operator
                <select
                  value={employeeId}
                  onChange={e => setEmployeeId(e.target.value)}
                  id="emp-filter-select"
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 text-xs font-bold outline-none focus:bg-white focus:border-blue-500 cursor-pointer"
                >
                  <option value="">All operators ({consolidatedOperators.length})</option>
                  {consolidatedOperators.map(op => (
                    <option key={op.employeeId} value={op.employeeId}>
                      {op.displayName} ({op.employeeId})
                    </option>
                  ))}
                  {employees
                    .filter(e => !consolidatedOperators.some(op => op.employeeId === e.employeeId))
                    .map(e => (
                      <option key={e.employeeId} value={e.employeeId}>
                        {employeeLabel(e.employeeId, e.employeeName)}
                      </option>
                    ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-bold text-slate-500">
                Machine
                <select
                  value={machineId}
                  onChange={e => setMachineId(e.target.value)}
                  id="emp-machine-select"
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 text-xs font-bold outline-none focus:bg-white focus:border-blue-500 cursor-pointer"
                >
                  <option value="">All machines</option>
                  {machineOptions.map(m => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
      </section>

      {/* 2. TOP KPI SUMMARY ROW (4 CARDS) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Rounds This Shift */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3 border-t-4 border-t-blue-600">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            ROUNDS · THIS SHIFT
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-3xl font-black text-slate-900 num-tabular">
              {shiftSummary.totalRounds.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-slate-500 num-tabular">
              of {shiftSummary.expectedTotal} expected by now
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${Math.min(100, shiftSummary.pacePct)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`px-2 py-0.5 rounded-full font-bold border num-tabular ${
                shiftSummary.pacePct >= 90
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {shiftSummary.pacePct}% of pace
            </span>
            <span className="text-slate-500 font-medium num-tabular">
              {shiftSummary.avgPerOp} per operator · {shiftSummary.lhRounds} LH · {shiftSummary.rhRounds} RH
            </span>
          </div>
        </div>

        {/* KPI 2: Avg Round Gap */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3 border-t-4 border-t-amber-500">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            AVG ROUND GAP
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-3xl font-black text-slate-900 num-tabular">
              {shiftSummary.avgGap.toFixed(1)}
            </span>
            <span className="text-xs font-medium text-slate-500">min between taps</span>
          </div>
          <div className="relative w-full h-2 rounded-full bg-slate-100 overflow-visible">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                gapDiff <= 0 ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
              style={{ width: `${Math.min(100, (shiftSummary.avgGap / maxGapScale) * 100)}%` }}
            />
            <div
              className="absolute -top-1 w-0.5 h-4 bg-slate-800"
              style={{ left: `${Math.min(98, (effectiveTargets.targetGapMin / maxGapScale) * 100)}%` }}
              title={`Target ≤ ${effectiveTargets.targetGapMin} min`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`px-2 py-0.5 rounded-full font-bold border num-tabular ${
                gapDiff <= 0
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {gapDiff > 0
                ? `${gapDiff.toFixed(1)} min slower than target`
                : `${Math.abs(gapDiff).toFixed(1)} min faster than target`}
            </span>
            <span className="text-slate-500 font-medium num-tabular">
              Target ≤ {effectiveTargets.targetGapMin} min · {shiftSummary.withinGapCount} of {shiftSummary.opCount} within
            </span>
          </div>
        </div>

        {/* KPI 3: Performance Score */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5 border-t-4 border-t-emerald-600">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            PERFORMANCE SCORE
          </div>
          <div className="flex items-center gap-4">
            <svg viewBox="0 0 76 76" className="w-16 h-16 shrink-0">
              <circle cx="38" cy="38" r="30" fill="none" stroke="#f1f5f9" strokeWidth="7" />
              <circle
                cx="38"
                cy="38"
                r="30"
                fill="none"
                stroke={shiftSummary.scoreParts.total >= effectiveTargets.goalScore ? '#10b981' : '#f59e0b'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={ringCircumference.toFixed(2)}
                strokeDashoffset={ringOffset.toFixed(2)}
                transform="rotate(-90 38 38)"
              />
              <text x="38" y="44" textAnchor="middle" fill="#0f172a" fontSize="19" fontWeight="900">
                {shiftSummary.scoreParts.total}
              </text>
            </svg>
            <div className="flex-1 space-y-1.5 min-w-0 text-xs">
              <div>
                <div className="flex justify-between text-slate-500 font-medium">
                  <span>Rounds</span>
                  <span className="font-bold text-slate-900 num-tabular">{shiftSummary.totalRounds}</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden mt-0.5">
                  <div className="h-full bg-blue-600 rounded-full" style={{ width: `${shiftSummary.scoreParts.roundsPart}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-slate-500 font-medium">
                  <span>Idle time</span>
                  <span className="font-bold text-slate-900 num-tabular">{shiftSummary.scoreParts.avgIdleMins} min</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden mt-0.5">
                  <div className="h-full bg-amber-500 rounded-full" style={{ width: `${shiftSummary.scoreParts.idlePct}%` }} />
                </div>
              </div>
            </div>
          </div>
          <div>
            <span
              className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold border num-tabular ${
                shiftSummary.scoreParts.total >= effectiveTargets.goalScore
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {shiftSummary.scoreParts.total >= effectiveTargets.goalScore ? 'On target' : 'Needs focus'} · goal{' '}
              {effectiveTargets.goalScore}
            </span>
          </div>
        </div>

        {/* KPI 4: Production This Shift (clickable -> opens Machine Production Report Modal) */}
        <button
          type="button"
          onClick={openProductionReportDialog}
          id="view-production-report-btn"
          className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3 border-t-4 border-t-violet-600 text-left hover:border-violet-400 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              PRODUCTION · THIS SHIFT
            </span>
            <span className="text-xs font-bold text-violet-700">Details →</span>
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-3xl font-black text-slate-900 num-tabular">
              {shiftSummary.prodKg.toLocaleString()}
            </span>
            <span className="text-xs font-medium text-slate-500 num-tabular">
              kg of {shiftSummary.prodTargetKg.toLocaleString()} target
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-violet-600 transition-all duration-300"
              style={{ width: `${Math.min(100, shiftSummary.prodPct)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`px-2 py-0.5 rounded-full font-bold border num-tabular ${
                shiftSummary.prodPct >= 85
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {shiftSummary.prodPct}% · {shiftSummary.prodPct >= 85 ? 'on track' : 'behind pace'}
            </span>
            <span className="text-slate-500 font-medium num-tabular">
              {shiftSummary.runningCount} running · {shiftSummary.doffingCount} doffing · {shiftSummary.stoppedCount}{' '}
              stopped
            </span>
          </div>
        </button>
      </section>

      {/* 3. MIDDLE TWO-COLUMN SECTION: OPERATORS ON DUTY + RIGHT ALERTS/FORMULA */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: ONE ROW PER OPERATOR */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden min-w-0">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                OPERATORS ON DUTY
              </div>
              <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">One row per operator</h2>
                <span className="text-xs text-slate-500">
                  · LH and RH combined, production per operator&apos;s frames
                </span>
              </div>
            </div>

            {!isTvMode && (
              <div className="flex items-center gap-2 no-print">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search operator or RF..."
                  id="employee-search-box"
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:bg-white focus:border-blue-500 w-44"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-xs font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Operator</th>
                  <th className="py-2.5 px-3">Devices</th>
                  <th className="py-2.5 px-3">Rounds</th>
                  <th className="py-2.5 px-3">Avg Gap</th>
                  <th className="py-2.5 px-3">EM (L · R)</th>
                  <th className="py-2.5 px-3">Breaks (L · R)</th>
                  <th className="py-2.5 px-3">Production</th>
                  <th className="py-2.5 px-3">Score</th>
                  <th className="py-2.5 px-3">Last Tap</th>
                  <th className="py-2.5 px-3 text-right no-print"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredOperators.map(op => {
                  const gapTone =
                    op.avgGap <= effectiveTargets.targetGapMin
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : op.avgGap <= effectiveTargets.targetGapMin + 2.5
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200';
                  const scoreTone =
                    op.score >= 80
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : op.score >= effectiveTargets.goalScore
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200';

                  return (
                    <tr key={op.employeeId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center font-extrabold text-xs shrink-0">
                            {op.initials}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 whitespace-nowrap">{op.displayName}</div>
                            <div className="text-xs text-slate-500 num-tabular">
                              ({op.employeeId}){op.frames.length ? ` · ${op.frames.join(' · ')}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex flex-col gap-1 items-start">
                          {op.deviceBadges.length > 0 ? (
                            op.deviceBadges.map(badge => (
                              <span
                                key={badge}
                                className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold whitespace-nowrap"
                              >
                                {badge}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 num-tabular">
                        <div className="text-sm font-black text-slate-900">{op.totalRounds}</div>
                        <div className="text-xs text-slate-500">
                          {op.lhRounds} LH · {op.rhRounds} RH
                        </div>
                      </td>

                      <td className="py-3 px-3 num-tabular">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full border font-bold whitespace-nowrap ${gapTone}`}>
                          {op.avgGap.toFixed(1)} min
                        </span>
                      </td>

                      <td className="py-3 px-3 num-tabular whitespace-nowrap font-bold text-slate-800">
                        {op.emL.toFixed(1)} L · {op.emR.toFixed(1)} R min
                      </td>

                      <td className="py-3 px-3 num-tabular whitespace-nowrap font-bold text-slate-800">
                        {op.brkL} L · {op.brkR} R
                      </td>

                      <td className="py-3 px-3 num-tabular font-extrabold text-slate-900 whitespace-nowrap">
                        {op.productionKg.toLocaleString()} kg
                      </td>

                      <td className="py-3 px-3 num-tabular">
                        <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full border font-black ${scoreTone}`}>
                          {op.score}
                        </span>
                      </td>

                      <td className="py-3 px-3 num-tabular">
                        <div className="font-bold text-slate-900">{op.lastTapStr}</div>
                        <span
                          className={`inline-block mt-0.5 px-2 py-0.5 rounded-full border text-xs font-bold ${
                            op.isIdleWarning
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {op.isIdleWarning ? 'Idle warning' : 'Active'}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right no-print">
                        <button
                          type="button"
                          onClick={() => openTapDetailsModal(op)}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          View taps
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {!filteredOperators.length && (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-xs font-bold text-slate-400">
                      No operator duty records found for the selected shift/filters.
                    </td>
                  </tr>
                )}
              </tbody>
              {filteredOperators.length > 0 && (
                <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-900">
                  <tr>
                    <td className="py-3 px-3" colSpan={2}>
                      Shift total
                    </td>
                    <td className="py-3 px-3 num-tabular">{shiftSummary.totalRounds}</td>
                    <td className="py-3 px-3 num-tabular">{shiftSummary.avgGap.toFixed(1)} min</td>
                    <td className="py-3 px-3 num-tabular">
                      {shiftSummary.avgEmL.toFixed(2)} · {shiftSummary.avgEmR.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 num-tabular">
                      {shiftSummary.brkL} · {shiftSummary.brkR}
                    </td>
                    <td className="py-3 px-3 num-tabular">{shiftSummary.prodKg.toLocaleString()} kg</td>
                    <td className="py-3 px-3 num-tabular">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full border font-black ${
                          shiftSummary.scoreParts.total >= 80
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {shiftSummary.scoreParts.total}
                      </span>
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* RIGHT PANEL: NEEDS ATTENTION + HOW SCORE IS MADE */}
        <div className="lg:col-span-4 space-y-4 min-w-0">
          {/* Needs Attention */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-rose-600">
                NEEDS ATTENTION · {attentionAlerts.length}
              </span>
              <span className="text-xs font-semibold text-slate-400">Live rules</span>
            </div>

            <div className="space-y-2.5">
              {attentionAlerts.map((al, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-xl border text-xs space-y-0.5 ${
                    al.tone === 'error'
                      ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                      : 'bg-amber-50/70 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="font-bold">{al.title}</div>
                  <div className="text-slate-600 font-medium">{al.detail}</div>
                </div>
              ))}
              {attentionAlerts.length === 0 && (
                <div className="p-3 rounded-xl border bg-emerald-50/70 border-emerald-200 text-emerald-800 text-xs font-bold">
                  All operators and assigned frames are within target thresholds.
                </div>
              )}
            </div>
          </div>

          {/* How the Score Is Made */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              HOW THE SCORE IS MADE
            </div>
            <p className="text-sm font-extrabold text-slate-900">
              Score = 50% Rounds Pace + 50% Round Gap
            </p>
            <ul className="text-xs text-slate-600 space-y-1.5 font-medium leading-relaxed">
              <li>Rounds Pace = min(100, rounds done ÷ expected rounds) × 100</li>
              <li>Round Gap = min(100, target {effectiveTargets.targetGapMin} min ÷ avg gap) × 100</li>
              <li>With fewer than 3 rounds, score is Rounds Pace % only (never 100).</li>
              <li>Clamped 0–100. Goal score is {effectiveTargets.goalScore}.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* 4. BOTTOM PANEL: HOUR BY HOUR SHIFT MATRIX (H1..H8) */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">HOUR BY HOUR</div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Taps, end-mending and breaks across the shift
            </h2>
          </div>
          <div className="text-xs font-medium text-slate-500">
            {shiftTimeline.liveHourIndex >= 0
              ? `LH = left side · RH = right side · H${shiftTimeline.liveHourIndex + 1} updates live`
              : 'LH = left side · RH = right side · All 8 shift hours'}
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-500">
                <th className="py-2.5 px-4 uppercase tracking-wider">Hour</th>
                {hourlyMatrix.map(h => (
                  <th
                    key={h.code}
                    className={`py-2.5 px-3 text-center ${h.isLiveHour ? 'text-blue-700 font-extrabold' : ''}`}
                  >
                    <div>{h.code}</div>
                    <div className="text-xs font-normal num-tabular">
                      {h.range}
                      {h.isLiveHour ? ' · live' : h.isPending ? ' · pending' : ''}
                    </div>
                  </th>
                ))}
                <th className="py-2.5 px-4 text-right uppercase tracking-wider">Shift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              <tr className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">Rounds (taps)</td>
                {hourlyMatrix.map(h => (
                  <td
                    key={h.code}
                    className={`py-2.5 px-3 text-center num-tabular ${
                      h.isLiveHour ? 'font-extrabold text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {h.rounds === null ? '—' : h.rounds}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 num-tabular">
                  {shiftSummary.totalRounds}
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">LH end-mending (min)</td>
                {hourlyMatrix.map(h => (
                  <td
                    key={h.code}
                    className={`py-2.5 px-3 text-center num-tabular ${
                      h.isLiveHour ? 'font-extrabold text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {h.emL === null ? '—' : h.emL > 0 ? h.emL.toFixed(1) : '0.0'}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 num-tabular">
                  {shiftSummary.avgEmL.toFixed(2)} avg
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">RH end-mending (min)</td>
                {hourlyMatrix.map(h => (
                  <td
                    key={h.code}
                    className={`py-2.5 px-3 text-center num-tabular ${
                      h.isLiveHour ? 'font-extrabold text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {h.emR === null ? '—' : h.emR > 0 ? h.emR.toFixed(1) : '0.0'}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 num-tabular">
                  {shiftSummary.avgEmR.toFixed(2)} avg
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">LH spindle breaks</td>
                {hourlyMatrix.map(h => (
                  <td
                    key={h.code}
                    className={`py-2.5 px-3 text-center num-tabular ${
                      h.isLiveHour ? 'font-extrabold text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {h.brkL === null ? '—' : h.brkL}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 num-tabular">
                  {shiftSummary.brkL}
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">RH spindle breaks</td>
                {hourlyMatrix.map(h => (
                  <td
                    key={h.code}
                    className={`py-2.5 px-3 text-center num-tabular ${
                      h.isLiveHour ? 'font-extrabold text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {h.brkR === null ? '—' : h.brkR}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 num-tabular">
                  {shiftSummary.brkR}
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">Production (kg)</td>
                {hourlyMatrix.map(h => (
                  <td
                    key={h.code}
                    className={`py-2.5 px-3 text-center num-tabular ${
                      h.isLiveHour ? 'font-extrabold text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {h.prod === null ? '—' : h.prod.toLocaleString()}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 num-tabular">
                  {shiftSummary.prodKg.toLocaleString()}
                </td>
              </tr>

              <tr className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">Doffing / Stopped</td>
                {hourlyMatrix.map(h => (
                  <td
                    key={h.code}
                    className={`py-2.5 px-3 text-center num-tabular text-xs ${
                      h.hasDoffOrStop
                        ? 'font-bold text-amber-700 bg-amber-50/50'
                        : 'text-slate-500'
                    }`}
                  >
                    {h.statusNote}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 num-tabular">
                  {shiftSummary.doffingCount} doff · {shiftSummary.stoppedCount} stop
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* SHIFT TARGETS MODAL */}
      {configOpen && (
        <div className="modal-backdrop" onClick={() => setConfigOpen(false)}>
          <div
            className="modal-content bg-white rounded-2xl border border-slate-200 p-5 max-w-md w-full space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
                  SHIFT CONFIGURATION
                </div>
                <h3 className="text-base font-black text-slate-900">Targets &amp; Score Thresholds</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="btn-close cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="flex flex-col gap-1 font-bold text-slate-600">
                Rounds / hr / op
                <input
                  type="number"
                  step="0.2"
                  min="1"
                  max="12"
                  value={draftTargets.roundsPerHr}
                  onChange={e => setDraftTargets(prev => ({ ...prev, roundsPerHr: parseFloat(e.target.value) || 4 }))}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-bold"
                />
              </label>
              <label className="flex flex-col gap-1 font-bold text-slate-600">
                Target Gap (min)
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="30"
                  value={draftTargets.targetGapMin}
                  onChange={e => setDraftTargets(prev => ({ ...prev, targetGapMin: parseFloat(e.target.value) || 10 }))}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-bold"
                />
              </label>
              <label className="flex flex-col gap-1 font-bold text-slate-600">
                Target EM (min)
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="15"
                  value={draftTargets.targetEmMin}
                  onChange={e => setDraftTargets(prev => ({ ...prev, targetEmMin: parseFloat(e.target.value) || 3 }))}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-bold"
                />
              </label>
              <label className="flex flex-col gap-1 font-bold text-slate-600">
                Idle Limit (min)
                <input
                  type="number"
                  step="1"
                  min="5"
                  max="60"
                  value={draftTargets.idleLimitMin}
                  onChange={e => setDraftTargets(prev => ({ ...prev, idleLimitMin: parseInt(e.target.value, 10) || 15 }))}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-bold"
                />
              </label>
              <label className="flex flex-col gap-1 font-bold text-slate-600 col-span-2">
                Goal Performance Score
                <input
                  type="number"
                  step="1"
                  min="40"
                  max="100"
                  value={draftTargets.goalScore}
                  onChange={e => setDraftTargets(prev => ({ ...prev, goalScore: parseInt(e.target.value, 10) || 75 }))}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 font-bold"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDraftTargets(DEFAULT_SHIFT_TARGETS);
                  setTargets(DEFAULT_SHIFT_TARGETS);
                  try {
                    localStorage.removeItem(TARGETS_STORAGE_KEY);
                  } catch {}
                  setConfigOpen(false);
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargets(draftTargets);
                  try {
                    localStorage.setItem(TARGETS_STORAGE_KEY, JSON.stringify(draftTargets));
                  } catch {}
                  setConfigOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                Apply Targets
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW TAPS MODAL (COMBINED LH + RH BREAKDOWN) */}
      {selectedTapModal && (
        <div className="modal-backdrop" onClick={closeTapModal}>
          <div className="modal-content tap-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="modal-eyebrow">
                  <span className="modal-dot" />
                  <span>RFID CARD TAP &amp; SPINDLE BREAKDOWN</span>
                </div>
                <h3 className="modal-title">
                  {employeeDisplayName(selectedTapModal.employeeId, selectedTapModal.employeeName)}
                </h3>
                <p className="modal-subtitle">
                  Assigned Frames: <strong>{selectedTapModal.machineId || '—'}</strong> · Devices:{' '}
                  <strong>{selectedTapModal.sideLabel}</strong> · Total Taps:{' '}
                  <strong>{selectedTapModal.taps.length}</strong>
                </p>
              </div>
              <button type="button" className="btn-close cursor-pointer" onClick={closeTapModal} title="Close">
                ✕
              </button>
            </div>

            <div className="modal-body">
              <div className="tap-summary-tiles">
                <div className="summary-tile">
                  <span className="tile-label">TOTAL TAPS / ROUNDS</span>
                  <strong className="tile-val num-tabular">{selectedTapModal.taps.length}</strong>
                  <span className="tile-sub">LH + RH Combined</span>
                </div>
                <div className="summary-tile tile-breaks">
                  <span className="tile-label">TOTAL SPINDLE BREAKS</span>
                  <strong className="tile-val num-tabular text-orange-700">{selectedTapModal.totalSpindleBreaks}</strong>
                  <span className="tile-sub">Assigned Frames</span>
                </div>
                <div className="summary-tile tile-em">
                  <span className="tile-label">AVG END MENDING</span>
                  <strong className="tile-val num-tabular text-blue-700">
                    {selectedTapModal.avgEm > 0 ? `${selectedTapModal.avgEm.toFixed(2)} min` : '0.00 min'}
                  </strong>
                  <span className="tile-sub">LH / RH Average</span>
                </div>
                <div className="summary-tile">
                  <span className="tile-label">AVG GAP DURATION</span>
                  <strong className="tile-val num-tabular">{selectedTapModal.avgGap.toFixed(1)} mins</strong>
                  <span className="tile-sub">Between taps</span>
                </div>
                <div className="summary-tile">
                  <span className="tile-label">ACTIVITY WINDOW</span>
                  <strong className="tile-val num-tabular text-sm">
                    {formatIstTime(selectedTapModal.startTime)} – {formatIstTime(selectedTapModal.endTime)}
                  </strong>
                  <span className="tile-sub">First to last tap (IST)</span>
                </div>
              </div>

              <div className="modal-hours-scroll">
                {selectedTapModal.hourGroups.map(grp => (
                  <div key={grp.hourStartMs || grp.ordinalLabel} className="hour-group-section">
                    <div className="hour-group-header">
                      <div className="hour-group-title">
                        <span className="hour-ordinal-badge">{grp.ordinalLabel}</span>
                        <span className="hour-window-text num-tabular">{grp.timeRange}</span>
                      </div>
                      <div className="hour-group-pills num-tabular">
                        <span className="hour-stat-pill">
                          {grp.taps.length} {grp.taps.length === 1 ? 'Tap' : 'Taps'}
                        </span>
                        <span className="hour-stat-pill breaks">Spindle Breaks: {grp.spindleBreaks}</span>
                        <span className="hour-stat-pill em">
                          EM: {grp.em > 0 ? `${grp.em.toFixed(2)} min` : '0.00 min'}
                        </span>
                      </div>
                    </div>

                    <table className="refined-table modal-table">
                      <thead>
                        <tr>
                          <th style={{ width: '115px' }}>Tap Sequence</th>
                          <th>Timestamp (IST)</th>
                          <th>Sensor / Side</th>
                          <th>Spindle Breaks (Until Next Tap)</th>
                          <th>Interval Gap</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grp.taps.map((tap, idx) => (
                          <tr key={`${tap.tapNumber ?? idx}-${tap.time}-${idx}`}>
                            <td>
                              <span className="tap-badge-pill num-tabular">Tap #{tap.tapNumber ?? idx + 1}</span>
                            </td>
                            <td>
                              <strong className="time-text num-tabular">{formatIstTime(tap.time, true)}</strong>
                            </td>
                            <td>
                              <span className="device-tag-pill num-tabular">
                                {tap.resolvedDeviceId}
                                {tap.side ? ` · ${tap.side}` : ''}
                              </span>
                            </td>
                            <td>
                              <div className="flex flex-col items-start gap-0.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-extrabold num-tabular ${
                                    tap.spindleBreaks > 0
                                      ? 'bg-orange-50 text-orange-700 border border-orange-200'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  }`}
                                >
                                  {tap.spindleBreaks} {tap.spindleBreaks === 1 ? 'Break' : 'Breaks'}
                                </span>
                                <span className="text-xs font-semibold text-slate-500 num-tabular">
                                  {tap.nextTapTime ? `→ ${formatIstTime(tap.nextTapTime)}` : '→ ongoing'}
                                </span>
                              </div>
                            </td>
                            <td>
                              {tap.gapMinutes && tap.gapMinutes > 0 ? (
                                <span
                                  className={`gap-badge ${
                                    tap.gapMinutes > effectiveTargets.targetGapMin ? 'gap-warn' : ''
                                  }`}
                                >
                                  ⏱️ {tap.gapMinutes.toFixed(1)} min gap
                                </span>
                              ) : (
                                <span className="first-tap-badge">🏁 Initial Tap</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}

                {!selectedTapModal.taps.length && (
                  <div className="empty-table-cell border border-slate-200 rounded-xl">
                    No detailed RFID tap logs recorded for this selection.
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-secondary cursor-pointer" onClick={closeTapModal}>
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRODUCTION REPORT DIALOG */}
      {productionReportOpen && (
        <div className="modal-backdrop" onClick={() => setProductionReportOpen(false)}>
          <section
            className="modal-content tap-modal"
            style={{ maxWidth: '1000px', width: '95%' }}
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="modal-header">
              <div>
                <div className="modal-eyebrow">
                  <span className="modal-dot" />
                  <span>HOURLY PRODUCTION</span>
                </div>
                <h3 className="modal-title">Production Report</h3>
                <p className="modal-subtitle">
                  Live paired frame telemetry and hourly output entries for the selected date and shift.
                </p>
              </div>
              <button
                type="button"
                className="btn-close cursor-pointer"
                onClick={() => setProductionReportOpen(false)}
                title="Close"
              >
                ✕
              </button>
            </div>

            <div className="modal-body">
              <div className="mb-5 p-4 rounded-xl bg-rose-50/50 border border-rose-200/80">
                <div className="flex flex-wrap items-center justify-between pb-3 border-b border-rose-200/60 mb-3 gap-2">
                  <div>
                    <h4 className="text-sm font-black uppercase tracking-wider text-rose-950">
                      Live Paired Machine Telemetry Output
                    </h4>
                    <p className="text-xs text-rose-800/80 font-medium mt-0.5">
                      Real-time frame yield mapped from active operator rounds
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-xs font-extrabold uppercase tracking-widest text-rose-800 block">
                        Total Yield
                      </span>
                      <strong className="text-lg font-black text-rose-950 num-tabular">
                        {totalLiveProduction.toLocaleString()} kg
                      </strong>
                    </div>
                    {totalAssignedTarget > 0 && (
                      <div className="px-3 py-1 bg-white rounded-lg border border-rose-200 text-center">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">Yield %</span>
                        <strong className="text-sm font-black text-emerald-700 num-tabular">
                          {avgAssignedYield}%
                        </strong>
                      </div>
                    )}
                  </div>
                </div>

                <div className="table-container modal-table-wrap bg-white rounded-lg border border-rose-200/50">
                  <table className="refined-table modal-table text-xs w-full">
                    <thead>
                      <tr>
                        <th>Assigned Frame</th>
                        <th>IoT Unit</th>
                        <th>Status &amp; Count</th>
                        <th className="text-right">Speed</th>
                        <th className="text-right">Production</th>
                        <th className="text-right">Target</th>
                        <th className="text-right">Yield %</th>
                        <th className="text-right">Waste %</th>
                        <th className="text-right">End Breaks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assignedMachineMetrics.map((am, i) => (
                        <tr key={i}>
                          <td className="font-black text-slate-900 num-tabular">{am.frameNo || am.rfNo}</td>
                          <td>
                            <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 font-bold border border-teal-200 text-xs num-tabular">
                              {am.rfNo}
                            </span>
                          </td>
                          <td>
                            <span className="font-bold text-slate-800">{am.runStatus}</span>
                            {am.count && <span className="text-slate-500 ml-1.5">· {am.count}</span>}
                          </td>
                          <td className="text-right font-mono font-bold text-slate-700">
                            {am.speed > 0 ? `${am.speed.toLocaleString()} rpm` : '0 rpm'}
                          </td>
                          <td className="text-right font-mono font-black text-emerald-700">
                            {am.liveProduction.toFixed(2)} kg
                          </td>
                          <td className="text-right font-mono text-slate-500">
                            {am.targetProduction ? `${am.targetProduction.toFixed(2)} kg` : '—'}
                          </td>
                          <td className="text-right font-mono font-bold text-slate-900">{am.yieldPercent}%</td>
                          <td className="text-right font-mono text-amber-700">{am.waste}%</td>
                          <td className="text-right font-mono font-bold text-slate-900">{am.breaks}</td>
                        </tr>
                      ))}
                      {assignedMachineMetrics.length === 0 && (
                        <tr>
                          <td colSpan={9} className="empty-table-cell text-center py-4 text-slate-500">
                            No paired live machine telemetry detected for current filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="filters-card mb-4">
                <div className="field">
                  <label>Date</label>
                  <input
                    type="date"
                    value={reportDate}
                    onChange={e => {
                      setReportDate(e.target.value);
                      loadDialogProductionRows(e.target.value, reportShiftId, reportMachineId, reportEmployeeId);
                    }}
                    className="date-input"
                  />
                </div>
                <div className="field">
                  <label>Shift</label>
                  <div className="select-wrapper">
                    <select
                      value={reportShiftId}
                      onChange={e => {
                        setReportShiftId(e.target.value);
                        loadDialogProductionRows(reportDate, e.target.value, reportMachineId, reportEmployeeId);
                      }}
                    >
                      <option value="">All shifts</option>
                      {shifts.map(s => (
                        <option key={s.shiftId} value={s.shiftId}>
                          {s.name || s.shiftName || 'Shift'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label>Operator</label>
                  <div className="select-wrapper">
                    <select
                      value={reportEmployeeId}
                      onChange={e => {
                        setReportEmployeeId(e.target.value);
                        loadDialogProductionRows(reportDate, reportShiftId, reportMachineId, e.target.value);
                      }}
                    >
                      <option value="">All operators</option>
                      {employees.map(e => (
                        <option key={e.employeeId} value={e.employeeId}>
                          {employeeLabel(e.employeeId, e.employeeName)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label>Machine</label>
                  <div className="select-wrapper">
                    <select
                      value={reportMachineId}
                      onChange={e => {
                        setReportMachineId(e.target.value);
                        loadDialogProductionRows(reportDate, reportShiftId, e.target.value, reportEmployeeId);
                      }}
                    >
                      <option value="">All machines</option>
                      {machineOptions.map(m => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="table-container modal-table-wrap">
                <table className="refined-table modal-table">
                  <thead>
                    <tr>
                      <th>M.No</th>
                      <th>Operator</th>
                      <th className="text-right">Speed</th>
                      <th className="text-right">Counts</th>
                      <th className="text-right">Production O/P</th>
                      <th className="text-right">Taps / hr</th>
                      <th className="text-right">Gap Duration / hr</th>
                      <th className="text-right">Rounds Completed</th>
                      <th>Time Entered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportLoading ? (
                      <tr>
                        <td colSpan={9} className="empty-table-cell">
                          Loading production entries...
                        </td>
                      </tr>
                    ) : (
                      reportRows.map((r, i) => (
                        <tr key={i}>
                          <td>
                            <span className="machine-tag num-tabular">{r.machineId}</span>
                          </td>
                          <td>
                            <strong>{employeeDisplayName(r.employeeId, r.employeeName)}</strong>
                          </td>
                          <td className="text-right num-tabular">{r.speed?.toLocaleString()}</td>
                          <td className="text-right num-tabular">{r.counts}</td>
                          <td className="text-right num-tabular font-bold">
                            <span style={{ color: (r.productionOutput || 0) < 140 ? '#ef4444' : '#10b981' }}>
                              {r.productionOutput?.toLocaleString()}
                            </span>
                          </td>
                          <td className="text-right num-tabular">{r.tapCount ?? '—'}</td>
                          <td className="text-right num-tabular">{(r.gapMinutes || 0).toFixed(1)} mins</td>
                          <td className="text-right num-tabular">{r.roundsCompleted ?? '—'}</td>
                          <td>
                            <span className="text-stone-600 font-medium">
                              {r.enteredAt
                                ? new Date(r.enteredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                : '—'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                    {!reportLoading && !reportRows.length && (
                      <tr>
                        <td colSpan={9} className="empty-table-cell">
                          No hourly production entries found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary cursor-pointer"
                onClick={() => setProductionReportOpen(false)}
              >
                Close Report
              </button>
            </div>
          </section>
        </div>
      )}

      {/* DATE-RANGE EXPORT MODAL (ALL SHIFTS PER DAY) */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => !exportLoading && setExportModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-blue-700">
                  All Shifts Report Download
                </div>
                <h3 className="text-lg font-black text-slate-900">
                  Export {exportFormat === 'excel' ? 'Excel (.xlsx)' : 'PDF (.pdf)'}
                </h3>
              </div>
              <button
                type="button"
                disabled={exportLoading}
                onClick={() => setExportModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold cursor-pointer disabled:opacity-40"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 font-medium leading-relaxed">
                Select a date range. The report will load <strong>all shifts (Shift 1, Shift 2, Shift 3)</strong> for each day, group them under each date heading, align all columns, and start downloading.
              </p>

              {/* Quick Range Presets */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={exportLoading}
                  onClick={() => {
                    setExportFromDate(selectedDate);
                    setExportToDate(selectedDate);
                  }}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  Selected Day
                </button>
                <button
                  type="button"
                  disabled={exportLoading}
                  onClick={() => {
                    const end = new Date(`${selectedDate}T00:00:00`);
                    const start = new Date(end);
                    start.setDate(start.getDate() - 6);
                    setExportFromDate(
                      `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
                    );
                    setExportToDate(selectedDate);
                  }}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  Last 7 Days
                </button>
                <button
                  type="button"
                  disabled={exportLoading}
                  onClick={() => {
                    const parts = selectedDate.split('-');
                    if (parts.length === 3) {
                      setExportFromDate(`${parts[0]}-${parts[1]}-01`);
                      setExportToDate(selectedDate);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  Month to Date
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={exportFromDate}
                    disabled={exportLoading}
                    onChange={e => setExportFromDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={exportToDate}
                    disabled={exportLoading}
                    onChange={e => setExportToDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {(employeeId || machineId) && (
                <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-800">
                  Active filter applied:{' '}
                  {employeeId ? `Operator: ${filteredOperators[0]?.displayName || employeeId}` : ''}
                  {employeeId && machineId ? ' · ' : ''}
                  {machineId ? `Machine: ${machineId}` : ''}
                </div>
              )}

              {exportProgress && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin inline-block" />
                  <span>{exportProgress}</span>
                </div>
              )}

              {exportError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                  {exportError}
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={exportLoading}
                onClick={() => setExportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exportLoading}
                onClick={runDateRangeExport}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-black uppercase tracking-wider cursor-pointer shadow-xs"
              >
                {exportLoading ? 'Loading & Aligning...' : `Download ${exportFormat.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
