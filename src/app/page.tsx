'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { KPIStats } from '@/components/KPIStats';
import { ReportView } from '@/components/ReportView';
import { UploadSection } from '@/components/UploadSection';
import { CountMaster } from '@/components/CountMaster';
import { BestSider } from '@/components/BestSider';
import { BestOperatorsEm } from '@/components/BestOperatorsEm';
import { EmOutliersCompare } from '@/components/EmOutliersCompare';
import { WorkerMaster } from '@/components/WorkerMaster';
import { MachineMaster, STANDARD_12_MACHINES, ALL_STANDARD_MACHINES, STANDARD_MACHINES_BY_SHED } from '@/components/MachineMaster';
import { BestShift } from '@/components/BestShift';
import { DailyIncentive } from '@/components/DailyIncentive';
import { MachineDailyIncentive } from '@/components/MachineDailyIncentive';
import { MonthlyGrid } from '@/components/MonthlyGrid';
import { MonthAbstract } from '@/components/MonthAbstract';
import { MachineAssignment } from '@/components/MachineAssignment';
import { IncentiveMaster } from '@/components/IncentiveMaster';
import { RunningCountIncentives } from '@/components/RunningCountIncentives';
import { IncentiveLedgerReport } from '@/components/IncentiveLedgerReport';
import { SiderMonthlyPerformance } from '@/components/SiderMonthlyPerformance';
import { AiMonthlyGrid } from '@/components/AiMonthlyGrid';
import { AiMonthAbstract } from '@/components/AiMonthAbstract';
import { AiMonthlyPerformance } from '@/components/AiMonthlyPerformance';
import { FitterMonthlyPerformance } from '@/components/FitterMonthlyPerformance';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PageSkeleton } from '@/components/PageSkeleton';
import { OperatorEmFormat } from '@/components/OperatorEmFormat';
import { PerformanceChart } from '@/components/PerformanceChart';
import { Sidebar, ALL_NAV_ITEMS, NAV_SECTIONS } from '@/components/Sidebar';
import { MasterDataTable } from '@/components/MasterDataTable';
import { TvDashboard, TV_MAIN_PAGES } from '@/components/TvDashboard';
import { CountSummary } from '@/components/CountSummary';
import { CountWiseFrames } from '@/components/CountWiseFrames';
import { MonthlyCountGpss } from '@/components/MonthlyCountGpss';
import { IotMachineDashboard } from '@/components/iot/IotMachineDashboard';
import { IotDailyProduction } from '@/components/iot/IotDailyProduction';
import { IotEmployeeDashboard } from '@/components/iot/IotEmployeeDashboard';
import { IotReports } from '@/components/iot/IotReports';
import { IotMaintenance } from '@/components/iot/IotMaintenance';
import { IotConfiguration } from '@/components/iot/IotConfiguration';
import { IotShifts } from '@/components/iot/IotShifts';
import { IotMachineMatchingSettings } from '@/components/IotMachineMatchingSettings';
import { IotEmployeeMapping } from '@/components/IotEmployeeMapping';
import { TelegramSettings } from '@/components/TelegramSettings';

import { DailyReport, Sider, IncentiveRule, Shift, CountConversion, SystemSettings, ProductionEntry, FrameDailySummary, MachineEmData, FrozenMonthRecord, MachineMasterItem, Shed } from '@/types';
import { getMonthKey, computeFrozenMonthRecord } from '@/lib/frozenMonths';
import { cn, mergeDuplicateWorkers, calculateIncentive, calculateSiderSlotIncentive, getGaiterIncentive, resolveWorker, isSameWorkerAllocation, parseUniversalDate, parseUniversalDateParts, normalizeToCanonicalDate, generateUUID, normalizeCountName, normalizeShed, isSameShed, calculateUpdatedAllocationPeriods, formatIncentiveAmount } from '@/lib/utils';
import { apiClient } from '@/lib/api';
import { ensureSixMachines, mockData, createDefaultReportForShed, getTodayUniversalDate, getYesterdayUniversalDate, shiftUniversalDate, parseExcelReport } from '@/lib/parser';
import { isCountNameMatching, extractCountNumber } from '@/lib/utils';
import dynamic from 'next/dynamic';
const CalendarDatePicker = dynamic(
  () => import('@/components/CalendarPickers').then(mod => mod.CalendarDatePicker),
  { ssr: false }
);
import { syncFromGoogleSheet, syncMachineEmFromGoogleSheet } from '@/lib/googleSheets';
import { useKeepAwake } from '@/lib/useKeepAwake';

import { motion, AnimatePresence } from 'motion/react';
import {
  Calendar, Gauge, Activity, RefreshCw, Database, Trash2, UserCheck, Users,
  LayoutDashboard, FileUp, Settings, TrendingUp, Coins, Trophy, BarChart3,
  Monitor, Tv, Zap, Star, AlertTriangle, X, CloudUpload, Loader2, Grid3X3,
  FileText, Check, MessageSquare, Play, Wrench, RotateCcw, History, Menu,
  ArrowLeft, Table, Search, ChevronDown, ChevronUp, ChevronLeft, ChevronRight
} from 'lucide-react';

const DEFAULT_COUNT_CONVERSIONS: CountConversion[] = [
  // Shed 1 Counts (Matching Mill Standards & Count Master)
  { count: '030/1-PH-PC', multiplicationFactor: 0.539, description: '30/1 Poly Hosiery PC Yarn', shed: 'Shed 1' },
  { count: '040/1-PH-PC', multiplicationFactor: 0.803, description: '40/1 Poly Hosiery PC Yarn', shed: 'Shed 1' },
  { count: '34/1-PH-PV', multiplicationFactor: 0.54, description: '34/1 Poly Viscose Yarn', shed: 'Shed 1' },
  { count: '042/1-CH-NY', multiplicationFactor: 0.7235, description: '42/1 Comb Hosiery NY', shed: 'Shed 1' },
  { count: '038/1-CH-NY', multiplicationFactor: 0.6641, description: '38/1 Comb Hosiery NY', shed: 'Shed 1' },
  { count: '034/1-PH-PC', multiplicationFactor: 0.54, description: '34/1 Poly Hosiery PC Yarn', shed: 'Shed 1' },
  
  // Shed 2 Counts
  { count: '32/1-CH-CY', multiplicationFactor: 0.7155, description: '32/1 Comb Hosiery Compact Weft', shed: 'Shed 2' },
  { count: '34/1CHY-OCY', multiplicationFactor: 0.7836, description: '34/1 Comb Hosiery Compact Compact', shed: 'Shed 2' },
  { count: '30/1CH', multiplicationFactor: 0.6495, description: '30/1 Comb Hosiery', shed: 'Shed 2' },
  { count: '20/1-CW-WVG', multiplicationFactor: 0.3536, description: '20/1 Carded Weft Weaving', shed: 'Shed 2' },
  
  // Shed 3 Counts
  { count: '26/1-CHY', multiplicationFactor: 0.585, description: '26/1 Comb Hosiery Yarn', shed: 'Shed 3' },
  { count: '40s Micro Weft', multiplicationFactor: 1.0, description: '40s Micro Weft Yarn', shed: 'Shed 3' },
  { count: '50s Compact', multiplicationFactor: 1.35, description: '50s Compact Yarn', shed: 'Shed 3' },
  { count: '60s Super Combed', multiplicationFactor: 1.837, description: '60s Super Combed Yarn', shed: 'Shed 3' },

  // KTTM Counts
  { count: '20/1-CW-WVG', multiplicationFactor: 0.3536, description: '20/1 Carded Weft Weaving', shed: 'KTTM' },
  { count: '30/1CH', multiplicationFactor: 0.6495, description: '30/1 Comb Hosiery', shed: 'KTTM' },
  { count: '32/1CHY', multiplicationFactor: 0.70, description: '32/1 Comb Hosiery Yarn', shed: 'KTTM' },
  { count: '36/1-CHY', multiplicationFactor: 0.80, description: '36/1 Comb Hosiery Yarn', shed: 'KTTM' },
  { count: '60s CW', multiplicationFactor: 1.837, description: '60s Combed Warp', shed: 'KTTM' },
  { count: '40s KTTM', multiplicationFactor: 1.0, description: '40s KTTM High Speed Standard', shed: 'KTTM' },
  { count: '80s Compact', multiplicationFactor: 2.45, description: '80s Compact Yarn', shed: 'KTTM' },
  { count: '100s Dobby', multiplicationFactor: 3.10, description: '100s Dobby Yarn', shed: 'KTTM' }
];

const DEFAULT_INCENTIVE_RULES: IncentiveRule[] = [
  // Shed 1 Rules
  {
    count: '030/1-PH-PC',
    department: 'Sider',
    shed: 'Shed 1',
    payouts: [
      { gpsThreshold: 210, amount: 100, fromGps: 210, toGps: 210, conditionText: 'for GPSS 210', ruleText: 'Rs 100 for GPSS 210' },
      { gpsThreshold: 200, amount: 90, fromGps: 200, toGps: 210, conditionText: 'for GPS 200 to 210', ruleText: 'Rs 90 for GPS 200 to 210' },
      { gpsThreshold: 195, amount: 80, fromGps: 195, toGps: 200, conditionText: 'for 195 to 200', ruleText: 'Rs 80 for 195 to 200' },
      { gpsThreshold: 190, amount: 70, fromGps: 190, toGps: 195, conditionText: 'for 190 to 195', ruleText: 'Rs 70 for 190 to 195' },
      { gpsThreshold: 185, amount: 60, fromGps: 185, toGps: 190, conditionText: 'for 185 to 190', ruleText: 'Rs 60 for 185 to 190' },
      { gpsThreshold: 180, amount: 50, fromGps: 180, toGps: 185, conditionText: 'for 180 to 185', ruleText: 'Rs 50 for 180 to 185' }
    ]
  },
  {
    count: '040/1-PH-PC',
    department: 'Sider',
    shed: 'Shed 1',
    payouts: [
      { gpsThreshold: 160, amount: 100, fromGps: 160, toGps: 160, conditionText: 'for GPSS 160', ruleText: 'Rs 100 for GPSS 160' },
      { gpsThreshold: 155, amount: 90, fromGps: 155, toGps: 160, conditionText: 'for GPS 155 to 160', ruleText: 'Rs 90 for GPS 155 to 160' },
      { gpsThreshold: 150, amount: 80, fromGps: 150, toGps: 155, conditionText: 'for 150 to 155', ruleText: 'Rs 80 for 150 to 155' },
      { gpsThreshold: 145, amount: 70, fromGps: 145, toGps: 150, conditionText: 'for 145 to 150', ruleText: 'Rs 70 for 145 to 150' },
      { gpsThreshold: 140, amount: 60, fromGps: 140, toGps: 145, conditionText: 'for 140 to 145', ruleText: 'Rs 60 for 140 to 145' },
      { gpsThreshold: 135, amount: 50, fromGps: 135, toGps: 140, conditionText: 'for 135 to 140', ruleText: 'Rs 50 for 135 to 140' }
    ]
  },
  {
    count: '34/1-PH-PV',
    department: 'Sider',
    shed: 'Shed 1',
    payouts: [
      { gpsThreshold: 140, amount: 100, fromGps: 140, toGps: 140, conditionText: 'for GPSS 140', ruleText: 'Rs 100 for GPSS 140' },
      { gpsThreshold: 135, amount: 90, fromGps: 135, toGps: 140, conditionText: 'for GPS 135 to 140', ruleText: 'Rs 90 for GPS 135 to 140' },
      { gpsThreshold: 130, amount: 80, fromGps: 130, toGps: 135, conditionText: 'for 130 to 135', ruleText: 'Rs 80 for 130 to 135' },
      { gpsThreshold: 125, amount: 70, fromGps: 125, toGps: 130, conditionText: 'for 125 to 130', ruleText: 'Rs 70 for 125 to 130' },
      { gpsThreshold: 120, amount: 60, fromGps: 120, toGps: 125, conditionText: 'for 120 to 125', ruleText: 'Rs 60 for 120 to 125' },
      { gpsThreshold: 115, amount: 50, fromGps: 115, toGps: 120, conditionText: 'for 115 to 120', ruleText: 'Rs 50 for 115 to 120' }
    ]
  },
  {
    count: '042/1-CH-NY',
    department: 'Sider',
    shed: 'Shed 1',
    payouts: [
      { gpsThreshold: 150, amount: 100, fromGps: 150, toGps: 150, conditionText: 'for GPSS 150', ruleText: 'Rs 100 for GPSS 150' },
      { gpsThreshold: 145, amount: 90, fromGps: 145, toGps: 150, conditionText: 'for 145 to 150', ruleText: 'Rs 90 for 145 to 150' },
      { gpsThreshold: 140, amount: 80, fromGps: 140, toGps: 145, conditionText: 'for 140 to 145', ruleText: 'Rs 80 for 140 to 145' },
      { gpsThreshold: 135, amount: 70, fromGps: 135, toGps: 140, conditionText: 'for 135 to 140', ruleText: 'Rs 70 for 135 to 140' }
    ]
  },
  {
    count: '038/1-CH-NY',
    department: 'Sider',
    shed: 'Shed 1',
    payouts: [
      { gpsThreshold: 160, amount: 100, fromGps: 160, toGps: 160, conditionText: 'for GPSS 160', ruleText: 'Rs 100 for GPSS 160' },
      { gpsThreshold: 155, amount: 90, fromGps: 155, toGps: 160, conditionText: 'for 155 to 160', ruleText: 'Rs 90 for 155 to 160' },
      { gpsThreshold: 150, amount: 80, fromGps: 150, toGps: 155, conditionText: 'for 150 to 155', ruleText: 'Rs 80 for 150 to 155' }
    ]
  },
  {
    count: '034/1-PH-PC',
    department: 'Sider',
    shed: 'Shed 1',
    payouts: [
      { gpsThreshold: 180, amount: 100, fromGps: 180, toGps: 180, conditionText: 'for GPSS 180', ruleText: 'Rs 100 for GPSS 180' },
      { gpsThreshold: 175, amount: 90, fromGps: 175, toGps: 180, conditionText: 'for 175 to 180', ruleText: 'Rs 90 for 175 to 180' },
      { gpsThreshold: 170, amount: 80, fromGps: 170, toGps: 175, conditionText: 'for 170 to 175', ruleText: 'Rs 80 for 170 to 175' }
    ]
  },
  {
    count: '40s',
    department: 'Sider',
    shed: 'Shed 1',
    payouts: [
      { gpsThreshold: 140, amount: 100, fromGps: 140, toGps: 140, conditionText: 'for GPSS 140', ruleText: 'Rs 100 for GPSS 140' },
      { gpsThreshold: 135, amount: 90, fromGps: 135, toGps: 140, conditionText: 'for GPS 135 to 140', ruleText: 'Rs 90 for GPS 135 to 140' },
      { gpsThreshold: 130, amount: 80, fromGps: 130, toGps: 135, conditionText: 'for 130 to 135', ruleText: 'Rs 80 for 130 to 135' },
      { gpsThreshold: 125, amount: 70, fromGps: 125, toGps: 130, conditionText: 'for 125 to 130', ruleText: 'Rs 70 for 125 to 130' },
      { gpsThreshold: 120, amount: 60, fromGps: 120, toGps: 125, conditionText: 'for 120 to 125', ruleText: 'Rs 60 for 120 to 125' },
      { gpsThreshold: 115, amount: 50, fromGps: 115, toGps: 120, conditionText: 'for 115 to 120', ruleText: 'Rs 50 for 115 to 120' }
    ]
  },

  // Shed 2 Rules
  {
    count: '32/1-CH-CY',
    department: 'Sider',
    shed: 'Shed 2',
    payouts: [
      { gpsThreshold: 240, amount: 110, fromGps: 240, toGps: 240, conditionText: 'for GPSS 240', ruleText: 'Rs 110 for GPSS 240' },
      { gpsThreshold: 235, amount: 95, fromGps: 235, toGps: 240, conditionText: 'for 235 to 240', ruleText: 'Rs 95 for 235 to 240' },
      { gpsThreshold: 230, amount: 90, fromGps: 230, toGps: 235, conditionText: 'for 230 to 235', ruleText: 'Rs 90 for 230 to 235' },
      { gpsThreshold: 225, amount: 85, fromGps: 225, toGps: 230, conditionText: 'for 225 to 230', ruleText: 'Rs 85 for 225 to 230' },
      { gpsThreshold: 220, amount: 80, fromGps: 220, toGps: 225, conditionText: 'for 220 to 225', ruleText: 'Rs 80 for 220 to 225' },
      { gpsThreshold: 210, amount: 60, fromGps: 210, toGps: 220, conditionText: 'for 210 to 220', ruleText: 'Rs 60 for 210 to 220' }
    ]
  },
  {
    count: '34/1CHY-OCY',
    department: 'Sider',
    shed: 'Shed 2',
    payouts: [
      { gpsThreshold: 230, amount: 110, fromGps: 230, toGps: 230, conditionText: 'for GPSS 230', ruleText: 'Rs 110 for GPSS 230' },
      { gpsThreshold: 220, amount: 95, fromGps: 220, toGps: 230, conditionText: 'for 220 to 230', ruleText: 'Rs 95 for 220 to 230' },
      { gpsThreshold: 210, amount: 90, fromGps: 210, toGps: 220, conditionText: 'for 210 to 220', ruleText: 'Rs 90 for 210 to 220' },
      { gpsThreshold: 205, amount: 85, fromGps: 205, toGps: 210, conditionText: 'for 205 to 210', ruleText: 'Rs 85 for 205 to 210' },
      { gpsThreshold: 200, amount: 80, fromGps: 200, toGps: 205, conditionText: 'for 200 to 205', ruleText: 'Rs 80 for 200 to 205' },
      { gpsThreshold: 190, amount: 60, fromGps: 190, toGps: 200, conditionText: 'for 190 to 200', ruleText: 'Rs 60 for 190 to 200' }
    ]
  },
  {
    count: '30/1CH',
    department: 'Sider',
    shed: 'Shed 2',
    payouts: [
      { gpsThreshold: 385, amount: 110, fromGps: 385, toGps: 385, conditionText: 'for GPSS 385', ruleText: 'Rs 110 for GPSS 385' },
      { gpsThreshold: 375, amount: 100, fromGps: 375, toGps: 385, conditionText: 'for 375 to 385', ruleText: 'Rs 100 for 375 to 385' },
      { gpsThreshold: 365, amount: 95, fromGps: 365, toGps: 375, conditionText: 'for 365 to 375', ruleText: 'Rs 95 for 365 to 375' },
      { gpsThreshold: 355, amount: 90, fromGps: 355, toGps: 365, conditionText: 'for 355 to 365', ruleText: 'Rs 90 for 355 to 365' },
      { gpsThreshold: 345, amount: 85, fromGps: 345, toGps: 355, conditionText: 'for 345 to 355', ruleText: 'Rs 85 for 345 to 355' },
      { gpsThreshold: 335, amount: 80, fromGps: 335, toGps: 345, conditionText: 'for 335 to 345', ruleText: 'Rs 80 for 335 to 345' }
    ]
  },
  {
    count: '20/1-CW-WVG',
    department: 'Sider',
    shed: 'Shed 2',
    payouts: [
      { gpsThreshold: 385, amount: 110, fromGps: 385, toGps: 385, conditionText: 'for GPSS 385', ruleText: 'Rs 110 for GPSS 385' },
      { gpsThreshold: 365, amount: 95, fromGps: 365, toGps: 385, conditionText: 'for 365 to 385', ruleText: 'Rs 95 for 365 to 385' },
      { gpsThreshold: 345, amount: 85, fromGps: 345, toGps: 365, conditionText: 'for 345 to 365', ruleText: 'Rs 85 for 345 to 365' },
      { gpsThreshold: 325, amount: 70, fromGps: 325, toGps: 345, conditionText: 'for 325 to 345', ruleText: 'Rs 70 for 325 to 345' },
      { gpsThreshold: 310, amount: 60, fromGps: 310, toGps: 325, conditionText: 'for 310 to 325', ruleText: 'Rs 60 for 310 to 325' }
    ]
  },

  // Shed 3 Rules
  {
    count: '26/1-CHY',
    department: 'Sider',
    shed: 'Shed 3',
    payouts: [
      { gpsThreshold: 320, amount: 120, fromGps: 320, toGps: 320, conditionText: 'for GPSS 320', ruleText: 'Rs 120 for GPSS 320' },
      { gpsThreshold: 315, amount: 115, fromGps: 315, toGps: 320, conditionText: 'for 315 to 320', ruleText: 'Rs 115 for 315 to 320' },
      { gpsThreshold: 310, amount: 110, fromGps: 310, toGps: 315, conditionText: 'for 310 to 315', ruleText: 'Rs 110 for 310 to 315' },
      { gpsThreshold: 305, amount: 100, fromGps: 305, toGps: 310, conditionText: 'for 305 to 310', ruleText: 'Rs 100 for 305 to 310' },
      { gpsThreshold: 300, amount: 90, fromGps: 300, toGps: 305, conditionText: 'for 300 to 305', ruleText: 'Rs 90 for 300 to 305' },
      { gpsThreshold: 295, amount: 80, fromGps: 295, toGps: 300, conditionText: 'for 295 to 300', ruleText: 'Rs 80 for 295 to 300' }
    ]
  },
  {
    count: '40s Micro Weft',
    department: 'Sider',
    shed: 'Shed 3',
    payouts: [
      { gpsThreshold: 140, amount: 100, fromGps: 140, toGps: 140, conditionText: 'for GPSS 140', ruleText: 'Rs 100 for GPSS 140' },
      { gpsThreshold: 135, amount: 90, fromGps: 135, toGps: 140, conditionText: 'for 135 to 140', ruleText: 'Rs 90 for 135 to 140' },
      { gpsThreshold: 130, amount: 80, fromGps: 130, toGps: 135, conditionText: 'for 130 to 135', ruleText: 'Rs 80 for 130 to 135' }
    ]
  },

  // KTTM Rules
  {
    count: '20/1-CW-WVG',
    department: 'Sider',
    shed: 'KTTM',
    payouts: [
      { gpsThreshold: 385, amount: 110, fromGps: 385, toGps: 385, conditionText: 'for GPSS 385', ruleText: 'Rs 110 for GPSS 385' },
      { gpsThreshold: 365, amount: 95, fromGps: 365, toGps: 385, conditionText: 'for 365 to 385', ruleText: 'Rs 95 for 365 to 385' },
      { gpsThreshold: 345, amount: 85, fromGps: 345, toGps: 365, conditionText: 'for 345 to 365', ruleText: 'Rs 85 for 345 to 365' },
      { gpsThreshold: 325, amount: 70, fromGps: 325, toGps: 345, conditionText: 'for 325 to 345', ruleText: 'Rs 70 for 325 to 345' },
      { gpsThreshold: 310, amount: 60, fromGps: 310, toGps: 325, conditionText: 'for 310 to 325', ruleText: 'Rs 60 for 310 to 325' }
    ]
  },
  {
    count: '60s CW',
    department: 'Sider',
    shed: 'KTTM',
    payouts: [
      { gpsThreshold: 120, amount: 110, fromGps: 120, toGps: 120, conditionText: 'for GPSS 120', ruleText: 'Rs 110 for GPSS 120' },
      { gpsThreshold: 115, amount: 95, fromGps: 115, toGps: 120, conditionText: 'for 115 to 120', ruleText: 'Rs 95 for 115 to 120' },
      { gpsThreshold: 110, amount: 85, fromGps: 110, toGps: 115, conditionText: 'for 110 to 115', ruleText: 'Rs 85 for 110 to 115' },
      { gpsThreshold: 105, amount: 75, fromGps: 105, toGps: 110, conditionText: 'for 105 to 110', ruleText: 'Rs 75 for 105 to 110' }
    ]
  },
  {
    count: '40s KTTM',
    department: 'Sider',
    shed: 'KTTM',
    payouts: [
      { gpsThreshold: 140, amount: 100, fromGps: 140, toGps: 140, conditionText: 'for GPSS 140', ruleText: 'Rs 100 for GPSS 140' },
      { gpsThreshold: 135, amount: 90, fromGps: 135, toGps: 140, conditionText: 'for 135 to 140', ruleText: 'Rs 90 for 135 to 140' }
    ]
  },

  // KTTM AI Linkconer Rule
  {
    count: 'AI LINKCONER',
    department: 'AI Linkconer',
    shed: 'KTTM',
    payouts: [
      { gpsThreshold: 96, amount: 100, fromGps: 96, toGps: 100, conditionText: '>= 96%', ruleText: 'Rs 100 for 96% <= 100%' },
      { gpsThreshold: 95, amount: 90, fromGps: 95, toGps: 95, conditionText: '= 95%', ruleText: 'Rs 90 for 95%' },
      { gpsThreshold: 94, amount: 80, fromGps: 94, toGps: 94, conditionText: '= 94%', ruleText: 'Rs 80 for 94%' },
      { gpsThreshold: 0, amount: 0, fromGps: 0, toGps: 93, conditionText: '< 94%', ruleText: 'Rs 0 for < 94%' }
    ]
  }
];

