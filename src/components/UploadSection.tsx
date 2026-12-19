import React, { useState, useEffect } from 'react';
import { 
  Upload, FileCheck, AlertCircle, AlertTriangle, Loader2, Users, Gauge, 
  Contact, FileUp, Coins, Download, Info, X, Calendar, 
  CheckCircle2, ChevronRight, Hash, Trash2 
} from 'lucide-react';
import { motion } from 'motion/react';
import * as XLSX from 'xlsx';
import { parseExcelReport, parseWorkerMaster } from '../lib/parser';
import { parseMachineEmWorkbook } from '../lib/googleSheets';
import { DailyReport, Sider, CountConversion, ProductionEntry, FrameDailySummary, MachineEmData, Shed } from '../types';
import { cn, parseUniversalDateParts, normalizeShed } from '../lib/utils';
import { CalendarDatePicker } from './CalendarPickers';

interface UploadSectionProps {
  onUploadSuccess: (report: DailyReport | DailyReport[]) => void;
  onWorkersUpdate?: (workers: Sider[]) => void;
  onMachineEmUpdate?: (data: MachineEmData, shed?: Shed) => Promise<void>;
  countConversions?: CountConversion[];
  initialShed?: Shed;
  history?: DailyReport[];
}

interface ToastNotification {
  type: 'success' | 'error' | 'warning';
  title: string;
  message?: string;
}

interface ExtractedPreview {
  category: 'daily_report' | 'incentive_report' | 'machine_em' | 'worker_master';
  categoryTitle: string;
  fileName: string;
  shed: Shed;
  date: string;
  dailyReport?: DailyReport;
  monthlyReports?: DailyReport[];
  incentiveEntries?: ProductionEntry[];
  emData?: MachineEmData;
  workers?: Sider[];
}

