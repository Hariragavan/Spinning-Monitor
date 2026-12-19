'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { DailyReport, CountConversion, Sider, Shift, MachineEmData, SystemSettings } from '../types';
import { cn, resolveWorker, normalizeToCanonicalDate, getMachineEmValue, resolveEffectiveMappingForDate } from '../lib/utils';
import { useKeepAwake } from '../lib/useKeepAwake';
import { iotApi } from '../lib/iot/iotApi';
import { 
  Activity, Gauge, Users, Zap, Calendar, ChevronLeft, ChevronRight, 
  Layers, CheckCircle2, TrendingUp, UserCheck, ShieldCheck, Play, Pause,
  Sparkles, Sun, Clock
} from 'lucide-react';

interface CountWiseFramesProps {
  report: DailyReport;
  workers?: Sider[];
  countConversions?: CountConversion[];
  isTvMode?: boolean;
  activeCountIndex?: number;
  onSelectCountIndex?: (index: number) => void;
  onPagesDetermined?: (pagesCount: number) => void;
  tvPageInterval?: number;
  onSelectDate?: (date: string) => void;
  availableDates?: string[];
  machineEm?: MachineEmData;
  settings?: SystemSettings;
}

export interface FrameTelemetryItem {
  frameNo: string;
  count: string;
  stdGps: number;
  actualGps: number;
  gps40sCon: number;
  productionKg: number;
  targetProdKg: number;
  efficiency: number;
  targetRatio: number;
  siderNames: string;
  gaiterName: string;
  currentShiftEm: number;
  currentShiftEmText: string;
  emLeft?: number;
  emRight?: number;
}

export interface CountGroup {
  name: string;
  frames: FrameTelemetryItem[];
  avgStdGps: number;
  avgActualGps: number;
  avg40sGps: number;
  totalProdKg: number;
  avgEfficiency: number;
  gpsAchievement: number;
  factor: number;
}

const normalizeCount = (c: string): string => {
  return (c || '').trim().toLowerCase().replace(/[-/\s_]/g, '');
};

const isCountMatch = (a: string, b: string): boolean => {
  if (!a || !b) return false;
  const na = normalizeCount(a);
  const nb = normalizeCount(b);
  return na === nb || na.includes(nb) || nb.includes(na);
};

/**
 * 4-Spindle Roll Animation representing a 4-spindle ring frame section.
 * Features 4 high-speed rolling yarn bobbins with rolling diagonal thread windings and drive tape.
 * Clean rectangular mill geometry without any surrounding circles.
 */
export const FourSpindleRollAnimation: React.FC<{
  className?: string;
  status?: 'RUN' | 'DOFF' | 'STOP' | 'OFFLINE';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}> = ({ className, status = 'RUN', size = 'md' }) => {
  const spindleCenters = [11, 29, 47, 65];
  const isDoffing = status === 'DOFF';
  const isStopped = status === 'STOP' || status === 'OFFLINE';

  const yarnBaseColor = isDoffing ? '#d97706' : isStopped ? '#ef4444' : '#059669';
  const tapeColor = isDoffing ? '#d97706' : isStopped ? '#ef4444' : '#059669';
  const coilHighlightColor = isDoffing ? '#fef3c7' : isStopped ? '#fee2e2' : '#ffffff';
  const coilShadowColor = isDoffing ? '#78350f' : isStopped ? '#991b1b' : '#064e3b';

  const sizeClass = 
    size === 'xl' ? 'h-14' :
    size === 'lg' ? 'h-[34px]' :
    size === 'sm' ? 'h-5' :
    'h-7';

  return (
    <div className={cn("inline-flex items-center select-none shrink-0", className)}>
      <svg
        viewBox="0 0 76 33"
        className={cn("w-auto overflow-visible", sizeClass)}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <style>{`
            @keyframes rollYarnDown {
              0% { transform: translateY(0px); }
              100% { transform: translateY(8px); }
            }
            @keyframes tapeDriveRoll {
              0% { stroke-dashoffset: 0; }
              100% { stroke-dashoffset: 12; }
            }
            @keyframes doffingReload {
              0% { transform: translateY(0px); opacity: 1; }
              30% { transform: translateY(-16px); opacity: 0.2; }
              35% { transform: translateY(-22px); opacity: 0; }
              45% { transform: translateY(18px); opacity: 0; }
              56% { transform: translateY(6px); opacity: 0.7; }
              76% { transform: translateY(0px); opacity: 1; }
              100% { transform: translateY(0px); opacity: 1; }
            }
            .spindle-yarn-scroll {
              animation: ${isStopped || isDoffing ? 'none' : 'rollYarnDown 0.38s linear infinite'};
            }
            .spindle-tape-scroll {
              animation: ${isStopped || isDoffing ? 'none' : 'tapeDriveRoll 0.38s linear infinite'};
            }
            .spindle-bobbin-doff {
              animation: ${isDoffing ? 'doffingReload 2.4s cubic-bezier(0.4, 0, 0.2, 1) infinite' : 'none'};
            }
          `}</style>

          {/* 4 Clip paths for the 4 tapered bobbin cop bodies */}
          {spindleCenters.map((cx, idx) => (
            <clipPath key={`clip-${idx}`} id={`bobbin-clip-${idx}`}>
              <path d={`M ${cx - 3.5} 7 L ${cx + 3.5} 7 L ${cx + 4.5} 24 L ${cx - 4.5} 24 Z`} />
            </clipPath>
          ))}
        </defs>

        {/* 1. Spindle Rail Foundation (bottom structural line) */}
        <line x1="3" y1="30.5" x2="73" y2="30.5" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
        <line x1="5" y1="31.5" x2="71" y2="31.5" stroke="#94a3b8" strokeWidth="0.8" />

        {/* 2. 4-Spindle Drive Tape connecting the wharves */}
        <line
          x1="5"
          y1="25.5"
          x2="71"
          y2="25.5"
          stroke={tapeColor}
          strokeWidth="1.2"
          strokeDasharray="3 2"
          className="spindle-tape-scroll"
        />

        {/* 3. The 4 Spindles */}
        {spindleCenters.map((cx, idx) => (
          <g key={idx}>
            {/* Top Steel Spindle Blade Tip */}
            <line x1={cx} y1={1.5} x2={cx} y2={5} stroke="#334155" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx={cx} cy={1.5} r="0.8" fill="#0f172a" />

            {/* Bobbin Package (With Doffing Reload animation if DOFFING) */}
            <g className={isDoffing ? "spindle-bobbin-doff" : undefined}>
              {/* Bobbin Top Crown Collar */}
              <path d={`M ${cx - 3} 5 L ${cx + 3} 5 L ${cx + 3.5} 7 L ${cx - 3.5} 7 Z`} fill={isDoffing ? '#b45309' : '#64748b'} />

              {/* Wound Yarn Cop Body (Clipped to tapered bobbin) */}
              <g clipPath={`url(#bobbin-clip-${idx})`}>
                {/* Base Yarn Body */}
                <rect x={cx - 6} y={6} width={12} height={19} fill={yarnBaseColor} />

                {/* Animated Rolling Thread Windings (Moving down continuously if RUNNING) */}
                <g className="spindle-yarn-scroll">
                  {[-12, -4, 4, 12, 20, 28].map((yOffset, sIdx) => (
                    <g key={sIdx}>
                      {/* Highlight yarn coil */}
                      <line
                        x1={cx - 6}
                        y1={yOffset}
                        x2={cx + 6}
                        y2={yOffset + 3.5}
                        stroke={coilHighlightColor}
                        strokeWidth="1.1"
                        strokeOpacity="0.85"
                      />
                      {/* Shadow coil */}
                      <line
                        x1={cx - 6}
                        y1={yOffset + 2}
                        x2={cx + 6}
                        y2={yOffset + 5.5}
                        stroke={coilShadowColor}
                        strokeWidth="1"
                        strokeOpacity="0.75"
                      />
                    </g>
                  ))}
                </g>

                {/* 3D Cylindrical Light Reflection Overlay */}
                <rect x={cx - 1.5} y={7} width={2.2} height={17} fill="#ffffff" fillOpacity={isStopped ? "0.15" : "0.32"} />
                <line x1={cx - 4} y1={7} x2={cx - 4.8} y2={24} stroke={coilShadowColor} strokeWidth="0.8" strokeOpacity="0.6" />
                <line x1={cx + 4} y1={7} x2={cx + 4.8} y2={24} stroke={coilShadowColor} strokeWidth="0.8" strokeOpacity="0.6" />
              </g>
            </g>

            {/* Spindle Wharve (Pulleys connected to tape) */}
            <path
              d={`M ${cx - 4.5} 24 L ${cx + 4.5} 24 L ${cx + 4} 27 L ${cx - 4} 27 Z`}
              fill="#475569"
              stroke="#1e293b"
              strokeWidth="0.5"
            />

            {/* Bolster Pin going into rail */}
            <line x1={cx} y1={27} x2={cx} y2={30} stroke="#334155" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        ))}
      </svg>
    </div>
  );
};

