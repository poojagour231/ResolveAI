import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  FileSpreadsheet,
  Globe,
  Inbox,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  Sparkles,
  Sun,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  ActivityEntry,
  AuthUser,
  ComplaintRecord,
  CustomerProfileSummary,
  InternalNote,
  KnowledgeDoc,
  NavSection,
  NotificationItem,
  PublicStats,
  WorkspaceSettings,
} from './types';
import {
  ApiError,
  api,
  getAuthToken,
  HealthResponse,
  setAuthToken,
  setUnauthorizedHandler,
} from './api/client';
import { LandingPage } from './components/LandingPage';
import { AuthPage } from './components/AuthPage';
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
import { TicketResultPage } from './components/TicketResultPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { formatRelativeTime } from './components/StatusVisuals';

const NAV_SECTIONS: readonly NavSection[] = [
  'overview',
  'inbox',
  'tickets',
  'resolution',
  'escalations',
  'customers',
  'knowledge',
  'analytics',
  'team',
  'settings',
];

const THEME_STORAGE_KEY = 'resolveai-ui-theme';

function parseHashRoute(): {
  view: 'landing' | 'auth' | 'app';
  section: NavSection;
  authMode: 'login' | 'signup';
  ticketId: string | null;
} {
  const full = window.location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = full.split('?');
  const rawPath = (pathPart || '').trim();
  const segments = rawPath.split('/').filter(Boolean);
  const first = (segments[0] || '').toLowerCase();
  const second = segments[1] ? decodeURIComponent(segments[1]) : null;
  const params = new URLSearchParams(queryPart || '');
  const modeParam = params.get('mode') === 'signup' ? 'signup' : 'login';

  if (!first || first === 'home' || first === 'landing') {
    return { view: 'landing', section: 'overview', authMode: 'login', ticketId: null };
  }
  if (first === 'auth') {
    return { view: 'auth', section: 'overview', authMode: modeParam, ticketId: null };
  }
  if (first === 'login') {
    return { view: 'auth', section: 'overview', authMode: 'login', ticketId: null };
  }
  if (first === 'signup' || first === 'register') {
    return { view: 'auth', section: 'overview', authMode: 'signup', ticketId: null };
  }
  if ((first === 'tickets' || first === 'results') && second) {
    return { view: 'app', section: 'tickets', authMode: 'login', ticketId: second };
  }
  if ((NAV_SECTIONS as readonly string[]).includes(first)) {
    return { view: 'app', section: first as NavSection, authMode: 'login', ticketId: null };
  }
  return { view: 'landing', section: 'overview', authMode: 'login', ticketId: null };
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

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
  theme: 'light',
};

