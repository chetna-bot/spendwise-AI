import React, { useState } from 'react';
import {
  LayoutDashboard,
  ArrowLeftRight,
  PieChart,
  CalendarClock,
  Landmark,
  Target,
  TrendingUp,
  BotMessageSquare,
  ScanLine,
  Bell,
  FileSpreadsheet,
  Settings,
  Menu,
  X,
  LogOut,
  Plus,
  Wallet,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { ModuleKey } from '../types/finance';
import { formatMonthLabel } from '../lib/finance-utils';

export interface NavItem {
  key: ModuleKey;
  label: string;
  group: 'overview' | 'planning' | 'intelligence' | 'system';
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', group: 'overview', icon: LayoutDashboard },
  { key: 'transactions', label: 'Transactions', group: 'overview', icon: ArrowLeftRight },
  { key: 'accounts', label: 'Accounts', group: 'overview', icon: Landmark },
  { key: 'budgets', label: 'Budgets', group: 'planning', icon: PieChart },
  { key: 'bills', label: 'Recurring Bills', group: 'planning', icon: CalendarClock },
  { key: 'goals', label: 'Savings Goals', group: 'planning', icon: Target },
  { key: 'analytics', label: 'Analytics', group: 'intelligence', icon: TrendingUp },
  { key: 'assistant', label: 'AI Assistant', group: 'intelligence', icon: BotMessageSquare },
  { key: 'receipts', label: 'Receipt Scanner', group: 'intelligence', icon: ScanLine },
  { key: 'notifications', label: 'Notifications', group: 'system', icon: Bell },
  { key: 'reports', label: 'Reports', group: 'system', icon: FileSpreadsheet },
  { key: 'settings', label: 'Settings', group: 'system', icon: Settings },
];

const GROUP_LABELS: Record<NavItem['group'], string> = {
  overview: 'Overview',
  planning: 'Planning',
  intelligence: 'Intelligence',
  system: 'System',
};

interface LayoutProps {
  activeModule: ModuleKey;
  onSelectModule: (mod: ModuleKey) => void;
  selectedMonth: string;
  onShiftMonth: (delta: number) => void;
  unreadCount: number;
  userName: string;
  userEmail: string;
  onSignOut: () => void;
  onQuickAddTransaction: () => void;
  children: React.ReactNode;
}

export function Layout({
  activeModule,
  onSelectModule,
  selectedMonth,
  onShiftMonth,
  unreadCount,
  userName,
  userEmail,
  onSignOut,
  onQuickAddTransaction,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeItem = NAV_ITEMS.find((i) => i.key === activeModule) ?? NAV_ITEMS[0];
  const groups: NavItem['group'][] = ['overview', 'planning', 'intelligence', 'system'];

  const handleNav = (key: ModuleKey) => {
    onSelectModule(key);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1524] border-r border-slate-800/80">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 text-left cursor-pointer whitespace-nowrap shrink-0"
        >
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center">
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <span className="text-base font-semibold tracking-tight text-white">SpendWise AI</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Main Navigation">
        {groups.map((grp) => (
          <div key={grp}>
            <div className="px-3 mb-2 text-[11px] font-medium tracking-wider text-slate-500 uppercase">
              {GROUP_LABELS[grp]}
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((i) => i.group === grp).map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleNav(item.key)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-emerald-500/12 text-emerald-300'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.key === 'notifications' && unreadCount > 0 && (
                      <span className="font-mono text-[11px] tabular-nums text-emerald-300 font-semibold shrink-0">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-800/80 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleNav('settings')}
            className="min-w-0 text-left flex-1 cursor-pointer group"
          >
            <div className="text-sm font-medium text-slate-200 truncate group-hover:text-emerald-300 transition-colors">
              {userName}
            </div>
            <div className="text-xs text-slate-500 truncate">{userEmail}</div>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800/60 transition-colors cursor-pointer shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#08101C] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/65 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside className="w-64 max-w-[82vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[#08101C]/92 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 cursor-pointer shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 whitespace-nowrap">SpendWise</span>
              <span className="hidden sm:inline text-slate-600">/</span>
              <h1 className="text-base sm:text-lg font-semibold text-white truncate whitespace-nowrap">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Period Switcher */}
            <div className="hidden sm:flex items-center bg-[#0E1A2B] border border-slate-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => onShiftMonth(-1)}
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2.5 text-xs font-medium text-slate-200 font-mono tabular-nums whitespace-nowrap min-w-[78px] text-center">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                type="button"
                onClick={() => onShiftMonth(1)}
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSelectModule('notifications')}
              className="relative p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer shrink-0"
              aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onQuickAddTransaction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#04120C] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden xs:inline">Add Transaction</span>
              <span className="xs:hidden">Add</span>
            </button>
          </div>
        </header>

        {/* Mobile month switcher bar */}
        <div className="sm:hidden flex items-center justify-between px-4 py-2 border-b border-slate-800/70 bg-[#0B1524]">
          <button
            type="button"
            onClick={() => onShiftMonth(-1)}
            className="p-1.5 rounded text-slate-400 hover:text-white cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-medium text-slate-200 font-mono tabular-nums">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => onShiftMonth(1)}
            className="p-1.5 rounded text-slate-400 hover:text-white cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
