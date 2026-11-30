import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  FileSpreadsheet,
  Inbox,
  LayoutDashboard,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  Sparkles,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  ActivityEntry,
  ComplaintRecord,
  CustomerProfileSummary,
  InternalNote,
  KnowledgeDoc,
  NavSection,
  NotificationItem,
  WorkspaceSettings,
} from './types';
import { ApiError, api, HealthResponse } from './api/client';
import { OverviewView } from './components/OverviewView';
import { InboxView } from './components/InboxView';
import { AllComplaintsView } from './components/AllComplaintsView';
import { AnalyzeView } from './components/AnalyzeView';
import { EscalationsView } from './components/EscalationsView';
import { CustomersView } from './components/CustomersView';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { AnalyticsView } from './components/AnalyticsView';
import { TeamView } from './components/TeamView';
import { SettingsView } from './components/SettingsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { formatRelativeTime } from './components/StatusVisuals';

const DEFAULT_SETTINGS_FALLBACK: WorkspaceSettings = {
  workspaceName: 'Northstar Commerce Operations',
  categories: [
    'Payment',
    'Delivery',
    'Product Quality',
    'Technical Issue',
    'Account',
    'Refund',
    'Other',
  ],
  departments: [
    'Billing & Payments',
    'Logistics & Fulfillment',
    'Quality Assurance',
    'Technical Support',
    'Account Security',
    'Refunds & Claims',
    'General Support',
  ],
  agents: [
    {
      id: 'agent-1',
      name: 'Maya Lin',
      role: 'Manager',
      department: 'General Support',
      availability: 'Available',
    },
  ],
  slaPoliciesMinutes: { Critical: 15, High: 60, Medium: 240, Low: 1440 },
  theme: 'dark',
};

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [providerHealth, setProviderHealth] = useState<HealthResponse | null>(null);

  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [activities, setActivities] = useState<ActivityEntry[]>([]);
  const [notes, setNotes] = useState<InternalNote[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [knowledgeBase, setKnowledgeBase] = useState<KnowledgeDoc[]>([]);
  const [customers, setCustomers] = useState<CustomerProfileSummary[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS_FALLBACK);

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [currentActor, setCurrentActor] = useState('Maya Lin');

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const refreshWorkspace = useCallback(async () => {
    try {
      const [bootResult, healthResult] = await Promise.allSettled([
        api.bootstrap(),
        api.health(),
      ]);

      if (healthResult.status === 'fulfilled') {
        const health = healthResult.value;
        setProviderHealth(health);
        setAiConfigured(health.aiConfigured ?? false);
      } else {
        setProviderHealth(null);
        setAiConfigured(null);
      }

      if (bootResult.status === 'rejected') {
        throw bootResult.reason;
      }

      const boot = bootResult.value;
      const safeSettings: WorkspaceSettings = {
        ...DEFAULT_SETTINGS_FALLBACK,
        ...(boot.settings ?? {}),
        categories:
          Array.isArray(boot.settings?.categories) && boot.settings.categories.length > 0
            ? boot.settings.categories
            : DEFAULT_SETTINGS_FALLBACK.categories,
        departments:
          Array.isArray(boot.settings?.departments) && boot.settings.departments.length > 0
            ? boot.settings.departments
            : DEFAULT_SETTINGS_FALLBACK.departments,
        agents:
          Array.isArray(boot.settings?.agents) && boot.settings.agents.length > 0
            ? boot.settings.agents
            : DEFAULT_SETTINGS_FALLBACK.agents,
        slaPoliciesMinutes: {
          ...DEFAULT_SETTINGS_FALLBACK.slaPoliciesMinutes,
          ...(boot.settings?.slaPoliciesMinutes ?? {}),
        },
      };

      setComplaints(Array.isArray(boot.complaints) ? boot.complaints : []);
      setActivities(Array.isArray(boot.activities) ? boot.activities : []);
      setNotes(Array.isArray(boot.notes) ? boot.notes : []);
      setNotifications(Array.isArray(boot.notifications) ? boot.notifications : []);
      setKnowledgeBase(Array.isArray(boot.knowledgeBase) ? boot.knowledgeBase : []);
      setCustomers(Array.isArray(boot.customers) ? boot.customers : []);
      setSettings(safeSettings);

      if (safeSettings.agents.length > 0) {
        setCurrentActor((prev) =>
          safeSettings.agents.some((a) => a.name === prev) ? prev : safeSettings.agents[0].name
        );
      }
      setLoadError(null);
      setHasLoadedOnce(true);
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : 'Unable to connect to ResolveAI backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const openInboxCount = useMemo(
    () => complaints.filter((c) => c.status !== 'Resolved').length,
    [complaints]
  );

  const escalationCount = useMemo(
    () =>
      complaints.filter(
        (c) =>
          c.status !== 'Resolved' &&
          ((c.escalationRequired && c.escalationStatus !== 'Resolved') ||
            c.finalUrgency === 'Critical')
      ).length,
    [complaints]
  );

  const handleOpenTicket = (ticketId: string) => {
    setSelectedTicketId(ticketId);
    setActiveNav('inbox');
    setNotifOpen(false);
    setMobileMenuOpen(false);
  };

  const handleTicketCreated = (ticket: ComplaintRecord) => {
    setComplaints((prev) => {
      const exists = prev.some((c) => c.id === ticket.id);
      return exists ? prev.map((c) => (c.id === ticket.id ? ticket : c)) : [ticket, ...prev];
    });
    void refreshWorkspace();
  };

  const handleTicketUpdated = (payload: {
    complaint: ComplaintRecord;
    activities: ActivityEntry[];
    notes: InternalNote[];
  }) => {
    setComplaints((prev) =>
      prev.map((c) => (c.id === payload.complaint.id ? payload.complaint : c))
    );
    setActivities((prev) => [
      ...payload.activities,
      ...prev.filter((a) => a.ticketId !== payload.complaint.id),
    ]);
    setNotes((prev) => [
      ...payload.notes,
      ...prev.filter((n) => n.ticketId !== payload.complaint.id),
    ]);
    void refreshWorkspace();
  };

  const handleMarkNotificationRead = async (id: string) => {
    try {
      const res = await api.markNotificationRead(id);
      setNotifications(res.notifications);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Unable to update notifications.');
    }
  };

  const handleGlobalSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!globalSearch.trim()) return;
    setActiveNav('tickets');
  };

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'inbox', label: 'Customer Inbox', icon: Inbox, badge: openInboxCount || undefined },
    { id: 'tickets', label: 'All Tickets', icon: FileSpreadsheet },
    { id: 'resolution', label: 'AI Resolution Center', icon: Sparkles },
    {
      id: 'escalations',
      label: 'Escalation Center',
      icon: ShieldAlert,
      badge: escalationCount || undefined,
    },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
    { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
    { id: 'team', label: 'Team & Workload', icon: UserCheck },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeNav)?.label ?? 'Overview';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#080D19] text-slate-900 dark:text-[#F8FAFC]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Persistent Left Sidebar (10 Enterprise Sections) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
        } shrink-0 border-r border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#0D1424] flex flex-col transition-[width,transform] duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 border-b border-slate-200 dark:border-[#26344B] flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setActiveNav('overview');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="w-7 h-7 rounded-md bg-[#8B5CF6] text-white flex items-center justify-center font-display font-bold text-sm">
              R
            </span>
            <span
              className={`font-display font-semibold text-base tracking-tight text-slate-900 dark:text-[#F8FAFC] ${
                sidebarCollapsed ? 'lg:hidden' : ''
              }`}
            >
              ResolveAI
            </span>
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              className="hidden lg:inline-flex p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-[#17243A] dark:hover:text-white"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#8B5CF6] text-white'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#17243A] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                } ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''}`}
                title={sidebarCollapsed ? item.label : undefined}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <span
                  className={`flex items-center gap-2.5 truncate ${
                    sidebarCollapsed ? 'lg:justify-center' : ''
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className={sidebarCollapsed ? 'lg:hidden' : ''}>{item.label}</span>
                </span>
                {item.badge !== undefined && !sidebarCollapsed && (
                  <span
                    className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/80 dark:bg-[#17243A] text-slate-700 dark:text-[#F8FAFC]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div
          className={`p-4 border-t border-slate-200 dark:border-[#26344B] text-[11px] text-slate-500 dark:text-[#94A3B8] space-y-1 ${
            sidebarCollapsed ? 'lg:hidden' : ''
          }`}
        >
          <div className="font-medium text-slate-700 dark:text-[#F8FAFC] truncate">
            {settings.workspaceName}
          </div>
          <div>
            {providerHealth?.aiProvider === 'openrouter'
              ? `OpenRouter · ${providerHealth.model || 'model unavailable'}`
              : 'AI provider status unavailable'}
          </div>
          <div>Local file persistence</div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-14 shrink-0 border-b border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#0D1424] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-slate-300 dark:border-[#26344B] text-slate-600 dark:text-[#94A3B8]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs truncate">
              <span className="font-medium text-slate-900 dark:text-[#F8FAFC] truncate">
                {settings.workspaceName}
              </span>
              <span className="text-slate-400" aria-hidden="true">
                /
              </span>
              <span className="text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Global Search */}
            <form onSubmit={handleGlobalSearchSubmit} className="hidden sm:block relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search tickets, orders, customers..."
                aria-label="Global ticket search"
                className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
              />
            </form>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-md border border-slate-200 dark:border-[#26344B] hover:bg-slate-100 dark:hover:bg-[#17243A] text-slate-600 dark:text-[#94A3B8]"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded bg-[#8B5CF6] text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#26344B] flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Operational Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkNotificationRead('all')}
                        className="text-[#8B5CF6] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-[#26344B]">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No notifications generated yet.
                      </div>
                    ) : (
                      notifications.slice(0, 15).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.read) void handleMarkNotificationRead(n.id);
                            handleOpenTicket(n.ticketId);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-[#17243A] transition-colors space-y-1 ${
                            !n.read ? 'bg-[#8B5CF6]/5' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`font-medium ${
                                !n.read
                                  ? 'text-slate-900 dark:text-[#F8FAFC]'
                                  : 'text-slate-600 dark:text-[#94A3B8]'
                              }`}
                            >
                              {n.title}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {formatRelativeTime(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] line-clamp-2">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Operator Profile Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-[#26344B] hover:bg-slate-100 dark:hover:bg-[#17243A] text-xs"
              >
                <User className="w-3.5 h-3.5 text-[#22D3EE]" />
                <span className="font-medium text-slate-800 dark:text-[#F8FAFC] max-w-[110px] truncate">
                  {currentActor}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] shadow-xl z-50 p-3 space-y-2.5 text-xs">
                  <div className="border-b border-slate-200 dark:border-[#26344B] pb-2">
                    <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Active Audit Operator
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
                      Local operator profile (RBAC auth not configured).
                    </div>
                  </div>
                  <div className="space-y-1">
                    {settings.agents.map((ag) => (
                      <button
                        key={ag.id}
                        type="button"
                        onClick={() => {
                          setCurrentActor(ag.name);
                          setProfileOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded flex items-center justify-between ${
                          currentActor === ag.name
                            ? 'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#A78BFA] font-medium'
                            : 'text-slate-700 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#17243A]'
                        }`}
                      >
                        <span>{ag.name}</span>
                        <span className="text-[11px] text-slate-400">{ag.role}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Workspace Viewport */}
        <div className="flex-1 min-h-0">
          {loading ? (
            <div className="h-[calc(100vh-3.5rem)] flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-[#8B5CF6]" />
              <span>Loading ResolveAI workspace...</span>
            </div>
          ) : loadError && !hasLoadedOnce ? (
            <div className="p-8 max-w-lg mx-auto text-center space-y-3">
              <p className="text-sm text-[#EF4444]">{loadError}</p>
              <button
                type="button"
                onClick={() => void refreshWorkspace()}
                className="px-4 py-2 rounded-md bg-[#8B5CF6] text-white text-xs font-medium"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <ErrorBoundary
              resetKey={activeNav}
              fallbackTitle="Unable to render this workspace section"
              onReset={() => void refreshWorkspace()}
            >
              {loadError && (
                <div className="mx-6 mt-4 rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[#D97706] dark:text-[#F59E0B]">
                  <span>{loadError}</span>
                  <button
                    type="button"
                    onClick={() => void refreshWorkspace()}
                    className="font-medium underline underline-offset-2 shrink-0"
                  >
                    Retry Sync
                  </button>
                </div>
              )}

              {activeNav === 'overview' && (
                <OverviewView
                  complaints={complaints}
                  activities={activities}
                  providerHealth={providerHealth}
                  onNavigate={setActiveNav}
                  onSelectTicket={handleOpenTicket}
                  onRefreshWorkspace={refreshWorkspace}
                />
              )}

              {activeNav === 'inbox' && (
                <InboxView
                  complaints={complaints}
                  activities={activities}
                  notes={notes}
                  settings={settings}
                  currentActor={currentActor}
                  selectedTicketId={selectedTicketId}
                  globalSearch={globalSearch}
                  onSelectTicket={handleOpenTicket}
                  onTicketUpdated={handleTicketUpdated}
                  onNavigateToAnalyze={() => setActiveNav('resolution')}
                />
              )}

              {activeNav === 'tickets' && (
                <AllComplaintsView
                  complaints={complaints}
                  settings={settings}
                  globalSearch={globalSearch}
                  onSelectTicket={handleOpenTicket}
                  onNavigateToAnalyze={() => setActiveNav('resolution')}
                />
              )}

              {activeNav === 'resolution' && (
                <AnalyzeView
                  currentActor={currentActor}
                  aiConfigured={aiConfigured}
                  activeModel={providerHealth?.model ?? ''}
                  onTicketCreated={handleTicketCreated}
                  onOpenTicket={handleOpenTicket}
                />
              )}

              {activeNav === 'escalations' && (
                <EscalationsView
                  complaints={complaints}
                  settings={settings}
                  currentActor={currentActor}
                  onSelectTicket={handleOpenTicket}
                  onTicketUpdated={handleTicketUpdated}
                />
              )}

              {activeNav === 'customers' && (
                <CustomersView
                  customers={customers}
                  complaints={complaints}
                  onSelectTicket={handleOpenTicket}
                />
              )}

              {activeNav === 'knowledge' && (
                <KnowledgeBaseView
                  knowledgeBase={knowledgeBase}
                  onKnowledgeChanged={setKnowledgeBase}
                />
              )}

              {activeNav === 'analytics' && (
                <AnalyticsView
                  settings={settings}
                  complaintsCount={complaints.length}
                  onSelectTicket={handleOpenTicket}
                />
              )}

              {activeNav === 'team' && (
                <TeamView
                  settings={settings}
                  complaints={complaints}
                  onSettingsUpdated={setSettings}
                  onWorkspaceRefresh={refreshWorkspace}
                  onSelectTicket={handleOpenTicket}
                />
              )}

              {activeNav === 'settings' && (
                <SettingsView
                  settings={settings}
                  providerHealth={providerHealth}
                  demoCount={complaints.filter((c) => c.isDemo).length}
                  liveCount={complaints.filter((c) => !c.isDemo).length}
                  onSettingsSaved={setSettings}
                  onDemoChanged={refreshWorkspace}
                />
              )}
            </ErrorBoundary>
          )}
        </div>
      </div>
    </div>
  );
}
