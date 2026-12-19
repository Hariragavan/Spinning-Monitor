import { NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { MachineEmData } from '@/types';
import { getMappedMachineEmFromIotEm, fetchAndSyncAllShiftsFromRailway } from '@/lib/iot/iotEmService';
import { IOT_COLLECTIONS } from '@/lib/iot/iotDb';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const maxDuration = 30;

let lastRailwaySyncTime = 0;

export async function GET(req: Request) {
  try {
    const db = await getDb();
    const { searchParams } = new URL(req.url);
    const date = searchParams.get('date') || undefined;
    const force = Boolean(searchParams.get('force') || searchParams.get('sync'));

    // Drop legacy redundant machine_em collection on Atlas if it exists
    db.collection('machine_em').drop().catch(() => {});

    // Auto-sync mapped IoT EM across all shifts (1, 2, 3) from Railway:
    // Only block when force=true; otherwise trigger non-blocking background refresh (throttled to 60s)
    // so GET /api/machine-em responds immediately from MongoDB iot_em.
    const now = Date.now();
    if (force) {
      lastRailwaySyncTime = now;
      try {
        await Promise.race([
          fetchAndSyncAllShiftsFromRailway(date).catch((syncErr) => {
            console.warn('Auto-sync all shifts from Railway warning:', syncErr);
          }),
          new Promise((resolve) => setTimeout(resolve, 5000))
        ]);
      } catch (syncErr) {
        console.warn('Auto-sync all shifts from Railway warning:', syncErr);
      }
    } else if (now - lastRailwaySyncTime >= 60000) {
      lastRailwaySyncTime = now;
      fetchAndSyncAllShiftsFromRailway(date).catch((syncErr) => {
        console.warn('Background auto-sync all shifts warning:', syncErr);
      });
    }

    // Direct read from single canonical table iot_em
    const data = await getMappedMachineEmFromIotEm(undefined, date);

    return NextResponse.json(
      { success: true, data },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to fetch machine em data' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const db = await getDb();
    const body = await req.json();
    const incomingData: MachineEmData = body.data || body;
    const shed: string | undefined = typeof body.shed === 'string' && body.shed.trim() ? body.shed.trim() : undefined;

    const emCol = db.collection(IOT_COLLECTIONS.EM);
    const bulkOps: any[] = [];

    // Save cell edits/uploads directly into iot_em (machine-by-machine, shift-by-shift, date-wise)
    Object.keys(incomingData || {}).forEach(dateStr => {
      const dmMatch = dateStr.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
      const ymMatch = dateStr.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})$/);
      const canonicalDate = ymMatch
        ? `${ymMatch[3].padStart(2, '0')}/${ymMatch[2].padStart(2, '0')}/${ymMatch[1]}`
        : dmMatch
        ? `${dmMatch[1].padStart(2, '0')}/${dmMatch[2].padStart(2, '0')}/${dmMatch[3]}`
        : dateStr.trim();
      const month = ymMatch
        ? `${ymMatch[1]}-${ymMatch[2].padStart(2, '0')}`
        : dmMatch
        ? `${dmMatch[3]}-${dmMatch[2].padStart(2, '0')}`
        : dateStr.slice(0, 7);
      const machineMap = incomingData[dateStr] || {};
      Object.keys(machineMap).forEach(mStr => {
        const cleanMachine = mStr.trim().toUpperCase().replace(/\s+/g, '');
        if (!cleanMachine) return;
        const shiftMap = machineMap[mStr] || {};
        Object.keys(shiftMap).forEach(sKey => {
          const val = Number(shiftMap[sKey]);
          if (!isNaN(val)) {
            const shift = Number(sKey);
            const setFields: any = {
              machineNo: cleanMachine,
              date: canonicalDate,
              month,
              shift,
              emLeft: val,
              emRight: val,
              emTotal: val,
              isManualUpload: true,
              isShiftFinal: true,
              updatedAt: new Date()
            };
            if (shed) {
              setFields.shed = shed;
            }
            bulkOps.push({
              updateOne: {
                filter: { machineNo: cleanMachine, date: canonicalDate, shift },
                update: {
                  $set: setFields,
                  $setOnInsert: { recordedAt: new Date() }
                },
                upsert: true
              }
            });
          }
        });
      });
    });

    if (bulkOps.length > 0) {
      await emCol.bulkWrite(bulkOps, { ordered: false });
    } else {
      return NextResponse.json(
        { success: false, error: 'No valid Machine EM records found to save.' },
        { status: 400 }
      );
    }

    // Drop legacy redundant machine_em collection if still present
    db.collection('machine_em').drop().catch(() => {});

    return NextResponse.json(
      { success: true, savedCount: bulkOps.length },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to save machine em data' },
      { status: 500 }
    );
  }
}
