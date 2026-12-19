import { PageSkeleton } from '@/components/PageSkeleton';

export default function Loading() {
  return (
    <div className="min-h-screen bg-stone-100 p-3 md:p-5">
      <PageSkeleton activeTab="dashboard" />
    </div>
  );
}