// Backward-compatible alias
export const ThreadSpindleSpinIcon = FourSpindleRollAnimation;

export const CountWiseFrames: React.FC<CountWiseFramesProps> = ({
  report,
  workers = [],
  countConversions = [],
  isTvMode = false,
  activeCountIndex: propActiveCountIndex,
  onSelectCountIndex,
  onPagesDetermined,
  tvPageInterval = 15,
  onSelectDate,
  availableDates = [],
  machineEm,
  settings
}) => {
  // 0. Screen Wake Lock in TV Mode - ensures screen does not sleep while TV mode is active
  useKeepAwake(isTvMode);

  const [internalIndex, setInternalIndex] = useState(0);
  const activeCountIndex = propActiveCountIndex !== undefined ? propActiveCountIndex : internalIndex;

  const handleSelectCountIndex = (idx: number) => {
    setInternalIndex(idx);
    if (onSelectCountIndex) {
      onSelectCountIndex(idx);
    }
  };

  const [isAutoCyclingPaused, setIsAutoCyclingPaused] = useState(false);

  // 1. Current Shift Calculation based on mill operating hours
  // Shift 1: 06:00 - 14:00 (Hours 6 to 13:59)
  // Shift 2: 14:00 - 22:00 (Hours 14 to 21:59)
  // Shift 3: 22:00 - 06:00 (Hours 22 to 05:59)
  const currentMillShift = useMemo<Shift>(() => {
    const now = new Date();
    const currentHour = now.getHours();
    if (currentHour >= 6 && currentHour < 14) return 'I';
    if (currentHour >= 14 && currentHour < 22) return 'II';
    return 'III';
  }, []);

  const [selectedShiftOverride, setSelectedShiftOverride] = useState<Shift | null>(null);
  const activeShift = selectedShiftOverride || currentMillShift;

  // 2. Live Machine EM data & background 45s polling from /api/machine-em
  const [liveEmData, setLiveEmData] = useState<MachineEmData>(machineEm || {});
  const [liveEmDetails, setLiveEmDetails] = useState<Record<string, Record<string, Record<string, any>>>>(
    ((machineEm as any)?._details) || {}
  );

  useEffect(() => {
    if (machineEm && Object.keys(machineEm).length > 0) {
      setLiveEmData(prev => ({ ...machineEm, ...prev }));
      if ((machineEm as any)._details) {
        setLiveEmDetails(prev => ({ ...(machineEm as any)._details, ...prev }));
      }
    }
  }, [machineEm]);

  useEffect(() => {
    const fetchLiveEm = async () => {
      try {
        const res = await fetch(`/api/machine-em?date=${encodeURIComponent(report.date || '')}&_t=${Date.now()}`);
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            setLiveEmData(prev => ({ ...prev, ...json.data }));
            if (json.details) {
              setLiveEmDetails(prev => ({ ...prev, ...json.details }));
            }
          }
        }
      } catch (err) {
        // ignore background poll errors
      }
    };

    fetchLiveEm();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchLiveEm();
    }, 45000); // 45-second live EM polling
    return () => clearInterval(interval);
  }, [report.date]);

  // Effective IoT machine mapping for the current report date
  const effectiveMapping = useMemo(() => {
    return resolveEffectiveMappingForDate(
      report.date || '',
      settings?.iotMachineAllocationPeriods,
      settings?.iotMachineMappingByDate,
      settings?.iotMachineMapping
    );
  }, [report.date, settings]);

  // 2b. Live machine running status from IoT endpoint (RUN, DOFF, STOP)
  const [liveMachineStatuses, setLiveMachineStatuses] = useState<
    Record<string, { runStatus: 'RUN' | 'DOFF' | 'STOP' | 'OFFLINE'; statusBadge: string; speed: number }>
  >({});

  useEffect(() => {
    let isMounted = true;
    const fetchLiveStatuses = async () => {
      try {
        const data = await iotApi.getLightweightMachineStatus();
        if (data?.machines && Array.isArray(data.machines) && isMounted) {
          const map: Record<string, { runStatus: 'RUN' | 'DOFF' | 'STOP' | 'OFFLINE'; statusBadge: string; speed: number }> = {};
          data.machines.forEach(m => {
            const key = (m.machine || '').trim().toUpperCase();
            if (key) {
              map[key] = {
                runStatus: m.runStatus,
                statusBadge: m.statusBadge,
                speed: m.speed || 0
              };
            }
          });
          setLiveMachineStatuses(map);
        }
      } catch (_) {}
    };

    fetchLiveStatuses();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchLiveStatuses();
    }, 45000); // 45s live status poll
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // Helper to determine live machine status for any frame
  const getFrameLiveStatus = useCallback((frameNo: string): 'RUN' | 'DOFF' | 'STOP' | 'OFFLINE' => {
    if (!frameNo) return 'RUN';
    const cleanFrame = frameNo.trim().toUpperCase();
    const cleanNum = cleanFrame.replace(/\D/g, '');

    // 1. Check mapped IoT machine from effectiveMapping or settings
    const mappedIot = (
      effectiveMapping?.[frameNo] ||
      effectiveMapping?.[cleanFrame] ||
      (settings?.iotMachineMapping as any)?.[frameNo] ||
      (settings?.iotMachineMapping as any)?.[cleanFrame] ||
      (settings?.machineToMachineMapping as any)?.[frameNo] ||
      (settings?.machineToMachineMapping as any)?.[cleanFrame] ||
      ''
    ).trim().toUpperCase();

    // Candidates to match against live status keys
    const candidates = [
      mappedIot,
      cleanFrame,
      `MACHINE-${cleanNum}`,
      `RF${cleanNum.padStart(2, '0')}`,
      `SP${cleanNum.padStart(2, '0')}`,
      `SP${cleanNum.padStart(3, '0')}`,
      cleanNum
    ].filter(Boolean);

    for (const cand of candidates) {
      if (liveMachineStatuses[cand]) {
        return liveMachineStatuses[cand].runStatus;
      }
    }

    // Secondary scan across keys
    for (const [key, val] of Object.entries(liveMachineStatuses)) {
      const keyUpper = key.toUpperCase();
      const keyNum = keyUpper.replace(/\D/g, '');
      if (
        (mappedIot && keyUpper === mappedIot) ||
        keyUpper === cleanFrame ||
        (cleanNum && keyNum === cleanNum)
      ) {
        return val.runStatus;
      }
    }

    return 'RUN';
  }, [effectiveMapping, settings, liveMachineStatuses]);

  // 3. Group Frames by Running Count
  const countGroups: CountGroup[] = useMemo(() => {
    const countSet = new Set<string>();

    (report.summaries || []).forEach(s => {
      const c = (s.count || '').trim();
      if (c && c !== '-' && c !== '0') countSet.add(c);
    });
    (report.entries || []).forEach(e => {
      const c = (e.count || '').trim();
      if (c && c !== '-' && c !== '0') countSet.add(c);
    });

    const uniqueCountNames = Array.from(countSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    if (uniqueCountNames.length === 0) {
      return [];
    }

    const sKey = activeShift === 'I' ? '1' : activeShift === 'II' ? '2' : '3';
    const sNum = Number(sKey);
    const dateStr = report.date || '';
    const cleanDate = normalizeToCanonicalDate(dateStr);
    const dVariants = [dateStr, cleanDate].filter(Boolean);

    return uniqueCountNames.map(countName => {
      // Find all frames with this count
      const summaryFrames = (report.summaries || []).filter(s => s.count === countName && s.frameNo);
      const entryFrames = (report.entries || []).filter(e => e.count === countName && e.frameNo);

      // Frame is considered actively running if it has positive production, GPS, utilization or non-dummy target
      const runningSummaryFrames = summaryFrames.filter(s => (s.actualProd || 0) > 0 || (s.targetProd || 0) > 0 || (s.avgGps || 0) > 0 || (s.avgUtil || 0) > 0);
      const runningEntryFrames = entryFrames.filter(e => (e.productionActual || 0) > 0 || (e.productionTarget || 0) > 0 || (e.gpsActual || 0) > 0 || (e.efficiency || 0) > 0);

      let allFrameNos = Array.from(new Set([
        ...runningSummaryFrames.map(s => s.frameNo),
        ...runningEntryFrames.map(e => e.frameNo)
      ])).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      // Fallback if data is planned without actual logs yet: include frames if count is not default 40s dummy
      if (allFrameNos.length === 0 && countName !== '') {
        allFrameNos = Array.from(new Set([
          ...summaryFrames.map(s => s.frameNo),
          ...entryFrames.map(e => e.frameNo)
        ])).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      }

      // IF NO FRAME IS RUNNING THIS COUNT, DO NOT SHOW IT!
      if (allFrameNos.length === 0) return null;

      const conversion = countConversions.find(c => isCountMatch(c.count, countName));
      const factor = conversion?.multiplicationFactor ?? (entryFrames[0]?.gpsActual && entryFrames[0]?.gps40sCon ? Number((entryFrames[0].gps40sCon / entryFrames[0].gpsActual).toFixed(4)) : 1.0);

      // Group std GPS
      let groupStdGps = 160;
      if (summaryFrames.length > 0 && summaryFrames[0].stdGps > 0) {
        groupStdGps = summaryFrames[0].stdGps;
      } else if (entryFrames.length > 0 && entryFrames[0].gpsTarget > 0) {
        groupStdGps = entryFrames[0].gpsTarget;
      }

      // Build each machine frame item
      const frames: FrameTelemetryItem[] = allFrameNos.map(fNo => {
        const s = summaryFrames.find(sm => sm.frameNo === fNo);
        const entries = entryFrames.filter(en => en.frameNo === fNo);

        const stdGps = s?.stdGps && s.stdGps > 0 
          ? s.stdGps 
          : entries[0]?.gpsTarget && entries[0].gpsTarget > 0 
          ? entries[0].gpsTarget 
          : groupStdGps;

        // Actual GPS average across shifts
        let actualGps = 0;
        if (s && s.avgGps > 0) {
          actualGps = s.avgGps;
        } else if (entries.length > 0) {
          const validEntries = entries.filter(e => e.gpsActual > 0);
          if (validEntries.length > 0) {
            actualGps = validEntries.reduce((acc, curr) => acc + curr.gpsActual, 0) / validEntries.length;
          }
        }

        // Production KG
        const prodKg = s?.actualProd && s.actualProd > 0
          ? s.actualProd
          : entries.reduce((acc, curr) => acc + (curr.productionActual || 0), 0);

        const targetProd = s?.targetProd && s.targetProd > 0
          ? s.targetProd
          : entries.reduce((acc, curr) => acc + (curr.productionTarget || 0), 0);

        // Efficiency %
        const eff = s?.avgUtil && s.avgUtil > 0
          ? s.avgUtil
          : targetProd > 0 
          ? (prodKg / targetProd) * 100 
          : (entries[0]?.efficiency || 95.0);

        // 40s Converted GPS
        let gps40sCon = 0;
        const valid40s = entries.filter(e => (e.gps40sCon || 0) > 0);
        if (valid40s.length > 0) {
          gps40sCon = valid40s.reduce((acc, curr) => acc + curr.gps40sCon, 0) / valid40s.length;
        } else {
          gps40sCon = actualGps * factor;
        }

        const targetRatio = stdGps > 0 ? Math.round((actualGps / stdGps) * 100) : 0;

        // Assigned Crew lookups: Siders
        const sidersSet = new Set<string>();
        entries.forEach(e => {
          if (e.siderIds && e.siderIds.length > 0) {
            e.siderIds.filter(Boolean).forEach(id => {
              const cleanId = String(id || '').trim().toUpperCase();
              const isBelongingToCurrentShed = workers.length === 0 || workers.some(w => 
                (w.id && w.id.toUpperCase() === cleanId) ||
                (w.tNo && w.tNo.toUpperCase() === cleanId)
              );
              if (!isBelongingToCurrentShed) return;
              const w = resolveWorker(id, undefined, workers);
              if (w?.name) sidersSet.add(`${w.name}${w.tNo ? ` (${w.tNo})` : ''}`);
            });
          } else if (e.siderId) {
            const cleanId = String(e.siderId || '').trim().toUpperCase();
            const isBelongingToCurrentShed = workers.length === 0 || workers.some(w => 
              (w.id && w.id.toUpperCase() === cleanId) ||
              (w.tNo && w.tNo.toUpperCase() === cleanId) ||
              (w.name && e.siderName && w.name.trim().toLowerCase() === e.siderName.trim().toLowerCase())
            );
            if (isBelongingToCurrentShed) {
              const w = resolveWorker(e.siderId, e.siderName, workers);
              if (w?.name) sidersSet.add(`${w.name}${w.tNo ? ` (${w.tNo})` : ''}`);
            }
          }
        });

        // Assigned Gaiters with side notation: (LH, RH), (LH), (RH)
        const gaitersMap = new Map<string, { name: string; tNo?: string; sides: Set<string> }>();

        entries.forEach(e => {
          let gId = e.gaiterId;
          let gName = e.gaiterName;

          // If not assigned per machine, check if report has shift-level gaiters
          if (!gId && !gName && report.gaiters?.[e.shift] && report.gaiters[e.shift].length > 0) {
            gId = report.gaiters[e.shift][0];
          }

          if (gId || gName) {
            const cleanGid = String(gId || '').trim().toUpperCase();
            const isBelongingToCurrentShed = workers.length === 0 || workers.some(w => 
              (w.id && w.id.toUpperCase() === cleanGid) ||
              (w.tNo && w.tNo.toUpperCase() === cleanGid) ||
              (w.name && gName && w.name.trim().toLowerCase() === gName.trim().toLowerCase())
            );

            if (isBelongingToCurrentShed) {
              const gw = resolveWorker(gId, gName, workers);
              if (gw?.name) {
                const key = gw.id || gw.tNo || gw.name;
                if (!gaitersMap.has(key)) {
                  gaitersMap.set(key, {
                    name: gw.name,
                    tNo: gw.tNo,
                    sides: new Set<string>()
                  });
                }
                const record = gaitersMap.get(key)!;
                const sideSpec = String(e.gaiterSide || '').toUpperCase().trim();
                if (sideSpec === 'LH') {
                  record.sides.add('LH');
                } else if (sideSpec === 'RH') {
                  record.sides.add('RH');
                } else if (sideSpec === 'BOTH' || (sideSpec.includes('LH') && sideSpec.includes('RH'))) {
                  record.sides.add('LH');
                  record.sides.add('RH');
                } else {
                  // Default to full machine coverage: (LH, RH)
                  record.sides.add('LH');
                  record.sides.add('RH');
                }
              }
            }
          }
        });

        // Format gaiters with sides: e.g. "NAME (TNO) (LH, RH)" or "NAME (LH)"
        const formattedGaiters = Array.from(gaitersMap.values()).map(g => {
          let sideTag = '(LH, RH)';
          if (g.sides.has('LH') && g.sides.has('RH')) {
            sideTag = '(LH, RH)';
          } else if (g.sides.has('LH')) {
            sideTag = '(LH)';
          } else if (g.sides.has('RH')) {
            sideTag = '(RH)';
          }
          const tNoStr = g.tNo ? ` (${g.tNo})` : '';
          return `${g.name}${tNoStr} ${sideTag}`;
        });

        const gaiterDisplayStr = formattedGaiters.length > 0 
          ? formattedGaiters.join(' · ') 
          : 'Unassigned';

        // Current Shift's Machine EM Resolution
        const cleanFNo = fNo.trim();
        const upperFNo = cleanFNo.toUpperCase();
        const digitsOnly = upperFNo.replace(/\D/g, '');
        const numOnly = digitsOnly ? String(parseInt(digitsOnly, 10)) : '';
        const p2 = digitsOnly ? digitsOnly.padStart(2, '0') : '';
        const p3 = digitsOnly ? digitsOnly.padStart(3, '0') : '';

        const fVariants = [
          cleanFNo,
          upperFNo,
          digitsOnly,
          numOnly,
          p2,
          p3,
          `SP${p3}`,
          `SP${p2}`,
          `SP${numOnly}`,
          `RF${p2}`,
          `RF${numOnly}`
        ].filter(Boolean);

        // 1. Check liveEmDetails for side breakdown
        let emDetail: any = null;
        for (const d of dVariants) {
          if (!liveEmDetails[d]) continue;
          for (const f of fVariants) {
            if (liveEmDetails[d][f]?.[sKey] !== undefined) {
              emDetail = liveEmDetails[d][f][sKey];
              break;
            }
            if (liveEmDetails[d][f]?.[sNum] !== undefined) {
              emDetail = liveEmDetails[d][f][sNum];
              break;
            }
          }
          if (emDetail) break;
        }

        // 2. Check liveEmData via getMachineEmValue with date-effective IoT mapping
        const val = getMachineEmValue(liveEmData, dateStr, fNo, activeShift, effectiveMapping);

        let currentShiftEm: number | undefined = undefined;
        let emLeft: number | undefined = undefined;
        let emRight: number | undefined = undefined;

        if (emDetail) {
          currentShiftEm = typeof emDetail.emTotal === 'number' ? emDetail.emTotal : val;
          emLeft = typeof emDetail.emLeft === 'number' ? emDetail.emLeft : undefined;
          emRight = typeof emDetail.emRight === 'number' ? emDetail.emRight : undefined;
        } else if (val !== undefined) {
          currentShiftEm = val;
        }

        // 3. Fallback to entry.doffEmt if no IoT EM logged yet
        if (currentShiftEm === undefined) {
          const shiftEntry = entries.find(e => e.shift === activeShift);
          if (shiftEntry?.doffEmt && shiftEntry.doffEmt > 0) {
            currentShiftEm = shiftEntry.doffEmt;
          }
        }

        const finalEm = currentShiftEm !== undefined ? Number(currentShiftEm.toFixed(2)) : 0;
        let emText = '0.00 min';
        if (finalEm > 0) {
          if ((emLeft !== undefined || emRight !== undefined) && ((emLeft || 0) > 0 || (emRight || 0) > 0)) {
            emText = `Total: ${finalEm.toFixed(2)} min (LH: ${(emLeft || 0).toFixed(2)} · RH: ${(emRight || 0).toFixed(2)})`;
          } else {
            emText = `${finalEm.toFixed(2)} min`;
          }
        } else {
          emText = '0.00 min';
        }

        return {
          frameNo: fNo,
          count: countName,
          stdGps,
          actualGps,
          gps40sCon,
          productionKg: prodKg,
          targetProdKg: targetProd,
          efficiency: eff,
          targetRatio,
          siderNames: sidersSet.size > 0 ? Array.from(sidersSet).join(' · ') : 'Unassigned',
          gaiterName: gaiterDisplayStr,
          currentShiftEm: finalEm,
          currentShiftEmText: emText,
          emLeft,
          emRight
        };
      });

      // Group totals
      const fCount = frames.length || 1;
      const avgStd = frames.reduce((a, b) => a + b.stdGps, 0) / fCount;
      const avgActual = frames.reduce((a, b) => a + b.actualGps, 0) / fCount;
      const avg40s = frames.reduce((a, b) => a + b.gps40sCon, 0) / fCount;
      const totalProd = frames.reduce((a, b) => a + b.productionKg, 0);
      const avgEff = frames.reduce((a, b) => a + b.efficiency, 0) / fCount;
      const gpsAch = avgStd > 0 ? Math.round((avgActual / avgStd) * 100) : 0;

      return {
        name: countName,
        frames,
        avgStdGps: avgStd,
        avgActualGps: avgActual,
        avg40sGps: avg40s,
        totalProdKg: totalProd,
        avgEfficiency: avgEff,
        gpsAchievement: gpsAch,
        factor
      };
    }).filter((g): g is CountGroup => g !== null && g.frames.length > 0);
  }, [report, workers, countConversions, activeShift, liveEmData, liveEmDetails, settings]);

  // Report pages count to parent TV dashboard
  useEffect(() => {
    if (onPagesDetermined && countGroups.length > 0) {
      onPagesDetermined(countGroups.length);
    }
  }, [onPagesDetermined, countGroups.length]);

  // 4. Auto-cycling through count subpages in TV mode if not controlled externally
  useEffect(() => {
    if (!isTvMode || isAutoCyclingPaused || countGroups.length <= 1 || propActiveCountIndex !== undefined) return;

    const intervalTime = Math.max(5, tvPageInterval) * 1000;
    const timer = setInterval(() => {
      handleSelectCountIndex((activeCountIndex + 1) % countGroups.length);
    }, intervalTime);

    return () => clearInterval(timer);
  }, [isTvMode, isAutoCyclingPaused, countGroups.length, tvPageInterval, propActiveCountIndex, activeCountIndex]);

  // Safe active count group
  const safeIndex = Math.min(activeCountIndex, Math.max(0, countGroups.length - 1));
  const activeGroup = countGroups[safeIndex] || countGroups[0];

  if (!activeGroup || countGroups.length === 0) {
    return (
      <div className="w-full bg-white rounded-3xl border border-stone-200 p-12 text-center shadow-2xs">
        <Activity size={36} className="text-stone-300 mx-auto mb-3" />
        <h3 className="text-base font-black text-stone-700 uppercase tracking-tight">
          No Count Telemetry Available
        </h3>
        <p className="text-xs text-stone-400 font-bold mt-1">
          Upload a daily production statement to visualize count-wise frame telemetry.
        </p>
      </div>
    );
  }

  const shiftNameLabel = activeShift === 'I' ? 'Shift 1' : activeShift === 'II' ? 'Shift 2' : 'Shift 3';

  return (
    <div className={cn(
      "w-full transition-all duration-300 font-sans",
      isTvMode ? "p-2 sm:p-2.5 w-full max-w-none space-y-2.5" : "p-4 md:p-6 lg:p-8 max-w-7xl mx-auto space-y-4 md:space-y-5"
    )}>
      {/* ========================================================================= */}
      {/* 1. TOP HEADER - RING FRAME WISE GPSS (COMPACT & ATTACHED TO TOP)          */}
      {/* ========================================================================= */}
      <div className={cn(
        "bg-white rounded-2xl border border-stone-200 shadow-2xs",
        isTvMode ? "p-2.5 sm:p-3" : "p-3.5 sm:p-4"
      )}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Left Title & Status */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-500/10 border border-blue-300 text-blue-700 flex items-center justify-center shrink-0 shadow-2xs">
              <Activity size={22} className="text-blue-600" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-300 text-emerald-950 text-[10px] font-black uppercase font-mono tracking-wider">
                  PART {safeIndex + 1} OF {countGroups.length}
                </span>
                <span className="text-stone-300 text-xs">•</span>
                <span className="text-[11px] font-black text-black font-mono uppercase tracking-wider">
                  DATE: {report.date || 'TODAY'}
                </span>
                {report.shed && (
                  <>
                    <span className="text-stone-300 text-xs">•</span>
                    <span className="text-[11px] font-black text-black uppercase">
                      {report.shed}
                    </span>
                  </>
                )}

                {/* EM Shift Selector & Live Indicator */}
                <span className="text-stone-300 text-xs">•</span>
                <div className="flex items-center gap-1 bg-stone-100 px-2 py-0.5 rounded-lg border border-stone-200">
                  <span className="text-[9px] font-black uppercase tracking-wider text-stone-600 mr-0.5">EM:</span>
                  {(['I', 'II', 'III'] as Shift[]).map(s => {
                    const isSel = activeShift === s;
                    const isLive = !selectedShiftOverride && currentMillShift === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSelectedShiftOverride(s === activeShift && selectedShiftOverride ? null : s)}
                        className={cn(
                          "px-1.5 py-0.2 rounded text-[9px] font-black font-mono transition-all cursor-pointer border",
                          isSel 
                            ? "bg-violet-600 text-white border-violet-700 shadow-2xs" 
                            : "bg-white text-stone-700 border-stone-200 hover:bg-stone-50"
                        )}
                        title={`View Shift ${s === 'I' ? '1' : s === 'II' ? '2' : '3'} EM`}
                      >
                        {s === 'I' ? 'S1' : s === 'II' ? 'S2' : 'S3'}{isLive ? ' • Live' : ''}
                      </button>
                    );
                  })}
                </div>

                {/* TV Mode Keep-Awake Badge */}
                {isTvMode && (
                  <>
                    <span className="text-stone-300 text-xs">•</span>
                    <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-black uppercase font-mono tracking-wider">
                      <Sun size={11} className="text-amber-500" />
                      <span>SCREEN AWAKE</span>
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-base sm:text-lg md:text-xl font-black text-black tracking-tight uppercase leading-tight mt-0.5">
                RING FRAME WISE GPSS
              </h2>
            </div>
          </div>

          {/* Right: Running Count X No of Machines, ACT GPS, 40s GPS, UTIL */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {/* 1. RUNNING COUNT × NO OF MACHINES */}
            <div className="bg-stone-50 border-2 border-stone-300 rounded-xl px-3 py-1.5 shadow-2xs">
              <span className="text-[9px] font-black uppercase tracking-wider text-black block leading-none">
                RUNNING COUNT
              </span>
              <span className="text-xs sm:text-sm md:text-base font-black text-black font-mono tracking-tight block mt-0.5">
                {activeGroup.name} × {activeGroup.frames.length} {activeGroup.frames.length === 1 ? 'MC' : 'MCS'}
              </span>
            </div>

            {/* 2. ACT GPS */}
            <div className="bg-amber-50/90 border-2 border-amber-300 rounded-xl px-3 py-1.5 text-center min-w-[76px] shadow-2xs">
              <span className="text-[9px] font-black uppercase tracking-wider text-black block leading-none">
                ACT GPS
              </span>
              <span className="text-sm sm:text-base font-black text-amber-950 font-mono tracking-tight block mt-0.5">
                {activeGroup.avgActualGps.toFixed(1)}
              </span>
            </div>

            {/* 3. 40s GPS */}
            <div className="bg-blue-50/90 border-2 border-blue-300 rounded-xl px-3 py-1.5 text-center min-w-[76px] shadow-2xs">
              <span className="text-[9px] font-black uppercase tracking-wider text-black block leading-none">
                40s GPS
              </span>
              <span className="text-sm sm:text-base font-black text-blue-950 font-mono tracking-tight block mt-0.5">
                {activeGroup.avg40sGps.toFixed(1)}
              </span>
            </div>

            {/* 4. UTIL */}
            <div className="bg-emerald-50/90 border-2 border-emerald-300 rounded-xl px-3 py-1.5 text-center min-w-[76px] shadow-2xs">
              <span className="text-[9px] font-black uppercase tracking-wider text-black block leading-none">
                UTIL
              </span>
              <span className="text-sm sm:text-base font-black text-emerald-950 font-mono tracking-tight block mt-0.5">
                {activeGroup.avgEfficiency.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. MACHINE FRAMES GRID FOR ACTIVE COUNT (CLEAN WHITE & GREY THEME)       */}
      {/* ========================================================================= */}
      <div className={cn(
        "grid gap-4 md:gap-5 transition-all duration-300",
        activeGroup.frames.length === 1
          ? "grid-cols-1 max-w-2xl mx-auto w-full"
          : activeGroup.frames.length === 2
          ? "grid-cols-1 md:grid-cols-2"
          : activeGroup.frames.length <= 4
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
      )}>
        {activeGroup.frames.map(frame => {
          const isHighAchiever = frame.targetRatio >= 90;
          const isModerate = frame.targetRatio >= 75 && frame.targetRatio < 90;

          const frameStatus = getFrameLiveStatus(frame.frameNo);
          const isDoffing = frameStatus === 'DOFF';
          const isStopped = frameStatus === 'STOP' || frameStatus === 'OFFLINE';

          return (
            <div
              key={frame.frameNo}
              className={cn(
                "rounded-2xl border-2 shadow-xs hover:shadow-md transition-all p-4 md:p-5 flex flex-col justify-between",
                isDoffing
                  ? "bg-amber-100 hover:bg-amber-100/90 border-amber-400"
                  : isStopped
                  ? "bg-red-50 hover:bg-red-50/90 border-red-300"
                  : "bg-stone-100 hover:bg-stone-100/90 border-stone-300 hover:border-emerald-400"
              )}
            >
              {/* Card Header: Frame No & Status */}
              <div>
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-stone-200">
                  <div className="flex items-center gap-2">
                    <span className="w-9 h-9 rounded-xl bg-stone-900 text-white font-mono font-black text-sm flex items-center justify-center shadow-xs">
                      {frame.frameNo.replace(/\D/g, '') || frame.frameNo}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-black text-stone-900 text-sm md:text-base">
                          {frame.frameNo}
                        </span>
                        {isDoffing ? (
                          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-200 text-amber-900 border border-amber-400 text-[9px] font-black uppercase">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse"></span>
                            <span>DOFFING</span>
                          </span>
                        ) : isStopped ? (
                          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-100 text-red-800 border border-red-300 text-[9px] font-black uppercase">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                            <span>STOPPED</span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 text-[9px] font-black uppercase">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            <span>RUNNING</span>
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono font-black text-stone-900 block mt-0.5">
                        {frame.count} · ×{activeGroup.factor.toFixed(4)}
                      </span>
                    </div>
                  </div>

                  {/* Top Right: Animated 4-Spindle Roll Animation (Updates lively) */}
                  <div
                    className={cn(
                      "flex items-center gap-1.5 px-2 py-1 rounded-xl border shadow-2xs group transition-all cursor-default",
                      isDoffing
                        ? "bg-amber-50 border-amber-300"
                        : isStopped
                        ? "bg-red-50 border-red-200"
                        : "bg-white border-stone-300 hover:border-emerald-400"
                    )}
                    title={`Machine ${frame.frameNo} - ${isDoffing ? 'Doffing' : isStopped ? 'Stopped' : '4-Spindle Roll Active'}`}
                  >
                    <FourSpindleRollAnimation status={frameStatus} />
                    <span
                      className={cn(
                        "text-[10px] font-black uppercase font-mono tracking-wider hidden sm:inline-block",
                        isDoffing
                          ? "text-amber-800 font-bold"
                          : isStopped
                          ? "text-red-700 font-bold"
                          : "text-emerald-800"
                      )}
                    >
                      {isDoffing ? 'DOFFING' : isStopped ? 'STOPPED' : 'SPINNING'}
                    </span>
                  </div>
                </div>

                {/* 4 Core Telemetry Metrics */}
                <div className="grid grid-cols-4 gap-2 text-center py-2.5 px-2 bg-white rounded-xl border border-stone-200 shadow-2xs mb-3">
                  {/* STD GPS */}
                  <div>
                    <span className="text-[9px] font-black uppercase tracking-wider text-black block">
                      STD GPS
                    </span>
                    <span className="text-sm md:text-base font-black text-black font-mono block mt-0.5">
                      {frame.stdGps.toFixed(1)}
                    </span>
                  </div>

                  {/* ACTUAL GPS */}
                  <div>
                    <span className="text-[9px] font-black uppercase tracking-wider text-black block">
                      ACTUAL GPS
                    </span>
                    <span className="text-sm md:text-base font-black text-amber-950 font-mono block mt-0.5">
                      {frame.actualGps.toFixed(1)}
                    </span>
                  </div>

                  {/* 40S GPS */}
                  <div>
                    <span className="text-[9px] font-black uppercase tracking-wider text-black block">
                      40S GPS
                    </span>
                    <span className="text-sm md:text-base font-black text-blue-950 font-mono block mt-0.5">
                      {frame.gps40sCon.toFixed(1)}
                    </span>
                  </div>

                  {/* PROD / EFF */}
                  <div>
                    <span className="text-[9px] font-black uppercase tracking-wider text-black block">
                      PROD / EFF
                    </span>
                    <span className="text-xs md:text-sm font-black text-black font-mono block mt-0.5 truncate">
                      {Math.round(frame.productionKg)} KG
                    </span>
                    <span className="text-[9px] font-black text-emerald-800 block leading-tight">
                      {frame.efficiency.toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* Target Ratio Progress Bar */}
                <div className="mb-4">
                  <div className="flex items-center justify-between text-[10px] font-black text-black mb-1">
                    <span>GPS Target Ratio</span>
                    <span className="font-mono font-black">{frame.targetRatio}%</span>
                  </div>
                  <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden border border-stone-300/40">
                    <div 
                      className={cn(
                        "h-full rounded-full transition-all duration-700 ease-out",
                        isHighAchiever ? "bg-emerald-500" : isModerate ? "bg-amber-500" : "bg-rose-500"
                      )}
                      style={{ width: `${Math.min(100, frame.targetRatio)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Bottom: Assigned Crew & Live EM Section */}
              <div className="pt-3 border-t border-stone-200 space-y-2">
                {/* 1. Sider Box */}
                <div className="flex items-center gap-2 p-2 rounded-xl bg-white border border-stone-200 shadow-2xs">
                  <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white font-black text-[10px] flex items-center justify-center shrink-0">
                    S
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="text-[9px] font-black uppercase text-black block tracking-wider leading-none">
                      ASSIGNED SIDER (LH / RH)
                    </span>
                    <span className="text-xs font-black text-black truncate block mt-0.5">
                      {frame.siderNames}
                    </span>
                  </div>
                </div>

                {/* 2. Gaiter Box with (LH, RH), (LH), (RH) side notation */}
                <div className="flex items-center gap-2 p-2 rounded-xl bg-amber-50/80 border border-amber-200 shadow-2xs">
                  <span className="w-6 h-6 rounded-lg bg-amber-500 text-white font-black text-[10px] flex items-center justify-center shrink-0">
                    G
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="text-[9px] font-black uppercase text-amber-950 block tracking-wider leading-none">
                      ASSIGNED GAITER
                    </span>
                    <span className="text-xs font-black text-black truncate block mt-0.5">
                      {frame.gaiterName}
                    </span>
                  </div>
                </div>

                {/* 3. Current Shift EM Box */}
                <div className="flex items-center gap-2 p-2 rounded-xl bg-violet-50/90 border border-violet-200 shadow-2xs">
                  <span className="w-6 h-6 rounded-lg bg-violet-600 text-white font-black text-[10px] flex items-center justify-center shrink-0">
                    EM
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] font-black uppercase text-violet-950 block tracking-wider leading-none">
                        CURRENT SHIFT EM ({shiftNameLabel.toUpperCase()})
                      </span>
                      <span className="text-[10px] font-mono font-black text-violet-900 bg-violet-100/90 px-1.5 py-0.2 rounded border border-violet-300">
                        {frame.currentShiftEm.toFixed(2)} min
                      </span>
                    </div>
                    <span className="text-xs font-black text-black truncate block mt-0.5">
                      {frame.currentShiftEmText}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* 3. BOTTOM COUNT NAVIGATION BAR                                           */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-2xs p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-black uppercase tracking-wider text-black mr-1 flex items-center gap-1">
            <Layers size={14} className="text-emerald-700" />
            <span>RUNNING COUNTS:</span>
          </span>
          {countGroups.map((group, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <button
                key={group.name}
                type="button"
                onClick={() => handleSelectCountIndex(idx)}
                className={cn(
                  "px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer font-mono flex items-center gap-1.5 border shadow-2xs",
                  isSelected
                    ? "bg-emerald-700 text-white border-emerald-800 shadow-emerald-700/20 scale-[1.02]"
                    : "bg-stone-50 hover:bg-stone-100 text-black border-stone-300"
                )}
              >
                <span className={cn(
                  "px-1.5 py-0.2 rounded text-[10px] font-mono font-black",
                  isSelected ? "bg-white/25 text-white" : "bg-stone-200 text-black"
                )}>
                  {idx + 1}
                </span>
                <span>{group.name}</span>
                <span className="text-[10px] opacity-90">({group.frames.length} {group.frames.length === 1 ? 'MC' : 'MCS'})</span>
              </button>
            );
          })}
        </div>

        {/* Controls in TV Mode (Pause/Play, Next, Prev) */}
        {isTvMode && countGroups.length > 1 && (
          <div className="flex items-center gap-1.5 text-xs text-black font-black">
            <button
              type="button"
              onClick={() => setIsAutoCyclingPaused(!isAutoCyclingPaused)}
              className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-black flex items-center gap-1.5 transition-all cursor-pointer border border-stone-300"
              title={isAutoCyclingPaused ? 'Resume auto rotation' : 'Pause auto rotation'}
            >
              {isAutoCyclingPaused ? <Play size={12} className="text-emerald-700" /> : <Pause size={12} />}
              <span>{isAutoCyclingPaused ? 'Paused' : 'Auto Cycle'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectCountIndex((safeIndex - 1 + countGroups.length) % countGroups.length)}
              className="w-7 h-7 rounded-xl bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-black transition-all cursor-pointer border border-stone-300"
              title="Previous count"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => handleSelectCountIndex((safeIndex + 1) % countGroups.length)}
              className="w-7 h-7 rounded-xl bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-black transition-all cursor-pointer border border-stone-300"
              title="Next count"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
