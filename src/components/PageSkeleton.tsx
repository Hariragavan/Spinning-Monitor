'use client';

import React from 'react';

interface PageSkeletonProps {
  activeTab?: string;
}

const ShimmerBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`bg-stone-200/80 animate-pulse rounded-xl ${className}`} />
);

const KpiStripSkeleton: React.FC = () => (
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
    {[0, 1, 2, 3].map((i) => (
      <div
        key={i}
        className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/80 shadow-xs space-y-3"
      >
        <div className="flex items-center justify-between">
          <ShimmerBlock className="h-3 w-24 rounded-md" />
          <ShimmerBlock className="h-8 w-8 rounded-xl" />
        </div>
        <ShimmerBlock className="h-7 w-28 rounded-lg" />
        <ShimmerBlock className="h-2.5 w-36 rounded-md" />
      </div>
    ))}
  </div>
);

const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 8,
  cols = 7,
}) => (
  <div className="bg-white rounded-3xl border border-stone-200/80 shadow-xs overflow-hidden">
    <div className="p-4 sm:p-5 border-b border-stone-100 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <ShimmerBlock className="h-9 w-9 rounded-xl" />
        <div className="space-y-1.5">
          <ShimmerBlock className="h-4 w-44 rounded-md" />
          <ShimmerBlock className="h-2.5 w-28 rounded-md" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <ShimmerBlock className="h-8 w-24 rounded-xl" />
        <ShimmerBlock className="h-8 w-28 rounded-xl" />
      </div>
    </div>

    <div className="overflow-x-auto">
      <div className="min-w-[680px]">
        <div
          className="grid gap-3 px-5 py-3 bg-stone-50/90 border-b border-stone-200/70"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: cols }).map((_, c) => (
            <ShimmerBlock key={c} className="h-3 w-3/4 rounded-md" />
          ))}
        </div>

        <div className="divide-y divide-stone-100">
          {Array.from({ length: rows }).map((_, r) => (
            <div
              key={r}
              className="grid gap-3 px-5 py-3.5 items-center"
              style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: cols }).map((_, c) => (
                <ShimmerBlock
                  key={c}
                  className={`h-3.5 rounded-md ${
                    c === 0 ? 'w-4/5' : c === cols - 1 ? 'w-2/3 ml-auto' : 'w-3/5'
                  }`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

const CardsSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-4 min-h-[220px] flex flex-col justify-between"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <ShimmerBlock className="h-12 w-12 rounded-2xl" />
            <ShimmerBlock className="h-8 w-24 rounded-xl" />
          </div>
          <ShimmerBlock className="h-5 w-44 rounded-lg" />
          <div className="space-y-2">
            <ShimmerBlock className="h-3 w-full rounded-md" />
            <ShimmerBlock className="h-3 w-4/5 rounded-md" />
          </div>
        </div>
        <ShimmerBlock className="h-11 w-full rounded-2xl" />
      </div>
    ))}
  </div>
);

export const PageSkeleton: React.FC<PageSkeletonProps> = ({ activeTab = 'dashboard' }) => {
  const isDashboard =
    activeTab === 'dashboard' ||
    activeTab === 'iot-machine-dashboard' ||
    activeTab === 'iot-employee-dashboard' ||
    activeTab === 'performance';

  const isCardsPage =
    activeTab === 'upload' ||
    activeTab === 'settings' ||
    activeTab === 'iot-configuration' ||
    activeTab === 'iot-telegram';

  const isAssignmentPage =
    activeTab === 'assignments' ||
    activeTab === 'iot-employee-mapping' ||
    activeTab === 'iot-shifts';

  return (
    <div className="w-full space-y-4 pb-8" aria-busy="true" aria-label="Loading page">
      {/* Page Header Skeleton */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-6 w-1.5 rounded-full bg-emerald-500/40 animate-pulse" />
          <div className="space-y-1.5">
            <ShimmerBlock className="h-5 w-48 sm:w-64 rounded-lg" />
            <ShimmerBlock className="h-3 w-32 sm:w-44 rounded-md" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ShimmerBlock className="h-8 w-28 rounded-xl" />
          <ShimmerBlock className="h-8 w-24 rounded-xl" />
        </div>
      </div>

      {/* Body Skeleton tailored by page type */}
      {isDashboard ? (
        <>
          <KpiStripSkeleton />
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="xl:col-span-2 bg-white p-5 sm:p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-5">
              <div className="flex items-center justify-between">
                <ShimmerBlock className="h-5 w-52 rounded-lg" />
                <ShimmerBlock className="h-7 w-24 rounded-xl" />
              </div>
              <div className="h-64 flex items-end gap-2 sm:gap-3 pt-4">
                {[45, 72, 58, 86, 63, 78, 52, 91, 68, 74, 55, 82].map((h, i) => (
                  <div
                    key={i}
                    className="flex-1 bg-stone-200/75 animate-pulse rounded-t-xl"
                    style={{ height: `${h}%` }}
                  />
                ))}
              </div>
            </div>
            <div className="bg-white p-5 rounded-3xl border border-stone-200/80 shadow-xs space-y-3">
              <ShimmerBlock className="h-5 w-36 rounded-lg" />
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="p-3 rounded-2xl bg-stone-50 border border-stone-100 flex items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 flex-1">
                    <ShimmerBlock className="h-3.5 w-3/4 rounded-md" />
                    <ShimmerBlock className="h-2.5 w-1/2 rounded-md" />
                  </div>
                  <ShimmerBlock className="h-7 w-14 rounded-lg shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </>
      ) : isCardsPage ? (
        <>
          <CardsSkeleton count={3} />
          <TableSkeleton rows={5} cols={5} />
        </>
      ) : isAssignmentPage ? (
        <>
          <div className="bg-white p-4 rounded-2xl border border-stone-200/80 shadow-xs flex flex-wrap items-center gap-2">
            {[0, 1, 2].map((i) => (
              <ShimmerBlock key={i} className="h-9 w-28 rounded-xl" />
            ))}
          </div>
          <TableSkeleton rows={7} cols={6} />
        </>
      ) : (
        <>
          <KpiStripSkeleton />
          <TableSkeleton rows={9} cols={7} />
        </>
      )}
    </div>
  );
};
