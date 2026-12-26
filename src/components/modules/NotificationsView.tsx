import React, { useState } from 'react';
import { Bell, CheckCheck, RefreshCw, Trash2, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';
import type { NotificationRecord } from '../../types/finance';

interface NotificationsViewProps {
  notifications: NotificationRecord[];
  onMarkRead: (id: string, read: boolean) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onGenerateAlerts: () => Promise<void>;
  generating: boolean;
}

const TYPE_LABELS: Record<NotificationRecord['type'], string> = {
  bill_reminder: 'Bill reminder',
  budget_alert: 'Budget alert',
  overdue_payment: 'Overdue payment',
  monthly_summary: 'Monthly summary',
  goal_milestone: 'Goal milestone',
};

export function NotificationsView({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onGenerateAlerts,
  generating,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const displayed = notifications.filter((n) => (filter === 'unread' ? !n.read : true));
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Notifications & alerts</h2>
          <p className="text-sm text-slate-400 mt-1">
            {unreadCount} unread · Bill reminders, budget alerts, overdue notices, and monthly summaries.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onGenerateAlerts}
            disabled={generating}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#132238] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
            Refresh alerts
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-[#0E1A2B] border border-slate-800 rounded-lg w-fit">
        {(['all', 'unread'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-4 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer ${
              filter === tab ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="bg-[#0E1A2B] border border-slate-800/90 rounded-xl overflow-hidden">
        {displayed.length === 0 ? (
          <div className="py-16 text-center px-6">
            <Bell className="w-8 h-8 text-slate-500 mx-auto mb-3" />
            <p className="text-sm text-slate-400">
              {filter === 'unread' ? 'All caught up — no unread notifications.' : 'No notifications yet.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {displayed.map((n) => {
              const Icon =
                n.severity === 'critical' || n.severity === 'warning'
                  ? AlertTriangle
                  : n.severity === 'success'
                    ? CheckCircle2
                    : Info;
              const iconColor =
                n.severity === 'critical'
                  ? 'text-rose-400'
                  : n.severity === 'warning'
                    ? 'text-amber-300'
                    : n.severity === 'success'
                      ? 'text-emerald-400'
                      : 'text-sky-400';

              return (
                <div
                  key={n.id}
                  className={`p-5 flex items-start justify-between gap-4 transition-colors ${
                    n.read ? 'opacity-70' : 'bg-emerald-500/[0.03]'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <Icon className={`w-4 h-4 mt-1 shrink-0 ${iconColor}`} />
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 mb-0.5">
                        {TYPE_LABELS[n.type]} {!n.read ? '· Unread' : ''}
                      </div>
                      <h3 className="text-sm font-semibold text-white">{n.title}</h3>
                      <p className="text-sm text-slate-400 mt-1 leading-relaxed">{n.message}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id, !n.read)}
                      className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer whitespace-nowrap"
                    >
                      {n.read ? 'Mark unread' : 'Mark read'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(n.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                      aria-label="Delete notification"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