const DEFAULT_WORKERS: Sider[] = [];

export default function Home() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const [activeTab, setActiveTabState] = useState<string>("dashboard");
  const activeTabRef = useRef<string>("dashboard");
  activeTabRef.current = activeTab;

  const [isAutoRefreshPaused, setIsAutoRefreshPaused] = useState<boolean>(false);
  const isAutoRefreshPausedRef = useRef<boolean>(false);
  const manualPinnedDateRef = useRef<string | null>(null);
  const refreshAllDataRef = useRef<(options?: { isInitial?: boolean; silent?: boolean; preserveDate?: boolean }) => Promise<void>>(async () => {});

  const setActiveTab = useCallback((newTab: string) => {
    const prevTab = activeTabRef.current;
    activeTabRef.current = newTab;
    setActiveTabState(newTab);

    if (typeof window !== "undefined") {
      const newPath = newTab === "dashboard" ? "/" : "/" + newTab;
      if (window.location.pathname !== newPath) {
        window.history.pushState({ tab: newTab }, "", newPath + window.location.search);
      }
    }

    if (newTab !== prevTab) {
      if (newTab === 'assignments') {
        // Pause periodic background auto-refresh while editing on Allocation page
        isAutoRefreshPausedRef.current = true;
        setIsAutoRefreshPaused(true);
      } else {
        // Switching to any other page: resume auto-refresh and refresh immediately
        isAutoRefreshPausedRef.current = false;
        setIsAutoRefreshPaused(false);
      }
      refreshAllDataRef.current({ silent: true, preserveDate: true });
    }
  }, []);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  const [machineEm, setMachineEm] = useState<MachineEmData>({});
  const [frozenMonths, setFrozenMonths] = useState<Record<string, FrozenMonthRecord>>({});
  const [workers, setWorkers] = useState<Sider[]>(DEFAULT_WORKERS);
  const [machines, setMachines] = useState<MachineMasterItem[]>([]);
  const [incentiveRules, setIncentiveRules] = useState<IncentiveRule[]>([]);
  const [countConversions, setCountConversions] = useState<CountConversion[]>([]);
  const [dailyReport, setDailyReport] = useState<DailyReport>(mockData);
  const [reportHistory, setReportHistory] = useState<DailyReport[]>([]);
  const [selectedShed, setSelectedShed] = useState<Shed>('Shed 1');

  const currentShedHistory = useMemo(() => {
    const activeNorm = normalizeShed(selectedShed);
    return reportHistory
      .filter(r => normalizeShed(r.shed) === activeNorm)
      .map(r => ({
        ...r,
        shed: selectedShed,
        entries: (r.entries || []).filter(e => !e.shed || normalizeShed(e.shed) === activeNorm)
      }));
  }, [reportHistory, selectedShed]);

  // Employee Master is now common across all sheds
  const currentShedWorkers = useMemo(() => {
    return workers;
  }, [workers]);

  const currentShedMachines = useMemo(() => {
    const activeNorm = normalizeShed(selectedShed);
    return machines.filter(m => normalizeShed(m.shed) === activeNorm);
  }, [machines, selectedShed]);

  const currentShedCountConversions = useMemo(() => {
    const activeNorm = normalizeShed(selectedShed);
    return countConversions.filter(c => {
      if (!c || !c.count) return false;
      if (c.shed === 'All Sheds') return true;
      return normalizeShed(c.shed) === activeNorm;
    });
  }, [countConversions, selectedShed]);

  const currentShedRules = useMemo(() => {
    const activeNorm = normalizeShed(selectedShed);
    return incentiveRules.filter(r => {
      if (!r || !r.count) return false;
      if (r.shed === 'All Sheds') return true;
      return normalizeShed(r.shed) === activeNorm;
    });
  }, [incentiveRules, selectedShed]);

  const activeDailyReport = useMemo(() => {
    const activeNorm = normalizeShed(selectedShed);
    let rep: DailyReport;
    // 1. If dailyReport belongs to selected shed, use it
    if (dailyReport && normalizeShed(dailyReport.shed) === activeNorm) {
      rep = dailyReport;
    } else {
      // 2. Check if a report for dailyReport.date exists in selected shed
      const targetDate = dailyReport?.date || getYesterdayUniversalDate();
      const sameDateMatch = currentShedHistory.find(r => r.date === targetDate);
      if (sameDateMatch) {
        rep = sameDateMatch;
      } else {
        // 3. Fresh report for selected shed and targetDate - NEVER fall back to another shed
        rep = createDefaultReportForShed(selectedShed, targetDate);
      }
    }

    // Strictly enforce shed and filter out foreign shed entries
    const cleanEntries = (rep.entries || []).filter(e => !e.shed || normalizeShed(e.shed) === activeNorm);
    const cleanSummaries = (rep.summaries || []).filter(s => !s.shed || normalizeShed(s.shed) === activeNorm);
    rep = {
      ...rep,
      shed: selectedShed,
      entries: cleanEntries,
      summaries: cleanSummaries
    };

    // Ensure all entries strictly compute 40s converted GPS with the shed's count conversions:
    // formula: 40s gps = actual gps * 40s conversion multiplication
    if (rep.entries.length > 0) {
      let needsUpdate = false;
      const fixedEntries = rep.entries.map(e => {
        const factor = currentShedCountConversions.find(c => 
          isCountNameMatching(c.count, e.count || '')
        )?.multiplicationFactor ?? 1.0;
        const actGps = e.gpsActual || 0;
        const calc40s = Number((actGps * factor).toFixed(2));
        if (e.gps40sCon !== calc40s) {
          needsUpdate = true;
          return {
            ...e,
            shed: selectedShed,
            gps40sCon: calc40s,
            production40s: (e.productionActual || 0) > 0 ? Math.round(e.productionActual * factor) : 0
          };
        }
        return e;
      });
      if (needsUpdate) {
        return { ...rep, entries: fixedEntries };
      }
    }

    return rep;
  }, [dailyReport, selectedShed, currentShedHistory, currentShedCountConversions]);

  const availableReportDates = useMemo(() => {
    const dateSet = new Set<string>();
    if (activeDailyReport?.date) dateSet.add(activeDailyReport.date);
    currentShedHistory.forEach(r => {
      // Include dates that have actual production entries or frame summaries
      if (r.date && ((r.entries && r.entries.length > 0) || (r.summaries && r.summaries.length > 0))) {
        dateSet.add(r.date);
      }
    });
    // Fallback if no dates have data at all yet
    if (dateSet.size === 0) {
      dateSet.add(getYesterdayUniversalDate());
    }

    return Array.from(dateSet).filter(Boolean).sort((a, b) => {
      const pA = a.split('/').map(Number);
      const pB = b.split('/').map(Number);
      if (pA.length === 3 && pB.length === 3) {
        const timeA = new Date(pA[2], pA[1] - 1, pA[0]).getTime();
        const timeB = new Date(pB[2], pB[1] - 1, pB[0]).getTime();
        return timeB - timeA;
      }
      return b.localeCompare(a);
    });
  }, [activeDailyReport?.date, currentShedHistory]);

  const todayFormatted = useMemo(() => {
    return new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }, []);

  const [settings, setSettings] = useState<SystemSettings>({
    autoUpdateEnabled: false,
    lastSyncDate: null,
    bestSiderOverrideId: null,
    tvInterval: 15,
    tvSubInterval: 5,
    machineSiderCounts: {},
    gaiterCounts: { I: 1, II: 1, III: 1 },
    tvShowBestSiderMonth: true,
    emHighLimit: 4,
    tvSlideIntervals: {
      'overview': 15,
      'charts': 20,
      'table': 20,
      'top-workers': 15,
      'champions': 15,
      'sheds': 15,
      'shift-comparison': 20,
      'monthly': 15,
      'running-counts': 20,
      'daily-incentive': 20,
      'monthly-report': 20
    },
    tvSlideEnabled: {
      'overview': true,
      'charts': true,
      'table': true,
      'top-workers': true,
      'champions': true,
      'sheds': true,
      'shift-comparison': true,
      'monthly': true,
      'running-counts': true,
      'daily-incentive': true,
      'monthly-report': true
    },
    tvPageIntervals: {
      'monthly-count-gpss': 20,
      'dashboard': 15,
      'count-summary': 20,
      'count-frames': 20,
      'daily-incentive': 15,
      'daily-incentive-machine': 15,
      'reports': 20,
      'running-count-incentives': 15,
      'month-view': 0,
      'month-abstract': 0,
      'sider-monthly-performance': 15,
      'operator-em-format': 15,
      'ai-month-view': 0,
      'ai-month-abstract': 0,
      'ai-monthly-performance': 15,
      'best-shift': 15,
      'best': 15,
      'best-operators-em': 15,
      'em-outliers-compare': 15,
      'sheds': 20,
      'shift-comparison': 20
    },
    iotMachineMapping: {},
    machineToMachineMapping: {},
    machinePairs: [],
    iotMachineMappingByDate: {},
    iotMachineAllocationPeriods: [],
  });

  const [isTvMode, setIsTvMode] = useState(false);
  const isTvModeRef = useRef(isTvMode);
  useEffect(() => {
    isTvModeRef.current = isTvMode;
  }, [isTvMode]);

  // Keep TV screen awake and prevent standby while TV Mode is active
  useKeepAwake(isTvMode);
  const [isTvSettingsOpen, setIsTvSettingsOpen] = useState(false);
  const [tvStarted, setTvStarted] = useState(false);
  const [isSupervisorMode, setIsSupervisorMode] = useState(false);
  const [subPagesCount, setSubPagesCount] = useState(1);
  const [isSystemReady, setIsSystemReady] = useState(false);

  // Safety fallback so initial loading skeleton can never get stuck permanently
  useEffect(() => {
    if (isSystemReady) return;
    const timer = window.setTimeout(() => {
      setIsSystemReady(true);
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [isSystemReady]);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  // Sub-tab states for navigation sections
  const [dailyIncentiveSubTab, setDailyIncentiveSubTab] = useState<'worker' | 'machine'>('worker');
  const [aiMaintenanceSubTab, setAiMaintenanceSubTab] = useState<'incentive' | 'abstract' | 'performance' | 'fitter'>('incentive');

  const [rollbackDate, setRollbackDate] = useState(() => getTodayUniversalDate());
  const [rollbackMode, setRollbackMode] = useState<'after' | 'upto' | 'august'>('after');
  const [clearMonth, setClearMonth] = useState(() => String(new Date().getMonth() + 1).padStart(2, '0'));
  const [clearYear, setClearYear] = useState(() => String(new Date().getFullYear()));
  const [clearSelectedDate, setClearSelectedDate] = useState<string>(() => getYesterdayUniversalDate());

  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    isOpen: boolean;
    type: 'all' | 'month' | 'date' | 'workers';
    title: string;
    description: string;
    targetInfo?: string;
    isProcessing?: boolean;
  }>({
    isOpen: false,
    type: 'all',
    title: '',
    description: ''
  });

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [syncResultModal, setSyncResultModal] = useState<{ show: boolean; title: string; message: string; success: boolean } | null>(null);
  const [whatsAppToast, setWhatsAppToast] = useState<{ show: boolean; url: string; phone: string } | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Settings Machine Configuration filter state
  const [settingsMachineShed, setSettingsMachineShed] = useState<string>('All');
  const [settingsMachineSearch, setSettingsMachineSearch] = useState<string>('');
  const [isUploadingSettingsStatement, setIsUploadingSettingsStatement] = useState<boolean>(false);
  const settingsStatementInputRef = useRef<HTMLInputElement>(null);

  // Shed-wise TV settings active tab in Settings
  const [settingsTvShed, setSettingsTvShed] = useState<Shed>('Shed 1');

  // Auto-refresh states & reference pointers
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());
  const [refreshToast, setRefreshToast] = useState<string | null>(null);

  const dailyReportRef = useRef(dailyReport);
  dailyReportRef.current = dailyReport;
  const selectedShedRef = useRef(selectedShed);
  selectedShedRef.current = selectedShed;
  const lastRefreshTimeRef = useRef(Date.now());

  // Master refresh function: Refetches all data across devices from the server database
  const refreshAllData = useCallback(async (options: { isInitial?: boolean; silent?: boolean; preserveDate?: boolean } = {}) => {
    try {
      if (!options.silent) {
        setIsRefreshing(true);
      }
      const data = await apiClient.fetchInitialData();
      const loadedHistory = data.history && data.history.length > 0 ? data.history : [];
      const loadedWorkers = data.workers && data.workers.length > 0 ? data.workers : [];
      const loadedMachineEm = data.machineEm || {};

      setWorkers(loadedWorkers);
      setMachineEm(loadedMachineEm);
      setReportHistory(loadedHistory);

      const yesterdayStr = getYesterdayUniversalDate();
      const currentSelectedDate = manualPinnedDateRef.current || dailyReportRef.current?.date || yesterdayStr;
      const currentShed = selectedShedRef.current || 'Shed 1';

      // Helper to find the lastly updated report with valid data
      const getLatestUpdatedReport = (history: DailyReport[], shed: string): DailyReport | null => {
        if (!history || history.length === 0) return null;
        const normShed = normalizeShed(shed);
        const validReports = history.filter(r => {
          if (normalizeShed(r.shed) !== normShed) return false;
          const hasEntries = Array.isArray(r.entries) && r.entries.some(e => (e.productionActual || 0) > 0 || (e.gpsActual || 0) > 0 || (e.frameNo && e.count));
          const hasSummaries = Array.isArray(r.summaries) && r.summaries.some(s => (s.actualProd || 0) > 0 || (s.avgGps || 0) > 0);
          return hasEntries || hasSummaries;
        });

        const pool = validReports.length > 0 ? validReports : history.filter(r => normalizeShed(r.shed) === normShed);
        const candidates = pool.length > 0 ? pool : history;

        return [...candidates].sort((a, b) => {
          const ta = parseUniversalDate(a.date)?.getTime() || 0;
          const tb = parseUniversalDate(b.date)?.getTime() || 0;
          return tb - ta;
        })[0] || null;
      };

      if (options.isInitial) {
        const latestReport = getLatestUpdatedReport(loadedHistory, currentShed);
        if (latestReport) {
          setDailyReport(ensureSixMachines(latestReport, currentShed));
        } else if (data.dailyReport && normalizeShed(data.dailyReport.shed) === normalizeShed(currentShed)) {
          setDailyReport(ensureSixMachines(data.dailyReport, currentShed));
        } else {
          setDailyReport(createDefaultReportForShed(currentShed, yesterdayStr));
        }
      } else {
        // Background refresh:
        // In TV mode, or if newly entered data is present, automatically show the lastly updated date's data
        const latestReport = getLatestUpdatedReport(loadedHistory, currentShed);
        const isTv = isTvModeRef.current;

        // Check if there is a future date with uploaded data newer than currentSelectedDate
        const curTime = parseUniversalDate(currentSelectedDate)?.getTime() || 0;
        const futureReport = loadedHistory
          .filter(r => {
            if (normalizeShed(r.shed) !== normalizeShed(currentShed)) return false;
            const hasData = (Array.isArray(r.entries) && r.entries.length > 0) || (Array.isArray(r.summaries) && r.summaries.length > 0);
            if (!hasData) return false;
            const rTime = parseUniversalDate(r.date)?.getTime() || 0;
            return rTime > curTime;
          })
          .sort((a, b) => (parseUniversalDate(b.date)?.getTime() || 0) - (parseUniversalDate(a.date)?.getTime() || 0))[0];

        // Only jump to newer/future dates automatically in TV Mode; keep manual date selection intact otherwise
        if (isTv && !options.preserveDate && futureReport) {
          setDailyReport(ensureSixMachines(futureReport, currentShed));
        } else if (isTv && !options.preserveDate && latestReport && latestReport.date !== currentSelectedDate) {
          setDailyReport(ensureSixMachines(latestReport, currentShed));
        } else {
          let updatedReport: DailyReport | null = null;
          if (loadedHistory && loadedHistory.length > 0) {
            updatedReport = loadedHistory.find(r => r.date === currentSelectedDate && normalizeShed(r.shed) === normalizeShed(currentShed))
              || null;
          }
          if (!updatedReport && data.dailyReport && data.dailyReport.date === currentSelectedDate && normalizeShed(data.dailyReport.shed) === normalizeShed(currentShed)) {
            updatedReport = data.dailyReport;
          }
          if (updatedReport) {
            setDailyReport(ensureSixMachines(updatedReport, currentShed));
          } else if (isTv && latestReport) {
            setDailyReport(ensureSixMachines(latestReport, currentShed));
          }
        }
      }

      if (data.machines && data.machines.length > 0) {
        const cleanMachines = data.machines.filter((m: any) => {
          const rf = (m.rfNo || (m as any).frameNo || '').trim().toUpperCase();
          return rf !== '' && rf !== 'M' && rf !== 'MC' && Boolean(rf.match(/\d+/));
        });
        setMachines(cleanMachines);
        if (typeof window !== 'undefined') {
          localStorage.setItem('spinning_machines', JSON.stringify(cleanMachines));
        }
      }
      if (data.rules !== undefined) {
        setIncentiveRules(data.rules || []);
      }
      if (data.counts !== undefined) {
        const cleanCounts = (data.counts || []).filter(c => c.count && !['all', '40s'].includes(c.count.toLowerCase().trim()));
        setCountConversions(cleanCounts);
      }

      let localSiderCounts: Record<string, number> = {};
      let localGaiterCounts: Partial<Record<Shift, number>> = {};
      if (typeof window !== 'undefined') {
        try {
          const localSaved = localStorage.getItem('spinning_settings');
          if (localSaved) {
            const parsed = JSON.parse(localSaved);
            if (parsed.machineSiderCounts) localSiderCounts = parsed.machineSiderCounts;
            if (parsed.gaiterCounts) localGaiterCounts = parsed.gaiterCounts;
          }
        } catch (e) {}
      }

      if (data.settings) {
        const rawCounts = (data.settings.machineSiderCounts && Object.keys(data.settings.machineSiderCounts).length > 0)
          ? data.settings.machineSiderCounts
          : (Object.keys(localSiderCounts).length > 0 ? localSiderCounts : (data.settings.machineSiderCounts || {}));
        const clampedCounts: Record<string, number> = {};
        Object.entries(rawCounts).forEach(([k, v]) => {
          clampedCounts[k] = Math.max(1, Math.min(2, Number(v) || 2));
        });
        setSettings(prev => ({ 
          ...prev, 
          ...data.settings,
          machineSiderCounts: clampedCounts,
          gaiterCounts: {
            I: data.settings.gaiterCounts?.I ?? localGaiterCounts.I ?? 1,
            II: data.settings.gaiterCounts?.II ?? localGaiterCounts.II ?? 1,
            III: data.settings.gaiterCounts?.III ?? localGaiterCounts.III ?? 1
          }
        }));
      } else if (Object.keys(localSiderCounts).length > 0 || Object.keys(localGaiterCounts).length > 0) {
        setSettings(prev => ({
          ...prev,
          ...(Object.keys(localSiderCounts).length > 0 ? { machineSiderCounts: localSiderCounts } : {}),
          ...(Object.keys(localGaiterCounts).length > 0 ? {
            gaiterCounts: {
              I: localGaiterCounts.I ?? prev.gaiterCounts?.I ?? 1,
              II: localGaiterCounts.II ?? prev.gaiterCounts?.II ?? 1,
              III: localGaiterCounts.III ?? prev.gaiterCounts?.III ?? 1
            }
          } : {})
        }));
      }
      if (data.frozenMonths) setFrozenMonths(data.frozenMonths);
      setIsSystemReady(true);

      const now = new Date();
      setLastRefreshedAt(now);
      lastRefreshTimeRef.current = now.getTime();

      if (!options.silent) {
        setRefreshToast('All data refreshed successfully');
        setTimeout(() => setRefreshToast(null), 2500);
      }
    } catch (err: any) {
      console.error('Failed to load/refresh data from Database:', err);
      setLastError(err?.message || 'Database connection error');
      setIsSystemReady(true);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  refreshAllDataRef.current = refreshAllData;

  // 5-Minute Auto-Refresh Timer for all data across devices (paused while on Allocation or manual date selection)
  useEffect(() => {
    // 1. Initial Load
    refreshAllData({ isInitial: true });

    const shouldPauseBackgroundSync = () =>
      !isTvModeRef.current && (isAutoRefreshPausedRef.current || activeTabRef.current === 'assignments');

    // 2. 5-Minute Periodic Auto-Refresh (300,000 ms)
    const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
    const intervalTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (shouldPauseBackgroundSync()) return;
      refreshAllData({ silent: true, preserveDate: true });
    }, AUTO_REFRESH_INTERVAL_MS);

    // 3. Refresh on window focus / tab visibility change only if > 5 minutes stale (prevents 10-request storms)
    const handleFocusOrVisible = () => {
      if (shouldPauseBackgroundSync()) return;
      const now = Date.now();
      if (now - lastRefreshTimeRef.current > 5 * 60 * 1000) {
        refreshAllData({ silent: true, preserveDate: true });
      }
    };

    window.addEventListener('focus', handleFocusOrVisible);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleFocusOrVisible();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // 4. Cross-tab instant synchronization via storage event
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'spinning_data_updated') {
        if (shouldPauseBackgroundSync()) return;
        refreshAllData({ silent: true, preserveDate: true });
      }
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      clearInterval(intervalTimer);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [refreshAllData]);

  // URL Parameter & Path Routing with Browser History Support
  useEffect(() => {
    // 1. Client-side cached machine restoration
    try {
      const cached = localStorage.getItem('spinning_machines');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMachines(parsed);
        }
      }
    } catch {}

    // 2. Synchronize active tab from URL path or search parameters safely on client mount
    const params = new URLSearchParams(window.location.search);
    if (params.get('tv') === 'true' || params.get('mode') === 'tv') {
      setIsTvMode(true);
    }
    const tabParam = params.get('tab') || params.get('view') || params.get('page');
    if (tabParam === 'supervisor' || params.get('supervisor') === 'true') {
      setIsSupervisorMode(true);
      setActiveTabState('assignments');
    } else if (tabParam) {
      setActiveTabState(tabParam);
    } else {
      const pathSlug = window.location.pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();
      if (pathSlug) {
        setActiveTabState(pathSlug);
      }
    }

    // 3. Listen to browser Back/Forward navigation
    const handlePopState = () => {
      const pathSlug = window.location.pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();
      const currentParams = new URLSearchParams(window.location.search);
      const currentTab = currentParams.get('tab') || currentParams.get('view') || currentParams.get('page');
      setActiveTabState(currentTab || pathSlug || 'dashboard');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // ESC key to exit TV mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTvMode) {
        setIsTvMode(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTvMode]);

  // Synchronize month/year with active dailyReport
  useEffect(() => {
    if (dailyReport && dailyReport.date) {
      const parts = parseUniversalDateParts(dailyReport.date);
      if (parts && parts.year > 2000) {
        setSelectedMonth(parts.month);
        setSelectedYear(parts.year);
      }
    }
  }, [dailyReport.date]);


  // Manual Sync to Database
  const forceSync = async () => {
    setIsManualSyncing(true);
    setSaveStatus('saving');
    try {
      await Promise.all([
        apiClient.saveDailyReport(dailyReport),
        apiClient.saveReportHistory(reportHistory),
        apiClient.saveWorkers(workers),
        apiClient.saveMachines(machines),
        apiClient.saveRules(incentiveRules),
        apiClient.saveSettings(settings),
        apiClient.saveMachineEm(machineEm)
      ]);
      setSaveStatus('saved');
      setSyncResultModal({
        show: true,
        title: 'Sync Complete',
        message: 'All daily statements, worker allocations, and system settings have been securely saved to Database.',
        success: true
      });
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch (err: any) {
      setSaveStatus('error');
      setLastError(err?.message || 'Sync failed');
      setSyncResultModal({
        show: true,
        title: 'Sync Error',
        message: `Failed to save changes to Database: ${err?.message || 'Connection error'}`,
        success: false
      });
    } finally {
      setIsManualSyncing(false);
    }
  };

  // Google Sheets Sync
  const syncData = async () => {
    if (!settings.googleSheetUrl && !settings.machineEmGoogleSheetUrl) return;
    try {
      const now = new Date().toLocaleString();
      let updatedSettings = { ...settings };

      if (settings.googleSheetUrl) {
        const { workers: newWorkers, rules: newRules } = await syncFromGoogleSheet(settings.googleSheetUrl);
        if (newWorkers.length > 0) {
          const mergedWorkers = mergeDuplicateWorkers([...workers, ...newWorkers]);
          setWorkers(mergedWorkers);
          await apiClient.saveWorkers(mergedWorkers);
        }
        if (newRules.length > 0) {
          setIncentiveRules(newRules);
          await apiClient.saveRules(newRules);
        }
        updatedSettings.lastSyncDate = now;
      }

      if (settings.machineEmGoogleSheetUrl) {
        try {
          const syncedEm = await syncMachineEmFromGoogleSheet(settings.machineEmGoogleSheetUrl);
          if (syncedEm && Object.keys(syncedEm).length > 0) {
            const mergedEm = { ...machineEm, ...syncedEm };
            setMachineEm(mergedEm);
            await apiClient.saveMachineEm(mergedEm);
            updatedSettings.lastMachineEmSyncDate = now;
          }
        } catch (emErr) {
          console.error('Failed to sync Machine EM from Google Sheet:', emErr);
        }
      }

      setSettings(updatedSettings);
      await apiClient.saveSettings(updatedSettings);
      alert('Google Sheet data synchronized successfully to Database!');
    } catch (err: any) {
      console.error(err);
      alert('Error syncing from Google Sheets. Check console and URL.');
    }
  };

  // WhatsApp Message Generators
  const generateWhatsAppMessage = (report: DailyReport) => {
    const dateStr = report.date || new Date().toLocaleDateString('en-GB');
    const machineData: Record<string, { actual: number; target: number; sumEff: number; count: number; counts: string[] }> = {};

    if (report.entries && Array.isArray(report.entries)) {
      report.entries.forEach(e => {
        if (!e.frameNo) return;
        if (!machineData[e.frameNo]) {
          machineData[e.frameNo] = { actual: 0, target: 0, sumEff: 0, count: 0, counts: [] };
        }
        machineData[e.frameNo].actual += e.productionActual || 0;
        machineData[e.frameNo].target += e.productionTarget || 0;
        if (e.efficiency) {
          machineData[e.frameNo].sumEff += e.efficiency;
          machineData[e.frameNo].count += 1;
        }
        if (e.count && !machineData[e.frameNo].counts.includes(e.count)) {
          machineData[e.frameNo].counts.push(e.count);
        }
      });
    }

    const totalTarget = Math.round(report.totalProductionTarget || Object.values(machineData).reduce((sum, m) => sum + m.target, 0));
    const totalActual = Math.round(report.totalProductionActual || Object.values(machineData).reduce((sum, m) => sum + m.actual, 0));
    const overallEff = totalTarget > 0 ? ((totalActual / totalTarget) * 100).toFixed(1) : '0';

    let text = `*📢 SPINMONITOR AI - DAILY PRODUCTION STATEMENT*\n`;
    text += `*Date:* ${dateStr}\n\n`;
    text += `*PRODUCTION SUMMARY:*\n`;
    text += `• Total Target: *${totalTarget.toLocaleString('en-IN')} Kg*\n`;
    text += `• Total Actual: *${totalActual.toLocaleString('en-IN')} Kg*\n`;
    text += `• Avg Efficiency: *${overallEff}%*\n\n`;

    const sortedFrames = Object.keys(machineData).sort();
    if (sortedFrames.length > 0) {
      text += `*MACHINE PERFORMANCE:*\n`;
      sortedFrames.forEach(frame => {
        const m = machineData[frame];
        const eff = m.count > 0 ? (m.sumEff / m.count).toFixed(1) : '0';
        const countsStr = m.counts.join(', ') || '';
        text += `• *${frame}* (${countsStr}): *${Math.round(m.actual).toLocaleString('en-IN')}* / ${Math.round(m.target).toLocaleString('en-IN')} Kg | *${eff}%* Eff\n`;
      });
    }

    text += `\n_Generated automatically by SpinMonitor AI_`;
    return encodeURIComponent(text);
  };

  const generateEmStatementMessage = (report: DailyReport) => {
    const dateStr = report.date || new Date().toLocaleDateString('en-GB');
    let text = `*⚠️ SPINMONITOR AI - DAILY EM STATEMENT*\n`;
    text += `*Date:* ${dateStr}\n\n`;
    text += `*HIGH EM / BREAKS DETECTED:*\n`;

    const highEmEntries: { frameNo: string; shift: Shift; emValue: number; siders: string }[] = [];
    const highLimit = settings.emHighLimit ?? 4;

    if (report.entries && Array.isArray(report.entries)) {
      report.entries.forEach(e => {
        const shiftNum = e.shift === 'I' ? 1 : e.shift === 'II' ? 2 : 3;
        let emValue = machineEm?.[report.date]?.[e.frameNo]?.[shiftNum];
        if (emValue === undefined) emValue = e.doffEmt;

        if (emValue !== undefined && emValue > highLimit) {
          const assignedSiders = e.siderIds ? e.siderIds.map(id => {
            const w = workers.find(work => work.id === id);
            return w ? `${w.name} (${w.tNo})` : '';
          }).filter(Boolean).join(', ') : (e.siderId ? (workers.find(work => work.id === e.siderId)?.name || '') : '');

          highEmEntries.push({
            frameNo: e.frameNo,
            shift: e.shift,
            emValue,
            siders: assignedSiders || e.siderName || 'Unassigned'
          });
        }
      });
    }

    if (highEmEntries.length > 0) {
      highEmEntries.forEach(item => {
        text += `• *Frame ${item.frameNo}* (Shift ${item.shift}): *${item.emValue.toFixed(1)} EM* (Limit: ${highLimit})\n  Operator: ${item.siders}\n`;
      });
    } else {
      text += `✅ All machines operating within safe EM threshold (< ${highLimit} EM).\n`;
    }

    text += `\n_Generated automatically by SpinMonitor AI_`;
    return encodeURIComponent(text);
  };

  const generateIncentiveStatementMessage = (report: DailyReport) => {
    const dateStr = report.date || new Date().toLocaleDateString('en-GB');
    let text = `*💰 SPINMONITOR AI - DAILY INCENTIVE STATEMENT*\n`;
    text += `*Date:* ${dateStr}\n\n`;
    text += `*INCENTIVE LEDGER SUMMARY:*\n`;

    const workerIncentives: Record<string, { name: string; tNo: string; amount: number; roles: string[] }> = {};

    if (report.entries && Array.isArray(report.entries)) {
      report.entries.forEach(entry => {
        const numSlots = entry.siderIds?.length || (entry.siderId ? 1 : 2);
        for (let sIdx = 0; sIdx < Math.min(2, Math.max(1, numSlots)); sIdx++) {
          const wId = entry.siderIds?.[sIdx] || (sIdx === 0 ? entry.siderId : '');
          if (!wId) continue;
          const payout = calculateSiderSlotIncentive(entry, sIdx, report, incentiveRules, workers);
          if (payout <= 0) continue;

          const workerObj = resolveWorker(wId, entry.siderName, workers);
          const key = workerObj.tNo || workerObj.id;
          if (!workerIncentives[key]) {
            workerIncentives[key] = { name: workerObj.name, tNo: workerObj.tNo, amount: 0, roles: [] };
          }
          workerIncentives[key].amount += payout;
          if (!workerIncentives[key].roles.includes('Operator')) {
            workerIncentives[key].roles.push('Operator');
          }
        }
      });
    }

    const shifts: Shift[] = ['I', 'II', 'III'];
    shifts.forEach(shift => {
      const gaiters = report.gaiters?.[shift] || [];

      gaiters.forEach(gid => {
        const payout = getGaiterIncentive(report, shift, incentiveRules, workers, gid, report.shed);
        if (payout <= 0) return;
        const workerObj = resolveWorker(gid, undefined, workers);
        const key = workerObj.tNo || workerObj.id;
        if (!workerIncentives[key]) {
          workerIncentives[key] = { name: workerObj.name, tNo: workerObj.tNo, amount: 0, roles: [] };
        }
        workerIncentives[key].amount += payout;
        if (!workerIncentives[key].roles.includes('Gaiter')) {
          workerIncentives[key].roles.push('Gaiter');
        }
      });
    });

    const sortedKeys = Object.keys(workerIncentives).sort((a, b) => {
      const aNum = parseInt(workerIncentives[a].tNo);
      const bNum = parseInt(workerIncentives[b].tNo);
      if (!isNaN(aNum) && !isNaN(bNum)) return aNum - bNum;
      return a.localeCompare(b);
    });

    let totalPayout = 0;
    if (sortedKeys.length > 0) {
      sortedKeys.forEach(key => {
        const item = workerIncentives[key];
        const cappedAmount = Math.min(120, item.amount);
        totalPayout += cappedAmount;
        text += `• *T.No ${item.tNo}* - ${item.name} (${item.roles.join('/')}): *₹${formatIncentiveAmount(cappedAmount)}*\n`;
      });
      text += `\n*Total Daily Payout:* *₹${formatIncentiveAmount(totalPayout)}*\n`;
    } else {
      text += `No incentives earned for this date.\n`;
    }

    text += `\n_Generated automatically by SpinMonitor AI_`;
    return encodeURIComponent(text);
  };

  const activeDailyReportRef = useRef<DailyReport | null>(null);
  activeDailyReportRef.current = activeDailyReport;

  // Helper to update activeDailyReport whether it is dailyReport or in reportHistory
  const updateActiveReport = (updater: (prev: DailyReport) => DailyReport) => {
    const currentActive = activeDailyReportRef.current || activeDailyReport;
    if (!currentActive) return;

    const updated = updater(currentActive);
    const updatedShed = updated.shed || selectedShed || 'Shed 1';
    const updatedDate = updated.date;

    // Update ref synchronously so rapid consecutive allocations (e.g. LH + RH / + Both) never use stale state
    activeDailyReportRef.current = updated;

    // 1. Keep dailyReport state in sync immediately
    setDailyReport(updated);

    // 2. Always update or add into reportHistory for this date & shed
    setReportHistory(prev => {
      const idx = prev.findIndex(
        r => r.date === updatedDate && normalizeShed(r.shed || 'Shed 1') === normalizeShed(updatedShed)
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = updated;
        return next;
      }
      return [...prev, updated];
    });

    // 3. Persist to MongoDB
    apiClient.saveDailyReport(updated).catch(err => {
      console.error('Failed to save updated report:', err);
    });
  };

  // Assignments Handlers: supports same operator (matched by token + name) for 1-4 sides across up to 2 machines (never 3 machines)
  const assignWorkerToMachine = (entryIndex: number, siderId: string, slotIndex: number = 0) => {
    if (siderId) {
      let conflictMsg: string | null = null;
      const worker = workers.find(w => w.id === siderId) || resolveWorker(siderId, undefined, workers);
      const name = worker ? worker.name : siderId;
      const workerLabel = worker?.tNo ? `${name} (T.No ${worker.tNo})` : name;
      const targetEntry = activeDailyReport.entries[entryIndex];
      const targetShift = targetEntry?.shift || 'I';
      const targetFrame = targetEntry?.frameNo || '';

      const entryHasTargetWorker = (entry: ProductionEntry) => {
        const ids = entry.siderIds?.length ? entry.siderIds : (entry.siderId ? [entry.siderId] : []);
        return ids.some(id => isSameWorkerAllocation(id, entry.siderName, worker, workers));
      };

      // 1. Cross-shift check: worker can only work in one shift per day
      activeDailyReport.entries.forEach((entry) => {
        if (entry.shift !== targetShift && entryHasTargetWorker(entry)) {
          conflictMsg = `${workerLabel} is already assigned to Machine ${entry.frameNo} in Shift ${entry.shift}. A worker can only work in one shift per day.`;
        }
      });

      // 2. Cross-role checks: Gaiter or AI Linkconer
      if (activeDailyReport.gaiters) {
        (['I', 'II', 'III'] as Shift[]).forEach(shift => {
          const gaiterIds = activeDailyReport.gaiters?.[shift] || [];
          if (gaiterIds.some(gid => isSameWorkerAllocation(gid, undefined, worker, workers))) {
            conflictMsg = `${workerLabel} is already assigned as a Gaiter in Shift ${shift} today.`;
          }
        });
      }

      if (activeDailyReport.aiCones) {
        (['I', 'II', 'III'] as Shift[]).forEach(shift => {
          const aiConeIds = activeDailyReport.aiCones?.[shift] || [];
          if (aiConeIds.some(aid => isSameWorkerAllocation(aid, undefined, worker, workers))) {
            conflictMsg = `${workerLabel} is already assigned as an AI Linkconer in Shift ${shift} today.`;
          }
        });
      }

      // 3. Machine allocation limit in the same shift: up to 2 distinct machines (1, 2, 3, or 4 sides total; never 3 machines)
      if (!conflictMsg) {
        const assignedMachinesInShift = new Set<string>();
        activeDailyReport.entries.forEach((entry, idx) => {
          if (entry.shift === targetShift && idx !== entryIndex && entryHasTargetWorker(entry)) {
            assignedMachinesInShift.add(entry.frameNo);
          }
        });

        if (!assignedMachinesInShift.has(targetFrame) && assignedMachinesInShift.size >= 2) {
          conflictMsg = `${workerLabel} is already allocated to 2 machines (${Array.from(assignedMachinesInShift).join(', ')}) in Shift ${targetShift}. An operator can only be allocated to at most 2 machines (1–4 sides), never 3 machines.`;
        }
      }

      if (conflictMsg) {
        alert(`Allocation Blocked:\n\n${conflictMsg}`);
        return;
      }
    }

    updateActiveReport(prev => {
      const newEntries = [...prev.entries];
      const worker = workers.find(w => w.id === siderId);
      const entry = { ...newEntries[entryIndex] };

      const siderIds = [...(entry.siderIds || [])];
      siderIds[slotIndex] = siderId || '';

      if (slotIndex === 0) {
        entry.siderId = siderId || '';
        entry.siderName = worker ? worker.name : '';
      } else if (!entry.siderName && worker) {
        entry.siderName = worker.name;
      }

      entry.siderIds = siderIds.map(id => id || '');
      newEntries[entryIndex] = entry;
      return { ...prev, entries: newEntries, timestamp: Date.now() };
    });
  };

  const assignGaiter = (shift: Shift, gaiterIds: string[]) => {
    const activeIds = gaiterIds.filter(id => id);
    let conflictMsg: string | null = null;

    activeIds.forEach(siderId => {
      const worker = workers.find(w => w.id === siderId);
      const name = worker ? worker.name : siderId;

      (['I', 'II', 'III'] as Shift[]).forEach(s => {
        if (s === shift) return;
        if ((activeDailyReport.gaiters?.[s] || []).includes(siderId)) {
          conflictMsg = `${name} is already assigned as a Gaiter in Shift ${s} today.`;
        }
      });

      activeDailyReport.entries.forEach(entry => {
        if (entry.siderId === siderId || (entry.siderIds && entry.siderIds.includes(siderId))) {
          conflictMsg = `${name} is already assigned to Machine ${entry.frameNo} in Shift ${entry.shift} today.`;
        }
      });
    });

    if (conflictMsg) {
      alert(`Duplicate Allocation Blocked:\n\n${conflictMsg}\n\nA worker can only be allotted once per day.`);
      return;
    }

    updateActiveReport(prev => ({
      ...prev,
      gaiters: {
        ...(prev.gaiters || { I: [], II: [], III: [] }),
        [shift]: gaiterIds.map(id => id || '')
      } as Record<Shift, string[]>,
      timestamp: Date.now()
    }));
  };

  const assignAiCone = (shift: Shift, aiConeIds: string[]) => {
    updateActiveReport(prev => ({
      ...prev,
      aiCones: {
        ...(prev.aiCones || { I: [], II: [], III: [] }),
        [shift]: aiConeIds.map(id => id || '')
      } as Record<Shift, string[]>,
      timestamp: Date.now()
    }));
  };

  const assignFitter = (shift: Shift, fitterIds: string[]) => {
    updateActiveReport(prev => ({
      ...prev,
      fitters: {
        ...(prev.fitters || { I: [], II: [], III: [] }),
        [shift]: fitterIds.map(id => id || '')
      } as Record<Shift, string[]>,
      timestamp: Date.now()
    }));
  };

  const assignMachineGaiter = (entryIndex: number | number[], gaiterId: string) => {
    const indices = Array.isArray(entryIndex) ? entryIndex : [entryIndex];
    if (indices.length === 0) return;

    if (gaiterId) {
      let conflictMsg: string | null = null;
      const worker = workers.find(w => w.id === gaiterId);
      const name = worker ? worker.name : gaiterId;
      const targetShift = activeDailyReport.entries[indices[0]]?.shift;

      activeDailyReport.entries.forEach((entry, idx) => {
        if (indices.includes(idx)) return;
        if (entry.siderId === gaiterId || (entry.siderIds && entry.siderIds.includes(gaiterId))) {
          conflictMsg = `${name} is already assigned as a Sider on Machine ${entry.frameNo} in Shift ${entry.shift} today.`;
        }
        if (entry.gaiterId === gaiterId && entry.shift !== targetShift) {
          conflictMsg = `${name} is already assigned as a Gaiter in Shift ${entry.shift} today.`;
        }
      });

      if (activeDailyReport.aiCones) {
        (['I', 'II', 'III'] as Shift[]).forEach(shift => {
          const aiConeIds = activeDailyReport.aiCones?.[shift] || [];
          if (aiConeIds.includes(gaiterId)) {
            conflictMsg = `${name} is already assigned as an AI Linkconer in Shift ${shift} today.`;
          }
        });
      }

      if (conflictMsg) {
        alert(`Duplicate Allocation Blocked:\n\n${conflictMsg}\n\nA worker can only be allotted once per day and cannot work in another shift.`);
        return;
      }
    }

    updateActiveReport(prev => {
      const newEntries = [...prev.entries];
      const worker = workers.find(w => w.id === gaiterId);
      const targetShift = newEntries[indices[0]]?.shift || 'I';

      indices.forEach(idx => {
        if (newEntries[idx]) {
          newEntries[idx] = {
            ...newEntries[idx],
            gaiterId: gaiterId || '',
            gaiterName: worker ? worker.name : ''
          };
        }
      });

      // Synchronize overall shift gaiters list
      const shiftGaiters = Array.from(new Set(
        newEntries
          .filter(e => e.shift === targetShift && e.gaiterId)
          .map(e => e.gaiterId as string)
      ));

      return {
        ...prev,
        entries: newEntries,
        gaiters: {
          ...(prev.gaiters || { I: [], II: [], III: [] }),
          [targetShift]: shiftGaiters
        } as Record<Shift, string[]>,
        timestamp: Date.now()
      };
    });
  };

  const assignMachineGaiterSide = (entryIndex: number | number[], gaiterSide: string) => {
    const indices = Array.isArray(entryIndex) ? entryIndex : [entryIndex];
    if (indices.length === 0) return;

    updateActiveReport(prev => {
      const newEntries = [...prev.entries];
      indices.forEach(idx => {
        if (newEntries[idx]) {
          newEntries[idx] = {
            ...newEntries[idx],
            gaiterSide: (gaiterSide || 'LH,RH') as any
          };
        }
      });
      return { ...prev, entries: newEntries, timestamp: Date.now() };
    });
  };

  const copyAllocationsFromReport = (sourceDate: string, targetShift?: Shift | 'ALL') => {
    const activeNorm = normalizeShed(selectedShed);
    const sourceReport = currentShedHistory.find(r => r.date === sourceDate) ||
      reportHistory.find(r => r.date === sourceDate && normalizeShed(r.shed) === activeNorm);
    if (!sourceReport) {
      alert(`Source report for date ${sourceDate} not found in ${selectedShed}.`);
      return;
    }

    updateActiveReport(prev => {
      const newEntries = prev.entries.map(targetEntry => {
        if (targetShift && targetShift !== 'ALL' && targetEntry.shift !== targetShift) return targetEntry;
        const sourceEntry = sourceReport.entries.find(e => e.frameNo === targetEntry.frameNo && e.shift === targetEntry.shift);
        if (sourceEntry) {
          return {
            ...targetEntry,
            siderId: sourceEntry.siderId || '',
            siderName: sourceEntry.siderName || '',
            siderIds: sourceEntry.siderIds ? [...sourceEntry.siderIds] : [],
            gaiterId: sourceEntry.gaiterId || '',
            gaiterName: sourceEntry.gaiterName || ''
          };
        }
        return targetEntry;
      });

      return {
        ...prev,
        entries: newEntries,
        gaiters: sourceReport.gaiters ? { ...sourceReport.gaiters } : prev.gaiters,
        aiCones: sourceReport.aiCones ? { ...sourceReport.aiCones } : prev.aiCones,
        fitters: sourceReport.fitters ? { ...sourceReport.fitters } : prev.fitters,
        timestamp: Date.now()
      };
    });
  };

  const createBlankReport = (date: string, silent = false) => {
    const existing = currentShedHistory.find(r => r.date === date);
    if (existing) {
      setDailyReport(existing);
      return;
    }

    const newReport: DailyReport = createDefaultReportForShed(selectedShed, date);
    // Set in memory for active editing/viewing; do NOT auto-persist blank 0-metrics to database
    setDailyReport(newReport);
    if (!silent) {
      alert(`Blank report initialized for ${date} in ${selectedShed}`);
    }
  };

  const handleTopDateChange = (newDate: string, options?: { resumeAutoRefresh?: boolean }) => {
    if (!newDate) return;
    if (options?.resumeAutoRefresh) {
      manualPinnedDateRef.current = null;
      if (activeTabRef.current !== 'assignments') {
        isAutoRefreshPausedRef.current = false;
        setIsAutoRefreshPaused(false);
      }
    } else {
      // Manual date selection: pause ongoing periodic auto-refresh, then instantly refresh this date's data
      manualPinnedDateRef.current = newDate;
      isAutoRefreshPausedRef.current = true;
      setIsAutoRefreshPaused(true);
    }

    const existing = currentShedHistory.find(r => r.date === newDate);
    if (existing) {
      dailyReportRef.current = existing;
      setDailyReport(existing);
    } else {
      createBlankReport(newDate, true);
    }

    // Immediately pull fresh server data for the chosen date (while preserving newDate)
    refreshAllData({ silent: true, preserveDate: true });
  };

  // Auto-detect calendar day rollover at midnight: silently check for updates without advancing date to an empty tomorrow
  const calendarDayRef = useRef(getTodayUniversalDate());
  useEffect(() => {
    const checkMidnightRollover = () => {
      const currentToday = getTodayUniversalDate();
      if (currentToday !== calendarDayRef.current) {
        console.log(`[Midnight Rollover] Calendar day changed from ${calendarDayRef.current} to ${currentToday}. Silently checking for newly uploaded data...`);
        calendarDayRef.current = currentToday;
        if (!isTvModeRef.current && (isAutoRefreshPausedRef.current || activeTabRef.current === 'assignments')) {
          return;
        }
        refreshAllData({ silent: true, preserveDate: true });
      }
    };

    const midnightTimer = setInterval(checkMidnightRollover, 60000);
    return () => clearInterval(midnightTimer);
  }, [refreshAllData]);

  const changeReportDate = (oldDate: string, newDate: string) => {
    if (oldDate === newDate) return;
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(newDate)) {
      alert('Invalid date format. Please use DD/MM/YYYY');
      return;
    }

    setReportHistory(prev => prev.map(r => r.date === oldDate ? { ...r, date: newDate, timestamp: Date.now() } : r));
    setDailyReport(prev => prev.date === oldDate ? { ...prev, date: newDate, timestamp: Date.now() } : prev);
    apiClient.saveDailyReport({ ...dailyReport, date: newDate }).catch(() => {});
    alert(`Changed report date to ${newDate}`);
  };

  // Master Data CRUD
  const addWorker = async (worker: Omit<Sider, 'id'>) => {
    try {
      const newWorker: Sider = { ...worker, id: generateUUID() };
      const updated = [...workers, newWorker];
      setWorkers(updated);
      await apiClient.saveWorker(newWorker);
    } catch (err: any) {
      console.error('Error adding worker:', err);
      alert(`Error saving worker: ${err?.message || 'Unknown error'}`);
    }
  };

  const updateWorker = async (worker: Sider) => {
    const updated = workers.map(w => w.id === worker.id ? worker : w);
    setWorkers(updated);
    await apiClient.saveWorker(worker);
  };

  const deleteWorker = async (id: string) => {
    const updated = workers.filter(w => w.id !== id);
    setWorkers(updated);
    await apiClient.deleteWorker(id);
  };

  const clearAllWorkers = async () => {
    if (window.confirm('Are you SURE you want to delete ALL workers? This cannot be undone.')) {
      setWorkers([]);
      await apiClient.clearAllWorkers();
    }
  };

  const bulkDeleteWorkers = async (ids: string[]) => {
    const updated = workers.filter(w => !ids.includes(w.id));
    setWorkers(updated);
    await apiClient.saveWorkers(updated);
  };

  const importWorkers = async (imported: Sider[], mode: 'replace' | 'merge') => {
    let updated: Sider[] = [];
    if (mode === 'replace') {
      updated = imported;
    } else {
      const map = new Map<string, Sider>();
      workers.forEach(w => map.set(w.tNo || w.id, w));
      imported.forEach(w => map.set(w.tNo || w.id, w));
      updated = Array.from(map.values());
    }
    setWorkers(updated);
    await apiClient.saveWorkers(updated);
  };

  const saveMachine = async (machine: MachineMasterItem) => {
    setMachines(prev => {
      const exists = prev.some(m => m.id === machine.id || m.rfNo === machine.rfNo);
      const updated = exists 
        ? prev.map(m => (m.id === machine.id || m.rfNo === machine.rfNo) ? machine : m)
        : [...prev, machine];
      if (typeof window !== 'undefined') {
        localStorage.setItem('spinning_machines', JSON.stringify(updated));
      }
      return updated;
    });
    await apiClient.saveMachine(machine);
  };

  const deleteMachine = async (id: string) => {
    setMachines(prev => {
      const updated = prev.filter(m => m.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('spinning_machines', JSON.stringify(updated));
      }
      return updated;
    });
    await apiClient.deleteMachine(id);
  };

  const resetStandardMachines = async (shed?: string) => {
    try {
      const p = parseUniversalDateParts(activeDailyReport?.date);
      const mParam = p ? `&month=${p.month}&year=${p.year}` : '';
      const res = await fetch(`/api/machines?syncFromReports=true&startFresh=true${mParam}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        const restored = json.data;
        setMachines(restored);
        if (typeof window !== 'undefined') {
          localStorage.setItem('spinning_machines', JSON.stringify(restored));
        }
        return;
      }
    } catch (err) {
      console.error('Error resetting standard machines from reports:', err);
    }
  };

  const saveCountConversion = async (conv: CountConversion) => {
    const convShed = conv.shed || selectedShed || 'Shed 1';
    const cleanCount = conv.count.trim();
    const cleanConv: CountConversion = {
      ...conv,
      count: cleanCount,
      shed: convShed
    };
    setCountConversions(prev => {
      const filtered = prev.filter(c => !(
        c.count.trim().toLowerCase() === cleanCount.toLowerCase() &&
        (c.shed || 'Shed 1') === convShed
      ));
      return [...filtered, cleanConv];
    });
    await apiClient.saveCountConversion(cleanConv);

    // Live 40s recalculation across dailyReport and reportHistory for this shed
    const factor = cleanConv.multiplicationFactor;
    const recalcReport = (r: DailyReport): DailyReport => {
      if (convShed !== 'All Sheds' && normalizeShed(r.shed) !== normalizeShed(convShed)) return r;
      let changed = false;
      const newEntries = (r.entries || []).map(e => {
        if (e.count && isCountNameMatching(e.count, cleanCount)) {
          changed = true;
          return {
            ...e,
            gps40sCon: (e.gpsActual || 0) > 0 ? Number(((e.gpsActual || 0) * factor).toFixed(2)) : 0,
            production40s: (e.productionActual || 0) > 0 ? Math.round(e.productionActual * factor) : 0
          };
        }
        return e;
      });
      return changed ? { ...r, entries: newEntries } : r;
    };

    setDailyReport(prev => recalcReport(prev));
    setReportHistory(prev => prev.map(recalcReport));
  };

  const syncMastersFromReports = async (reportOrReports: DailyReport | DailyReport[]) => {
    const reportList = Array.isArray(reportOrReports) ? reportOrReports : [reportOrReports];
    if (reportList.length === 0) return;

    let updatedMachines = [...machines];
    let machinesModified = false;
    let updatedConversions = [...countConversions];
    let conversionsModified = false;

    for (const rep of reportList) {
      const shed = rep.shed || selectedShed || 'Shed 1';
      const machineMap = new Map<string, { rfNo: string; count: string; actualGps: number; stdGps: number; prodKg: number }>();

      (rep.entries || []).forEach(e => {
        const rf = (e.frameNo || '').trim();
        if (!rf || rf.toUpperCase() === 'M' || rf.toUpperCase() === 'MC' || !rf.match(/\d+/)) return;
        const cnt = (e.count || '').trim();
        const existing = machineMap.get(rf.toUpperCase());
        machineMap.set(rf.toUpperCase(), {
          rfNo: rf,
          count: cnt || existing?.count || '',
          actualGps: e.gpsActual || existing?.actualGps || 0,
          stdGps: e.gpsTarget || existing?.stdGps || 0,
          prodKg: (existing?.prodKg || 0) + (e.productionActual || 0)
        });
      });

      (rep.summaries || []).forEach(s => {
        const rf = (s.frameNo || '').trim();
        if (!rf || rf.toUpperCase() === 'M' || rf.toUpperCase() === 'MC' || !rf.match(/\d+/)) return;
        const cnt = (s.count || '').trim();
        const existing = machineMap.get(rf.toUpperCase());
        machineMap.set(rf.toUpperCase(), {
          rfNo: rf,
          count: cnt || existing?.count || '',
          actualGps: s.avgGps || existing?.actualGps || 0,
          stdGps: s.stdGps || existing?.stdGps || 0,
          prodKg: s.actualProd || existing?.prodKg || 0
        });
      });

      machineMap.forEach((data, rfUpper) => {
        const idx = updatedMachines.findIndex(m => 
          m.rfNo.trim().toUpperCase() === rfUpper && (m.shed || 'Shed 1') === shed
        );
        if (idx >= 0) {
          if (data.count && updatedMachines[idx].count !== data.count) {
            updatedMachines[idx] = {
              ...updatedMachines[idx],
              count: data.count,
              actualGps: data.actualGps || updatedMachines[idx].actualGps,
              stdGps: data.stdGps || updatedMachines[idx].stdGps,
              productionKg: data.prodKg || updatedMachines[idx].productionKg
            };
            machinesModified = true;
          }
        } else {
          updatedMachines.push({
            id: `m-${rfUpper.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${shed.toLowerCase().replace(/\s+/g, '-')}`,
            rfNo: data.rfNo,
            description: `RING FRAME ${data.rfNo} - ${shed.toUpperCase()}`,
            shed,
            count: data.count || '',
            actualGps: data.actualGps,
            stdGps: data.stdGps,
            productionKg: data.prodKg
          });
          machinesModified = true;
        }

        if (data.count) {
          const cleanCount = data.count.trim();
          const exists = updatedConversions.some(c => 
            c.count.trim().toLowerCase() === cleanCount.toLowerCase() &&
            ((c.shed || 'Shed 1') === shed || (c.shed || '') === 'All Sheds')
          );
          if (!exists) {
            const factor = cleanCount.toLowerCase().includes('40') ? 1.0 : 1.0;
            updatedConversions.push({
              count: cleanCount,
              multiplicationFactor: factor,
              description: `Auto-imported count (${cleanCount})`,
              shed
            });
            conversionsModified = true;
          }
        }
      });
    }

    if (machinesModified) {
      const cleanMachines = updatedMachines.filter(m => {
        const rf = (m.rfNo || (m as any).frameNo || '').trim().toUpperCase();
        return rf !== '' && rf !== 'M' && rf !== 'MC' && Boolean(rf.match(/\d+/));
      });
      setMachines(cleanMachines);
      if (typeof window !== 'undefined') {
        localStorage.setItem('spinning_machines', JSON.stringify(cleanMachines));
      }
      await apiClient.saveMachines(cleanMachines);
    }

    if (conversionsModified) {
      setCountConversions(updatedConversions);
      await apiClient.saveCountConversions(updatedConversions);
    }

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('spinning_data_updated', Date.now().toString());
      } catch {}
    }
  };

  const deleteCountConversion = async (count: string, shed?: string) => {
    const targetShed = shed && shed !== 'All' && shed !== 'All Sheds' ? shed : undefined;
    const cleanCount = count.trim().toLowerCase();
    setCountConversions(prev => prev.filter(c => {
      if (c.count.trim().toLowerCase() !== cleanCount) return true;
      if (targetShed && (c.shed || 'Shed 1') !== targetShed) return true;
      return false;
    }));
    await apiClient.deleteCountConversion(count, targetShed);
  };

  const updateIncentiveRulesOnline = async (newRules: IncentiveRule[]) => {
    const fallbackShed = selectedShed || 'Shed 1';
    const seen = new Set<string>();
    const normalized: IncentiveRule[] = [];
    for (let i = newRules.length - 1; i >= 0; i--) {
      const r = newRules[i];
      if (!r || !r.count) continue;
      const cleanCount = r.count.trim();
      const s = r.shed || fallbackShed;
      const d = r.department || 'Sider';
      const normCount = normalizeCountName(cleanCount);
      const normShed = normalizeShed(s);
      const key = `${normCount}__${d.toLowerCase()}__${normShed.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        normalized.unshift({
          ...r,
          count: cleanCount,
          shed: s,
          department: d
        });
      }
    }
    setIncentiveRules(normalized);
    await apiClient.saveRules(normalized);
  };


  const handleToggleFreezeMonth = useCallback(async (m: number, y: number) => {
    const monthKey = getMonthKey(m, y);
    const existing = frozenMonths[monthKey];
    if (existing) {
      const copy = { ...frozenMonths };
      delete copy[monthKey];
      setFrozenMonths(copy);
      await apiClient.toggleFreezeMonth(existing, true);
    } else {
      const rec = computeFrozenMonthRecord(m, y, reportHistory, workers, incentiveRules, 'admin');
      const next = { ...frozenMonths, [monthKey]: rec };
      setFrozenMonths(next);
      await apiClient.toggleFreezeMonth(rec, false);
    }
  }, [frozenMonths, reportHistory, workers, incentiveRules]);

  const seedHistoricalData = async () => {
    await apiClient.seedHistoricalApril();
    const refreshed = await apiClient.fetchInitialData();
    if (refreshed.history) setReportHistory(refreshed.history);
    alert('April historical reports imported into Database successfully!');
  };

  const availableYears = useMemo(() => {
    const yearSet = new Set<string>();
    const currentYear = new Date().getFullYear();
    for (let y = currentYear - 3; y <= currentYear + 2; y++) {
      yearSet.add(String(y));
    }
    reportHistory.forEach(r => {
      const parts = parseUniversalDateParts(r.date);
      if (parts && parts.year) yearSet.add(String(parts.year));
    });
    return Array.from(yearSet).sort((a, b) => Number(b) - Number(a));
  }, [reportHistory]);

  const promptDeleteAllData = () => {
    setDeleteConfirmText('');
    setDeleteConfirmModal({
      isOpen: true,
      type: 'all',
      title: 'Wipe All Data (Complete Database Erase)',
      description: 'Are you sure you want to completely erase ALL data? This will permanently wipe Machine Master, Count Master, Incentive Master, Worker Master, Daily Reports, and all production logs across all sheds.',
      targetInfo: 'Entire Database: Machines, Counts, Incentive Rules, Workers, Reports, Production Logs'
    });
  };

  const promptDeleteDateData = () => {
    setDeleteConfirmModal({
      isOpen: true,
      type: 'date',
      title: 'Delete Particular Date Data',
      description: `Are you sure you want to delete all uploaded report records for ${clearSelectedDate}? This will permanently wipe uploaded Google Sheet production data for this date. The IoT section and EM data will NOT be touched.`,
      targetInfo: `Target Date: ${clearSelectedDate}`
    });
  };

  const promptDeleteMonthData = () => {
    const monthName = getClearMonthName(clearMonth);
    setDeleteConfirmModal({
      isOpen: true,
      type: 'month',
      title: 'Delete Monthly Data',
      description: `Are you sure you want to delete all historical records for ${monthName} ${clearYear}? Only reports belonging to this specific month and year will be deleted.`,
      targetInfo: `Target Period: ${monthName} ${clearYear} (${clearMonth}/${clearYear})`
    });
  };

  const promptDeleteWorkers = () => {
    setDeleteConfirmModal({
      isOpen: true,
      type: 'workers',
      title: 'Delete Worker Master',
      description: 'Are you sure you want to delete ALL employee records? This will remove all worker profiles, verification photos, and machine assignments from the database.',
      targetInfo: `Total Staff: ${workers.length} registered employees`
    });
  };

  const executeConfirmedDelete = async () => {
    setDeleteConfirmModal(prev => ({ ...prev, isProcessing: true }));
    try {
      if (deleteConfirmModal.type === 'all') {
        if (deleteConfirmText.trim() !== 'CONFIRM') {
          alert('You must type CONFIRM to delete all data.');
          setDeleteConfirmModal(prev => ({ ...prev, isProcessing: false }));
          return;
        }
        await apiClient.wipeEntireDatabase();
        setReportHistory([]);
        setWorkers([]);
        setMachines([]);
        setCountConversions([]);
        setIncentiveRules([]);
        setDailyReport(createDefaultReportForShed(selectedShed, activeDailyReport.date));
        if (typeof window !== 'undefined') {
          localStorage.removeItem('spinning_machines');
          localStorage.removeItem('spinning_settings');
          localStorage.removeItem('spinning_data_updated');
          localStorage.removeItem('spinning_leave_dates');
        }
        setDeleteConfirmText('');
        setDeleteConfirmModal(prev => ({ ...prev, isOpen: false, isProcessing: false }));
        setSyncResultModal({
          show: true,
          title: 'Entire Database Erased',
          message: 'All machines, counts, incentive rules, workers, reports, and production logs have been completely wiped from the database.',
          success: true
        });
      } else if (deleteConfirmModal.type === 'date') {
        await apiClient.clearDateData(clearSelectedDate);
        setReportHistory(prev => prev.filter(r => r.date !== clearSelectedDate));
        const refreshed = await apiClient.fetchInitialData();
        if (refreshed.history) setReportHistory(refreshed.history);
        if (dailyReport && dailyReport.date === clearSelectedDate) {
          const fallbackDate = refreshed.history && refreshed.history.length > 0 
            ? refreshed.history[0]?.date 
            : getYesterdayUniversalDate();
          setDailyReport(createDefaultReportForShed(selectedShed, fallbackDate));
        }
        setDeleteConfirmModal(prev => ({ ...prev, isOpen: false, isProcessing: false }));
        setSyncResultModal({
          show: true,
          title: 'Day Data Cleared',
          message: `All uploaded records for ${clearSelectedDate} have been wiped from the database. IoT section and EM data were preserved.`,
          success: true
        });
      } else if (deleteConfirmModal.type === 'month') {
        await apiClient.clearMonthData(clearMonth, clearYear);
        const targetMonth = Number(clearMonth);
        const targetYear = Number(clearYear);
        setReportHistory(prev => prev.filter(r => {
          const parts = parseUniversalDateParts(r.date);
          return !(parts && parts.month === targetMonth && parts.year === targetYear);
        }));
        const refreshed = await apiClient.fetchInitialData();
        if (refreshed.history) setReportHistory(refreshed.history);
        setDeleteConfirmModal(prev => ({ ...prev, isOpen: false, isProcessing: false }));
        setSyncResultModal({
          show: true,
          title: 'Month Data Cleared',
          message: `All records for ${getClearMonthName(clearMonth)} ${clearYear} have been deleted from Database.`,
          success: true
        });
      } else if (deleteConfirmModal.type === 'workers') {
        setWorkers([]);
        await apiClient.clearAllWorkers();
        setDeleteConfirmModal(prev => ({ ...prev, isOpen: false, isProcessing: false }));
        setSyncResultModal({
          show: true,
          title: 'Workers Cleared',
          message: 'All worker master profiles have been removed from Database.',
          success: true
        });
      }
    } catch (err: any) {
      alert(`Delete operation failed: ${err?.message || 'Unknown error'}`);
      setDeleteConfirmModal(prev => ({ ...prev, isProcessing: false }));
    }
  };

  const handleRollbackData = async (targetCutoff: string, mode: 'after' | 'upto' | 'august') => {
    if (window.confirm(`Execute rollback with cutoff ${targetCutoff}?`)) {
      await apiClient.rollbackData(targetCutoff, mode);
      const refreshed = await apiClient.fetchInitialData();
      if (refreshed.history) setReportHistory(refreshed.history);
      alert('Rollback executed.');
    }
  };

  const downloadBackup = async () => {
    const backup = await apiClient.exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spinmonitor_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        await apiClient.importBackup(json);
        const refreshed = await apiClient.fetchInitialData();
        if (refreshed.dailyReport) setDailyReport(refreshed.dailyReport);
        if (refreshed.history) setReportHistory(refreshed.history);
        if (refreshed.workers) setWorkers(refreshed.workers);
        if (refreshed.rules) setIncentiveRules(refreshed.rules);
        if (refreshed.counts) setCountConversions(refreshed.counts);
        alert('Database restored from JSON successfully!');
      } catch (err: any) {
        alert(`Failed to import JSON: ${err?.message}`);
      }
    };
    reader.readAsText(file);
  };

  const configurableMachinesList = useMemo(() => {
    const map = new Map<string, { rfNo: string; shed: string; count?: string; fromStatement?: boolean }>();

    const targetDate = activeDailyReport?.date || dailyReport?.date || getTodayUniversalDate();

    // 1. Gather all reports for targetDate across all sheds (Shed 1, Shed 2, Shed 3, KTTM)
    const reportsForDay: DailyReport[] = [
      activeDailyReport,
      dailyReport,
      ...reportHistory.filter(r => r.date === targetDate)
    ].filter(Boolean) as DailyReport[];

    reportsForDay.forEach(rep => {
      (rep.entries || []).forEach(e => {
        if (e.frameNo) {
          const clean = e.frameNo.trim().toUpperCase();
          const machineShed = e.shed || rep.shed || 'Shed 1';
          if (!map.has(clean)) {
            map.set(clean, {
              rfNo: clean,
              shed: machineShed,
              count: e.count || '',
              fromStatement: true
            });
          } else {
            const existing = map.get(clean)!;
            if (!existing.count && e.count) existing.count = e.count;
            if (e.shed && (!existing.shed || existing.shed === 'Shed 1')) existing.shed = e.shed;
          }
        }
      });

      (rep.summaries || []).forEach(s => {
        if (s.frameNo) {
          const clean = s.frameNo.trim().toUpperCase();
          const machineShed = s.shed || rep.shed || 'Shed 1';
          if (!map.has(clean)) {
            map.set(clean, {
              rfNo: clean,
              shed: machineShed,
              count: s.count || '',
              fromStatement: true
            });
          } else {
            const existing = map.get(clean)!;
            if (!existing.count && s.count) existing.count = s.count;
          }
        }
      });
    });

    // 2. Also include any registered machines from Machine Master that weren't in today's statement
    (machines || []).forEach(m => {
      if (m.rfNo) {
        const clean = m.rfNo.trim().toUpperCase();
        const existing = map.get(clean);
        if (!existing) {
          map.set(clean, {
            rfNo: clean,
            shed: m.shed || 'Shed 1',
            count: m.count || '',
            fromStatement: false
          });
        } else if (!existing.count && m.count) {
          existing.count = m.count;
        }
      }
    });

    return Array.from(map.values()).sort((a, b) => a.rfNo.localeCompare(b.rfNo, undefined, { numeric: true }));
  }, [activeDailyReport, dailyReport, reportHistory, machines]);

  const configurableMachines = useMemo(() => {
    return configurableMachinesList.map(m => m.rfNo);
  }, [configurableMachinesList]);

  const updateMachineSides = (rfNo: string, newSides: number) => {
    const updatedCounts = {
      ...(settings.machineSiderCounts || {}),
      [rfNo]: Math.max(1, Math.min(2, newSides))
    };
    const updated = { ...settings, machineSiderCounts: updatedCounts };
    setSettings(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('spinning_settings', JSON.stringify(updated));
    }
    apiClient.saveSettings(updated).catch(() => {});
  };

  const setAllMachinesSides = (sides: number) => {
    const updatedCounts = { ...(settings.machineSiderCounts || {}) };
    configurableMachinesList.forEach(m => {
      if (settingsMachineShed === 'All' || (m.shed || 'Shed 1') === settingsMachineShed) {
        updatedCounts[m.rfNo] = Math.max(1, Math.min(2, sides));
      }
    });
    const updated = { ...settings, machineSiderCounts: updatedCounts };
    setSettings(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('spinning_settings', JSON.stringify(updated));
    }
    apiClient.saveSettings(updated).catch(() => {});
  };

  const handleSettingsStatementUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingSettingsStatement(true);
    try {
      const targetShed = (settingsMachineShed === 'All' ? selectedShed : settingsMachineShed as Shed);
      const reportData = await parseExcelReport(file, countConversions, targetShed);
      if (Array.isArray(reportData)) {
        for (const r of reportData) {
          await apiClient.saveDailyReport(r);
        }
        await syncMastersFromReports(reportData);
        const refreshed = await apiClient.fetchInitialData();
        if (refreshed.history) setReportHistory(refreshed.history);
        if (refreshed.dailyReport) setDailyReport(refreshed.dailyReport);
        alert(`Successfully imported production statement with ${reportData.length} records! Today's machines and running counts are now shown below for side allocation.`);
      } else {
        await apiClient.saveDailyReport(reportData);
        await syncMastersFromReports(reportData);
        setDailyReport(reportData);
        setReportHistory(prev => [
          ...prev.filter(r => !(r.date === reportData.date && (r.shed || 'Shed 1') === (reportData.shed || selectedShed))),
          reportData
        ]);
        alert(`Successfully imported production statement for ${reportData.date} (${reportData.shed || 'Shed 1'})! Machines and running counts are now shown below.`);
      }
    } catch (err: any) {
      alert(`Failed to parse production statement: ${err?.message || 'Invalid file format'}`);
    } finally {
      setIsUploadingSettingsStatement(false);
      if (settingsStatementInputRef.current) settingsStatementInputRef.current.value = '';
    }
  };

  // Active shed TV configuration helper (supports shed-wise TV settings)
  const currentShedTvConfig = useMemo(() => {
    const shedConfig = settings.shedTvSettings?.[settingsTvShed];
    return {
      tvPageIntervals: (shedConfig?.tvPageIntervals && Object.keys(shedConfig.tvPageIntervals).length > 0)
        ? shedConfig.tvPageIntervals
        : (settings.tvPageIntervals || {}),
      tvSlideIntervals: (shedConfig?.tvSlideIntervals && Object.keys(shedConfig.tvSlideIntervals).length > 0)
        ? shedConfig.tvSlideIntervals
        : (settings.tvSlideIntervals || {}),
      tvSlideEnabled: (shedConfig?.tvSlideEnabled && Object.keys(shedConfig.tvSlideEnabled).length > 0)
        ? shedConfig.tvSlideEnabled
        : (settings.tvSlideEnabled || {}),
      tvInterval: shedConfig?.tvInterval || settings.tvInterval || 15,
      tvSubInterval: shedConfig?.tvSubInterval || settings.tvSubInterval || 5,
      tvMonth: shedConfig?.tvMonth || settings.tvMonth || 0,
      tvYear: shedConfig?.tvYear || settings.tvYear || 0,
      tvShowBestSiderMonth: shedConfig?.tvShowBestSiderMonth ?? settings.tvShowBestSiderMonth ?? true
    };
  }, [settings.shedTvSettings, settings.tvPageIntervals, settings.tvSlideIntervals, settings.tvSlideEnabled, settings.tvInterval, settings.tvSubInterval, settings.tvMonth, settings.tvYear, settings.tvShowBestSiderMonth, settingsTvShed]);

  const updateTvSubPageDuration = (subId: string, seconds: number) => {
    const existingShedConfig = settings.shedTvSettings?.[settingsTvShed] || {};
    const newPageIntervals = {
      ...(currentShedTvConfig.tvPageIntervals || {}),
      [subId]: Math.max(0, seconds)
    };
    const newSlideIntervals = {
      ...(currentShedTvConfig.tvSlideIntervals || {}),
      [subId]: Math.max(0, seconds)
    };
    const newSlideEnabled = {
      ...(currentShedTvConfig.tvSlideEnabled || {}),
      [subId]: seconds > 0
    };

    const updatedShed = {
      ...existingShedConfig,
      tvPageIntervals: newPageIntervals,
      tvSlideIntervals: newSlideIntervals,
      tvSlideEnabled: newSlideEnabled
    };

    const updated: SystemSettings = {
      ...settings,
      tvPageIntervals: settingsTvShed === selectedShed ? newPageIntervals : settings.tvPageIntervals,
      tvSlideIntervals: settingsTvShed === selectedShed ? newSlideIntervals : settings.tvSlideIntervals,
      tvSlideEnabled: settingsTvShed === selectedShed ? newSlideEnabled : settings.tvSlideEnabled,
      shedTvSettings: {
        ...(settings.shedTvSettings || {}),
        [settingsTvShed]: updatedShed
      }
    };
    setSettings(updated);
    apiClient.saveSettings(updated).catch(() => {});
  };

  const toggleTvSubPageEnabled = (subId: string, defaultSecs: number) => {
    const configuredSecs = currentShedTvConfig.tvPageIntervals?.[subId] ?? currentShedTvConfig.tvSlideIntervals?.[subId];
    const isCurrentlyEnabled = currentShedTvConfig.tvSlideEnabled?.[subId] !== false && (configuredSecs === undefined || configuredSecs > 0);
    const newSecs = isCurrentlyEnabled ? 0 : (configuredSecs && configuredSecs > 0 ? configuredSecs : Math.max(5, defaultSecs || 15));
    updateTvSubPageDuration(subId, newSecs);
  };

  const setAllTvSubPagesDuration = (seconds: number) => {
    const existingShedConfig = settings.shedTvSettings?.[settingsTvShed] || {};
    const newPageIntervals = { ...(currentShedTvConfig.tvPageIntervals || {}) };
    const newSlideIntervals = { ...(currentShedTvConfig.tvSlideIntervals || {}) };
    const newSlideEnabled = { ...(currentShedTvConfig.tvSlideEnabled || {}) };

    TV_MAIN_PAGES.forEach(main => {
      main.subPages.forEach(sub => {
        newPageIntervals[sub.id] = seconds;
        newSlideIntervals[sub.id] = seconds;
        newSlideEnabled[sub.id] = seconds > 0;
      });
    });

    const updatedShed = {
      ...existingShedConfig,
      tvInterval: seconds,
      tvSubInterval: seconds,
      tvPageIntervals: newPageIntervals,
      tvSlideIntervals: newSlideIntervals,
      tvSlideEnabled: newSlideEnabled
    };

    const updated: SystemSettings = {
      ...settings,
      tvPageIntervals: settingsTvShed === selectedShed ? newPageIntervals : settings.tvPageIntervals,
      tvSlideIntervals: settingsTvShed === selectedShed ? newSlideIntervals : settings.tvSlideIntervals,
      tvSlideEnabled: settingsTvShed === selectedShed ? newSlideEnabled : settings.tvSlideEnabled,
      shedTvSettings: {
        ...(settings.shedTvSettings || {}),
        [settingsTvShed]: updatedShed
      }
    };
    setSettings(updated);
    apiClient.saveSettings(updated).catch(() => {});
  };

  const resetTvTimingsToDefault = () => {
    const existingShedConfig = settings.shedTvSettings?.[settingsTvShed] || {};
    const newPageIntervals: Record<string, number> = {};
    const newSlideIntervals: Record<string, number> = {};
    const newSlideEnabled: Record<string, boolean> = {};

    TV_MAIN_PAGES.forEach(main => {
      main.subPages.forEach(sub => {
        newPageIntervals[sub.id] = sub.defaultSeconds;
        newSlideIntervals[sub.id] = sub.defaultSeconds;
        newSlideEnabled[sub.id] = sub.defaultSeconds > 0;
      });
    });

    const updatedShed = {
      ...existingShedConfig,
      tvInterval: 15,
      tvSubInterval: 5,
      tvPageIntervals: newPageIntervals,
      tvSlideIntervals: newSlideIntervals,
      tvSlideEnabled: newSlideEnabled
    };

    const updated: SystemSettings = {
      ...settings,
      tvPageIntervals: settingsTvShed === selectedShed ? newPageIntervals : settings.tvPageIntervals,
      tvSlideIntervals: settingsTvShed === selectedShed ? newSlideIntervals : settings.tvSlideIntervals,
      tvSlideEnabled: settingsTvShed === selectedShed ? newSlideEnabled : settings.tvSlideEnabled,
      shedTvSettings: {
        ...(settings.shedTvSettings || {}),
        [settingsTvShed]: updatedShed
      }
    };
    setSettings(updated);
    apiClient.saveSettings(updated).catch(() => {});
  };

  const getClearMonthName = (m: string | number) => {
    const num = Number(m);
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return months[num - 1] || String(m);
  };

  // Nav Items definition
  const navItems = [
    { id: 'dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { id: 'all-data', icon: Table, label: 'Master Data Table' },
    { id: 'daily-incentive', icon: Coins, label: 'Daily Incentive' },
    { id: 'daily-incentive-machine', icon: Grid3X3, label: 'Daily Incentive - Machine Wise' },
    { id: 'assignments', icon: UserCheck, label: 'Assignments' },
    { id: 'reports', icon: TrendingUp, label: 'Daily Statement' },
    { id: 'month-view', icon: Calendar, label: 'Monthly Incentive' },
    { id: 'month-abstract', icon: BarChart3, label: 'Monthly Abstract' },
    { id: 'incentive-ledger-report', icon: FileText, label: 'Incentive Ledger & Abstract' },
    { id: 'sider-monthly-performance', icon: FileText, label: 'Sider Monthly Performance' },
    { id: 'operator-em-format', icon: FileText, label: 'Operator EM Format' },
    { id: 'ai-month-view', icon: Calendar, label: 'AI Monthly Incentive' },
    { id: 'ai-month-abstract', icon: BarChart3, label: 'AI Monthly Abstract' },
    { id: 'ai-monthly-performance', icon: FileText, label: 'AI Monthly Performance' },
    { id: 'fitter-monthly-performance', icon: Wrench, label: 'Fitter Monthly Performance' },
    { id: 'running-count-incentives', icon: Coins, label: 'Incentive Amount Based in GPS' },
    { id: 'best-shift', icon: Star, label: 'Best Shift' },
    { id: 'best', icon: Trophy, label: 'Best Sider' },
    { id: 'best-operators-em', icon: Trophy, label: 'Best 2 Operators EM Table' },
    { id: 'em-outliers-compare', icon: AlertTriangle, label: 'EM Outliers Compare' },
    { id: 'counts', icon: Gauge, label: 'Count Master' },
    { id: 'incentive-master', icon: Coins, label: 'Incentive Master' },
    { id: 'workers', icon: Users, label: 'Employee Master' },
    { id: 'machine-master', icon: Wrench, label: 'Machine Master' },
    { id: 'upload', icon: FileUp, label: 'Upload Data' },
    { id: 'settings', icon: Settings, label: 'Settings' },
  ];

  const renderContent = () => {
    switch (activeTab) {
      // IOT Dashboard Views
      case 'iot-machine-dashboard':
        return (
          <div className="iot-system-scope w-full">
            <IotMachineDashboard />
          </div>
        );
      case 'iot-employee-dashboard':
        return (
          <div className="iot-system-scope w-full">
            <IotEmployeeDashboard />
          </div>
        );
      case 'iot-daily-production':
      case 'iot-production-entry':
        return (
          <div className="iot-system-scope w-full">
            <IotDailyProduction initialDate={activeDailyReport?.date} isTvMode={isTvMode} />
          </div>
        );
      case 'iot-reports':
        return (
          <div className="iot-system-scope w-full">
            <IotReports />
          </div>
        );
      case 'iot-maintenance':
        return (
          <div className="iot-system-scope w-full">
            <IotMaintenance />
          </div>
        );
      case 'iot-configuration':
        return (
          <div className="iot-system-scope w-full">
            <IotConfiguration
              workers={workers}
              machines={machines}
              systemSettings={settings}
              onUpdateSettings={async (updated) => {
                setSettings(updated);
                await apiClient.saveSettings(updated);
              }}
            />
          </div>
        );
      case 'iot-shifts':
        return (
          <div className="iot-system-scope w-full">
            <IotShifts />
          </div>
        );
      case 'iot-employee-mapping':
        return (
          <div className="iot-system-scope w-full">
            <IotEmployeeMapping millWorkers={workers} />
          </div>
        );
      case 'iot-telegram':
        return (
          <div className="iot-system-scope w-full">
            <TelegramSettings />
          </div>
        );

      case 'dashboard':
        return (
          <motion.div 
            initial={{ opacity: 0, y: 10 }} 
            animate={{ opacity: 1, y: 0 }} 
            className="space-y-3.5 pb-6 relative"
          >
            <div className="flex justify-between items-end relative z-10 px-1">
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <div className="h-6 w-2 bg-emerald-700 rounded-full" />
                  <h2 className="text-xl md:text-2xl font-black tracking-tight uppercase text-stone-900">
                    Production Overview <span className="text-emerald-600 font-serif italic text-lg md:text-xl ml-1">({selectedShed})</span>
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-stone-500 font-bold text-[11px] uppercase tracking-wider">
                  <div className="flex items-center gap-1.5 bg-white px-3 py-1 rounded-full border border-stone-200 shadow-2xs">
                    <Calendar size={12} className="text-emerald-600" />
                    <span>Sider Assigned Date: <strong className="text-stone-800">{activeDailyReport.date}</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full border border-emerald-200 shadow-2xs">
                    <Activity size={12} />
                    <span>{selectedShed} Active</span>
                  </div>
                </div>
              </div>
            </div>

            {/* KPI Strip */}
            <div className="relative z-10 shrink-0">
              <KPIStats report={activeDailyReport} isTvMode={false} lastSyncDate={settings.lastSyncDate} />
            </div>

            {/* Machine GPS & Efficiency Performance */}
            <div className="bg-white p-6 md:p-8 rounded-3xl border border-stone-200 shadow-sm relative z-10 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-stone-100 gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-2xl border border-emerald-100">
                    <Gauge size={22} />
                  </div>
                  <div>
                    <h3 className="text-lg md:text-xl font-black uppercase text-stone-900 tracking-tight">
                      Machine GPS & Efficiency Performance <span className="text-emerald-600 font-serif italic text-base">({selectedShed})</span>
                    </h3>
                    <p className="text-[11px] font-bold text-stone-400 uppercase tracking-widest mt-0.5">
                      Gram Per Spindle (GPS) & Production Efficiency Monitoring
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3.5 py-1 bg-stone-100 text-stone-700 rounded-xl text-xs font-black border border-stone-200">
                    Date: {activeDailyReport.date}
                  </span>
                </div>
              </div>
              <PerformanceChart report={activeDailyReport} />
            </div>
          </motion.div>
        );

      case 'count-summary':
        return (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 pb-16">
            <CountSummary
              report={activeDailyReport}
              countConversions={currentShedCountConversions}
              isTvMode={isTvMode}
              onSelectDate={handleTopDateChange}
              availableDates={availableReportDates}
            />
          </motion.div>
        );

      case 'count-frames':
        return (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 pb-16">
            <CountWiseFrames
              report={activeDailyReport}
              workers={currentShedWorkers}
              countConversions={currentShedCountConversions}
              isTvMode={isTvMode}
              onSelectDate={handleTopDateChange}
              availableDates={availableReportDates}
              machineEm={machineEm}
              settings={settings}
            />
          </motion.div>
        );

      case 'all-data':
        return (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 pb-16">
            <MasterDataTable
              report={activeDailyReport}
              workers={currentShedWorkers}
              rules={currentShedRules}
              countConversions={currentShedCountConversions}
              isTvMode={isTvMode}
              onSelectDate={handleTopDateChange}
              availableDates={availableReportDates}
              shed={selectedShed}
            />
          </motion.div>
        );

      case 'reports':
        return (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={cn('flex justify-center', isTvMode ? 'p-0' : 'py-6')}>
            <div className={cn('w-full', !isTvMode && 'max-w-7xl')}>
              <ReportView
                report={activeDailyReport}
                isTvMode={isTvMode}
                allReports={dailyReport ? [...reportHistory.filter(r => !(r.date === dailyReport.date && normalizeShed(r.shed) === normalizeShed(dailyReport.shed))), dailyReport] : reportHistory}
                currentShed={selectedShed}
                onSelectShed={(shed) => setSelectedShed(shed as Shed)}
                onSelectDate={handleTopDateChange}
                availableDates={availableReportDates}
              />
            </div>
          </motion.div>
        );

      case 'daily-incentive':
      case 'daily-incentive-machine': {
        const effectiveSubTab = activeTab === 'daily-incentive-machine' ? 'machine' : dailyIncentiveSubTab;
        return (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            {/* Top Navigation Switcher: Worker Wise vs Machine Wise */}
            <div className="flex items-center justify-between bg-white px-5 py-3 rounded-2xl border border-stone-200/80 shadow-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDailyIncentiveSubTab('worker')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2",
                    effectiveSubTab === 'worker'
                      ? "bg-stone-900 text-white shadow-sm ring-1 ring-stone-900"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900"
                  )}
                >
                  <Coins size={14} /> Daily Incentive (Worker Wise)
                </button>
                <button
                  type="button"
                  onClick={() => setDailyIncentiveSubTab('machine')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2",
                    effectiveSubTab === 'machine'
                      ? "bg-stone-900 text-white shadow-sm ring-1 ring-stone-900"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900"
                  )}
                >
                  <Grid3X3 size={14} /> Daily Incentive (Machine Wise)
                </button>
              </div>
              <span className="text-[11px] font-bold text-stone-500 hidden sm:inline">
                Mode: <strong className="text-stone-900">{effectiveSubTab === 'worker' ? 'Worker Daily Incentive' : 'Machine Daily Incentive'}</strong>
              </span>
            </div>

            {effectiveSubTab === 'worker' ? (
              <DailyIncentive
                report={activeDailyReport}
                workers={currentShedWorkers}
                rules={currentShedRules}
                isTvMode={isTvMode}
                onUpdateEntry={(entry) => {
                  updateActiveReport(prev => {
                    const newEntries = prev.entries.map(e => e.frameNo === entry.frameNo && e.shift === entry.shift ? { ...e, ...entry, shed: selectedShed } : e);
                    return { ...prev, shed: selectedShed, entries: newEntries, timestamp: Date.now() };
                  });
                }}
                onSelectDate={handleTopDateChange}
                onChangeReportDate={changeReportDate}
                shed={selectedShed}
              />
            ) : (
              <MachineDailyIncentive
                report={activeDailyReport}
                workers={currentShedWorkers}
                rules={currentShedRules}
                isTvMode={isTvMode}
                onSelectDate={handleTopDateChange}
                machineSiderCounts={settings.machineSiderCounts}
                shed={selectedShed}
                machines={currentShedMachines}
              />
            )}
          </motion.div>
        );
      }

      case 'assignments':
        return (
          <MachineAssignment
            workers={currentShedWorkers}
            entries={activeDailyReport.entries}
            gaiters={activeDailyReport.gaiters || { I: [], II: [], III: [] }}
            aiCones={activeDailyReport.aiCones || { I: [], II: [], III: [] }}
            fitters={activeDailyReport.fitters || { I: [], II: [], III: [] }}
            machineSiderCounts={settings.machineSiderCounts}
            gaiterCounts={settings.gaiterCounts}
            assignWorker={assignWorkerToMachine}
            assignGaiter={assignGaiter}
            assignMachineGaiter={assignMachineGaiter}
            assignMachineGaiterSide={assignMachineGaiterSide}
            assignAiCone={assignAiCone}
            assignFitter={assignFitter}
            dates={availableReportDates}
            selectedDate={activeDailyReport.date}
            onSelectDate={handleTopDateChange}
            onCopyAllocations={copyAllocationsFromReport}
            onChangeReportDate={changeReportDate}
            isSupervisorMode={isSupervisorMode}
            shed={selectedShed}
          />
        );

      case 'monthly-count-gpss': {
        const tvActiveMonth = (isTvMode && settings.tvMonth && settings.tvMonth > 0) ? settings.tvMonth : selectedMonth;
        const tvActiveYear = (isTvMode && settings.tvYear && settings.tvYear > 0) ? settings.tvYear : selectedYear;
        return (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 pb-16">
            <MonthlyCountGpss
              history={currentShedHistory}
              selectedMonth={tvActiveMonth}
              selectedYear={tvActiveYear}
              onMonthChange={setSelectedMonth}
              onYearChange={setSelectedYear}
              selectedShed={selectedShed}
              countConversions={currentShedCountConversions}
              onNavigateToMatrix={() => setActiveTab('running-count-incentives')}
              isTvMode={isTvMode}
            />
          </motion.div>
        );
      }

      case 'month-view': {
        const tvActiveMonth = (isTvMode && settings.tvMonth && settings.tvMonth > 0) ? settings.tvMonth : selectedMonth;
        const tvActiveYear = (isTvMode && settings.tvYear && settings.tvYear > 0) ? settings.tvYear : selectedYear;
        return (
          <MonthlyGrid
            history={currentShedHistory}
            workers={currentShedWorkers}
            rules={currentShedRules}
            machineEm={machineEm}
            type="gps"
            selectedMonth={tvActiveMonth}
            selectedYear={tvActiveYear}
            onMonthChange={setSelectedMonth}
            onYearChange={setSelectedYear}
            isTvMode={isTvMode}
            onPagesDetermined={setSubPagesCount}
            tvPageInterval={settings.tvPageIntervals?.['month-view']}
            emHighLimit={settings.emHighLimit}
            frozenMonths={frozenMonths}
            onToggleFreezeMonth={handleToggleFreezeMonth}
            shed={selectedShed}
            onEditDate={(date) => {
              const report = currentShedHistory.find(r => r.date === date);
              if (report) setDailyReport(report);
              else createBlankReport(date);
              setActiveTab('daily-incentive');
            }}
          />
        );
      }

      case 'month-abstract': {
        const tvActiveMonth = (isTvMode && settings.tvMonth && settings.tvMonth > 0) ? settings.tvMonth : selectedMonth;
        const tvActiveYear = (isTvMode && settings.tvYear && settings.tvYear > 0) ? settings.tvYear : selectedYear;
        return (
          <MonthAbstract
            history={currentShedHistory}
            workers={currentShedWorkers}
            rules={currentShedRules}
            month={tvActiveMonth}
            year={tvActiveYear}
            isTvMode={isTvMode}
            onPagesDetermined={setSubPagesCount}
            tvPageInterval={settings.tvPageIntervals?.['month-abstract']}
            frozenMonths={frozenMonths}
            onToggleFreezeMonth={handleToggleFreezeMonth}
            shed={selectedShed}
          />
        );
      }

      case 'ai-maintenance':
      case 'ai-month-view':
      case 'ai-month-abstract':
      case 'ai-monthly-performance':
      case 'fitter-monthly-performance': {
        const tvActiveMonth = (isTvMode && settings.tvMonth && settings.tvMonth > 0) ? settings.tvMonth : selectedMonth;
        const tvActiveYear = (isTvMode && settings.tvYear && settings.tvYear > 0) ? settings.tvYear : selectedYear;

        const effectiveSubTab = activeTab === 'ai-month-view' ? 'incentive' :
          activeTab === 'ai-month-abstract' ? 'abstract' :
          activeTab === 'ai-monthly-performance' ? 'performance' :
          activeTab === 'fitter-monthly-performance' ? 'fitter' : aiMaintenanceSubTab;

        return (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            {/* Top Navigation Switcher for AI & Maintenance Sub-Pages */}
            <div className="no-print flex items-center justify-between bg-white px-5 py-3 rounded-2xl border border-stone-200/80 shadow-xs">
              <div className="flex items-center gap-2 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setAiMaintenanceSubTab('incentive')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap",
                    effectiveSubTab === 'incentive'
                      ? "bg-stone-900 text-white shadow-sm ring-1 ring-stone-900"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900"
                  )}
                >
                  <Calendar size={14} /> AI Monthly Incentive
                </button>
                <button
                  type="button"
                  onClick={() => setAiMaintenanceSubTab('abstract')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap",
                    effectiveSubTab === 'abstract'
                      ? "bg-stone-900 text-white shadow-sm ring-1 ring-stone-900"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900"
                  )}
                >
                  <BarChart3 size={14} /> AI Monthly Abstract
                </button>
                <button
                  type="button"
                  onClick={() => setAiMaintenanceSubTab('performance')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap",
                    effectiveSubTab === 'performance'
                      ? "bg-stone-900 text-white shadow-sm ring-1 ring-stone-900"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900"
                  )}
                >
                  <FileText size={14} /> AI Monthly Performance
                </button>
                <button
                  type="button"
                  onClick={() => setAiMaintenanceSubTab('fitter')}
                  className={cn(
                    "px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap",
                    effectiveSubTab === 'fitter'
                      ? "bg-stone-900 text-white shadow-sm ring-1 ring-stone-900"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900"
                  )}
                >
                  <Wrench size={14} /> Fitter Monthly Performance
                </button>
              </div>
            </div>

            {effectiveSubTab === 'incentive' && (
              <AiMonthlyGrid
                history={currentShedHistory}
                workers={currentShedWorkers}
                rules={currentShedRules}
                selectedMonth={tvActiveMonth}
                selectedYear={tvActiveYear}
                onMonthChange={setSelectedMonth}
                onYearChange={setSelectedYear}
                isTvMode={isTvMode}
                frozenMonths={frozenMonths}
                onToggleFreezeMonth={handleToggleFreezeMonth}
                shed={selectedShed}
                onEditDate={(date) => {
                  const report = currentShedHistory.find(r => r.date === date);
                  if (report) setDailyReport(report);
                  else createBlankReport(date);
                  setActiveTab('daily-incentive');
                }}
              />
            )}

            {effectiveSubTab === 'abstract' && (
              <AiMonthAbstract
                history={currentShedHistory}
                workers={currentShedWorkers}
                rules={currentShedRules}
                month={tvActiveMonth}
                year={tvActiveYear}
                isTvMode={isTvMode}
                onPagesDetermined={setSubPagesCount}
                tvPageInterval={settings.tvPageIntervals?.['ai-month-abstract']}
                frozenMonths={frozenMonths}
                onToggleFreezeMonth={handleToggleFreezeMonth}
                shed={selectedShed}
              />
            )}

            {effectiveSubTab === 'performance' && (
              <AiMonthlyPerformance
                history={currentShedHistory}
                workers={currentShedWorkers}
                rules={currentShedRules}
                isTvMode={isTvMode}
                month={tvActiveMonth}
                year={tvActiveYear}
                shed={selectedShed}
              />
            )}

            {effectiveSubTab === 'fitter' && (
              <FitterMonthlyPerformance
                history={currentShedHistory}
                workers={currentShedWorkers}
                isTvMode={isTvMode}
                month={tvActiveMonth}
                year={tvActiveYear}
                shed={selectedShed}
                onUpdateReport={async (updatedReport) => {
                  const targetShed = updatedReport.shed || selectedShed || 'Shed 1';
                  const normalizedReport = { ...updatedReport, shed: targetShed };
                  setReportHistory(prev => {
                    const idx = prev.findIndex(r => r.date === normalizedReport.date && normalizeShed(r.shed) === normalizeShed(targetShed));
                    if (idx >= 0) {
                      return prev.map((r, i) => (i === idx ? normalizedReport : r));
                    }
                    return [...prev, normalizedReport];
                  });
                  if (dailyReport.date === normalizedReport.date) setDailyReport(normalizedReport);
                  await apiClient.saveDailyReport(normalizedReport);
                }}
              />
            )}
          </motion.div>
        );
      }

      case 'incentive-ledger-report':
        return (
          <IncentiveLedgerReport
            history={currentShedHistory}
            workers={currentShedWorkers}
            rules={currentShedRules}
            machineEm={machineEm}
            initialMonth={selectedMonth}
            initialYear={selectedYear}
            frozenMonths={frozenMonths}
            onToggleFreezeMonth={handleToggleFreezeMonth}
            shed={selectedShed}
            onEditDate={(date) => {
              handleTopDateChange(date);
              setActiveTab('assignments');
            }}
          />
        );

      case 'sider-monthly-performance': {
        const tvActiveMonth = (isTvMode && settings.tvMonth && settings.tvMonth > 0) ? settings.tvMonth : selectedMonth;
        const tvActiveYear = (isTvMode && settings.tvYear && settings.tvYear > 0) ? settings.tvYear : selectedYear;
        return (
          <SiderMonthlyPerformance
            history={currentShedHistory}
            workers={currentShedWorkers}
            rules={currentShedRules}
            isTvMode={isTvMode}
            month={tvActiveMonth}
            year={tvActiveYear}
            machineEm={machineEm}
            tvPageInterval={settings.tvPageIntervals?.['sider-monthly-performance']}
            emHighLimit={settings.emHighLimit}
            shed={selectedShed}
          />
        );
      }

      case 'operator-em-format': {
        const tvActiveMonth = (isTvMode && settings?.tvMonth && settings.tvMonth > 0) ? settings.tvMonth : selectedMonth;
        const tvActiveYear = (isTvMode && settings?.tvYear && settings.tvYear > 0) ? settings.tvYear : selectedYear;
        return (
          <ErrorBoundary>
            <OperatorEmFormat
              machines={machines}
              currentShed={selectedShed}
              onSelectShed={setSelectedShed}
              history={currentShedHistory}
              allHistory={dailyReport ? [...reportHistory.filter(r => !(r.date === dailyReport.date && normalizeShed(r.shed) === normalizeShed(dailyReport.shed))), dailyReport] : reportHistory}
              workers={currentShedWorkers}
              allWorkers={workers}
              rules={currentShedRules}
              machineEm={machineEm}
              onUpdateMachineEm={async (newData, sheetUrl) => {
                setMachineEm(newData);
                await apiClient.saveMachineEm(newData);
                if (sheetUrl) {
                  const nextSettings = {
                    ...settings,
                    machineEmGoogleSheetUrl: sheetUrl,
                    lastMachineEmSyncDate: new Date().toLocaleString()
                  };
                  setSettings(nextSettings);
                  await apiClient.saveSettings(nextSettings);
                }
              }}
              settings={settings}
              isTvMode={isTvMode}
              month={tvActiveMonth}
              year={tvActiveYear}
              tvPageInterval={settings?.tvPageIntervals?.['operator-em-format']}
              onPagesDetermined={setSubPagesCount}
            />
          </ErrorBoundary>
        );
      }

      case 'running-count-incentives':
        return (
          <RunningCountIncentives
            rules={currentShedRules}
            isTvMode={isTvMode}
            report={activeDailyReport}
            history={currentShedHistory}
            onSelectDate={handleTopDateChange}
            currentShed={selectedShed}
          />
        );

      case 'performance':
        return (
          <div className="bg-white p-8 rounded-3xl border border-stone-200">
            <h3 className="text-xl font-black uppercase text-stone-900 mb-6">Machine GPS & Efficiency Performance ({selectedShed})</h3>
            <PerformanceChart report={activeDailyReport} />
          </div>
        );

      case 'best-shift':
        return <BestShift report={activeDailyReport} workers={currentShedWorkers} rules={currentShedRules} isTvMode={isTvMode} shed={selectedShed} />;

      case 'best':
        return (
          <BestSider
            history={currentShedHistory}
            workers={currentShedWorkers}
            isTvMode={isTvMode}
            rules={currentShedRules}
            month={selectedMonth}
            year={selectedYear}
            showMonthOnTv={settings.tvShowBestSiderMonth !== false}
          />
        );

      case 'best-operators-em':
        return (
          <BestOperatorsEm
            history={currentShedHistory}
            workers={currentShedWorkers}
            rules={currentShedRules}
            machineEm={machineEm}
            isTvMode={isTvMode}
            month={selectedMonth}
            year={selectedYear}
          />
        );

      case 'em-outliers-compare':
        return (
          <EmOutliersCompare
            history={currentShedHistory}
            workers={currentShedWorkers}
            machineEm={machineEm}
            isTvMode={isTvMode}
            month={selectedMonth}
            year={selectedYear}
          />
        );

      case 'counts':
        return (
          <div className="space-y-4 w-full">
            <CountMaster
              conversions={countConversions}
              onSave={saveCountConversion}
              onDelete={deleteCountConversion}
              currentShed={selectedShed}
              report={activeDailyReport}
              allReports={dailyReport ? [...reportHistory.filter(r => !(r.date === dailyReport.date && normalizeShed(r.shed) === normalizeShed(dailyReport.shed))), dailyReport] : reportHistory}
              selectedDate={activeDailyReport.date}
              onSelectDate={handleTopDateChange}
              availableDates={availableReportDates}
            />
          </div>
        );

      case 'incentive-master':
        return (
          <div className="space-y-4 w-full">
            <IncentiveMaster
              rules={incentiveRules}
              onUpdate={updateIncentiveRulesOnline}
              countConversions={countConversions}
              onNavigateToMatrix={() => setActiveTab('running-count-incentives')}
              frozenMonths={frozenMonths}
              onToggleFreezeMonth={handleToggleFreezeMonth}
              currentShed={selectedShed}
            />
          </div>
        );

      case 'workers':
        return (
          <div className="space-y-4 w-full">
            <WorkerMaster
              workers={workers}
              currentShed={selectedShed}
              onDelete={deleteWorker}
              onUpdate={updateWorker}
              onAdd={addWorker}
              onBulkDelete={bulkDeleteWorkers}
              onImportWorkers={importWorkers}
            />
          </div>
        );

      case 'machine-master':
        return (
          <div className="space-y-4 w-full">
            <MachineMaster
              machines={machines}
              currentShed={selectedShed}
              onSaveMachine={saveMachine}
              onDeleteMachine={deleteMachine}
              onResetStandardMachines={resetStandardMachines}
              workers={currentShedWorkers}
              countConversions={currentShedCountConversions}
              report={activeDailyReport}
              allReports={dailyReport ? [...reportHistory.filter(r => !(r.date === dailyReport.date && normalizeShed(r.shed) === normalizeShed(dailyReport.shed))), dailyReport] : reportHistory}
              selectedDate={activeDailyReport.date}
              onSelectDate={handleTopDateChange}
              availableDates={availableReportDates}
            />
          </div>
        );

      case 'upload':
        return (
          <UploadSection
            initialShed={selectedShed}
            onUploadSuccess={async (reportOrReports) => {
              const deepMergeEm = (base: MachineEmData, delta: MachineEmData): MachineEmData => {
                const next: MachineEmData = { ...base };
                Object.entries(delta).forEach(([dStr, mObj]) => {
                  const existingMachines = { ...(next[dStr] || {}) };
                  Object.entries(mObj || {}).forEach(([mName, sObj]) => {
                    existingMachines[mName] = { ...(existingMachines[mName] || {}), ...(sObj || {}) };
                  });
                  next[dStr] = existingMachines;
                });
                return next;
              };

              if (Array.isArray(reportOrReports)) {
                let hasEm = false;
                let deltaEm: MachineEmData = {};
                for (const r of reportOrReports) {
                  await apiClient.saveDailyReport(r);
                  if (r.emData) {
                    deltaEm = deepMergeEm(deltaEm, r.emData);
                    hasEm = true;
                  }
                }
                if (hasEm) {
                  setMachineEm(prev => deepMergeEm(prev, deltaEm));
                  const ok = await apiClient.saveMachineEm(deltaEm);
                  if (!ok) throw new Error('Failed to save Machine EM data to database.');
                }
                await syncMastersFromReports(reportOrReports);
                const refreshed = await apiClient.fetchInitialData();
                if (refreshed.history) setReportHistory(refreshed.history);
                if (refreshed.dailyReport) setDailyReport(refreshed.dailyReport);
              } else {
                await apiClient.saveDailyReport(reportOrReports);
                if (reportOrReports.emData) {
                  const deltaEm = reportOrReports.emData;
                  setMachineEm(prev => deepMergeEm(prev, deltaEm));
                  const ok = await apiClient.saveMachineEm(deltaEm);
                  if (!ok) throw new Error('Failed to save Machine EM data to database.');
                }
                await syncMastersFromReports(reportOrReports);
                setDailyReport(reportOrReports);
                setReportHistory(prev => [
                  ...prev.filter(r => !(r.date === reportOrReports.date && (r.shed || 'Shed 1') === (reportOrReports.shed || selectedShed))),
                  reportOrReports
                ]);
              }
            }}
            onWorkersUpdate={async (newWorkers) => {
              const updated = mergeDuplicateWorkers([...workers, ...newWorkers]);
              setWorkers(updated);
              await apiClient.saveWorkers(updated);
            }}
            onMachineEmUpdate={async (newEmData, uploadShed) => {
              const targetShed = uploadShed || selectedShed;
              const ok = await apiClient.saveMachineEm(newEmData, targetShed);
              if (!ok) {
                throw new Error('Failed to save Machine EM data to the database. Please try again.');
              }
              setMachineEm(prev => {
                const next: MachineEmData = { ...prev };
                Object.entries(newEmData).forEach(([dStr, mObj]) => {
                  // Populate both canonical DD/MM/YYYY and ISO YYYY-MM-DD keys so every view matches immediately
                  const parts = parseUniversalDateParts(dStr);
                  const dKeys = new Set<string>([dStr, normalizeToCanonicalDate(dStr)]);
                  if (parts) {
                    const dd = String(parts.day).padStart(2, '0');
                    const mm = String(parts.month).padStart(2, '0');
                    dKeys.add(`${dd}/${mm}/${parts.year}`);
                    dKeys.add(`${parts.year}-${mm}-${dd}`);
                  }
                  dKeys.forEach(dk => {
                    const existingMachines = { ...(next[dk] || {}) };
                    Object.entries(mObj || {}).forEach(([mName, sObj]) => {
                      const upper = mName.trim().toUpperCase().replace(/\s+/g, '');
                      const mKeys = new Set<string>([mName, upper]);
                      const digits = upper.match(/\d+/);
                      if (digits) {
                        const raw = digits[0];
                        const p2 = raw.padStart(2, '0');
                        const unpad = String(parseInt(raw, 10));
                        if (upper.startsWith('RF')) {
                          mKeys.add(`RF${p2}`);
                          mKeys.add(`RF-${p2}`);
                          mKeys.add(`RF${unpad}`);
                        } else if (upper.startsWith('K')) {
                          mKeys.add(`K${p2}`);
                          mKeys.add(`K${unpad}`);
                        }
                      }
                      mKeys.forEach(mk => {
                        existingMachines[mk] = { ...(existingMachines[mk] || {}), ...(sObj || {}) };
                      });
                    });
                    next[dk] = existingMachines;
                  });
                });
                return next;
              });
            }}
            countConversions={countConversions}
            history={reportHistory}
          />
        );

      case 'settings':
        return (
          <div className="bg-white p-6 sm:p-8 rounded-3xl border border-stone-200 shadow-sm w-full space-y-8">
            {/* System Settings Header & Save Action */}
            <div className="bg-stone-50/70 p-6 sm:p-8 rounded-3xl border border-stone-200 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 bg-emerald-500/10 border border-emerald-300 text-emerald-700 rounded-2xl flex items-center justify-center shrink-0">
                    <Settings size={22} className="text-emerald-600" />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-stone-900 uppercase tracking-tight">
                      System & Mill Settings
                    </h3>
                    <p className="text-xs text-stone-500 font-bold mt-0.5">
                      Configure crew allocations, automated alerts, and Google Sheets integrations
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={async () => {
                      try {
                        await apiClient.saveSettings(settings);
                        alert('System settings have been successfully saved and updated to Database!');
                      } catch {
                        alert('Failed to save settings. Please check your Database connection.');
                      }
                    }}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer"
                  >
                    <Check size={16} />
                    <span>Save & Update Settings</span>
                  </button>
                </div>
              </div>
            </div>

            {/* TV Dashboard Pages & Sub-Pages Rotation Timing Configuration */}
            <div className="bg-stone-50/70 rounded-3xl border border-stone-200 shadow-2xs overflow-hidden">
              <button
                type="button"
                onClick={() => setIsTvSettingsOpen(prev => !prev)}
                className="w-full p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4 text-left hover:bg-stone-100/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 bg-emerald-500/10 border border-emerald-300 text-emerald-700 rounded-2xl flex items-center justify-center shrink-0">
                    <Monitor size={22} className="text-emerald-600" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg sm:text-xl font-black text-stone-900 uppercase tracking-tight">
                        TV Dashboard Pages &amp; Sub-Pages Rotation Timing
                      </h3>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                        {isTvSettingsOpen ? 'Click to collapse' : 'Click to dropdown & edit'}
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 font-bold mt-0.5">
                      Configure rotation duration for {TV_MAIN_PAGES.length} Chapters &amp; {TV_MAIN_PAGES.reduce((acc, m) => acc + m.subPages.length, 0)} Sub-Pages, or toggle views on/off
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end md:self-center">
                  <div className="px-3.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-black text-stone-700 uppercase tracking-wider shadow-2xs">
                    Target: {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][(settings.tvMonth || 9) - 1]} {settings.tvYear || 2026}
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-white border border-stone-200 flex items-center justify-center text-stone-600 shadow-2xs">
                    {isTvSettingsOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </div>
                </div>
              </button>

              {isTvSettingsOpen && (
                <div className="p-6 sm:p-8 pt-0 border-t border-stone-200/80 space-y-6 mt-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-200/80 pb-5">
                    <div>
                      <h4 className="text-sm font-black text-stone-800 uppercase tracking-tight">Preset Timing Profiles</h4>
                      <p className="text-xs text-stone-500 font-medium">Quickly apply uniform cycle durations across all active views</p>
                    </div>

                    {/* Preset Timing Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setAllTvSubPagesDuration(10)}
                    className="px-3 py-1.5 bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-2xs"
                    title="Set all active views to 10 seconds"
                  >
                    Fast (10s)
                  </button>
                  <button
                    onClick={() => setAllTvSubPagesDuration(15)}
                    className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-2xs"
                    title="Set all active views to standard 15 seconds"
                  >
                    Standard (15s)
                  </button>
                  <button
                    onClick={() => setAllTvSubPagesDuration(25)}
                    className="px-3 py-1.5 bg-white hover:bg-stone-100 text-stone-800 border border-stone-200 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-2xs"
                    title="Set all active views to 25 seconds"
                  >
                    Detailed (25s)
                  </button>
                  <button
                    onClick={resetTvTimingsToDefault}
                    className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                    title="Reset all views to factory default seconds"
                  >
                    <RotateCcw size={12} /> Defaults
                  </button>
                </div>
              </div>

              {/* Shed-Wise TV Settings Tab Selector */}
              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                    <Tv size={16} />
                  </div>
                  <div>
                    <span className="text-xs font-black uppercase tracking-wider text-stone-900 block">
                      TV Settings Shed Configuration
                    </span>
                    <span className="text-[11px] text-stone-500 font-medium">
                      Select a shed to customize its independent TV rotation schedule & timing
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-stone-200 shadow-2xs">
                  {(['Shed 1', 'Shed 2', 'Shed 3', 'KTTM'] as Shed[]).map(s => (
                    <button
                      key={s}
                      onClick={() => setSettingsTvShed(s)}
                      className={cn(
                        "px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer",
                        settingsTvShed === s
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-stone-600 hover:text-stone-900 hover:bg-stone-50"
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* TV Broadcast Controls & Target Month Selection */}
              <div className="bg-white p-5 rounded-2xl border border-stone-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <label className="text-[10px] font-black uppercase text-stone-400 block mb-1">
                      TV Target Month ({settingsTvShed})
                    </label>
                    <select
                      value={currentShedTvConfig.tvMonth || 9}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        const existing = settings.shedTvSettings?.[settingsTvShed] || {};
                        const updated = {
                          ...settings,
                          tvMonth: settingsTvShed === selectedShed ? val : settings.tvMonth,
                          shedTvSettings: {
                            ...(settings.shedTvSettings || {}),
                            [settingsTvShed]: { ...existing, tvMonth: val }
                          }
                        };
                        setSettings(updated);
                        apiClient.saveSettings(updated).catch(() => {});
                      }}
                      className="text-xs bg-stone-50 border border-stone-200 text-stone-800 font-bold px-3 py-1.5 rounded-xl cursor-pointer focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    >
                      {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((mName, idx) => (
                        <option key={mName} value={idx + 1}>
                          {mName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-black uppercase text-stone-400 block mb-1">
                      TV Target Year ({settingsTvShed})
                    </label>
                    <select
                      value={currentShedTvConfig.tvYear || 2026}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        const existing = settings.shedTvSettings?.[settingsTvShed] || {};
                        const updated = {
                          ...settings,
                          tvYear: settingsTvShed === selectedShed ? val : settings.tvYear,
                          shedTvSettings: {
                            ...(settings.shedTvSettings || {}),
                            [settingsTvShed]: { ...existing, tvYear: val }
                          }
                        };
                        setSettings(updated);
                        apiClient.saveSettings(updated).catch(() => {});
                      }}
                      className="text-xs bg-stone-50 border border-stone-200 text-stone-800 font-bold px-3 py-1.5 rounded-xl cursor-pointer focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    >
                      {[2024, 2025, 2026, 2027, 2028].map(yr => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Live Cycle Summary Calculations */}
                {(() => {
                  let totalSecs = 0;
                  let activeSubCount = 0;
                  let activeChapterCount = 0;

                  TV_MAIN_PAGES.forEach(main => {
                    let chapterHasActive = false;
                    main.subPages.forEach(sub => {
                      const configured = currentShedTvConfig.tvPageIntervals?.[sub.id] ?? currentShedTvConfig.tvSlideIntervals?.[sub.id];
                      const isEnabled = currentShedTvConfig.tvSlideEnabled?.[sub.id] !== false && (configured === undefined ? sub.defaultSeconds > 0 : configured > 0);
                      const secs = configured !== undefined ? configured : sub.defaultSeconds;
                      if (isEnabled && secs > 0) {
                        totalSecs += secs;
                        activeSubCount++;
                        chapterHasActive = true;
                      }
                    });
                    if (chapterHasActive) activeChapterCount++;
                  });

                  const mins = Math.floor(totalSecs / 60);
                  const remSecs = totalSecs % 60;

                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-black uppercase tracking-wider">
                        {activeChapterCount} / {TV_MAIN_PAGES.length} Chapters Active ({settingsTvShed})
                      </span>
                      <span className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 text-xs font-black uppercase tracking-wider">
                        {activeSubCount} / {TV_MAIN_PAGES.reduce((acc, m) => acc + m.subPages.length, 0)} Sub-Pages
                      </span>
                      <span className="px-3 py-1.5 rounded-xl bg-stone-100 text-stone-900 border border-stone-300 text-xs font-black uppercase tracking-wider font-mono">
                        Cycle: {mins}m {remSecs}s
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* TV Chapters and Sub-Pages Timing Cards */}
              <div className="space-y-4">
                {TV_MAIN_PAGES.filter(chapter => {
                  const isKttmTv = (settingsTvShed || '').trim().toUpperCase() === 'KTTM';
                  if (!isKttmTv && (chapter.id === 'main-ai-coner' || chapter.id === 'main-maintenance')) {
                    return false;
                  }
                  return true;
                }).map((chapter) => {
                  const ChapterIcon = chapter.icon;
                  
                  // Compute total duration for this chapter in this shed
                  let chapterSecs = 0;
                  let activeSubsInChapter = 0;
                  chapter.subPages.forEach(sub => {
                    const configured = currentShedTvConfig.tvPageIntervals?.[sub.id] ?? currentShedTvConfig.tvSlideIntervals?.[sub.id];
                    const isEnabled = currentShedTvConfig.tvSlideEnabled?.[sub.id] !== false && (configured === undefined ? sub.defaultSeconds > 0 : configured > 0);
                    const secs = configured !== undefined ? configured : sub.defaultSeconds;
                    if (isEnabled && secs > 0) {
                      chapterSecs += secs;
                      activeSubsInChapter++;
                    }
                  });

                  return (
                    <div
                      key={chapter.id}
                      className="bg-white rounded-2xl border border-stone-200 shadow-2xs overflow-hidden transition-all hover:border-stone-300"
                    >
                      {/* Chapter Bar */}
                      <div className="p-4 bg-stone-50/80 border-b border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-white border border-stone-200 text-stone-700 text-xs font-black flex items-center justify-center shrink-0 shadow-2xs">
                            {chapter.chapterNumber}
                          </span>
                          <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0 shadow-2xs">
                            <ChapterIcon size={16} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-black text-stone-900 uppercase tracking-tight truncate">
                                {chapter.title}
                              </h4>
                            </div>
                            <p className="text-[11px] text-stone-400 font-bold truncate">
                              {chapter.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                          <span className={cn(
                            "text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border",
                            activeSubsInChapter > 0 
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200" 
                              : "bg-stone-100 text-stone-500 border-stone-200"
                          )}>
                            {activeSubsInChapter} of {chapter.subPages.length} Sub-Pages Active
                          </span>
                          <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-stone-100 text-stone-800 border border-stone-200 font-mono">
                            {chapterSecs}s total
                          </span>
                        </div>
                      </div>

                      {/* Sub-Pages Configuration List */}
                      <div className="divide-y divide-stone-100">
                        {chapter.subPages.map((sub, sIdx) => {
                          const configured = currentShedTvConfig.tvPageIntervals?.[sub.id] ?? currentShedTvConfig.tvSlideIntervals?.[sub.id];
                          const isEnabled = currentShedTvConfig.tvSlideEnabled?.[sub.id] !== false && (configured === undefined ? sub.defaultSeconds > 0 : configured > 0);
                          const currentSecs = configured !== undefined ? configured : sub.defaultSeconds;

                          return (
                            <div
                              key={sub.id}
                              className={cn(
                                "p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors",
                                isEnabled ? "bg-white" : "bg-stone-50/60 opacity-60"
                              )}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="w-6 h-6 rounded-lg bg-stone-100 text-stone-500 text-[10px] font-black flex items-center justify-center shrink-0">
                                  {chapter.chapterNumber}.{sIdx + 1}
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-black text-stone-900 uppercase tracking-tight">
                                      {sub.title}
                                    </span>
                                    <span className={cn(
                                      "text-[9px] font-black uppercase px-2 py-0.5 rounded-md",
                                      isEnabled ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-600"
                                    )}>
                                      {isEnabled ? `${currentSecs}s duration` : 'Disabled'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-stone-400 font-medium mt-0.5 truncate max-w-lg">
                                    {sub.description}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 shrink-0 self-end md:self-auto">
                                {/* Enable / Disable Toggle */}
                                <button
                                  onClick={() => toggleTvSubPageEnabled(sub.id, sub.defaultSeconds)}
                                  className={cn(
                                    "px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs",
                                    isEnabled
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                                      : "bg-stone-200 text-stone-600 hover:bg-stone-300 border border-stone-300"
                                  )}
                                  title={isEnabled ? "Disable this sub-page from rotation" : "Enable this sub-page in rotation"}
                                >
                                  {isEnabled ? <Check size={12} /> : <X size={12} />}
                                  <span>{isEnabled ? 'Enabled' : 'Disabled'}</span>
                                </button>

                                {/* Seconds Stepper */}
                                <div className="flex items-center gap-1 bg-stone-50 p-1 rounded-xl border border-stone-200">
                                  <button
                                    onClick={() => updateTvSubPageDuration(sub.id, Math.max(5, currentSecs - 5))}
                                    disabled={!isEnabled || currentSecs <= 5}
                                    className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 font-black text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center shadow-2xs"
                                  >
                                    -5s
                                  </button>

                                  <div className="w-14 text-center">
                                    <span className="text-sm font-black text-stone-900 tabular-nums font-mono">
                                      {isEnabled ? `${currentSecs}s` : '0s'}
                                    </span>
                                  </div>

                                  <button
                                    onClick={() => updateTvSubPageDuration(sub.id, Math.min(120, (currentSecs || 5) + 5))}
                                    disabled={!isEnabled || currentSecs >= 120}
                                    className="w-8 h-8 rounded-lg bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 font-black text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center shadow-2xs"
                                  >
                                    +5s
                                  </button>
                                </div>

                                {/* Quick Seconds Chips */}
                                <div className="hidden lg:flex items-center gap-1">
                                  {[10, 15, 20, 30].map(s => (
                                    <button
                                      key={s}
                                      onClick={() => updateTvSubPageDuration(sub.id, s)}
                                      disabled={!isEnabled}
                                      className={cn(
                                        "px-1.5 py-0.5 rounded text-[10px] font-black cursor-pointer transition-all",
                                        currentSecs === s && isEnabled
                                          ? "bg-emerald-600 text-white"
                                          : "bg-stone-100 text-stone-600 hover:bg-stone-200 disabled:opacity-40"
                                      )}
                                    >
                                      {s}s
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
            <div className="bg-stone-50/70 p-6 sm:p-8 rounded-3xl border border-stone-200 shadow-2xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200/80 pb-5">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 bg-amber-500/10 border border-amber-300 text-amber-700 rounded-2xl flex items-center justify-center shrink-0">
                    <Zap size={22} className="text-amber-600 fill-amber-500/20" />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-stone-900 uppercase tracking-tight">
                      Shift Gaiter Crew Allocation
                    </h3>
                    <p className="text-xs text-stone-500 font-bold mt-0.5">
                      Configure standard number of gaiters deployed per shift for doff assistance and line continuity
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <span className="px-3.5 py-1.5 bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-black uppercase tracking-wider">
                    Total: {((settings.gaiterCounts?.I ?? 1) + (settings.gaiterCounts?.II ?? 1) + (settings.gaiterCounts?.III ?? 1))} Gaiters / Day
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
                {(['I', 'II', 'III'] as Shift[]).map(shift => {
                  const shiftName = shift === 'I' ? 'Shift I (Morning)' : shift === 'II' ? 'Shift II (Evening)' : 'Shift III (Night)';
                  const currentCount = settings.gaiterCounts?.[shift] ?? 1;

                  return (
                    <div
                      key={shift}
                      className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 shadow-2xs hover:shadow-md hover:border-amber-300 transition-all flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-stone-100">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                          <h4 className="text-xs sm:text-sm font-black text-stone-800 uppercase tracking-wider">
                            {shiftName}
                          </h4>
                        </div>
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 border border-stone-200">
                          {currentCount} Crew
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-4 py-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (currentCount > 0) {
                              const nextCount = currentCount - 1;
                              setSettings(prev => {
                                const updated = {
                                  ...prev,
                                  gaiterCounts: { ...(prev.gaiterCounts || { I: 1, II: 1, III: 1 }), [shift]: nextCount }
                                };
                                lastRefreshTimeRef.current = Date.now();
                                if (typeof window !== 'undefined') {
                                  localStorage.setItem('spinning_settings', JSON.stringify(updated));
                                }
                                apiClient.saveSettings(updated).then(ok => {
                                  if (ok) {
                                    setRefreshToast(`Shift ${shift} gaiters saved (${nextCount})`);
                                    setTimeout(() => setRefreshToast(null), 2000);
                                  }
                                }).catch(() => {});
                                return updated;
                              });
                            }
                          }}
                          disabled={currentCount <= 0}
                          className={cn(
                            "w-11 h-11 rounded-2xl flex items-center justify-center font-black text-lg transition-all",
                            currentCount <= 0
                              ? "bg-stone-100 text-stone-300 border border-stone-200 cursor-not-allowed"
                              : "bg-stone-100 hover:bg-amber-100 text-stone-800 hover:text-amber-900 border border-stone-200 active:scale-95 cursor-pointer shadow-2xs"
                          )}
                          title="Decrease gaiters"
                        >
                          -
                        </button>

                        <div className="text-center">
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={currentCount}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10);
                              const nextCount = isNaN(parsed) ? 0 : Math.max(0, Math.min(10, parsed));
                              setSettings(prev => {
                                const updated = {
                                  ...prev,
                                  gaiterCounts: { ...(prev.gaiterCounts || { I: 1, II: 1, III: 1 }), [shift]: nextCount }
                                };
                                lastRefreshTimeRef.current = Date.now();
                                if (typeof window !== 'undefined') {
                                  localStorage.setItem('spinning_settings', JSON.stringify(updated));
                                }
                                apiClient.saveSettings(updated).then(ok => {
                                  if (ok) {
                                    setRefreshToast(`Shift ${shift} gaiters saved (${nextCount})`);
                                    setTimeout(() => setRefreshToast(null), 2000);
                                  }
                                }).catch(() => {});
                                return updated;
                              });
                            }}
                            className="w-16 text-center text-3xl sm:text-4xl font-black text-stone-900 tabular-nums block leading-none bg-transparent border-b-2 border-transparent focus:border-amber-500 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <span className="text-[10px] font-black uppercase tracking-widest text-stone-400 mt-1 block">
                            Allocated
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (currentCount < 10) {
                              const nextCount = currentCount + 1;
                              setSettings(prev => {
                                const updated = {
                                  ...prev,
                                  gaiterCounts: { ...(prev.gaiterCounts || { I: 1, II: 1, III: 1 }), [shift]: nextCount }
                                };
                                lastRefreshTimeRef.current = Date.now();
                                if (typeof window !== 'undefined') {
                                  localStorage.setItem('spinning_settings', JSON.stringify(updated));
                                }
                                apiClient.saveSettings(updated).then(ok => {
                                  if (ok) {
                                    setRefreshToast(`Shift ${shift} gaiters saved (${nextCount})`);
                                    setTimeout(() => setRefreshToast(null), 2000);
                                  }
                                }).catch(() => {});
                                return updated;
                              });
                            }
                          }}
                          disabled={currentCount >= 10}
                          className={cn(
                            "w-11 h-11 rounded-2xl flex items-center justify-center font-black text-lg transition-all",
                            currentCount >= 10
                              ? "bg-stone-100 text-stone-300 border border-stone-200 cursor-not-allowed"
                              : "bg-amber-600 hover:bg-amber-700 text-white border border-amber-600 active:scale-95 cursor-pointer shadow-sm shadow-amber-600/30"
                          )}
                          title="Increase gaiters"
                        >
                          +
                        </button>
                      </div>

                      <p className="text-[11px] text-stone-400 font-bold text-center mt-3 pt-2 border-t border-stone-100">
                        {currentCount === 0 ? 'No gaiter crew assigned' : `${currentCount} gaiter(s) earn pooled shift incentive`}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* IoT Machine Matching Settings: Shed 1, Shed 2, Shed 3 Only */}
            <IotMachineMatchingSettings
              machines={machines}
              currentMappings={settings.iotMachineMapping || {}}
              mappingsByDate={settings.iotMachineMappingByDate || {}}
              allocationPeriods={settings.iotMachineAllocationPeriods || []}
              machineEm={machineEm}
              activeDate={activeDailyReport?.date || undefined}
              onSaveMappings={async (newMappings, saveDate, customPeriods) => {
                const effDate = saveDate || activeDailyReport?.date || new Date().toISOString().slice(0, 10);
                const parts = parseUniversalDateParts(effDate);
                const effIso = parts ? `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}` : effDate;
                const effCanonical = normalizeToCanonicalDate(effDate);

                const updatedPeriods = customPeriods || calculateUpdatedAllocationPeriods(
                  settings.iotMachineAllocationPeriods || [],
                  newMappings,
                  effDate
                );
                const machinePairs = Object.entries(newMappings).map(([spinningFrame, iotMachine]) => ({
                  spinningFrame,
                  iotMachine
                }));
                const updated: SystemSettings = {
                  ...settings,
                  iotMachineMapping: newMappings,
                  machineToMachineMapping: newMappings,
                  machinePairs,
                  iotMachineMappingByDate: {
                    ...(settings.iotMachineMappingByDate || {}),
                    [effDate]: newMappings,
                    [effIso]: newMappings,
                    [effCanonical]: newMappings
                  },
                  iotMachineAllocationPeriods: updatedPeriods
                };
                setSettings(updated);
                await apiClient.saveSettings(updated);
              }}
              onMachineEmUpdated={(newEm) => {
                setMachineEm(prev => ({ ...(prev || {}), ...(newEm || {}) }));
              }}
              onDeletePeriod={async (periodId) => {
                const updatedPeriods = (settings.iotMachineAllocationPeriods || []).filter(p => p.id !== periodId);
                const updated: SystemSettings = {
                  ...settings,
                  iotMachineAllocationPeriods: updatedPeriods
                };
                setSettings(updated);
                await apiClient.saveSettings(updated);
              }}
            />



            {/* Backup & Recovery */}
            <div>
              <h2 className="text-3xl font-black text-stone-900 uppercase tracking-tight mb-2">Database Backup & Recovery</h2>
              <div className="p-8 bg-amber-50 rounded-[2.5rem] border border-amber-200 grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
                <div className="p-6 bg-white rounded-2xl border border-amber-100 shadow-sm flex flex-col justify-between">
                  <div>
                    <h4 className="text-sm font-black text-amber-900 uppercase tracking-widest mb-2">Export Current Database</h4>
                    <p className="text-xs text-stone-500 font-semibold mb-6">Download full JSON snapshot from Database.</p>
                  </div>
                  <button
                    onClick={downloadBackup}
                    className="w-full py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-black uppercase text-xs tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-md"
                  >
                    <Database size={14} /> Export JSON Backup
                  </button>
                </div>

                <div className="p-6 bg-white rounded-2xl border border-stone-200 shadow-sm flex flex-col justify-between">
                  <div>
                    <h4 className="text-sm font-black text-stone-900 uppercase tracking-widest mb-2">Import / Restore Backup</h4>
                    <p className="text-xs text-stone-500 font-semibold mb-6">Upload JSON file to restore into Database.</p>
                  </div>
                  <label className="w-full py-3 bg-stone-900 hover:bg-black text-white rounded-xl font-black uppercase text-xs tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-md">
                    <FileUp size={14} /> Import JSON Backup
                    <input type="file" accept=".json" className="hidden" onChange={handleImportJSON} />
                  </label>
                </div>
              </div>
            </div>

            {/* Danger Zone */}
            <div className="p-8 sm:p-10 bg-gradient-to-br from-red-50/90 via-rose-50/50 to-orange-50/30 rounded-3xl border-2 border-red-200/80 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-6 border-b border-red-200/60">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center shadow-lg shadow-red-500/20">
                      <AlertTriangle size={20} />
                    </div>
                    <div>
                      <h2 className="text-xl sm:text-2xl font-black text-red-950 uppercase tracking-tight">Danger Zone</h2>
                      <p className="text-[11px] font-bold text-red-600 uppercase tracking-widest">Database Deletion Operations</p>
                    </div>
                  </div>
                </div>
                <span className="text-xs font-bold text-red-700 bg-red-100/80 px-3.5 py-1.5 rounded-full border border-red-200 self-start sm:self-auto flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  Irreversible Actions
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {/* 1. Delete Particular Date Data */}
                <div className="bg-white rounded-2xl border-2 border-rose-100 p-6 flex flex-col justify-between shadow-sm hover:border-rose-300 transition-all">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-10 h-10 bg-rose-50 text-rose-600 rounded-xl flex items-center justify-center border border-rose-200/60">
                        <Calendar size={20} />
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 bg-rose-100 text-rose-800 rounded-lg">
                        Selective Day
                      </span>
                    </div>
                    <h4 className="text-base font-black text-stone-900 tracking-tight mb-1">Delete Particular Date</h4>
                    <p className="text-xs text-stone-500 mb-5">
                      Select a date to wipe only that day's uploaded Google Sheets report data. IoT & EM data are strictly preserved.
                    </p>

                    <div className="space-y-3 mb-6 bg-stone-50 p-3.5 rounded-xl border border-stone-200">
                      <div>
                        <label className="text-[10px] font-black text-stone-500 uppercase tracking-wider block mb-1">Select Date</label>
                        <CalendarDatePicker
                          value={clearSelectedDate}
                          onChange={(val) => setClearSelectedDate(val)}
                          className="w-full"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={promptDeleteDateData}
                    className="w-full py-3 px-4 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-md shadow-rose-600/20 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trash2 size={15} /> Delete {clearSelectedDate} Data
                  </button>
                </div>

                {/* 2. Delete Monthly Data */}
                <div className="bg-white rounded-2xl border-2 border-red-100 p-6 flex flex-col justify-between shadow-sm hover:border-red-300 transition-all">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center border border-amber-200/60">
                        <Calendar size={20} />
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 bg-amber-100 text-amber-800 rounded-lg">
                        Selective Month
                      </span>
                    </div>
                    <h4 className="text-base font-black text-stone-900 tracking-tight mb-1">Delete Particular Month</h4>
                    <p className="text-xs text-stone-500 mb-5">
                      Select a month and year to wipe only that period's production and incentive records.
                    </p>

                    <div className="space-y-3 mb-6 bg-stone-50 p-3.5 rounded-xl border border-stone-200">
                      <div>
                        <label className="text-[10px] font-black text-stone-500 uppercase tracking-wider block mb-1">Select Month</label>
                        <select
                          value={clearMonth}
                          onChange={(e) => setClearMonth(e.target.value)}
                          className="w-full bg-white border border-stone-300 rounded-lg px-3 py-2 text-xs font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                        >
                          <option value="01">01 - January</option>
                          <option value="02">02 - February</option>
                          <option value="03">03 - March</option>
                          <option value="04">04 - April</option>
                          <option value="05">05 - May</option>
                          <option value="06">06 - June</option>
                          <option value="07">07 - July</option>
                          <option value="08">08 - August</option>
                          <option value="09">09 - September</option>
                          <option value="10">10 - October</option>
                          <option value="11">11 - November</option>
                          <option value="12">12 - December</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-stone-500 uppercase tracking-wider block mb-1">Select Year</label>
                        <select
                          value={clearYear}
                          onChange={(e) => setClearYear(e.target.value)}
                          className="w-full bg-white border border-stone-300 rounded-lg px-3 py-2 text-xs font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                        >
                          {availableYears.map(yr => (
                            <option key={yr} value={yr}>{yr}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={promptDeleteMonthData}
                    className="w-full py-3 px-4 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-md shadow-amber-600/20 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trash2 size={15} /> Delete {getClearMonthName(clearMonth)} Data
                  </button>
                </div>

                {/* 2. Delete All Data */}
                <div className="bg-white rounded-2xl border-2 border-red-200 p-6 flex flex-col justify-between shadow-sm hover:border-red-400 transition-all">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-10 h-10 bg-red-100 text-red-600 rounded-xl flex items-center justify-center border border-red-200">
                        <Trash2 size={20} />
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 bg-red-100 text-red-800 rounded-lg">
                        Entire History
                      </span>
                    </div>
                    <h4 className="text-base font-black text-stone-900 tracking-tight mb-1">Delete All Data (Wipe Everything)</h4>
                    <p className="text-xs text-stone-500 mb-5">
                      Completely erase all machine masters, count conversions, incentive rules, workers, and historical daily reports across all sheds.
                    </p>

                    <div className="p-3.5 bg-red-50/70 border border-red-200/60 rounded-xl mb-6">
                      <div className="flex items-start gap-2">
                        <AlertTriangle size={15} className="text-red-600 shrink-0 mt-0.5" />
                        <p className="text-[11px] font-semibold text-red-800 leading-relaxed">
                          This will permanently erase all machines, counts, rules, workers, and {reportHistory.length} daily reports from the database.
                        </p>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={promptDeleteAllData}
                    className="w-full py-3 px-4 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-md shadow-red-600/25 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trash2 size={15} /> Delete All Data
                  </button>
                </div>

                {/* 3. Delete Worker Master */}
                <div className="bg-white rounded-2xl border-2 border-red-100 p-6 flex flex-col justify-between shadow-sm hover:border-red-300 transition-all">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-10 h-10 bg-rose-50 text-rose-600 rounded-xl flex items-center justify-center border border-rose-200/60">
                        <Users size={20} />
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 bg-rose-100 text-rose-800 rounded-lg">
                        Employees
                      </span>
                    </div>
                    <h4 className="text-base font-black text-stone-900 tracking-tight mb-1">Delete Worker Master</h4>
                    <p className="text-xs text-stone-500 mb-5">
                      Clear all registered employee records, verification photos, and profiles from Database.
                    </p>

                    <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl mb-6">
                      <p className="text-[11px] font-medium text-stone-600 leading-relaxed">
                        Currently registered: <strong className="text-stone-900 font-bold">{workers.length} employees</strong> in the master database.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={promptDeleteWorkers}
                    className="w-full py-3 px-4 bg-stone-800 hover:bg-black active:bg-stone-900 text-white font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Users size={15} /> Delete Worker Master
                  </button>
                </div>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  if (isTvMode) {
    return (
      <ErrorBoundary>
        <TvDashboard
          dailyReport={activeDailyReport}
          machines={machines}
          history={currentShedHistory}
          allShedsHistory={reportHistory}
          workers={currentShedWorkers}
          rules={incentiveRules}
          selectedShed={selectedShed}
          onSelectShed={setSelectedShed}
          machineEm={machineEm}
          settings={settings}
          onSelectDate={handleTopDateChange}
          availableDates={availableReportDates}
          countConversions={countConversions}
          frozenMonths={frozenMonths}
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          onRefresh={() => refreshAllData()}
          isRefreshing={isRefreshing}
          onExit={() => {
            setIsTvMode(false);
            setTvStarted(false);
            try {
              if (document.fullscreenElement) {
                document.exitFullscreen();
              }
            } catch {}
          }}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-stone-100 text-stone-900 flex flex-row h-screen overflow-hidden print:block print:h-auto print:min-h-0 print:overflow-visible print:bg-white">
        {/* Left Sidebar Navigation */}
        {!isSupervisorMode && (
          <Sidebar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            selectedShed={selectedShed}
            onTvMode={() => {
              setIsTvMode(true);
              try {
                if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                  document.documentElement.requestFullscreen().catch(() => {});
                }
              } catch {}
            }}
            onSeedData={seedHistoricalData}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => setIsSidebarCollapsed(prev => !prev)}
          />
        )}

        {/* Right Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden print:block print:h-auto print:overflow-visible">
          {/* Top Utility Header Bar */}
          {!isTvMode && !isSupervisorMode && (
            <header className="bg-white border-b border-stone-200/80 px-4 h-14 flex items-center justify-between no-print shadow-xs z-30 shrink-0 gap-3">
              {/* Left Section: Active Page Name (Outside the menu section) */}
              <div className="flex items-center gap-3 min-w-0 shrink-0">
                {isSidebarCollapsed && (
                  <>
                    <img 
                      src="/scm-logo-horizontal.png" 
                      alt="SCM Textile Spinners" 
                      className="h-10 w-auto max-w-[185px] object-contain drop-shadow-2xs shrink-0" 
                    />
                    <div className="h-6 w-px bg-stone-200 shrink-0" />
                  </>
                )}
                <div className="flex flex-col min-w-0">
                  <span className="text-[9.5px] font-black uppercase tracking-widest text-stone-400 leading-none">
                    {NAV_SECTIONS.find(sec => sec.items.some(it => it.id === activeTab))?.title || 'Page'}
                  </span>
                  <span className="text-xs sm:text-sm font-black text-stone-900 tracking-tight leading-tight truncate mt-0.5 max-w-[150px] sm:max-w-[220px]">
                    {ALL_NAV_ITEMS.find(item => item.id === activeTab)?.label || activeTab}
                  </span>
                </div>
              </div>

              {/* Center Section: Horizontal Slide Bar (Spinning) */}
              <div className="flex-1 flex justify-center px-2">
                {!activeTab.startsWith('iot-') && (
                  <div className="inline-flex items-center bg-stone-100/90 p-1 rounded-2xl border border-stone-200/90 shadow-2xs">
                    {(['Shed 1', 'Shed 2', 'Shed 3', 'KTTM'] as const).map(shed => {
                      const isSelected = selectedShed === shed;
                      return (
                        <button
                          key={shed}
                          onClick={() => setSelectedShed(shed)}
                          className={cn(
                            "relative px-3.5 py-1 rounded-xl text-xs transition-all duration-200 cursor-pointer flex items-center gap-1.5",
                            isSelected
                              ? "bg-emerald-600 text-white shadow-xs font-black"
                              : "text-stone-600 hover:text-stone-900 hover:bg-stone-200/60 font-bold"
                          )}
                        >
                          <span className={cn("w-1.5 h-1.5 rounded-full transition-colors", isSelected ? "bg-white" : "bg-stone-400")} />
                          <span>{shed}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right Section: Interactive Date Picker (Spinning Mill) */}
              <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                {!activeTab.startsWith('iot-') && (
                  <>
                    {/* Date Selection: Left & Right navigation arrows together before date selection */}
                    <div className="flex items-center gap-1.5 bg-stone-100/90 p-0.5 rounded-xl border border-stone-200/90 shadow-2xs">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleTopDateChange(shiftUniversalDate(activeDailyReport.date, -1))}
                          className="p-1 rounded-lg hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
                          title="Previous day"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTopDateChange(shiftUniversalDate(activeDailyReport.date, 1))}
                          className="p-1 rounded-lg hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
                          title="Next day"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>

                      {mounted ? (
                        <CalendarDatePicker
                          value={activeDailyReport.date}
                          onChange={(newDate) => handleTopDateChange(newDate)}
                          className="shrink-0"
                        />
                      ) : (
                        <div className="h-8 w-28 bg-stone-100 rounded-xl" />
                      )}
                      {mounted && activeDailyReport.date !== getYesterdayUniversalDate() && (
                        <button
                          type="button"
                          onClick={() => handleTopDateChange(getYesterdayUniversalDate(), { resumeAutoRefresh: true })}
                          className="px-2 py-1 text-[10px] font-black uppercase tracking-wider bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-all shadow-2xs cursor-pointer hidden sm:inline-flex"
                          title="Jump to Today & Resume Auto-Refresh"
                        >
                          Today
                        </button>
                      )}
                    </div>

                    {/* Auto Refresh Button (with Paused state indicator when manual date / Allocation active) */}
                    <button
                      type="button"
                      onClick={() => {
                        if (activeTab !== 'assignments') {
                          isAutoRefreshPausedRef.current = false;
                          setIsAutoRefreshPaused(false);
                        }
                        refreshAllData({ preserveDate: true });
                      }}
                      disabled={isRefreshing}
                      className={cn(
                        "px-2.5 py-2 rounded-xl transition-all border cursor-pointer shadow-2xs flex items-center justify-center gap-1.5",
                        isAutoRefreshPaused
                          ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300"
                          : "bg-stone-100 hover:bg-stone-200 text-stone-800 border-stone-200"
                      )}
                      title={
                        isAutoRefreshPaused
                          ? "Auto-refresh paused (manual date or Allocation edit). Click to refresh & resume"
                          : "Auto-refreshes every 5 minutes. Click to refresh latest data immediately"
                      }
                    >
                      <RefreshCw size={15} className={cn(isAutoRefreshPaused ? "text-amber-700" : "text-emerald-700", "shrink-0", isRefreshing && "animate-spin")} />
                      {isAutoRefreshPaused && (
                        <span className="text-[9px] font-black uppercase tracking-wider hidden md:inline">
                          Paused
                        </span>
                      )}
                    </button>
                  </>
                )}

                <div className="h-4 w-px bg-stone-200 mx-0.5 hidden sm:block" />

                <button
                  onClick={() => {
                    manualPinnedDateRef.current = null;
                    isAutoRefreshPausedRef.current = false;
                    setIsAutoRefreshPaused(false);
                    setIsTvMode(true);
                    try {
                      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                        document.documentElement.requestFullscreen().catch(() => {});
                      }
                    } catch {}
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50 text-emerald-700 rounded-xl font-black uppercase tracking-widest text-[9px] hover:bg-emerald-100 transition-all border border-emerald-200 cursor-pointer shadow-2xs"
                >
                  <Monitor size={12} /> <span className="hidden sm:inline">TV Mode</span>
                </button>
              </div>
            </header>
          )}

          {isSupervisorMode && !isTvMode && (
            <header className="bg-white border-b border-stone-200 px-4 py-3 flex items-center justify-between no-print shadow-sm z-30 shrink-0">
              <div className="flex items-center gap-3">
                <h1 className="font-serif italic text-lg tracking-tight text-stone-900 leading-none">
                  Supervisor <span className="text-emerald-600">Access</span>
                </h1>
                <div className="px-2.5 py-0.5 bg-amber-100 text-amber-700 rounded-lg text-[9px] font-black uppercase tracking-widest border border-amber-200">
                  Machine Allocation Mode
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-100">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-[9px] font-black uppercase tracking-widest">Live Database Syncing</span>
                </div>
                <button
                  onClick={() => {
                    setIsSupervisorMode(false);
                    window.history.replaceState({}, '', window.location.pathname);
                  }}
                  className="text-stone-400 hover:text-stone-900 text-[10px] font-black uppercase tracking-widest px-2 cursor-pointer"
                >
                  Exit
                </button>
              </div>
            </header>
          )}

          {/* Refresh Toast Notification */}
          <AnimatePresence>
            {refreshToast && (
              <motion.div
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="fixed top-16 right-6 z-50 bg-stone-900 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-lg flex items-center gap-2 border border-stone-700"
              >
                <RefreshCw size={12} className="text-emerald-400 animate-spin" />
                <span>{refreshToast}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <main className="flex-1 overflow-y-auto bg-stone-100 print:block print:overflow-visible print:bg-white">
            <div className="w-full max-w-full h-full relative p-2.5 md:p-3.5 lg:p-4.5">
              {!isSystemReady ? (
                <PageSkeleton activeTab={activeTab} />
              ) : (
                <AnimatePresence mode="wait">
                  <div key={activeTab} className="w-full">
                    {renderContent()}
                  </div>
                </AnimatePresence>
              )}
            </div>
          </main>
        </div>

        {/* Sync Result Feedback Alert Modal */}
        <AnimatePresence>
          {syncResultModal && syncResultModal.show && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[999] no-print">
              <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }} className="bg-white rounded-[2.5rem] max-w-md w-full shadow-2xl border border-stone-200 overflow-hidden">
                <div className={cn('p-8 flex items-center gap-4 text-white', syncResultModal.success ? 'bg-emerald-600' : 'bg-red-600')}>
                  <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center shrink-0">
                    {syncResultModal.success ? <Check size={28} className="text-white stroke-[3.5]" /> : <AlertTriangle size={28} className="text-white stroke-[3.5]" />}
                  </div>
                  <div>
                    <h3 className="text-lg font-black uppercase tracking-wider">{syncResultModal.title}</h3>
                    <p className="text-[10px] font-bold opacity-80 uppercase tracking-widest mt-0.5">Database Action</p>
                  </div>
                </div>
                <div className="p-8 space-y-6">
                  <p className="text-sm font-bold text-stone-700 leading-relaxed">{syncResultModal.message}</p>
                  <div className="flex justify-end pt-2">
                    <button
                      onClick={() => setSyncResultModal(null)}
                      className={cn(
                        'px-6 py-3 rounded-2xl font-black text-xs uppercase tracking-widest text-white transition-all shadow-md active:scale-95 cursor-pointer',
                        syncResultModal.success ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                      )}
                    >
                      OK, Got It!
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Danger Zone Delete Confirmation Modal */}
        <AnimatePresence>
          {deleteConfirmModal.isOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-stone-950/70 backdrop-blur-sm flex items-center justify-center p-4 z-[1000] no-print"
              onClick={() => {
                if (!deleteConfirmModal.isProcessing) {
                  setDeleteConfirmModal(prev => ({ ...prev, isOpen: false }));
                }
              }}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0, y: 15 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 15 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-red-200 overflow-hidden relative"
              >
                {/* Header */}
                <div className="bg-gradient-to-r from-red-600 to-rose-700 p-6 text-white flex items-center justify-between">
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 bg-white/20 rounded-2xl flex items-center justify-center shrink-0 border border-white/20">
                      <AlertTriangle size={24} className="text-white" />
                    </div>
                    <div>
                      <h3 className="text-base font-black uppercase tracking-wider">{deleteConfirmModal.title}</h3>
                      <p className="text-[10px] font-bold text-red-100 uppercase tracking-widest mt-0.5">Confirmation Required</p>
                    </div>
                  </div>
                  <button
                    disabled={deleteConfirmModal.isProcessing}
                    onClick={() => setDeleteConfirmModal(prev => ({ ...prev, isOpen: false }))}
                    className="p-1.5 rounded-xl hover:bg-white/20 text-white/80 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Body */}
                <div className="p-6 space-y-4">
                  <p className="text-xs font-semibold text-stone-700 leading-relaxed">
                    {deleteConfirmModal.description}
                  </p>

                  {deleteConfirmModal.targetInfo && (
                    <div className="p-3 bg-red-50/80 border border-red-200 rounded-xl">
                      <span className="text-[10px] font-black uppercase tracking-wider text-red-700 block mb-0.5">Target Scope</span>
                      <p className="text-xs font-bold text-red-950">{deleteConfirmModal.targetInfo}</p>
                    </div>
                  )}

                  {deleteConfirmModal.type === 'all' && (
                    <div className="p-3.5 bg-red-50/90 border-2 border-red-300 rounded-2xl space-y-2">
                      <label className="text-[11px] font-black uppercase tracking-wider text-red-900 block">
                        Type <span className="font-mono text-xs font-black text-white bg-red-600 px-1.5 py-0.5 rounded">CONFIRM</span> to delete all data:
                      </label>
                      <input
                        type="text"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder='Type "CONFIRM"'
                        autoFocus
                        className="w-full px-3.5 py-2.5 bg-white border-2 border-red-300 focus:border-red-600 focus:ring-2 focus:ring-red-400/30 rounded-xl text-xs font-mono font-black text-red-950 uppercase tracking-widest outline-none transition-all placeholder:text-stone-300 placeholder:normal-case placeholder:font-sans"
                      />
                    </div>
                  )}

                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-amber-800">
                    <AlertTriangle size={15} className="shrink-0 text-amber-600" />
                    <span className="text-[11px] font-bold">This operation is irreversible and completely wipes all records.</span>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      disabled={deleteConfirmModal.isProcessing}
                      onClick={() => setDeleteConfirmModal(prev => ({ ...prev, isOpen: false }))}
                      className="px-4 py-2.5 rounded-xl border border-stone-200 text-stone-700 font-bold text-xs hover:bg-stone-100 transition-all cursor-pointer disabled:opacity-40"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deleteConfirmModal.isProcessing || (deleteConfirmModal.type === 'all' && deleteConfirmText.trim() !== 'CONFIRM')}
                      onClick={executeConfirmedDelete}
                      className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-red-600/30 transition-all flex items-center gap-2 cursor-pointer"
                    >
                      {deleteConfirmModal.isProcessing ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          Deleting Everything...
                        </>
                      ) : (
                        <>
                          <Trash2 size={14} />
                          {deleteConfirmModal.type === 'all' ? 'Erase All Data' : 'Yes, Delete Data'}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ErrorBoundary>
  );
}
