import * as XLSX from 'xlsx';
import { Sider, IncentiveRule, MachineEmData } from '../types';
import { extractEmbeddedMachineEm } from './parser';

export function parseMachineEmWorkbook(workbook: XLSX.WorkBook): MachineEmData {
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];
  
  const result: MachineEmData = {};
  
  if (rows.length < 2) return result;

  const d = new Date();
  const todayStr = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

  // Find the Date row dynamically (supports blank rows above Date: in Excel)
  let dateRowIdx = 0;
  let bestDateCount = 0;
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const candidate = rows[r] || [];
    let cnt = 0;
    for (const c of candidate) {
      if (c !== undefined && c !== null && String(c).trim() !== '') {
        const s = String(c).replace(/date\s*[:\s]*/i, '').trim();
        if (/\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{2,4}/.test(s) || c instanceof Date || (typeof c === 'number' && c > 20000)) {
          cnt++;
        }
      }
    }
    if (cnt > bestDateCount) {
      bestDateCount = cnt;
      dateRowIdx = r;
    }
  }

  const row0 = rows[dateRowIdx] || [];
  const row1 = rows[dateRowIdx + 1] || [];

  // Detect whether row1 is a horizontal shift header row (e.g. "Shift I", "Shift II", "Shift III", "1", "2", "3")
  const parseShiftHeader = (rawVal: any): string | null => {
    const s = String(rawVal ?? '').trim().toUpperCase();
    if (!s) return null;
    if (s.includes('SHIFT')) {
      if (/\b(III|3)\b/.test(s)) return '3';
      if (/\b(II|2)\b/.test(s)) return '2';
      if (/\b(I|1)\b/.test(s)) return '1';
    }
    const clean = s.includes('.') ? s.split('.')[0] : s;
    if (clean === 'I' || clean === '1' || clean === 'S1' || clean === 'SH1') return '1';
    if (clean === 'II' || clean === '2' || clean === 'S2' || clean === 'SH2') return '2';
    if (clean === 'III' || clean === '3' || clean === 'S3' || clean === 'SH3') return '3';
    return null;
  };

  let hasHorizontalShiftHeaders = false;
  for (let c = 1; c < row1.length; c++) {
    if (parseShiftHeader(row1[c])) {
      hasHorizontalShiftHeaders = true;
      break;
    }
  }

  // Only use vertical single-date extractor when there is at most 1 date column AND no horizontal Shift I/II/III headers
  if (bestDateCount <= 1 && !hasHorizontalShiftHeaders) {
    let explicitDate = todayStr;
    for (let r = 0; r < Math.min(6, rows.length); r++) {
      for (let c = 0; c < Math.min(4, (rows[r] || []).length); c++) {
        const cell = rows[r][c];
        if (cell === undefined || cell === null) continue;
        const raw = String(cell).replace(/date\s*[:\s]*/i, '').trim();
        const m = raw.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
        if (m) {
          const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
          explicitDate = `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${yr}`;
          break;
        }
      }
    }
    const vertical = extractEmbeddedMachineEm(rows, explicitDate);
    if (vertical && vertical.emData) {
      const hasAny = Object.values(vertical.emData).some(m => Object.keys(m).length > 0);
      if (hasAny) return vertical.emData;
    }
  }
  
  if (rows.length < dateRowIdx + 3) return result;
  
  // Dynamic date format detector: detect MM/DD vs DD/MM based on row0 cells (starting from col B)
  let detectedFormat: 'DD/MM' | 'MM/DD' = 'DD/MM';
  const firstParts: number[] = [];
  const secondParts: number[] = [];
  
  for (let c = 1; c < row0.length; c++) {
    const cellVal = row0[c];
    if (cellVal !== undefined && cellVal !== null && cellVal !== '') {
      let cellStr = '';
      if (cellVal instanceof Date || (typeof cellVal === 'object' && cellVal !== null && typeof (cellVal as any).getMonth === 'function')) {
        const d = cellVal as Date;
        // Use local getters since Excel/SheetJS date objects represent local time of the parsed cell
        cellStr = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
      } else if (typeof cellVal === 'number') {
        const d = new Date(Math.round((cellVal - 25569) * 86400 * 1000));
        cellStr = `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`;
      } else {
        cellStr = String(cellVal);
      }

      const cleaned = cellStr.replace(/date\s*[:\s]*/i, '').trim();
      const divider = cleaned.includes('-') ? '-' : cleaned.includes('/') ? '/' : cleaned.includes('.') ? '.' : null;
      if (divider) {
        const parts = cleaned.split(divider);
        if (parts.length >= 2) {
          const part0 = parseInt(parts[0], 10);
          const part1 = parseInt(parts[1], 10);
          if (!isNaN(part0) && !isNaN(part1)) {
            if (part0 > 12) {
              detectedFormat = 'DD/MM';
              break;
            } else if (part1 > 12) {
              detectedFormat = 'MM/DD';
              break;
            }
            firstParts.push(part0);
            secondParts.push(part1);
          }
        }
      }
    }
  }

  // If we couldn't decide by >12, look at variance across the columns
  if (firstParts.length > 1 && detectedFormat === 'DD/MM') {
    const uniqueFirsts = new Set(firstParts);
    const uniqueSeconds = new Set(secondParts);
    if (uniqueFirsts.size === 1 && uniqueSeconds.size > 1) {
      detectedFormat = 'MM/DD'; // First part is constant month, second part is varying day
    } else if (uniqueSeconds.size === 1 && uniqueFirsts.size > 1) {
      detectedFormat = 'DD/MM'; // Second part is constant month, first part is varying day
    }
  }
  
  const colDates: (string | null)[] = [];
  let lastDateStr: string | null = null;
  
  function normalizeDateString(str: string): string | null {
    const trimmed = str.replace(/date\s*[:\s]*/i, '').trim();
    if (!trimmed) return null;
    const divider = trimmed.includes('-') ? '-' : trimmed.includes('/') ? '/' : trimmed.includes('.') ? '.' : null;
    if (divider) {
      const parts = trimmed.split(divider);
      if (parts.length === 3) {
        let day = '';
        let month = '';
        let year = parts[2];
        
        if (parts[0].length === 4) {
          year = parts[0];
          month = parts[1];
          day = parts[2];
        } else {
          if (detectedFormat === 'MM/DD') {
            month = parts[0];
            day = parts[1];
          } else {
            day = parts[0];
            month = parts[1];
          }
        }
        
        if (year.length === 2) {
          year = '20' + year;
        }
        return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
      } else if (parts.length === 2) {
        let day = '';
        let month = '';
        if (detectedFormat === 'MM/DD') {
          month = parts[0];
          day = parts[1];
        } else {
          day = parts[0];
          month = parts[1];
        }
        return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/2026`;
      }
    }
    return null;
  }
  
  // Map column B (index 1) onward: each date applies to its column and subsequent shift columns (e.g. B/C/D, E/F/G, H/I/J)
  const totalCols = Math.max(row0.length, row1.length);
  for (let colIdx = 1; colIdx < totalCols; colIdx++) {
    const cellVal0 = row0[colIdx];
    if (cellVal0 !== undefined && cellVal0 !== null && cellVal0 !== '') {
      if (cellVal0 instanceof Date || (typeof cellVal0 === 'object' && cellVal0 !== null && typeof (cellVal0 as any).getMonth === 'function')) {
        const d = cellVal0 as Date;
        // Use local getters to avoid timezone offset date shifts
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        lastDateStr = `${dd}/${mm}/${yyyy}`;
      } else if (typeof cellVal0 === 'number') {
        const d = new Date(Math.round((cellVal0 - 25569) * 86400 * 1000));
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        lastDateStr = `${dd}/${mm}/${yyyy}`;
      } else {
        const normalized = normalizeDateString(String(cellVal0).trim());
        if (normalized) {
          lastDateStr = normalized;
        }
      }
    }
    colDates[colIdx] = lastDateStr;
  }
  
  // Data rows start immediately after the Shift row (dateRowIdx + 2, e.g., Row 3 = RF-01)
  const dataStartIdx = dateRowIdx + 2;
  for (let rIdx = dataStartIdx; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    if (!row || row.length === 0) continue;
    
    const rawMachineLabel = String(row[0] || '').trim();
    if (!rawMachineLabel) continue;
    const lowerLabel = rawMachineLabel.toLowerCase();
    if (lowerLabel.includes('grand total') || lowerLabel.includes('total') || lowerLabel === 'machine' || lowerLabel === 'date:') {
      continue;
    }
    
    const machineName = rawMachineLabel.toUpperCase().replace(/\s+/g, '');
    
    for (let colIdx = 1; colIdx < colDates.length; colIdx++) {
      const dateStr = colDates[colIdx];
      if (!dateStr) continue;
      
      // Shift 1, 2, 3 from row1 (Shift I / Shift II / Shift III), fallback to column offset within 3-col date block
      const shiftNum = parseShiftHeader(row1[colIdx]) || String(((colIdx - 1) % 3) + 1);
      
      const cellVal = row[colIdx];
      if (cellVal === undefined || cellVal === null || String(cellVal).trim() === '') {
        continue;
      }
      
      // Preserve exact unrounded decimal EM value (never round, never convert to %)
      const emVal = parseFloat(String(cellVal));
      if (isNaN(emVal)) continue;
      
      if (!result[dateStr]) result[dateStr] = {};
      if (!result[dateStr][machineName]) result[dateStr][machineName] = {};
      result[dateStr][machineName][shiftNum] = emVal;
    }
  }
  
  return result;
}

export async function syncMachineEmFromGoogleSheet(url: string): Promise<MachineEmData> {
  // Extract ID from URL
  const idMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (!idMatch) throw new Error('Invalid Google Sheets URL');
  const id = idMatch[1];
  
  const exportUrl = `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`;
  const response = await fetch(exportUrl);
  if (!response.ok) throw new Error('Failed to fetch spreadsheet. Make sure it is shared with "Anyone with the link".');
  
  const arrayBuffer = await response.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer);
  
  return parseMachineEmWorkbook(workbook);
}

export async function syncFromGoogleSheet(url: string): Promise<{ workers: Sider[], rules: IncentiveRule[] }> {
  try {
    // Extract ID from URL
    const idMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (!idMatch) throw new Error('Invalid Google Sheets URL');
    const id = idMatch[1];
    
    // Attempt to download as XLSX
    const exportUrl = `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`;
    const response = await fetch(exportUrl);
    if (!response.ok) throw new Error('Failed to fetch Spreadsheet. Make sure it is shared with "Anyone with the link".');
    
    const arrayBuffer = await response.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer);
    
    let workers: Sider[] = [];
    let rules: IncentiveRule[] = [];

    // Parse Workers (Expect a sheet named 'Workers' or the first sheet)
    const workerSheetName = workbook.SheetNames.find(n => n.toLowerCase().includes('worker')) || workbook.SheetNames[0];
    const workerData = XLSX.utils.sheet_to_json(workbook.Sheets[workerSheetName]) as any[];
    
    workers = workerData.map((row, index) => ({
      id: String(row['Ticket No'] || row['tNo'] || row['ID'] || index),
      name: String(row['Name'] || row['Worker Name'] || 'Unknown'),
      tNo: String(row['Ticket No'] || row['tNo'] || row['ID'] || index),
      photoUrl: row['Photo URL'] || row['Photo'] || undefined
    })).filter(w => w.name !== 'Unknown');

    // Parse Rules (Expect a sheet named 'Incentive' or 'Rules' or 'Master')
    const ruleSheetName = workbook.SheetNames.find(n => 
      n.toLowerCase().includes('incentive') || 
      n.toLowerCase().includes('rule') || 
      n.toLowerCase().includes('master')
    );

    if (ruleSheetName) {
      const ruleData = XLSX.utils.sheet_to_json(workbook.Sheets[ruleSheetName]) as any[];
      // Group by count
      const ruleGroups: Record<string, { gpsThreshold: number, amount: number }[]> = {};
      
      ruleData.forEach(row => {
        const count = String(row['Count'] || row['count'] || '');
        if (!count) return;
        
        if (!ruleGroups[count]) ruleGroups[count] = [];
        
        const gpsThreshold = Number(row['GPS Threshold'] || row['GPS'] || row['Threshold'] || 0);
        const amount = Number(row['Amount'] || row['Payout'] || row['Incentive'] || 0);
        
        if (gpsThreshold > 0) {
          ruleGroups[count].push({ gpsThreshold, amount });
        }
      });

      rules = Object.entries(ruleGroups).map(([count, payouts]) => ({
        count,
        payouts: payouts.sort((a, b) => a.gpsThreshold - b.gpsThreshold)
      }));
    }

    return { workers, rules };
  } catch (error) {
    console.error('Sync Error:', error);
    throw error;
  }
}