export default function App() {
  const initialRoute = useMemo(() => parseHashRoute(), []);
  const [viewMode, setViewMode] = useState<'landing' | 'auth' | 'app'>(initialRoute.view);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>(initialRoute.authMode);
  const [activeNav, setActiveNav] = useState<NavSection>(initialRoute.section);
  const [uiTheme, setUiTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(() => Boolean(getAuthToken()));
  const [hasUsers, setHasUsers] = useState<boolean | null>(null);
  const [publicStats, setPublicStats] = useState<PublicStats | null>(null);

  const [loading, setLoading] = useState(false);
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

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialRoute.ticketId);
  const [resultTicketId, setResultTicketId] = useState<string | null>(initialRoute.ticketId);
  const [justAnalyzedTicketId, setJustAnalyzedTicketId] = useState<string | null>(null);
  const [pendingAppRoute, setPendingAppRoute] = useState<{
    section: NavSection;
    ticketId: string | null;
  } | null>(
    initialRoute.view === 'app'
      ? { section: initialRoute.section, ticketId: initialRoute.ticketId }
      : null
  );
  const [globalSearch, setGlobalSearch] = useState('');
  const [currentActor, setCurrentActor] = useState('Maya Lin');

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const navigateToAuth = useCallback((mode: 'login' | 'signup' = 'login') => {
    setAuthMode(mode);
    setViewMode('auth');
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
    window.location.hash = `#/auth?mode=${mode}`;
  }, []);

  const navigateToSection = useCallback(
    (section: NavSection) => {
      if (!authUser) {
        setPendingAppRoute({ section, ticketId: null });
        navigateToAuth('login');
        return;
      }
      setViewMode('app');
      setActiveNav(section);
      setResultTicketId(null);
      setJustAnalyzedTicketId(null);
      setMobileMenuOpen(false);
      window.location.hash = `#/${section}`;
    },
    [authUser, navigateToAuth]
  );

  const navigateToLanding = useCallback(() => {
    setViewMode('landing');
    setResultTicketId(null);
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
    window.location.hash = '#/';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashRoute();
      setViewMode(next.view);
      setAuthMode(next.authMode);
      setActiveNav(next.section);
      setResultTicketId(next.ticketId);
      if (next.ticketId) {
        setSelectedTicketId(next.ticketId);
      }
      if (next.view === 'app' && !authUser) {
        setPendingAppRoute({ section: next.section, ticketId: next.ticketId });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [authUser]);

  const resetClientWorkspace = useCallback(() => {
    setComplaints([]);
    setActivities([]);
    setNotes([]);
    setNotifications([]);
    setCustomers([]);
    setSelectedTicketId(null);
    setResultTicketId(null);
    setJustAnalyzedTicketId(null);
    setHasLoadedOnce(false);
    setLoadError(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthUser(null);
      resetClientWorkspace();
      setViewMode('auth');
      setAuthMode('login');
      window.location.hash = '#/auth?mode=login';
    });
    return () => setUnauthorizedHandler(null);
  }, [resetClientWorkspace]);

  const applyTheme = useCallback((nextTheme: 'light' | 'dark') => {
    setUiTheme(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', viewMode === 'app' && uiTheme === 'dark');
  }, [uiTheme, viewMode]);

  const refreshPublicMeta = useCallback(async () => {
    const [statsRes, authRes, healthRes] = await Promise.allSettled([
      api.getPublicStats(),
      api.authStatus(),
      api.health(),
    ]);
    if (statsRes.status === 'fulfilled') {
      setPublicStats(statsRes.value);
    }
    if (authRes.status === 'fulfilled') {
      setHasUsers(authRes.value.hasUsers);
    }
    if (healthRes.status === 'fulfilled') {
      setProviderHealth(healthRes.value);
      setAiConfigured(healthRes.value.aiConfigured ?? false);
    }
  }, []);

  useEffect(() => {
    void refreshPublicMeta();
  }, [refreshPublicMeta]);

  const refreshWorkspace = useCallback(async () => {
    setLoading(true);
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
        theme: getInitialTheme(),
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

      setLoadError(null);
      setHasLoadedOnce(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setLoadError(
        err instanceof ApiError ? err.message : 'Unable to connect to ResolveAI backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const token = getAuthToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    api
      .me()
      .then((res) => {
        if (!active) return;
        setAuthUser(res.user);
        setCurrentActor(res.user.name);
        setHasUsers(true);
        const route = parseHashRoute();
        if (route.view === 'app') {
          setViewMode('app');
          setActiveNav(route.section);
          setResultTicketId(route.ticketId);
          if (route.ticketId) setSelectedTicketId(route.ticketId);
        }
        void refreshWorkspace();
      })
      .catch(() => {
        if (!active) return;
        setAuthToken(null);
        setAuthUser(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [refreshWorkspace]);

  const handleAuthenticated = useCallback(
    (token: string, user: AuthUser) => {
      setAuthToken(token);
      setAuthUser(user);
      setHasUsers(true);
      setCurrentActor(user.name);
      setViewMode('app');
      if (pendingAppRoute) {
        setActiveNav(pendingAppRoute.section);
        setResultTicketId(pendingAppRoute.ticketId);
        if (pendingAppRoute.ticketId) {
          setSelectedTicketId(pendingAppRoute.ticketId);
          window.location.hash = `#/tickets/${encodeURIComponent(pendingAppRoute.ticketId)}`;
        } else {
          window.location.hash = `#/${pendingAppRoute.section}`;
        }
        setPendingAppRoute(null);
      } else {
        setActiveNav('overview');
        setResultTicketId(null);
        window.location.hash = '#/overview';
      }
      void refreshWorkspace();
    },
    [pendingAppRoute, refreshWorkspace]
  );

  const handleSignOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session regardless of network hiccup
    } finally {
      setAuthToken(null);
      setAuthUser(null);
      resetClientWorkspace();
      void refreshPublicMeta();
      setProfileOpen(false);
      setNotifOpen(false);
      setViewMode('landing');
      window.location.hash = '#/';
    }
  }, [refreshPublicMeta, resetClientWorkspace]);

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

  const handleOpenTicket = useCallback(
    (ticketId: string) => {
      if (!authUser) {
        setPendingAppRoute({ section: 'tickets', ticketId });
        navigateToAuth('login');
        return;
      }
      setSelectedTicketId(ticketId);
      setResultTicketId(ticketId);
      setJustAnalyzedTicketId((prev) => (prev === ticketId ? prev : null));
      setViewMode('app');
      setActiveNav('tickets');
      setMobileMenuOpen(false);
      setNotifOpen(false);
      window.location.hash = `#/tickets/${encodeURIComponent(ticketId)}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [authUser, navigateToAuth]
  );

  const handleOpenInInbox = useCallback(
    (ticketId: string) => {
      setSelectedTicketId(ticketId);
      setResultTicketId(null);
      setJustAnalyzedTicketId(null);
      navigateToSection('inbox');
      setNotifOpen(false);
    },
    [navigateToSection]
  );

  const handleAnalysisComplete = useCallback(
    (ticket: ComplaintRecord) => {
      setComplaints((prev) => {
        const exists = prev.some((c) => c.id === ticket.id);
        return exists ? prev.map((c) => (c.id === ticket.id ? ticket : c)) : [ticket, ...prev];
      });
      setSelectedTicketId(ticket.id);
      setResultTicketId(ticket.id);
      setJustAnalyzedTicketId(ticket.id);
      setViewMode('app');
      setActiveNav('tickets');
      setMobileMenuOpen(false);
      window.location.hash = `#/tickets/${encodeURIComponent(ticket.id)}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      void refreshWorkspace();
    },
    [refreshWorkspace]
  );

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
    navigateToSection('tickets');
  };

  const handleSettingsSaved = (next: WorkspaceSettings) => {
    setSettings(next);
    if (next.theme === 'dark' || next.theme === 'light') {
      applyTheme(next.theme);
    }
  };

  const navGroups: Array<{
    heading: string;
    items: Array<{
      id: NavSection;
      label: string;
      icon: typeof LayoutDashboard;
      badge?: number;
      accent?: boolean;
    }>;
  }> = [
    {
      heading: 'Workspace',
      items: [{ id: 'overview', label: 'Operations Overview', icon: LayoutDashboard }],
    },
    {
      heading: 'Complaint Management',
      items: [
        { id: 'resolution', label: 'New AI Analysis', icon: Sparkles, accent: true },
        { id: 'tickets', label: 'All Support Tickets', icon: FileSpreadsheet },
        {
          id: 'escalations',
          label: 'Escalation Center',
          icon: ShieldAlert,
          badge: escalationCount || undefined,
        },
      ],
    },
    {
      heading: 'Customer Support',
      items: [
        { id: 'customers', label: 'Customer Directory', icon: Users },
        {
          id: 'inbox',
          label: 'Conversations',
          icon: Inbox,
          badge: openInboxCount || undefined,
        },
        { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
      ],
    },
    {
      heading: 'Management',
      items: [
        { id: 'team', label: 'Team & Workload Management', icon: UserCheck },
        { id: 'analytics', label: 'Analytics & Business Intelligence', icon: BarChart3 },
        { id: 'settings', label: 'Workspace Settings', icon: SettingsIcon },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const activeNavLabel = resultTicketId
    ? `Ticket ${resultTicketId}`
    : (allNavItems.find((n) => n.id === activeNav)?.label ?? 'Operations Overview');

  if (authChecking && viewMode === 'app') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F4F5] dark:bg-[#0F0F10] gap-2.5 text-sm text-neutral-600 dark:text-neutral-300">
        <Loader2 className="w-5 h-5 animate-spin text-[#C4454F]" />
        <span>Restoring your ResolveAI session...</span>
      </div>
    );
  }

  if (viewMode === 'landing') {
    return (
      <LandingPage
        complaints={complaints}
        publicStats={publicStats}
        knowledgeCount={knowledgeBase.length}
        agentCount={settings.agents.length}
        isAuthenticated={Boolean(authUser)}
        onEnterDashboard={(section) => navigateToSection(section ?? 'overview')}
        onOpenAuth={(mode) => navigateToAuth(mode)}
      />
    );
  }

  if (viewMode === 'auth' || !authUser) {
    return (
      <AuthPage
        initialMode={authMode}
        hasUsers={hasUsers}
        onModeChange={(nextMode) => {
          setAuthMode(nextMode);
          window.location.hash = `#/auth?mode=${nextMode}`;
        }}
        onBackHome={navigateToLanding}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F4F4F5] dark:bg-[#0F0F10] text-[#252525] dark:text-[#F5F5F5]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Persistent Left Sidebar (10 Enterprise Sections) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-[272px] ${
          sidebarCollapsed ? 'lg:w-[74px]' : 'lg:w-[272px]'
        } shrink-0 border-r border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#141416] flex flex-col transition-[width,transform] duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-15 px-4 border-b border-[#E5E7EB] dark:border-[#29292B] flex items-center justify-between">
          <button
            type="button"
            onClick={navigateToLanding}
            title="Back to ResolveAI homepage"
            className="flex items-center gap-2.5 text-left cursor-pointer whitespace-nowrap"
          >
            <span className="w-7 h-7 rounded-md bg-[#171717] dark:bg-white text-white dark:text-[#252525] flex items-center justify-center font-display font-bold text-sm shrink-0">
              R
            </span>
            <span
              className={`font-display font-bold text-[16px] tracking-tight text-[#252525] dark:text-[#F5F5F5] ${
                sidebarCollapsed ? 'lg:hidden' : ''
              }`}
            >
              Resolve<span className="text-[#C4454F]">AI</span>
            </span>
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              className="hidden lg:inline-flex p-1.5 rounded-md text-neutral-500 hover:bg-[#F4F4F5] dark:hover:bg-[#242427] hover:text-[#252525] dark:hover:text-white cursor-pointer"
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
              className="lg:hidden p-1 text-neutral-500 hover:text-[#252525] dark:hover:text-white cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-4 overflow-y-auto" aria-label="Main navigation">
          {navGroups.map((group) => (
            <div key={group.heading} className="space-y-1">
              <div
                className={`px-3 pb-0.5 text-[10.5px] font-semibold tracking-[0.06em] uppercase text-neutral-400 dark:text-neutral-500 ${
                  sidebarCollapsed ? 'lg:hidden' : ''
                }`}
              >
                {group.heading}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id && !resultTicketId
                    ? true
                    : Boolean(resultTicketId && item.id === 'tickets');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateToSection(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 whitespace-nowrap cursor-pointer border ${
                        active
                          ? 'bg-[#F07878]/14 dark:bg-[#F07878]/20 text-[#A6323C] dark:text-[#FCA5A5] border-[#F07878]/35 font-semibold'
                          : item.accent
                            ? 'bg-[#FDF2F2] dark:bg-[#F07878]/12 text-[#B83B45] dark:text-[#F8A5A5] border-[#F07878]/25 hover:bg-[#E85D68] hover:text-white hover:border-transparent'
                            : 'border-transparent text-neutral-600 dark:text-neutral-400 hover:bg-[#F4F4F5] dark:hover:bg-[#242427] hover:text-[#252525] dark:hover:text-[#F5F5F5]'
                      } ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''}`}
                      title={sidebarCollapsed ? item.label : undefined}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                    >
                      <span
                        className={`flex items-center gap-2.5 min-w-0 ${
                          sidebarCollapsed ? 'lg:justify-center' : ''
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                          {item.label}
                        </span>
                      </span>
                      {item.badge !== undefined && !sidebarCollapsed && (
                        <span
                          className={`ml-2 shrink-0 text-[11px] font-mono tabular-nums ${
                            active
                              ? 'text-white/90 font-semibold'
                              : 'text-[#6B7280] dark:text-neutral-400'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[#E5E7EB] dark:border-[#29292B] space-y-2">
          <button
            type="button"
            onClick={navigateToLanding}
            title="Public Homepage"
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12.5px] font-medium text-neutral-600 dark:text-neutral-400 hover:bg-[#F4F4F5] dark:hover:bg-[#242427] hover:text-[#252525] dark:hover:text-white transition-colors cursor-pointer ${
              sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''
            }`}
          >
            <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Public Homepage</span>
          </button>

          <div
            className={`px-3 pt-1 pb-1 text-[11px] text-neutral-500 dark:text-neutral-400 space-y-0.5 ${
              sidebarCollapsed ? 'lg:hidden' : ''
            }`}
          >
            <div className="font-semibold text-[#252525] dark:text-[#F5F5F5] truncate">
              {settings.workspaceName}
            </div>
            <div className="truncate">
              {providerHealth?.aiProvider === 'openrouter'
                ? `OpenRouter · ${providerHealth.model || 'model unavailable'}`
                : 'AI provider unavailable'}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-15 shrink-0 border-b border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#141416] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] text-[#252525] dark:text-neutral-200 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-[13px] truncate">
              <span className="font-semibold text-[#252525] dark:text-[#F5F5F5] truncate">
                {settings.workspaceName}
              </span>
              <span className="text-neutral-300 dark:text-neutral-600" aria-hidden="true">
                /
              </span>
              <span className="text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Global Search */}
            <form onSubmit={handleGlobalSearchSubmit} className="hidden sm:block relative w-60 xl:w-72">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search tickets, orders..."
                aria-label="Global ticket search"
                className="w-full rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-[#F4F4F5] dark:bg-[#0F0F10] pl-8.5 pr-3 py-1.5 text-[13px] text-[#252525] dark:text-[#F5F5F5] placeholder:text-neutral-400 focus:outline-none focus:bg-white dark:focus:bg-[#171717] focus:border-[#F07878] transition-colors"
              />
            </form>

            {/* Quick Light / Dark Toggle */}
            <button
              type="button"
              onClick={() => applyTheme(uiTheme === 'light' ? 'dark' : 'light')}
              aria-label={`Switch to ${uiTheme === 'light' ? 'dark' : 'light'} theme`}
              title={`Switch to ${uiTheme === 'light' ? 'dark' : 'light'} theme`}
              className="p-2 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#1B1B1D] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
            >
              {uiTheme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#1B1B1D] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#E85D68] text-white text-[10px] font-mono tabular-nums flex items-center justify-center font-semibold">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#171717] shadow-[0_20px_48px_-16px_rgba(23,23,23,0.18)] z-50 overflow-hidden animate-fade-up">
                  <div className="px-4 py-3 border-b border-[#E5E7EB] dark:border-[#29292B] flex items-center justify-between text-[13px]">
                    <span className="font-semibold font-display text-[#252525] dark:text-[#F5F5F5]">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkNotificationRead('all')}
                        className="text-[#C4454F] hover:underline text-xs font-medium cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#E5E7EB] dark:divide-[#29292B]">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-neutral-500">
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
                          className={`w-full text-left px-4 py-3 hover:bg-[#F4F4F5] dark:hover:bg-[#222225] transition-colors space-y-1 cursor-pointer ${
                            !n.read ? 'bg-[#F07878]/[0.04]' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className={`font-medium ${
                                !n.read
                                  ? 'text-[#252525] dark:text-[#F5F5F5]'
                                  : 'text-neutral-600 dark:text-neutral-400'
                              }`}
                            >
                              {n.title}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-neutral-400">
                              {formatRelativeTime(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-[12px] text-neutral-500 dark:text-neutral-400 line-clamp-2">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Authenticated User Profile & Sign Out */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#1B1B1D] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-[13px] transition-colors cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-[#C4454F]" />
                <span className="font-medium text-[#252525] dark:text-[#F5F5F5] max-w-[130px] truncate">
                  {authUser.name}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-68 rounded-xl border border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#171717] shadow-[0_20px_48px_-16px_rgba(23,23,23,0.18)] z-50 p-3 space-y-3 text-xs animate-fade-up">
                  <div className="border-b border-[#E5E7EB] dark:border-[#29292B] pb-2.5 space-y-0.5">
                    <div className="font-semibold font-display text-[13px] text-[#252525] dark:text-[#F5F5F5] truncate">
                      {authUser.name}
                    </div>
                    <div className="text-[11.5px] text-[#6B7280] dark:text-neutral-400 truncate">
                      {authUser.email}
                    </div>
                    <div className="pt-1 text-[11px] font-medium text-[#C4454F]">
                      Role: {authUser.role}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-[#F4F4F5] dark:bg-[#242427] px-3 py-2 text-[12.5px] font-semibold text-[#252525] dark:text-[#F5F5F5] hover:border-[#F07878] hover:text-[#E85D68] transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Workspace Viewport */}
        <div className="flex-1 min-h-0">
          {loading ? (
            <div className="h-[calc(100vh-3.75rem)] flex items-center justify-center gap-2.5 text-sm text-neutral-500">
              <Loader2 className="w-5 h-5 animate-spin text-[#C4454F]" />
              <span>Loading ResolveAI workspace...</span>
            </div>
          ) : loadError && !hasLoadedOnce ? (
            <div className="p-8 max-w-lg mx-auto text-center space-y-3">
              <p className="text-sm text-[#C4454F]">{loadError}</p>
              <button
                type="button"
                onClick={() => void refreshWorkspace()}
                className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-medium cursor-pointer"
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
                <div className="mx-6 mt-4 rounded-lg border border-[#D97706]/30 bg-[#FEF3C7]/60 dark:bg-[#78350F]/20 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[#92400E] dark:text-[#FBBF24]">
                  <span>{loadError}</span>
                  <button
                    type="button"
                    onClick={() => void refreshWorkspace()}
                    className="font-semibold underline underline-offset-2 shrink-0 cursor-pointer"
                  >
                    Retry Sync
                  </button>
                </div>
              )}

              {resultTicketId ? (
                <TicketResultPage
                  ticketId={resultTicketId}
                  complaints={complaints}
                  activities={activities}
                  notes={notes}
                  knowledgeBase={knowledgeBase}
                  settings={settings}
                  currentActor={currentActor}
                  justAnalyzed={justAnalyzedTicketId === resultTicketId}
                  onDismissBanner={() => setJustAnalyzedTicketId(null)}
                  onTicketUpdated={handleTicketUpdated}
                  onBackToTickets={() => navigateToSection('tickets')}
                  onNewAnalysis={() => navigateToSection('resolution')}
                  onOpenInInbox={handleOpenInInbox}
                  onOpenTicket={handleOpenTicket}
                />
              ) : (
                <>
                  {activeNav === 'overview' && (
                    <OverviewView
                      complaints={complaints}
                      activities={activities}
                      providerHealth={providerHealth}
                      onNavigate={navigateToSection}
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
                      onSelectTicket={(id) => setSelectedTicketId(id)}
                      onOpenResultPage={handleOpenTicket}
                      onTicketUpdated={handleTicketUpdated}
                      onNavigateToAnalyze={() => navigateToSection('resolution')}
                    />
                  )}

                  {activeNav === 'tickets' && (
                    <AllComplaintsView
                      complaints={complaints}
                      settings={settings}
                      globalSearch={globalSearch}
                      onSelectTicket={handleOpenTicket}
                      onNavigateToAnalyze={() => navigateToSection('resolution')}
                    />
                  )}

                  {activeNav === 'resolution' && (
                    <AnalyzeView
                      currentActor={currentActor}
                      aiConfigured={aiConfigured}
                      activeModel={providerHealth?.model ?? ''}
                      onAnalysisComplete={handleAnalysisComplete}
                      onOpenTicket={handleOpenTicket}
                    />
                  )}

              {activeNav === 'escalations' && (
                <EscalationsView
                  complaints={complaints}
                  activities={activities}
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
                  currentActor={currentActor}
                  onSettingsUpdated={handleSettingsSaved}
                  onWorkspaceRefresh={refreshWorkspace}
                  onSelectTicket={handleOpenTicket}
                />
              )}

              {activeNav === 'settings' && (
                <SettingsView
                  settings={{ ...settings, theme: uiTheme }}
                  providerHealth={providerHealth}
                  demoCount={complaints.filter((c) => c.isDemo).length}
                  liveCount={complaints.filter((c) => !c.isDemo).length}
                  onSettingsSaved={handleSettingsSaved}
                  onDemoChanged={refreshWorkspace}
                />
              )}
                </>
              )}
            </ErrorBoundary>
          )}
        </div>
      </div>
    </div>
  );
}
