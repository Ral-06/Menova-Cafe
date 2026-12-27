import { ArrowRight, CalendarClock } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { SidebarNavItem, SidebarNavId } from '@/utils/constants';

export function UpcomingModuleView({
  item,
  onNavigate
}: {
  item: SidebarNavItem;
  onNavigate: (id: SidebarNavId) => void;
}) {
  return (
    <div className="mx-auto max-w-3xl py-6">
      <Card>
        <CardHeader
          title={`${item.label} Module`}
          description={item.summary}
          action={<StatusBadge tone="info">Scheduled · Phase {item.phase}</StatusBadge>}
        />
        <CardBody className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700/80 dark:bg-[#1b263b]">
            <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" />
            <div className="text-sm text-slate-700 dark:text-slate-300">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                Not yet active in Phase 1 (Foundation)
              </p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Menova Local is built incrementally so every financial, inventory, and kitchen
                workflow is backed by tested SQLite schemas and atomic transactions. This module
                is scheduled for <strong>Phase {item.phase}</strong> and contains no placeholder
                operations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-amber-500 dark:font-semibold dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer"
            >
              Return to Dashboard
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              Configure Café Settings
            </button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