export const UploadSection: React.FC<UploadSectionProps> = ({
  onUploadSuccess,
  onWorkersUpdate,
  onMachineEmUpdate,
  countConversions = [],
  initialShed = 'Shed 1',
  history = []
}) => {
  const [isUploading, setIsUploading] = useState<string | null>(null);
  const [targetShed, setTargetShed] = useState<Shed>(initialShed);
  useEffect(() => {
    setTargetShed(initialShed);
  }, [initialShed]);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [pendingReports, setPendingReports] = useState<Record<string, DailyReport>>({});
  const [previewModal, setPreviewModal] = useState<ExtractedPreview | null>(null);
  const [isSavingPreview, setIsSavingPreview] = useState(false);

  // Top-Right Toast Notification state
  const [toast, setToast] = useState<ToastNotification | null>(null);

  const showToast = (type: 'success' | 'error' | 'warning', title: string, message?: string) => {
    setToast({ type, title, message });
  };

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        setToast(null);
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Leave / Factory Holiday Registry State
  const [leaveDates, setLeaveDates] = useState<string[]>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('spinning_leave_dates') : null;
    let dates: string[] = [];
    if (saved) {
      try {
        dates = JSON.parse(saved);
      } catch {}
    }
    return Array.isArray(dates) ? dates : [];
  });
  // Empty by default until user explicitly selects and updates a date for the leave announcement
  const [leaveSelectedDate, setLeaveSelectedDate] = useState<string>('');
  const [selectedLeaveFilter, setSelectedLeaveFilter] = useState('');

  const handleMarkLeave = () => {
    if (!leaveSelectedDate) {
      showToast('error', 'Files not uploaded', 'Please select a date from the calendar first.');
      return;
    }
    const [year, month, day] = leaveSelectedDate.split('-');
    const formattedDate = `${day}/${month}/${year}`;

    if (leaveDates.includes(formattedDate)) {
      showToast('warning', 'Files not supported', `${formattedDate} is already marked as Leave.`);
      return;
    }

    const zeroReport: DailyReport = {
      date: formattedDate,
      shed: targetShed,
      entries: [],
      summaries: [],
      totalProductionTarget: 0,
      totalProductionActual: 0
    };

    onUploadSuccess(zeroReport);

    const updated = Array.from(new Set([formattedDate, ...leaveDates])).sort((a, b) => {
      const pA = a.split(/[/.-]/).reverse().join('-');
      const pB = b.split(/[/.-]/).reverse().join('-');
      return pB.localeCompare(pA);
    });
    setLeaveDates(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('spinning_leave_dates', JSON.stringify(updated));
    }
    // Reset date entry to empty after marking
    setLeaveSelectedDate('');

    showToast('success', 'Successfully uploaded', `Marked ${formattedDate} as Leave.`);
  };

  const handleRemoveLeave = (dateToRemove: string) => {
    const updated = leaveDates.filter(d => d !== dateToRemove);
    setLeaveDates(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('spinning_leave_dates', JSON.stringify(updated));
    }
    if (selectedLeaveFilter === dateToRemove) {
      setSelectedLeaveFilter('');
    }
    showToast('success', 'Successfully uploaded', `Removed ${dateToRemove} from Leave dates.`);
  };

  const handleClearAllLeaves = () => {
    if (window.confirm('Clear all registered leave announcements?')) {
      setLeaveDates([]);
      if (typeof window !== 'undefined') {
        localStorage.removeItem('spinning_leave_dates');
      }
      setSelectedLeaveFilter('');
      showToast('success', 'Successfully uploaded', 'All leave announcement entries cleared.');
    }
  };

  const downloadTemplate = (type: 'daily_report' | 'incentive' | 'worker' | 'em') => {
    let data: any[] = [];
    let filename = '';

    if (type === 'daily_report') {
      const today = new Date().toLocaleDateString('en-GB');

      const createShedData = (shedLabel: string) => [
        [shedLabel, '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
        ['Production Statement', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
        ['Date:', today, '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
        ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
        [
          'Rf no', 'Count', 'Std GPS', 'Target Prod', 'Prod I', 'Prod II', 'Prod III', 'Total Prod',
          'GPS I', 'GPS II', 'GPS III', 'Avg GPS', 'Util I', 'Util II', 'Util III', 'Avg Util'
        ],
        ['SP029', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP032', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP033', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP034', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP035', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP036', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP037', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP038', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP025', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP026', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP027', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP030', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP031', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        ['SP056', '040/1-PH-PC', 450, 1200, 400, 400, 400, 1200, 445, 448, 452, 448.3, 95, 96, 97, 96],
        [
          'Total', '', '', 16800, 5600, 5600, 5600, 16800,
          445.0, 448.0, 452.0, 448.3, 95.0, 96.0, 97.0, 96.0
        ]
      ];

      data = [
        ...createShedData('Shed-1'),
        [],
        ...createShedData('Shed-2'),
        [],
        ...createShedData('Shed-3'),
        [],
        ...createShedData('KTTM')
      ];
      filename = 'Production_Statement_Template.xlsx';
    } else if (type === 'incentive') {
      data = [
        ['Daily Incentive Amount', '', '', '', '', ''],
        ['Date:', new Date().toLocaleDateString('en-GB'), '', '', '', ''],
        ['', '', '', '', '', ''],
        ['T.No', 'Name', 'MC No', 'Shift', 'GPSS', 'Incentive Amount'],
        ['1001', 'OPERATOR 1', '01', '1', '430', '110'],
        ['1002', 'OPERATOR 2', '01', '2', '410', '100'],
        ['1003', 'OPERATOR 3', '02', '1', '425', '105'],
        ['1004', 'OPERATOR 4', '02', '2', '415', '100'],
      ];
      filename = 'Incentive_Template.xlsx';
    } else if (type === 'em') {
      const now = new Date();
      const fmtDate = (offsetDays: number) => {
        const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
        return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
      };
      const d1 = fmtDate(0);
      const d2 = fmtDate(1);
      const d3 = fmtDate(2);
      const sampleMachines = ['K01', 'K02', 'K03', 'K04', 'K05', 'K06'];

      data = [
        ['Date:', d1, '', '', d2, '', '', d3, '', ''],
        ['Machine', 'Shift I', 'Shift II', 'Shift III', 'Shift I', 'Shift II', 'Shift III', 'Shift I', 'Shift II', 'Shift III'],
        ...sampleMachines.map(m => [m, '', '', '', '', '', '', '', '', '']),
        ['Grand Total', '', '', '', '', '', '', '', '', '']
      ];
      filename = 'Machine_EM_Template.xlsx';
    } else {
      data = [
        ['Name', 'TicketNo'],
        ['OPERATOR 1', '1001'],
        ['OPERATOR 2', '1002'],
        ['OPERATOR 3', '1003'],
        ['OPERATOR 4', '1004'],
      ];
      filename = 'Worker_Master_Template.xlsx';
    }

    const ws = XLSX.utils.aoa_to_sheet(data);
    if (type === 'em') {
      // Merge each date header across its 3 shift columns (B1:D1, E1:G1, H1:J1)
      ws['!merges'] = [
        { s: { r: 0, c: 1 }, e: { r: 0, c: 3 } },
        { s: { r: 0, c: 4 }, e: { r: 0, c: 6 } },
        { s: { r: 0, c: 7 }, e: { r: 0, c: 9 } },
      ];
      ws['!cols'] = [
        { wch: 14 },
        { wch: 11 }, { wch: 11 }, { wch: 11 },
        { wch: 11 }, { wch: 11 }, { wch: 11 },
        { wch: 11 }, { wch: 11 }, { wch: 11 },
      ];
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, filename);
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>, category: string) => {
    const file = event.target.files?.[0];
    if (!file) {
      showToast('error', 'Files not uploaded', 'No file was selected.');
      return;
    }

    // Reset input so user can select the same file again if desired
    event.target.value = '';

    // Check file format/extension
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['xlsx', 'xls', 'csv'].includes(ext)) {
      showToast('warning', 'Files not supported', `".${ext || 'unknown'}" is not supported. Please upload an .xlsx, .xls, or .csv spreadsheet.`);
      return;
    }

    setIsUploading(category);

    try {
      if (category === 'worker_master') {
        const newWorkers = await parseWorkerMaster(file);
        if (!newWorkers || newWorkers.length === 0) {
          throw new Error("No worker records found in the uploaded file.");
        }
        
        const [year, month, day] = selectedDate.split('-');
        const formattedDate = `${day}/${month}/${year}`;

        setPreviewModal({
          category: 'worker_master',
          categoryTitle: 'Worker Master Update',
          fileName: file.name,
          shed: targetShed,
          date: formattedDate,
          workers: newWorkers
        });
      } else if (category === 'machine_em') {
        const data = await file.arrayBuffer();
        const workbook = XLSX.read(data);
        const rawEmData = parseMachineEmWorkbook(workbook);
        
        if (Object.keys(rawEmData).length === 0) {
          throw new Error("No valid Machine EM data found. Please ensure the Excel format matches the template.");
        }

        // KTTM machines are named K01, K02, ... K06 — map RF-01..RF-06 from the template cleanly to K01..K06
        const emData: MachineEmData = {};
        Object.entries(rawEmData).forEach(([dStr, machines]) => {
          emData[dStr] = {};
          Object.entries(machines || {}).forEach(([mName, shifts]) => {
            const clean = mName.trim().toUpperCase().replace(/\s+/g, '');
            const rfMatch = clean.match(/^RF-?0*(\d+)$/);
            const mappedName = rfMatch ? `K${rfMatch[1].padStart(2, '0')}` : clean;
            emData[dStr][mappedName] = { ...(emData[dStr][mappedName] || {}), ...(shifts || {}) };
          });
        });
        
        const detectedDates = Object.keys(emData);
        const detectedDate = detectedDates.length > 0
          ? detectedDates.join(', ')
          : `${selectedDate.split('-')[2]}/${selectedDate.split('-')[1]}/${selectedDate.split('-')[0]}`;

        setPreviewModal({
          category: 'machine_em',
          categoryTitle: 'Machine EM Update (KTTM)',
          fileName: file.name,
          shed: 'KTTM',
          date: detectedDate,
          emData: emData
        });
      } else {
        const reportData = await parseExcelReport(file, countConversions, targetShed);
        
        if (Array.isArray(reportData)) {
          // Multi-shed or monthly dataset
          const firstDate = reportData[0]?.date || `${selectedDate.split('-')[2]}/${selectedDate.split('-')[1]}/${selectedDate.split('-')[0]}`;
          const detectedSheds = Array.from(new Set(reportData.map(r => r.shed))).filter(Boolean) as Shed[];
          const initialShed = detectedSheds.find(s => normalizeShed(s) === normalizeShed(targetShed)) || detectedSheds[0] || (targetShed as Shed);
          const shedTitle = detectedSheds.length > 1
            ? `${detectedSheds.length} Sheds (${detectedSheds.join(', ')})`
            : initialShed;

          // Aggregate emData across all reports in the array
          const aggregatedEm: MachineEmData = {};
          reportData.forEach(r => {
            if (r.emData) {
              Object.entries(r.emData).forEach(([dStr, mObj]) => {
                aggregatedEm[dStr] = { ...(aggregatedEm[dStr] || {}), ...mObj };
              });
            }
          });

          setPreviewModal({
            category: category as any,
            categoryTitle: category === 'daily_report' ? `Production Statement (${shedTitle})` : 'Incentive Amount Sheet',
            fileName: file.name,
            shed: initialShed,
            date: firstDate,
            monthlyReports: reportData.map(r => {
              const repShed = (r.shed || targetShed) as Shed;
              return {
                ...r,
                shed: repShed,
                entries: (r.entries || []).map(e => ({ ...e, shed: repShed })),
                summaries: (r.summaries || []).map(s => ({ ...s, shed: repShed }))
              };
            }),
            emData: Object.keys(aggregatedEm).length > 0 ? aggregatedEm : undefined
          });
          return;
        }

        const report = reportData as DailyReport;
        let finalDate = selectedDate;
        if (report.date) {
          const parts = parseUniversalDateParts(report.date);
          if (parts) {
            const mStr = parts.month.toString().padStart(2, '0');
            const dStr = parts.day.toString().padStart(2, '0');
            const isoDate = `${parts.year}-${mStr}-${dStr}`;
            setSelectedDate(isoDate);
            finalDate = isoDate;
          }
        }

        const [year, month, day] = finalDate.split('-');
        const formattedDate = `${day}/${month}/${year}`;

        const finalReport: DailyReport = {
          ...report,
          shed: targetShed,
          date: formattedDate,
          entries: (report.entries || []).map(e => ({ ...e, shed: targetShed })),
          summaries: (report.summaries || []).map(s => ({ ...s, shed: targetShed })),
          emData: report.emData
        };

        if (category === 'incentive_report') {
          const validEntries = finalReport.entries.filter(e => 
            (e.incentiveAmount !== undefined && e.incentiveAmount > 0) || 
            (e.siderName && e.siderName.trim() !== '') ||
            (e.siderId && e.siderId.trim() !== '')
          );
          
          setPreviewModal({
            category: 'incentive_report',
            categoryTitle: 'Incentive Amount Sheet',
            fileName: file.name,
            shed: targetShed,
            date: formattedDate,
            dailyReport: finalReport,
            incentiveEntries: validEntries.length > 0 ? validEntries : finalReport.entries
          });
        } else {
          setPreviewModal({
            category: 'daily_report',
            categoryTitle: 'Production Statement',
            fileName: file.name,
            shed: targetShed,
            date: formattedDate,
            dailyReport: finalReport,
            emData: finalReport.emData
          });
        }
      }
    } catch (err: any) {
      showToast('error', 'Formate not supported', err?.message || 'Spreadsheet structure or column headers are not recognized.');
    } finally {
      setIsUploading(null);
    }
  };

  const handleConfirmPreview = async () => {
    if (!previewModal || isSavingPreview) return;
    const { category, categoryTitle, shed, date, workers, emData, dailyReport, monthlyReports } = previewModal;

    setIsSavingPreview(true);
    try {
      if (category === 'worker_master' && workers) {
        const workersWithShed = workers.map(w => ({ ...w, shed: w.shed || shed }));
        if (onWorkersUpdate) onWorkersUpdate(workersWithShed);
      } else if (category === 'machine_em' && emData) {
        if (onMachineEmUpdate) await onMachineEmUpdate(emData, 'KTTM');
      } else if (monthlyReports && monthlyReports.length > 0) {
        const withShed = monthlyReports.map(r => {
          const s = (r.shed || shed) as Shed;
          return {
            ...r,
            shed: s,
            entries: r.entries.map(e => ({ ...e, shed: s })),
            summaries: r.summaries.map(sm => ({ ...sm, shed: s }))
          };
        });

        const aggregatedEm: MachineEmData = {};
        withShed.forEach(r => {
          if (r.emData) {
            Object.entries(r.emData).forEach(([dateStr, machines]) => {
              aggregatedEm[dateStr] = { ...(aggregatedEm[dateStr] || {}), ...machines };
            });
          }
        });
        if (emData) {
          Object.entries(emData).forEach(([dateStr, machines]) => {
            aggregatedEm[dateStr] = { ...(aggregatedEm[dateStr] || {}), ...machines };
          });
        }
        if (Object.keys(aggregatedEm).length > 0 && onMachineEmUpdate) {
          await onMachineEmUpdate(aggregatedEm, shed);
        }

        onUploadSuccess(withShed);
      } else if (dailyReport) {
        if (emData && onMachineEmUpdate) {
          await onMachineEmUpdate(emData, shed);
        }
        const finalReport: DailyReport = {
          ...dailyReport,
          shed,
          date,
          entries: dailyReport.entries.map(e => ({ ...e, shed })),
          summaries: dailyReport.summaries.map(s => ({ ...s, shed })),
          emData: emData || dailyReport.emData
        };
        setPendingReports(prev => ({
          ...prev,
          [category]: finalReport
        }));
        onUploadSuccess(finalReport);
      }
      showToast('success', 'Successfully uploaded', `${categoryTitle} records saved successfully.`);
      setPreviewModal(null);
    } catch (err: any) {
      showToast('error', 'Files not uploaded', err?.message || 'Failed to commit extracted data.');
    } finally {
      setIsSavingPreview(false);
    }
  };

  const handleConfirmCurrentShedOnly = async () => {
    if (!previewModal || isSavingPreview) return;
    const { category, categoryTitle, shed, date, dailyReport, monthlyReports } = previewModal;

    setIsSavingPreview(true);
    try {
      const activeReport = monthlyReports
        ? monthlyReports.find(r => normalizeShed(r.shed) === normalizeShed(shed))
        : (dailyReport && (!dailyReport.shed || normalizeShed(dailyReport.shed) === normalizeShed(shed)) ? dailyReport : undefined);

      if (!activeReport || ((activeReport.entries?.length || 0) === 0 && (activeReport.summaries?.length || 0) === 0)) {
        showToast('error', 'No shed data found', `No ${shed} records exist in this uploaded file.`);
        return;
      }

      const finalReport: DailyReport = {
        ...activeReport,
        shed,
        date: activeReport.date || date,
        entries: (activeReport.entries || [])
          .filter(e => !e.shed || normalizeShed(e.shed) === normalizeShed(shed))
          .map(e => ({ ...e, shed })),
        summaries: (activeReport.summaries || [])
          .filter(s => !s.shed || normalizeShed(s.shed) === normalizeShed(shed))
          .map(s => ({ ...s, shed })),
        emData: activeReport.emData
      };

      if (finalReport.emData && onMachineEmUpdate) {
        await onMachineEmUpdate(finalReport.emData, shed);
      }

      setPendingReports(prev => ({
        ...prev,
        [category]: finalReport
      }));
      onUploadSuccess(finalReport);
      showToast('success', 'Successfully uploaded', `${categoryTitle} saved strictly for ${shed} only.`);
      setPreviewModal(null);
    } catch (err: any) {
      showToast('error', 'Files not uploaded', err?.message || 'Failed to commit extracted data for this shed.');
    } finally {
      setIsSavingPreview(false);
    }
  };

  const handleSaveAll = () => {
    const reports = Object.values(pendingReports) as DailyReport[];
    if (reports.length === 0) return;

    const mergedEntries = new Map<string, ProductionEntry>();
    const mergedSummaries = new Map<string, FrameDailySummary>();
    let totalTarget = 0;
    let totalActual = 0;

    const dailyReport = pendingReports['daily_report'];
    const breakageReport = pendingReports['breakage_report'];
    const incentiveReport = pendingReports['incentive_report'];

    if (dailyReport && dailyReport.entries) {
      totalTarget = dailyReport.totalProductionTarget;
      totalActual = dailyReport.totalProductionActual;
      
      dailyReport.entries.forEach(entry => {
        if (!entry.frameNo || !entry.shift) return;
        const key = `${entry.frameNo}-${entry.shift}`;
        mergedEntries.set(key, { ...entry });
      });

      if (dailyReport.summaries) {
        dailyReport.summaries.forEach(summary => {
          if (!summary.frameNo) return;
          mergedSummaries.set(summary.frameNo, { ...summary });
        });
      }
    }

    if (breakageReport && !Array.isArray(breakageReport)) {
      if (!dailyReport) {
        totalActual = breakageReport.totalProductionActual;
      }

      breakageReport.entries.forEach(entry => {
        const key = `${entry.frameNo}-${entry.shift}`;
        const existing = mergedEntries.get(key);
        if (existing) {
          mergedEntries.set(key, {
            ...existing,
            naturalEmt: entry.naturalEmt,
            doffEmt: entry.doffEmt,
            idlePercent: entry.idlePercent,
            worstPercent: entry.worstPercent,
            slipPercent: entry.slipPercent,
            ukg: entry.ukg,
            restartBreaks: entry.restartBreaks,
          });
        } else {
          mergedEntries.set(key, { ...entry });
        }
      });

      breakageReport.summaries.forEach(summary => {
        const existing = mergedSummaries.get(summary.frameNo);
        if (existing) {
          mergedSummaries.set(summary.frameNo, {
            ...existing,
            shiftNaturalEmt: summary.shiftNaturalEmt,
            shiftRestartBreaks: summary.shiftRestartBreaks,
            shiftDoffEmt: summary.shiftDoffEmt,
            shiftIdle: summary.shiftIdle,
            shiftWorst: summary.shiftWorst,
            shiftSlip: summary.shiftSlip,
            shiftUkg: summary.shiftUkg,
            shiftNoOfDoff: summary.shiftNoOfDoff,
            shiftAvgDoffTime: summary.shiftAvgDoffTime,
            shiftNoOfStop: summary.shiftNoOfStop,
            shiftNormalStopMin: summary.shiftNormalStopMin,
            shiftProductionKg: summary.shiftProductionKg,
            shiftUtilizationPinter: summary.shiftUtilizationPinter,
          });
        } else {
          mergedSummaries.set(summary.frameNo, { ...summary });
        }
      });
    }

    if (incentiveReport && !Array.isArray(incentiveReport)) {
      incentiveReport.entries.forEach(entry => {
        const key = `${entry.frameNo}-${entry.shift}`;
        const existing = mergedEntries.get(key);
        if (existing) {
          mergedEntries.set(key, {
            ...existing,
            incentiveAmount: entry.incentiveAmount,
            siderName: entry.siderName || existing.siderName,
            siderId: entry.siderId || existing.siderId,
            gpsActual: entry.gpsActual || existing.gpsActual,
            count: entry.count || existing.count
          });
        } else {
          mergedEntries.set(key, { ...entry });
        }
      });
    }

    const finalReport: DailyReport = {
      date: reports[0].date,
      shed: targetShed,
      entries: Array.from(mergedEntries.values()).map(e => ({ ...e, shed: targetShed })),
      summaries: Array.from(mergedSummaries.values()).map(s => ({ ...s, shed: targetShed })),
      totalProductionTarget: totalTarget,
      totalProductionActual: totalActual
    };

    try {
      onUploadSuccess(finalReport);
      setPendingReports({});
      showToast('success', 'Successfully uploaded', 'All pending statements committed successfully.');
    } catch (err: any) {
      showToast('error', 'Files not uploaded', err?.message || 'Failed to save pending statements.');
    }
  };

  const isKttmShed = normalizeShed(targetShed) === 'KTTM';
  const uploadCategories = [
    { id: 'daily_report', title: 'Production Statement', icon: FileUp, color: 'text-emerald-500' },
    ...(isKttmShed ? [{ id: 'machine_em', title: 'Machine EM Data (KTTM)', icon: FileCheck, color: 'text-blue-500' }] : []),
    { id: 'worker_master', title: 'Worker Master Update', icon: Contact, color: 'text-rose-500' },
  ];

  const getReportSummaries = (report?: DailyReport | null): FrameDailySummary[] => {
    if (!report) return [];
    if (report.summaries && report.summaries.length > 0) {
      return report.summaries;
    }
    if (!report.entries || report.entries.length === 0) return [];

    const frameMap = new Map<string, FrameDailySummary>();
    report.entries.forEach(e => {
      let s = frameMap.get(e.frameNo);
      if (!s) {
        s = {
          frameNo: e.frameNo,
          count: e.count || '—',
          stdGps: e.gpsTarget || 0,
          targetProd: 0,
          actualProd: 0,
          shiftGps: { I: 0, II: 0, III: 0 },
          avgGps: 0,
          shiftUtil: { I: 0, II: 0, III: 0 },
          avgUtil: 0,
          shiftNaturalEmt: { I: 0, II: 0, III: 0 },
          shiftRestartBreaks: { I: 0, II: 0, III: 0 },
          shiftDoffEmt: { I: 0, II: 0, III: 0 },
          shiftIdle: { I: 0, II: 0, III: 0 },
          shiftWorst: { I: 0, II: 0, III: 0 },
          shiftSlip: { I: 0, II: 0, III: 0 },
          shiftUkg: { I: 0, II: 0, III: 0 },
          shiftNoOfDoff: { I: 0, II: 0, III: 0 },
          shiftAvgDoffTime: { I: 0, II: 0, III: 0 },
          shiftNoOfStop: { I: 0, II: 0, III: 0 },
          shiftNormalStopMin: { I: 0, II: 0, III: 0 },
          shiftProductionKg: { I: 0, II: 0, III: 0 },
          shiftUtilizationPinter: { I: 0, II: 0, III: 0 },
          shed: report.shed
        };
        frameMap.set(e.frameNo, s);
      }
      s.targetProd += (e.productionTarget || 0);
      s.actualProd += (e.productionActual || 0);
      const sh = String(e.shift || '').trim().toUpperCase();
      if (sh === 'I' || sh === '1' || sh === 'SHIFT 1' || sh === 'SHIFT I') {
        s.shiftProductionKg.I = e.productionActual || 0;
        s.shiftGps.I = e.gpsActual || 0;
        s.shiftUtil.I = e.utility || 0;
      } else if (sh === 'II' || sh === '2' || sh === 'SHIFT 2' || sh === 'SHIFT II') {
        s.shiftProductionKg.II = e.productionActual || 0;
        s.shiftGps.II = e.gpsActual || 0;
        s.shiftUtil.II = e.utility || 0;
      } else if (sh === 'III' || sh === '3' || sh === 'SHIFT 3' || sh === 'SHIFT III') {
        s.shiftProductionKg.III = e.productionActual || 0;
        s.shiftGps.III = e.gpsActual || 0;
        s.shiftUtil.III = e.utility || 0;
      }
    });

    frameMap.forEach(s => {
      const gpsVals = [s.shiftGps.I, s.shiftGps.II, s.shiftGps.III].filter(v => v > 0);
      s.avgGps = gpsVals.length > 0 ? Number((gpsVals.reduce((a, b) => a + b, 0) / gpsVals.length).toFixed(1)) : 0;
      const utilVals = [s.shiftUtil.I, s.shiftUtil.II, s.shiftUtil.III].filter(v => v > 0);
      s.avgUtil = utilVals.length > 0 ? Number((utilVals.reduce((a, b) => a + b, 0) / utilVals.length).toFixed(1)) : 0;
    });

    return Array.from(frameMap.values());
  };

  const renderModalKpis = (modal: ExtractedPreview) => {
    // 1. Daily Report (Production Statement) - Show KPIs for the ACTIVE SHED
    if (modal.category === 'daily_report') {
      const activeRep = modal.monthlyReports
        ? (modal.monthlyReports.find(r => normalizeShed(r.shed) === normalizeShed(modal.shed)) || modal.monthlyReports[0])
        : modal.dailyReport;

      const distinctSheds = modal.monthlyReports
        ? (Array.from(new Set(modal.monthlyReports.map(r => r.shed))).filter(Boolean) as Shed[])
        : [modal.shed];

      const summaries = getReportSummaries(activeRep);
      const targetKg = activeRep?.totalProductionTarget || summaries.reduce((s, r) => s + (r.targetProd || 0), 0);
      const actualKg = activeRep?.totalProductionActual || summaries.reduce((s, r) => s + (r.actualProd || 0), 0);
      const eff = targetKg > 0 ? (actualKg / targetKg) * 100 : (actualKg > 0 ? 100 : 0);
      const avgGps = summaries.length > 0
        ? summaries.reduce((a, b) => a + (b.avgGps || 0), 0) / summaries.length
        : 0;

      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-white p-2.5 rounded-xl border border-stone-200">
              <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
                Target Prod ({modal.shed})
              </span>
              <span className="text-sm font-black text-stone-800 font-mono">{targetKg.toFixed(1)} Kg</span>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-stone-200">
              <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
                Actual Prod ({modal.shed})
              </span>
              <span className="text-sm font-black text-emerald-600 font-mono">{actualKg.toFixed(1)} Kg</span>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-stone-200">
              <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
                Efficiency ({modal.shed})
              </span>
              <span className="text-sm font-black text-stone-900 font-mono">{eff.toFixed(1)}%</span>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-stone-200">
              <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">
                Avg GPSS / Frames
              </span>
              <span className="text-sm font-black text-stone-900 font-mono">
                {avgGps.toFixed(1)} <span className="text-[10px] text-stone-400 font-sans">({summaries.length} M/C)</span>
              </span>
            </div>
          </div>

          {distinctSheds.length > 1 && (
            <div className="bg-emerald-50/90 border border-emerald-200/90 px-3.5 py-2 rounded-xl flex items-center justify-between text-xs text-emerald-950 font-bold">
              <span>
                📁 Multi-Shed File: Extracted {distinctSheds.length} Sheds ({distinctSheds.join(', ')}). Switch sheds using the buttons above to view each shed.
              </span>
              <span className="bg-emerald-600 text-white px-2 py-0.5 rounded-lg text-[10px] uppercase tracking-wider font-black">
                {summaries.length} Frames in {modal.shed}
              </span>
            </div>
          )}

          {modal.emData && Object.keys(modal.emData).length > 0 && (
            <div className="bg-blue-50 border border-blue-200 px-3.5 py-2 rounded-xl flex items-center justify-between text-xs text-blue-900 font-bold">
              <span>⚡ Machine EM Included: {Object.keys(modal.emData[Object.keys(modal.emData)[0]] || {}).length} Machines with Shift I, II, III EM values</span>
              <span className="bg-blue-600 text-white px-2 py-0.5 rounded text-[10px] uppercase tracking-wider">Sync Ready</span>
            </div>
          )}
        </div>
      );
    }

    if (modal.monthlyReports && modal.monthlyReports.length > 0) {
      const reports = modal.monthlyReports;
      const totalTarget = reports.reduce((sum, r) => sum + (r.totalProductionTarget || 0), 0);
      const totalActual = reports.reduce((sum, r) => sum + (r.totalProductionActual || 0), 0);
      const eff = totalTarget > 0 ? (totalActual / totalTarget) * 100 : 0;
      const distinctSheds = Array.from(new Set(reports.map(r => r.shed))).filter(Boolean);
      const totalFrames = reports.reduce((sum, r) => sum + (r.summaries?.length || 0), 0);

      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Total Target Prod</span>
            <span className="text-sm font-black text-stone-800 font-mono">{totalTarget.toFixed(1)} Kg</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Total Actual Prod</span>
            <span className="text-sm font-black text-emerald-600 font-mono">{totalActual.toFixed(1)} Kg</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Overall Efficiency</span>
            <span className="text-sm font-black text-stone-900 font-mono">{eff.toFixed(1)}%</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Detected Scope</span>
            <span className="text-sm font-black text-stone-900 font-mono">{distinctSheds.length} Sheds <span className="text-[10px] text-stone-400 font-sans">({totalFrames} M/C)</span></span>
          </div>
          {modal.emData && Object.keys(modal.emData).length > 0 && (
            <div className="col-span-2 sm:col-span-4 bg-blue-50 border border-blue-200 p-2.5 rounded-xl flex items-center justify-between text-xs text-blue-900 font-bold">
              <span>⚡ Machine EM Included for {distinctSheds.join(', ')}: Shift I, II, III EM values ready</span>
              <span className="bg-blue-600 text-white px-2 py-0.5 rounded text-[10px] uppercase tracking-wider">Sync Ready</span>
            </div>
          )}
        </div>
      );
    }

    if (modal.category === 'incentive_report') {
      const entries = modal.incentiveEntries || [];
      const totalAmount = entries.reduce((sum, e) => sum + (e.incentiveAmount || 0), 0);
      const uniqueSiders = new Set(entries.map(e => e.siderName || e.siderId).filter(Boolean)).size;
      const maxPayout = entries.length > 0 ? Math.max(...entries.map(e => e.incentiveAmount || 0)) : 0;

      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Total Incentive</span>
            <span className="text-sm font-black text-amber-600 font-mono">₹{totalAmount.toLocaleString()}</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Total Allocations</span>
            <span className="text-sm font-black text-stone-800 font-mono">{entries.length} Rows</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Siders Identified</span>
            <span className="text-sm font-black text-stone-800 font-mono">{uniqueSiders} Operators</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Top Incentive</span>
            <span className="text-sm font-black text-stone-800 font-mono">₹{maxPayout}</span>
          </div>
        </div>
      );
    }

    if (modal.category === 'machine_em' && modal.emData) {
      const dates = Object.keys(modal.emData);
      const machineSet = new Set<string>();
      let totalPoints = 0;
      let sumEm = 0;

      Object.values(modal.emData).forEach(mMap => {
        Object.entries(mMap).forEach(([mName, shifts]) => {
          machineSet.add(mName);
          Object.values(shifts).forEach(val => {
            if (typeof val === 'number') {
              totalPoints++;
              sumEm += val;
            }
          });
        });
      });

      const avgEm = totalPoints > 0 ? sumEm / totalPoints : 0;

      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Machines Logged</span>
            <span className="text-sm font-black text-blue-600 font-mono">{machineSet.size} Machines</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Total Shift Points</span>
            <span className="text-sm font-black text-stone-800 font-mono">{totalPoints} Values</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Average EM</span>
            <span className="text-sm font-black text-stone-800 font-mono">{Number(avgEm.toFixed(2))}</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Dates In File</span>
            <span className="text-sm font-black text-stone-800 font-mono">{dates.length} Days</span>
          </div>
        </div>
      );
    }

    if (modal.category === 'worker_master' && modal.workers) {
      const workers = modal.workers;
      const withTNo = workers.filter(w => w.tNo && !w.tNo.startsWith('T-100')).length;

      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Total Workers</span>
            <span className="text-sm font-black text-rose-600 font-mono">{workers.length} Operators</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Verified Ticket Nos</span>
            <span className="text-sm font-black text-stone-800 font-mono">{withTNo} Siders</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Target Registry</span>
            <span className="text-sm font-black text-stone-800 font-mono">Master Database</span>
          </div>
          <div className="bg-white p-2.5 rounded-xl border border-stone-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 block">Assigned Shed</span>
            <span className="text-sm font-black text-emerald-600 font-mono">{modal.shed}</span>
          </div>
        </div>
      );
    }

    return null;
  };

  const renderModalTable = (modal: ExtractedPreview) => {
    // 1. Production Statement (daily_report) - Show extracted frame data for the selected shed!
    if (modal.category === 'daily_report') {
      const activeReport = modal.monthlyReports
        ? (modal.monthlyReports.find(r => normalizeShed(r.shed) === normalizeShed(modal.shed)) || modal.monthlyReports[0])
        : modal.dailyReport;

      const summaries = getReportSummaries(activeReport);

      if (!activeReport || summaries.length === 0) {
        const detectedSheds = modal.monthlyReports
          ? Array.from(new Set(modal.monthlyReports.map(r => r.shed))).filter(Boolean)
          : [modal.shed];
        return (
          <div className="p-8 text-center bg-stone-50 rounded-2xl border border-stone-200">
            <AlertTriangle size={28} className="mx-auto text-amber-500 mb-2" />
            <h4 className="text-sm font-black text-stone-900 uppercase tracking-tight">
              No Extracted Telemetry for {modal.shed}
            </h4>
            <p className="text-xs text-stone-500 mt-1">
              The uploaded file does not contain a production statement section for {modal.shed}.
            </p>
            {detectedSheds.length > 0 && (
              <p className="text-xs text-emerald-700 font-bold mt-2">
                Available sheds in file: {detectedSheds.join(', ')} (click tabs above to switch).
              </p>
            )}
          </div>
        );
      }

      const totalTarget = activeReport.totalProductionTarget || summaries.reduce((s, r) => s + (r.targetProd || 0), 0);
      const totalAchieved = activeReport.totalProductionActual || summaries.reduce((s, r) => s + (r.actualProd || 0), 0);
      const totalShiftI = summaries.reduce((s, r) => s + (r.shiftProductionKg?.I || 0), 0);
      const totalShiftII = summaries.reduce((s, r) => s + (r.shiftProductionKg?.II || 0), 0);
      const totalShiftIII = summaries.reduce((s, r) => s + (r.shiftProductionKg?.III || 0), 0);
      const avgGpsAll = summaries.length > 0 ? summaries.reduce((a, b) => a + (b.avgGps || 0), 0) / summaries.length : 0;
      const avgUtilAll = summaries.length > 0 ? summaries.reduce((a, b) => a + (b.avgUtil || 0), 0) / summaries.length : 0;

      return (
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-stone-100/90 text-stone-600 font-black text-[10px] uppercase tracking-wider sticky top-0 z-10 border-b border-stone-200">
              <th className="py-2.5 px-3">Frame</th>
              <th className="py-2.5 px-3">Count</th>
              <th className="py-2.5 px-3 text-right">STD GPS</th>
              <th className="py-2.5 px-3 text-right">Target (Kg)</th>
              <th className="py-2.5 px-3 text-right">Shift I</th>
              <th className="py-2.5 px-3 text-right">Shift II</th>
              <th className="py-2.5 px-3 text-right">Shift III</th>
              <th className="py-2.5 px-3 text-right font-black text-emerald-800">Total Ach</th>
              <th className="py-2.5 px-3 text-right">GPS I</th>
              <th className="py-2.5 px-3 text-right">GPS II</th>
              <th className="py-2.5 px-3 text-right">GPS III</th>
              <th className="py-2.5 px-3 text-right font-bold text-stone-900">Avg GPS</th>
              <th className="py-2.5 px-3 text-right">U% I</th>
              <th className="py-2.5 px-3 text-right">U% II</th>
              <th className="py-2.5 px-3 text-right">U% III</th>
              <th className="py-2.5 px-3 text-right font-bold text-stone-900">Avg U%</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {summaries.map((s, idx) => (
              <tr key={s.frameNo || idx} className="hover:bg-emerald-50/40 transition-colors font-medium">
                <td className="py-2 px-3 font-black text-stone-900">{s.frameNo}</td>
                <td className="py-2 px-3 text-stone-700">{s.count || '—'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.stdGps?.toFixed(1) || '0.0'}</td>
                <td className="py-2 px-3 text-right font-mono font-bold text-stone-700">{s.targetProd?.toFixed(1) || '0.0'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftProductionKg?.I?.toFixed(1) || '—'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftProductionKg?.II?.toFixed(1) || '—'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftProductionKg?.III?.toFixed(1) || '—'}</td>
                <td className="py-2 px-3 text-right font-mono font-black text-emerald-700">{s.actualProd?.toFixed(1) || '0.0'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftGps?.I?.toFixed(1) || '—'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftGps?.II?.toFixed(1) || '—'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftGps?.III?.toFixed(1) || '—'}</td>
                <td className="py-2 px-3 text-right font-mono font-bold text-stone-900">{s.avgGps?.toFixed(1) || '—'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftUtil?.I ? `${s.shiftUtil.I.toFixed(1)}%` : '—'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftUtil?.II ? `${s.shiftUtil.II.toFixed(1)}%` : '—'}</td>
                <td className="py-2 px-3 text-right font-mono text-stone-600">{s.shiftUtil?.III ? `${s.shiftUtil.III.toFixed(1)}%` : '—'}</td>
                <td className="py-2 px-3 text-right font-mono font-bold text-stone-900">{s.avgUtil ? `${s.avgUtil.toFixed(1)}%` : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-stone-900 text-white font-black text-xs z-10">
            <tr>
              <td className="py-2.5 px-3 uppercase tracking-wider" colSpan={3}>
                Total ({summaries.length} M/C - {modal.shed})
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                {totalTarget.toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-stone-300">
                {totalShiftI.toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-stone-300">
                {totalShiftII.toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-stone-300">
                {totalShiftIII.toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                {totalAchieved.toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-stone-400" colSpan={3}>—</td>
              <td className="py-2.5 px-3 text-right font-mono text-white">
                {avgGpsAll.toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-stone-400" colSpan={3}>—</td>
              <td className="py-2.5 px-3 text-right font-mono text-white">
                {avgUtilAll.toFixed(1)}%
              </td>
            </tr>
          </tfoot>
        </table>
      );
    }

    // 2. Multi-Day / Monthly Reports (for other report categories)
    if (modal.monthlyReports && modal.monthlyReports.length > 0) {
      return (
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-stone-100/90 text-stone-600 font-black text-[10px] uppercase tracking-wider sticky top-0 z-10 border-b border-stone-200">
              <th className="py-2.5 px-3">#</th>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3">Shed</th>
              <th className="py-2.5 px-3 text-right">Target Prod (Kg)</th>
              <th className="py-2.5 px-3 text-right text-emerald-800">Actual Prod (Kg)</th>
              <th className="py-2.5 px-3 text-right">Efficiency %</th>
              <th className="py-2.5 px-3 text-right">Frames</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {modal.monthlyReports.map((r, i) => {
              const eff = r.totalProductionTarget > 0 ? (r.totalProductionActual / r.totalProductionTarget) * 100 : 0;
              return (
                <tr key={i} className="hover:bg-emerald-50/40 transition-colors">
                  <td className="py-2 px-3 text-stone-400 font-mono">{i + 1}</td>
                  <td className="py-2 px-3 font-bold text-stone-900">{r.date}</td>
                  <td className="py-2 px-3 font-bold text-emerald-700">{r.shed || modal.shed}</td>
                  <td className="py-2 px-3 text-right font-mono text-stone-700">{r.totalProductionTarget.toFixed(1)}</td>
                  <td className="py-2 px-3 text-right font-mono font-black text-emerald-700">{r.totalProductionActual.toFixed(1)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-stone-800">{eff.toFixed(1)}%</td>
                  <td className="py-2 px-3 text-right font-mono text-stone-600">{r.summaries.length}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 bg-stone-900 text-white font-black text-xs z-10">
            <tr>
              <td className="py-2.5 px-3 uppercase tracking-wider" colSpan={3}>
                Total ({modal.monthlyReports.length} Days)
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                {modal.monthlyReports.reduce((s, r) => s + r.totalProductionTarget, 0).toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                {modal.monthlyReports.reduce((s, r) => s + r.totalProductionActual, 0).toFixed(1)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono text-white" colSpan={2}>—</td>
            </tr>
          </tfoot>
        </table>
      );
    }

    // 3. Incentive Sheet Entries
    if (modal.category === 'incentive_report') {
      const entries = modal.incentiveEntries || [];
      return (
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-stone-100/90 text-stone-600 font-black text-[10px] uppercase tracking-wider sticky top-0 z-10 border-b border-stone-200">
              <th className="py-2.5 px-4">#</th>
              <th className="py-2.5 px-4">T.No</th>
              <th className="py-2.5 px-4">Worker / Sider Name</th>
              <th className="py-2.5 px-4">Machine</th>
              <th className="py-2.5 px-4">Shift</th>
              <th className="py-2.5 px-4">Count</th>
              <th className="py-2.5 px-4 text-right">GPSS</th>
              <th className="py-2.5 px-4 text-right font-black text-amber-700">Incentive Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {entries.map((e, idx) => (
              <tr key={idx} className="hover:bg-amber-50/40 transition-colors font-medium">
                <td className="py-2 px-4 text-stone-400 font-mono">{idx + 1}</td>
                <td className="py-2 px-4 font-mono font-bold text-stone-900">{e.siderId || '—'}</td>
                <td className="py-2 px-4 font-black text-stone-800">{e.siderName || 'Unassigned'}</td>
                <td className="py-2 px-4 font-bold text-stone-700">{e.frameNo || '—'}</td>
                <td className="py-2 px-4">
                  <span className="px-2 py-0.5 rounded-md bg-stone-100 font-bold text-stone-700 text-[11px]">
                    Shift {e.shift}
                  </span>
                </td>
                <td className="py-2 px-4 text-stone-600">{e.count || '—'}</td>
                <td className="py-2 px-4 text-right font-mono text-stone-700">{e.gpsActual ? e.gpsActual.toFixed(1) : '—'}</td>
                <td className="py-2 px-4 text-right font-mono font-black text-amber-600">
                  ₹{(e.incentiveAmount || 0).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-stone-900 text-white font-black text-xs z-10">
            <tr>
              <td className="py-2.5 px-4 uppercase tracking-wider" colSpan={7}>
                Total Incentive ({entries.length} Records)
              </td>
              <td className="py-2.5 px-4 text-right font-mono text-amber-300 text-sm">
                ₹{entries.reduce((sum, e) => sum + (e.incentiveAmount || 0), 0).toLocaleString()}
              </td>
            </tr>
          </tfoot>
        </table>
      );
    }

    // 4. Machine EM Update (grouped date by date, exact unrounded EM values without %)
    if (modal.category === 'machine_em' && modal.emData) {
      const sortedDates = Object.keys(modal.emData).sort((a, b) => {
        const pa = parseUniversalDateParts(a);
        const pb = parseUniversalDateParts(b);
        if (pa && pb) {
          return new Date(pa.year, pa.month - 1, pa.day).getTime() - new Date(pb.year, pb.month - 1, pb.day).getTime();
        }
        return a.localeCompare(b);
      });

      const emRows: { date: string; machine: string; s1: number | null; s2: number | null; s3: number | null; avg: number | null }[] = [];
      sortedDates.forEach(dStr => {
        const machines = modal.emData![dStr] || {};
        Object.entries(machines)
          .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
          .forEach(([mName, shifts]) => {
            const s1 = shifts['1'] !== undefined ? shifts['1'] : null;
            const s2 = shifts['2'] !== undefined ? shifts['2'] : null;
            const s3 = shifts['3'] !== undefined ? shifts['3'] : null;
            const vals = [s1, s2, s3].filter((v): v is number => v !== null);
            const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
            emRows.push({ date: dStr, machine: mName, s1, s2, s3, avg });
          });
      });

      return (
        <div className="space-y-5 p-3">
          {sortedDates.map(dStr => {
            const dateRows = emRows.filter(r => r.date === dStr);
            const dateAvg = dateRows.length > 0
              ? Number((dateRows.reduce((sum, r) => sum + (r.avg || 0), 0) / dateRows.length).toFixed(2))
              : null;
            return (
              <div key={dStr} className="border border-stone-200 rounded-xl overflow-hidden bg-white shadow-2xs">
                <div className="bg-blue-50/80 border-b border-blue-200 px-4 py-2 flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-blue-900">
                    Date: {dStr}
                  </span>
                  <span className="text-[11px] font-bold text-blue-700 font-mono">
                    {dateRows.length} Machines · Avg EM: {dateAvg !== null ? dateAvg : '—'}
                  </span>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-100/90 text-stone-600 font-black text-[10px] uppercase tracking-wider border-b border-stone-200">
                      <th className="py-2 px-4">#</th>
                      <th className="py-2 px-4">Machine</th>
                      <th className="py-2 px-4 text-right">Shift 1 EM</th>
                      <th className="py-2 px-4 text-right">Shift 2 EM</th>
                      <th className="py-2 px-4 text-right">Shift 3 EM</th>
                      <th className="py-2 px-4 text-right font-black text-blue-700">Machine Avg EM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {dateRows.map((r, idx) => (
                      <tr key={`${dStr}-${r.machine}-${idx}`} className="hover:bg-blue-50/40 transition-colors font-medium">
                        <td className="py-2 px-4 text-stone-400 font-mono">{idx + 1}</td>
                        <td className="py-2 px-4 font-black text-stone-900">{r.machine}</td>
                        <td className="py-2 px-4 text-right font-mono text-stone-700">{r.s1 !== null ? r.s1 : '—'}</td>
                        <td className="py-2 px-4 text-right font-mono text-stone-700">{r.s2 !== null ? r.s2 : '—'}</td>
                        <td className="py-2 px-4 text-right font-mono text-stone-700">{r.s3 !== null ? r.s3 : '—'}</td>
                        <td className="py-2 px-4 text-right font-mono font-black text-blue-600">
                          {r.avg !== null ? Number(r.avg.toFixed(2)) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      );
    }

    // 5. Worker Master Update
    if (modal.category === 'worker_master' && modal.workers) {
      return (
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-stone-100/90 text-stone-600 font-black text-[10px] uppercase tracking-wider sticky top-0 z-10 border-b border-stone-200">
              <th className="py-2.5 px-4">#</th>
              <th className="py-2.5 px-4">Photo</th>
              <th className="py-2.5 px-4">Ticket No (T.No)</th>
              <th className="py-2.5 px-4">Worker / Operator Name</th>
              <th className="py-2.5 px-4">System ID</th>
              <th className="py-2.5 px-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {modal.workers.map((w, idx) => (
              <tr key={w.id || idx} className="hover:bg-rose-50/40 transition-colors font-medium">
                <td className="py-2 px-4 text-stone-400 font-mono">{idx + 1}</td>
                <td className="py-2 px-4">
                  <div className="w-7 h-7 rounded-full bg-stone-100 border border-stone-200 overflow-hidden flex items-center justify-center">
                    {w.photoUrl && !w.photoUrl.includes('picsum.photos') ? (
                      <img src={w.photoUrl} alt={w.name} className="w-full h-full object-cover" />
                    ) : (
                      <img src="/scm-emblem.png" alt="Pending" className="w-full h-full object-contain p-0.5 bg-white" />
                    )}
                  </div>
                </td>
                <td className="py-2 px-4 font-mono font-black text-stone-900">{w.tNo || '—'}</td>
                <td className="py-2 px-4 font-bold text-stone-800">{w.name}</td>
                <td className="py-2 px-4 font-mono text-stone-500 text-[11px]">{w.id}</td>
                <td className="py-2 px-4 text-right">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                    Active
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-stone-900 text-white font-black text-xs z-10">
            <tr>
              <td className="py-2.5 px-4 uppercase tracking-wider" colSpan={5}>
                Total Workers ({modal.workers.length} Operators)
              </td>
              <td className="py-2.5 px-4 text-right font-mono text-emerald-300">
                Ready
              </td>
            </tr>
          </tfoot>
        </table>
      );
    }

    return null;
  };

  return (
    <div className="w-full mt-2 space-y-5 relative">
      {/* Top-Right Notification Message Toast */}
      {toast && (
        <div className="fixed top-5 right-5 z-[99999] max-w-sm w-full animate-in slide-in-from-top-3 fade-in duration-300">
          <div className={cn(
            "p-4 rounded-2xl shadow-2xl border flex items-start gap-3 backdrop-blur-md",
            toast.type === 'success' ? "bg-emerald-950/95 border-emerald-500/50 text-white" :
            toast.type === 'warning' ? "bg-amber-950/95 border-amber-500/50 text-white" :
            "bg-rose-950/95 border-rose-500/50 text-white"
          )}>
            <div className={cn(
              "w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5",
              toast.type === 'success' ? "bg-emerald-500/20 text-emerald-400" :
              toast.type === 'warning' ? "bg-amber-500/20 text-amber-400" :
              "bg-rose-500/20 text-rose-400"
            )}>
              {toast.type === 'success' ? <CheckCircle2 size={18} /> :
               toast.type === 'warning' ? <AlertTriangle size={18} /> :
               <AlertCircle size={18} />}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-black uppercase tracking-wider">{toast.title}</h4>
              {toast.message && (
                <p className="text-xs text-stone-300 font-medium mt-0.5 leading-relaxed">{toast.message}</p>
              )}
            </div>
            <button
              onClick={() => setToast(null)}
              className="text-stone-400 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Header & Date Picker */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-stone-900 uppercase tracking-tight">Data Ingestion Center</h2>
          <p className="text-[11px] font-bold text-stone-400 uppercase tracking-wider mt-0.5">Unified Production Telemetry Log</p>
        </div>
        <div className="flex items-center gap-3">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-stone-400 mb-1">Sider Assigned Date</label>
            <CalendarDatePicker
              value={selectedDate}
              onChange={(_, iso) => setSelectedDate(iso || selectedDate)}
            />
          </div>
        </div>
      </div>

      {/* Upload Cards Grid with properly aligned buttons - Fills container */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 w-full">
        {uploadCategories.map((cat) => (
          <div
            key={cat.id}
            className={cn(
              "bg-white p-7 sm:p-9 rounded-[2rem] border-2 shadow-xs transition-all group relative overflow-hidden flex flex-col justify-between min-h-[300px]",
              pendingReports[cat.id] ? "border-emerald-500 bg-emerald-50/15 ring-2 ring-emerald-500/20" : "border-stone-200 hover:border-stone-300 hover:shadow-md"
            )}
          >
            <div className="flex-1 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <div className={cn(
                  "w-14 h-14 rounded-2xl flex items-center justify-center group-hover:scale-105 transition-transform shrink-0 shadow-xs",
                  pendingReports[cat.id] ? "bg-emerald-100 text-emerald-600" : "bg-stone-50 " + cat.color
                )}>
                  {pendingReports[cat.id] ? <FileCheck size={26} /> : <cat.icon size={26} />}
                </div>

                <button 
                  onClick={() => downloadTemplate(
                    cat.id === 'daily_report' ? 'daily_report' : cat.id === 'machine_em' ? 'em' : 'worker'
                  )}
                  className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 rounded-xl border border-emerald-200/80 transition-colors cursor-pointer shadow-2xs"
                  title={`Download sample template for ${cat.title}`}
                >
                  <Download size={14} />
                  Template
                </button>
              </div>

              <div className="mb-2.5">
                <h3 className="text-xl sm:text-2xl font-black text-stone-900 uppercase tracking-tight flex items-center gap-3">
                  <span>{cat.title}</span>
                  {pendingReports[cat.id] && <span className="text-[10px] bg-emerald-500 text-white px-2.5 py-1 rounded-full font-black tracking-widest">READY</span>}
                </h3>
              </div>

              <p className="text-sm text-stone-500 font-medium leading-relaxed flex-1 mb-6">
                {cat.id === 'daily_report' 
                  ? 'Upload all sheds Daily Production Statement (Shed 1, Shed 2, Shed 3, KTTM) for telemetry, GPS, and production totals.' 
                  : cat.id === 'machine_em'
                  ? 'Upload Machine EM (End Mending) Excel sheet to sync shift-wise EM values across frames.'
                  : 'Upload employee registry to sync names and ticket numbers.'}
              </p>
            </div>
            
            <div className="relative mt-auto pt-4 border-t border-stone-100">
              <input 
                type="file" 
                className="absolute inset-0 opacity-0 cursor-pointer z-10" 
                accept=".xlsx, .xls, .csv" 
                onChange={(e) => handleFileUpload(e, cat.id)}
                disabled={!!isUploading}
              />
              <button className={cn(
                "w-full py-4 rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2.5 shadow-xs",
                isUploading === cat.id ? "bg-stone-100 text-stone-400" : 
                pendingReports[cat.id] ? "bg-emerald-600 hover:bg-emerald-700 text-white" :
                "bg-stone-900 text-stone-50 hover:bg-stone-800 active:scale-[0.99]"
              )}>
                {isUploading === cat.id ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    Processing...
                  </>
                ) : pendingReports[cat.id] ? (
                  <>
                    <FileCheck size={16} />
                    REPLACE FILE
                  </>
                ) : (
                  <>
                    <Upload size={16} />
                    Upload Excel Sheet
                  </>
                )}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* SAVE ACTION BAR */}
      {Object.keys(pendingReports).length > 0 && (
        <motion.div 
          initial={{ y: 50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="bg-emerald-600 p-8 rounded-[3rem] flex flex-col md:flex-row items-center justify-between gap-6 shadow-2xl shadow-emerald-200 border-b-8 border-emerald-700"
        >
          <div className="flex items-center gap-4 text-white">
            <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center">
              <FileUp size={24} />
            </div>
            <div>
              <h3 className="text-lg font-black uppercase tracking-tight">Ready for Final Sync</h3>
              <p className="text-xs text-emerald-100/60 font-bold uppercase tracking-widest leading-relaxed">
                {Object.keys(pendingReports).length} Report(s) prepared for {pendingReports[Object.keys(pendingReports)[0]].date} ({targetShed})
              </p>
            </div>
          </div>
          <button
            onClick={handleSaveAll}
            className="w-full md:w-auto px-12 py-5 bg-stone-900 text-white hover:bg-black rounded-2xl text-[12px] font-black uppercase tracking-[0.3em] transition-all flex items-center justify-center gap-3 cursor-pointer"
          >
            <Upload size={18} className="text-emerald-400" />
            COMMIT & SAVE DATA
          </button>
        </motion.div>
      )}

      {/* Leave Announcement & Factory Holiday Registry */}
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-stone-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
              <Calendar size={20} className="text-amber-600" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-stone-900 uppercase tracking-tight">
                Leave Announcement &amp; Factory Holiday Registry
              </h3>
              <p className="text-xs text-stone-500 font-bold mt-0.5">
                Record factory leave announcements or maintenance days with zero production
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <span className="px-3 py-1 bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-black uppercase tracking-wider">
              {leaveDates.length} Leave Dates Marked
            </span>
            {leaveDates.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllLeaves}
                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-[11px] font-black uppercase tracking-wider cursor-pointer transition-all"
                title="Clear all marked leave announcements"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {/* Date Picker & Mark/Delete Leave Button */}
          <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-3">
            <label className="block text-[10px] font-black uppercase tracking-wider text-stone-500">
              1. Leave Announcement Date Entry &amp; Removal
            </label>
            {(() => {
              let formattedDate = '';
              if (leaveSelectedDate) {
                const parts = leaveSelectedDate.split('-');
                if (parts.length === 3) {
                  formattedDate = `${parts[2]}/${parts[1]}/${parts[0]}`;
                }
              }
              const isMarked = formattedDate ? leaveDates.includes(formattedDate) : false;

              return (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="date"
                      value={leaveSelectedDate}
                      onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch {} }}
                      onChange={(e) => setLeaveSelectedDate(e.target.value)}
                      className="flex-1 min-w-[150px] bg-white border border-stone-300 rounded-xl px-3.5 py-2.5 text-xs font-bold text-stone-800 outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 cursor-pointer"
                    />
                    {isMarked ? (
                      <button
                        type="button"
                        onClick={() => {
                          handleRemoveLeave(formattedDate);
                          setLeaveSelectedDate('');
                        }}
                        className="flex items-center gap-1.5 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
                        title={`Delete ${formattedDate} from Leave dates`}
                      >
                        <Trash2 size={13} />
                        Delete Leave Date
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleMarkLeave}
                        disabled={!leaveSelectedDate}
                        className={cn(
                          "px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-xs whitespace-nowrap",
                          leaveSelectedDate
                            ? "bg-amber-600 hover:bg-amber-700 text-white cursor-pointer active:scale-95"
                            : "bg-stone-200 text-stone-400 cursor-not-allowed"
                        )}
                      >
                        Mark as Leave
                      </button>
                    )}
                  </div>
                  {isMarked ? (
                    <div className="flex items-center justify-between p-2.5 bg-rose-50 rounded-xl border border-rose-200 text-xs">
                      <span className="font-bold text-rose-900">
                        Date <strong className="font-mono">{formattedDate}</strong> is marked as Leave.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleRemoveLeave(formattedDate);
                          setLeaveSelectedDate('');
                        }}
                        className="text-[10px] font-black uppercase px-2.5 py-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer flex items-center gap-1"
                      >
                        <Trash2 size={11} /> Delete
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-stone-400 font-medium">
                      Select date from calendar. Click &apos;Delete Leave Date&apos; to remove a marked leave, or &apos;Mark as Leave&apos; to register.
                    </p>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Dropdown & Quick Delete List for leave dates */}
          <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-[10px] font-black uppercase tracking-wider text-stone-500">
                2. Marked Leave Announcements
              </label>
              {leaveDates.length > 0 && (
                <span className="text-[10px] font-bold text-emerald-700">
                  {leaveDates.length} recorded
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedLeaveFilter}
                onChange={(e) => setSelectedLeaveFilter(e.target.value)}
                className="flex-1 bg-white border border-stone-300 rounded-xl px-3.5 py-2.5 text-xs font-bold text-stone-800 outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 cursor-pointer"
              >
                <option value="">
                  {leaveDates.length === 0 ? 'No leave announcement dates marked yet' : `Select Leave Date (${leaveDates.length} Marked)`}
                </option>
                {leaveDates.map((d) => (
                  <option key={d} value={d}>
                    📅 {d} — Holiday / Leave Announcement
                  </option>
                ))}
              </select>

              {selectedLeaveFilter && (
                <button
                  type="button"
                  onClick={() => handleRemoveLeave(selectedLeaveFilter)}
                  className="flex items-center gap-1 px-3 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shadow-xs"
                  title="Delete this leave date"
                >
                  <Trash2 size={13} />
                  Delete
                </button>
              )}
            </div>

            {leaveDates.length > 0 ? (
              <div className="pt-2 border-t border-stone-200/80 space-y-1.5">
                <span className="block text-[9.5px] font-black uppercase tracking-wider text-stone-400">
                  Quick Delete Marked Dates:
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                  {leaveDates.map((d) => (
                    <span 
                      key={d} 
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-100/90 border border-amber-300 text-amber-950 font-mono text-[10.5px] font-bold"
                    >
                      <span>{d}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveLeave(d)}
                        className="text-stone-400 hover:text-rose-600 p-0.5 rounded transition-colors cursor-pointer"
                        title={`Delete ${d}`}
                      >
                        <Trash2 size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-stone-400 font-medium">
                Choose any marked date from the dropdown to review or delete.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* EXTRACTED DATA PREVIEW MODAL FOR ALL 4 UPLOADS */}
      {previewModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden text-stone-900">
            {/* MODAL HEADER */}
            <div className="p-5 border-b border-stone-200 flex items-center justify-between gap-4 bg-white">
              <div className="flex items-center gap-3">
                <div className={cn(
                  "w-10 h-10 rounded-2xl flex items-center justify-center shadow-xs",
                  previewModal.category === 'daily_report' ? "bg-emerald-100 text-emerald-700" :
                  previewModal.category === 'incentive_report' ? "bg-amber-100 text-amber-700" :
                  previewModal.category === 'machine_em' ? "bg-blue-100 text-blue-700" :
                  "bg-rose-100 text-rose-700"
                )}>
                  {previewModal.category === 'daily_report' ? <FileUp size={20} /> :
                   previewModal.category === 'incentive_report' ? <Coins size={20} /> :
                   previewModal.category === 'machine_em' ? <Gauge size={20} /> :
                   <Contact size={20} />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-black text-stone-900 uppercase tracking-tight">
                      {previewModal.categoryTitle}
                    </h3>
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Extracted Preview
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-stone-500">
                    Verify the extracted Excel records before committing to the database.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 hover:text-stone-900 flex items-center justify-center transition-colors cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* TOP BAR: PROMINENT SHED NO & DATE */}
            <div className="bg-stone-50 border-b border-stone-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                {/* SHED SELECTION */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-stone-500">
                    Shed No:
                  </span>
                  <div className="flex items-center bg-white p-0.5 rounded-xl border border-stone-200 shadow-2xs">
                    {(previewModal.category === 'machine_em'
                      ? (['KTTM'] as const)
                      : (['Shed 1', 'Shed 2', 'Shed 3', 'KTTM'] as const)
                    ).map(s => {
                      const repForShed = previewModal.monthlyReports?.find(r => normalizeShed(r.shed) === normalizeShed(s)) || 
                        (normalizeShed(previewModal.dailyReport?.shed) === normalizeShed(s) ? previewModal.dailyReport : null);
                      const mCount = repForShed ? (repForShed.summaries?.length || new Set(repForShed.entries?.map(e => e.frameNo)).size) : 0;
                      const isSelected = normalizeShed(previewModal.shed) === normalizeShed(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setPreviewModal(prev => {
                            if (!prev) return null;
                            if (prev.dailyReport && !prev.monthlyReports) {
                              return {
                                ...prev,
                                shed: s,
                                dailyReport: { ...prev.dailyReport, shed: s }
                              };
                            }
                            return { ...prev, shed: s };
                          })}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5",
                            isSelected
                              ? "bg-emerald-600 text-white shadow-2xs"
                              : "text-stone-600 hover:text-stone-900 font-bold hover:bg-stone-100"
                          )}
                        >
                          <span className={cn("w-1.5 h-1.5 rounded-full", isSelected ? "bg-white" : mCount > 0 ? "bg-emerald-500" : "bg-stone-300")} />
                          <span>{s}</span>
                          {mCount > 0 && (
                            <span className={cn(
                              "text-[9.5px] px-1.5 py-0.2 rounded-full font-mono font-bold",
                              isSelected ? "bg-emerald-700 text-white" : "bg-stone-100 text-stone-600"
                            )}>
                              {mCount} M/C
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* DATE DISPLAY */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-stone-500">
                    Date:
                  </span>
                  <div className="px-3 py-1 bg-white border border-stone-200 rounded-xl text-xs font-black text-stone-800 shadow-2xs flex items-center gap-1.5">
                    <Calendar size={13} className="text-emerald-600" />
                    <span>{previewModal.date}</span>
                  </div>
                </div>
              </div>

              {/* SOURCE FILE */}
              <div className="flex items-center gap-2 text-stone-500">
                <span className="text-[10px] font-black uppercase tracking-wider">File:</span>
                <span className="px-2.5 py-1 bg-stone-200/70 rounded-lg text-[11px] font-mono font-bold text-stone-700 max-w-[220px] truncate" title={previewModal.fileName}>
                  {previewModal.fileName}
                </span>
              </div>
            </div>

            {/* KPI STAT SUMMARY STRIP */}
            <div className="px-5 py-3 border-b border-stone-100 bg-stone-50/50">
              {renderModalKpis(previewModal)}
            </div>

            {/* EXTRACTED DATA TABLE CONTAINER */}
            <div className="flex-1 overflow-x-auto overflow-y-auto max-h-[52vh] p-5">
              <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-2xs bg-white">
                {renderModalTable(previewModal)}
              </div>
            </div>

            {/* MODAL FOOTER */}
            <div className="p-4 bg-stone-50 border-t border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-stone-500 font-medium flex items-center gap-2">
                <Info size={14} className="text-stone-400 shrink-0" />
                <span>
                  {previewModal.category === 'daily_report' && previewModal.monthlyReports && previewModal.monthlyReports.length > 1 ? (
                    <>Extracted telemetry for <strong className="text-emerald-700 font-bold">{previewModal.monthlyReports.length} Sheds</strong> ({previewModal.monthlyReports.map(r => r.shed).join(', ')}). You can save all sheds together or save individual shed.</>
                  ) : (
                    <>Confirming will upload and apply this telemetry for <strong className="text-stone-900 font-bold">{previewModal.shed}</strong>.</>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={isSavingPreview}
                  onClick={() => setPreviewModal(null)}
                  className="flex-1 sm:flex-none px-4 py-2 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:opacity-50 disabled:cursor-not-allowed font-black text-xs uppercase tracking-wider transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                {previewModal.category === 'daily_report' && previewModal.monthlyReports && previewModal.monthlyReports.length > 1 && (
                  <button
                    type="button"
                    disabled={isSavingPreview}
                    onClick={handleConfirmCurrentShedOnly}
                    className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-800 disabled:opacity-50 disabled:cursor-not-allowed font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    title={`Commit only ${previewModal.shed} data`}
                  >
                    Save Only {previewModal.shed}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSavingPreview}
                  onClick={handleConfirmPreview}
                  className="flex-1 sm:flex-none px-6 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 disabled:cursor-not-allowed text-white font-black text-xs uppercase tracking-wider shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSavingPreview ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={15} />
                      {previewModal.category === 'daily_report' && previewModal.monthlyReports && previewModal.monthlyReports.length > 1
                        ? `Confirm & Save All (${previewModal.monthlyReports.length} Sheds)`
                        : `Confirm & Save to ${previewModal.shed}`}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
