import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Cpu,
  FileSpreadsheet,
  Inbox,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { ActivityEntry, AnalyticsSummary, ComplaintRecord, NavSection } from '../types';
import { api, ApiError, HealthResponse } from '../api/client';
import { formatDuration } from '../utils/sla';
import { formatShortDateTime } from './StatusVisuals';
import { useToast } from './ui/Primitives';
import { InfoTip } from './ui/InfoTip';

type DateRange = '7d' | '30d' | '90d' | 'all';

interface OverviewViewProps {
  complaints: ComplaintRecord[];
  activities: ActivityEntry[];
  providerHealth: HealthResponse | null;
  onNavigate: (nav: NavSection) => void;
  onSelectTicket: (ticketId: string) => void;
  onRefreshWorkspace: () => Promise<void>;
}

interface PeriodBounds {
  dateFrom?: string;
  dateTo?: string;
  previousFrom?: string;
  previousTo?: string;
}

const PRIORITY_COLORS: Record<string, string> = {
  Critical: '#E85D68',
  High: '#D97706',
  Medium: '#171717',
  Low: '#9CA3AF',
};

function localDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPeriodBounds(range: DateRange): PeriodBounds {
  if (range === 'all') return {};

  const numberOfDays = Number.parseInt(range, 10);
  const today = new Date();
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = new Date(end);
  start.setDate(start.getDate() - numberOfDays + 1);
  const previousEnd = new Date(start);
  previousEnd.setDate(previousEnd.getDate() - 1);
  const previousStart = new Date(previousEnd);
  previousStart.setDate(previousStart.getDate() - numberOfDays + 1);

  return {
    dateFrom: localDate(start),
    dateTo: localDate(end),
    previousFrom: localDate(previousStart),
    previousTo: localDate(previousEnd),
  };
}

function percentChange(current: number, previous: number): string | null {
  if (previous <= 0) return null;
  const delta = Math.round(((current - previous) / previous) * 100);
  return `${delta > 0 ? '+' : ''}${delta}% vs prior`;
}

function formatDateLabel(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function makeLinePath(values: number[], width: number, height: number, max: number): string {
  if (values.length === 0) return '';
  const left = 34;
  const right = width - 12;
  const top = 14;
  const bottom = height - 30;
  const usableWidth = right - left;
  const usableHeight = bottom - top;

  return values
    .map((value, index) => {
      const x =
        values.length === 1
          ? left + usableWidth / 2
          : left + (index / (values.length - 1)) * usableWidth;
      const y = bottom - (value / max) * usableHeight;
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

function useLineChartPoints(
  analytics: AnalyticsSummary | null,
  range: DateRange
): Array<{ date: string; total: number; resolved: number }> {
  return useMemo(() => {
    if (!analytics?.trendsOverTime.length) return [];
    const observed = new Map(analytics.trendsOverTime.map((item) => [item.date, item]));

    if (range === 'all') {
      return analytics.trendsOverTime.map((item) => ({
        date: item.date,
        total: item.count,
        resolved: item.resolved,
      }));
    }

    const bounds = getPeriodBounds(range);
    if (!bounds.dateFrom || !bounds.dateTo) return [];
    const from = new Date(`${bounds.dateFrom}T00:00:00`);
    const to = new Date(`${bounds.dateTo}T00:00:00`);
    const points: Array<{ date: string; total: number; resolved: number }> = [];
    for (const cursor = new Date(from); cursor <= to; cursor.setDate(cursor.getDate() + 1)) {
      const date = localDate(cursor);
      const item = observed.get(date);
      points.push({ date, total: item?.count ?? 0, resolved: item?.resolved ?? 0 });
    }
    return points;
  }, [analytics, range]);
}

function LineChart({
  points,
}: {
  points: Array<{ date: string; total: number; resolved: number }>;
}) {
  if (points.length === 0) {
    return <EmptyPanel message="No operational data available yet" />;
  }

  const width = 720;
  const height = 250;
  const max = Math.max(1, ...points.map((point) => point.total));
  const totalPath = makeLinePath(
    points.map((point) => point.total),
    width,
    height,
    max
  );
  const resolvedPath = makeLinePath(
    points.map((point) => point.resolved),
    width,
    height,
    max
  );
  const left = 34;
  const right = width - 12;
  const bottom = height - 30;
  const top = 14;
  const labelIndexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Daily complaint volume and resolved complaint trend"
        className="h-64 w-full overflow-visible"
      >
        {[0, 1, 2, 3].map((step) => {
          const y = top + ((bottom - top) / 3) * step;
          const value = Math.round((max * (3 - step)) / 3);
          return (
            <g key={step}>
              <line
                x1={left}
                x2={right}
                y1={y}
                y2={y}
                className="stroke-[#E5E7EB] dark:stroke-[#29292B]"
                strokeDasharray="3 5"
              />
              <text x="0" y={y + 4} className="fill-neutral-500" fontSize="11.5">
                {value}
              </text>
            </g>
          );
        })}
        <path
          d={totalPath}
          fill="none"
          className="stroke-[#171717] dark:stroke-[#F5F5F5]"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d={resolvedPath}
          fill="none"
          stroke="#E85D68"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {points.map((point, index) => {
          const x =
            points.length === 1
              ? left + (right - left) / 2
              : left + (index / (points.length - 1)) * (right - left);
          const y = bottom - (point.total / max) * (bottom - top);
          return (
            <circle
              key={point.date}
              cx={x}
              cy={y}
              r={points.length > 35 ? 1.8 : 3}
              className="fill-[#171717] stroke-white dark:fill-[#F5F5F5] dark:stroke-[#171717]"
              strokeWidth="2"
            >
              <title>
                {formatDateLabel(point.date)}: {point.total} complaints ({point.resolved} resolved)
              </title>
            </circle>
          );
        })}
        {labelIndexes.map((index) => {
          const x =
            points.length === 1
              ? left + (right - left) / 2
              : left + (index / (points.length - 1)) * (right - left);
          return (
            <text
              key={points[index].date}
              x={x}
              y={height - 5}
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
              className="fill-neutral-500"
              fontSize="11.5"
            >
              {formatDateLabel(points[index].date)}
            </text>
          );
        })}
      </svg>
      <div className="flex flex-wrap gap-5 border-t border-[#E5E7EB] dark:border-[#29292B] pt-3 text-[12.5px] text-neutral-600 dark:text-neutral-400">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#171717] dark:bg-[#F5F5F5]" />
          Complaints received
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#E85D68]" />
          Resolved
        </span>
      </div>
    </div>
  );
}

function PriorityDonut({ analytics }: { analytics: AnalyticsSummary }) {
  const total = analytics.byUrgency.reduce((sum, item) => sum + item.count, 0);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-between">
      <div className="relative h-44 w-44 shrink-0">
        <svg viewBox="0 0 160 160" role="img" aria-label="Complaint priority distribution">
          <circle
            cx="80"
            cy="80"
            r={radius}
            fill="none"
            className="stroke-[#F4F4F5] dark:stroke-[#242427]"
            strokeWidth="18"
          />
          {total > 0 &&
            analytics.byUrgency.map((item) => {
              const segment = (item.count / total) * circumference;
              const element = (
                <circle
                  key={item.label}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke={PRIORITY_COLORS[item.label] ?? '#9CA3AF'}
                  strokeWidth="18"
                  strokeDasharray={`${segment} ${circumference - segment}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 80 80)"
                >
                  <title>
                    {item.label}: {item.count}
                  </title>
                </circle>
              );
              offset += segment;
              return element;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-3xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5]">
            {total}
          </span>
          <span className="text-xs text-neutral-500">complaints</span>
        </div>
      </div>
      <div className="w-full space-y-3">
        {analytics.byUrgency.map((item) => (
          <div
            key={item.label}
            className="flex items-center justify-between gap-4 text-[13px] border-b border-[#F4F4F5] dark:border-[#242427] pb-2 last:border-0 last:pb-0"
          >
            <span className="inline-flex items-center gap-2.5 text-[#252525] dark:text-neutral-200 font-medium">
              <span
                className="h-2.5 w-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: PRIORITY_COLORS[item.label] ?? '#9CA3AF' }}
              />
              {item.label}
            </span>
            <span className="font-mono tabular-nums text-[#252525] dark:text-neutral-200">
              {item.count}
              <span className="ml-2 text-neutral-500">
                {total > 0 ? `${item.percentage}%` : '—'}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyPanel({ message = 'No operational data available yet' }: { message?: string }) {
  return (
    <div className="flex min-h-44 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[#E5E7EB] dark:border-[#29292B] bg-[#F9FAFB] dark:bg-[#141416] px-5 text-center">
      <Activity className="h-5 w-5 text-neutral-400" aria-hidden="true" />
      <p className="text-[13px] text-neutral-500">{message}</p>
    </div>
  );
}

function MetricCard({
  title,
  value,
  detail,
  trend,
  icon: Icon,
  highlight,
}: {
  title: string;
  value: string | number;
  detail: string;
  trend: string | null;
  icon: typeof Ticket;
  highlight?: 'crimson' | 'green' | 'neutral';
}) {
  const increasing = trend?.startsWith('+') ?? false;
  const decreasing = trend?.startsWith('-') ?? false;
  const favorableChange =
    (title === 'Resolved Complaints' && increasing) ||
    ((title === 'Open Complaints' || title === 'Escalated Complaints' || title === 'Critical Complaints') &&
      decreasing);
  const unfavorableChange =
    ((title === 'Open Complaints' || title === 'Escalated Complaints' || title === 'Critical Complaints') &&
      increasing) ||
    (title === 'Resolved Complaints' && decreasing);
  const trendColor = favorableChange
    ? 'text-[#15803D] dark:text-[#4ADE80]'
    : unfavorableChange
      ? 'text-[#C4454F]'
      : 'text-neutral-500';

  const iconWrap =
    highlight === 'crimson'
      ? 'bg-[#F07878]/10 text-[#C4454F]'
      : highlight === 'green'
        ? 'bg-[#15803D]/10 text-[#15803D] dark:text-[#4ADE80]'
        : 'bg-[#F4F4F5] dark:bg-[#242427] text-[#252525] dark:text-neutral-200';

  return (
    <section className="surface-card surface-card-hover rounded-xl p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[13px] font-medium text-neutral-600 dark:text-neutral-400">{title}</h2>
          <p className="mt-2.5 font-display text-3xl font-bold tabular-nums tracking-tight text-[#252525] dark:text-[#F5F5F5]">
            {value}
          </p>
        </div>
        <span className={`rounded-lg p-2.5 ${iconWrap}`}>
          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-3 flex min-h-5 flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className="text-neutral-500">{detail}</span>
        {trend && (
          <span className={`inline-flex items-center gap-1 font-medium ${trendColor}`}>
            {increasing ? (
              <ArrowUpRight className="h-3.5 w-3.5" />
            ) : decreasing ? (
              <ArrowDownRight className="h-3.5 w-3.5" />
            ) : null}
            {trend}
          </span>
        )}
      </div>
    </section>
  );
}

export function OverviewView({
  complaints,
  activities,
  providerHealth,
  onNavigate,
  onSelectTicket,
  onRefreshWorkspace,
}: OverviewViewProps) {
  const { pushToast } = useToast();
  const [dateRange, setDateRange] = useState<DateRange>('30d');
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [previousAnalytics, setPreviousAnalytics] = useState<AnalyticsSummary | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(providerHealth);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setHealth(providerHealth);
  }, [providerHealth]);

  const loadDashboard = useCallback(
    async (syncWorkspace = false) => {
      const bounds = getPeriodBounds(dateRange);
      const currentParams = {
        includeDemo: false,
        dateFrom: bounds.dateFrom,
        dateTo: bounds.dateTo,
      };
      const previousParams =
        bounds.previousFrom && bounds.previousTo
          ? {
              includeDemo: false,
              dateFrom: bounds.previousFrom,
              dateTo: bounds.previousTo,
            }
          : null;

      setRefreshing(true);
      setErrorMessage(null);
      const healthRequest = api.health().then(
        (response) => {
          setHealth(response);
          return response;
        },
        () => {
          setHealth(null);
          return null;
        }
      );
      const workspaceRefresh = syncWorkspace ? onRefreshWorkspace() : Promise.resolve();
      try {
        const [current, previous] = await Promise.all([
          api.getAnalytics(currentParams),
          previousParams ? api.getAnalytics(previousParams) : Promise.resolve(null),
        ]);
        await Promise.all([healthRequest, workspaceRefresh]);
        setAnalytics(current.analytics);
        setPreviousAnalytics(previous?.analytics ?? null);
      } catch (error) {
        const message =
          error instanceof ApiError ? error.message : 'Unable to load dashboard data.';
        setErrorMessage(message);
        pushToast({ type: 'error', title: 'Dashboard refresh failed', message });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [dateRange, onRefreshWorkspace, pushToast]
  );

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const linePoints = useLineChartPoints(analytics, dateRange);
  const liveTicketIds = useMemo(
    () =>
      new Set(
        complaints.filter((complaint) => !complaint.isDemo).map((complaint) => complaint.id)
      ),
    [complaints]
  );
  const recentActivities = useMemo(
    () =>
      activities
        .filter((entry) => liveTicketIds.has(entry.ticketId))
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, 6),
    [activities, liveTicketIds]
  );

  const recentComplaints = useMemo(
    () =>
      complaints
        .filter((complaint) => !complaint.isDemo)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 5),
    [complaints]
  );

  const kpis = useMemo(() => {
    if (!analytics) return [];
    const total = analytics.totalComplaints;
    const previousTotal = previousAnalytics?.totalComplaints;
    const previousOpen = previousAnalytics?.openComplaints;
    const previousResolved = previousAnalytics?.resolvedComplaints;
    const previousEscalated = previousAnalytics?.escalatedComplaints;

    return [
      {
        title: 'Total Complaints',
        value: total,
        detail: 'Cases created in period',
        trend: previousTotal !== undefined ? percentChange(total, previousTotal) : null,
        icon: Ticket,
        highlight: 'neutral' as const,
      },
      {
        title: 'Open Complaints',
        value: analytics.openComplaints,
        detail: 'Awaiting resolution',
        trend:
          previousOpen !== undefined
            ? percentChange(analytics.openComplaints, previousOpen)
            : null,
        icon: Inbox,
        highlight: 'neutral' as const,
      },
      {
        title: 'Resolved Complaints',
        value: analytics.resolvedComplaints,
        detail: 'Closed in selected period',
        trend:
          previousResolved !== undefined
            ? percentChange(analytics.resolvedComplaints, previousResolved)
            : null,
        icon: CheckCircle2,
        highlight: 'green' as const,
      },
      {
        title: 'Escalated Complaints',
        value: analytics.escalatedComplaints,
        detail: `${analytics.criticalComplaints} critical priority`,
        trend:
          previousEscalated !== undefined
            ? percentChange(analytics.escalatedComplaints, previousEscalated)
            : null,
        icon: ShieldAlert,
        highlight: 'crimson' as const,
      },
    ];
  }, [analytics, previousAnalytics]);

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const operationalDataAvailable = Boolean(analytics && analytics.totalComplaints > 0);
  const diagnoses = health?.aiDiagnoses;
  const backendStatusLabel =
    health?.status === 'ok'
      ? 'Backend connected'
      : refreshing
        ? 'Checking backend'
        : 'Backend unavailable';

  return (
    <main className="mx-auto max-w-[1520px] space-y-6 p-5 sm:p-7 animate-fade-up">
      {/* Executive Header */}
      <header className="surface-card rounded-2xl p-6 sm:p-7">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-2xl space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-neutral-500">
              <CalendarDays className="h-3.5 w-3.5 text-[#C4454F]" aria-hidden="true" />
              <span>{todayLabel}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  health?.status === 'ok'
                    ? 'text-[#15803D] dark:text-[#4ADE80] font-medium'
                    : 'text-[#C4454F] font-medium'
                }
              >
                {backendStatusLabel}
              </span>
            </div>
            <h1 className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#252525] dark:text-[#F5F5F5] leading-tight">
              Operations Overview
            </h1>
            <p className="text-[14px] leading-relaxed text-neutral-600 dark:text-neutral-400">
              See all customer complaints at a glance, spot urgent escalations, and track how
              quickly your team resolves issues.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label className="flex items-center gap-2 text-sm">
              <span className="sr-only">Dashboard date range</span>
              <select
                value={dateRange}
                onChange={(event) => setDateRange(event.target.value as DateRange)}
                className="rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-[#F9FAFB] dark:bg-[#111113] px-3 py-2 text-[13px] font-medium text-[#252525] dark:text-[#F5F5F5] focus:border-[#F07878] focus:outline-none"
              >
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="all">All time</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#1E1E20] px-3.5 py-2 text-[13px] font-medium text-[#252525] dark:text-[#F5F5F5] transition-colors hover:bg-[#F4F4F5] dark:hover:bg-[#262629] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('resolution')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E85D68] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#D94C58] cursor-pointer whitespace-nowrap"
            >
              New AI Analysis
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F07878]/30 bg-[#F07878]/[0.06] px-4 py-3 text-[13px] text-[#A6323C] dark:text-[#F87171]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            className="font-semibold underline underline-offset-2 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <section
        aria-label="Key performance indicators"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {loading && !analytics
          ? Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="h-32 animate-pulse rounded-xl border border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#171717]"
              />
            ))
          : kpis.map((item) => <MetricCard key={item.title} {...item} />)}
      </section>

      {/* Quick Actions Strip */}
      <section
        aria-label="Quick actions"
        className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
      >
        {[
          {
            label: 'New AI Analysis',
            desc: 'Diagnose a complaint',
            nav: 'resolution' as NavSection,
            icon: Sparkles,
            accent: true,
          },
          {
            label: 'All Support Tickets',
            desc: 'Browse & filter queue',
            nav: 'tickets' as NavSection,
            icon: FileSpreadsheet,
          },
          {
            label: 'Escalation Center',
            desc: 'Review flagged cases',
            nav: 'escalations' as NavSection,
            icon: ShieldAlert,
          },
          {
            label: 'Conversations',
            desc: 'Open ticket replies',
            nav: 'inbox' as NavSection,
            icon: Inbox,
          },
          {
            label: 'Knowledge Base',
            desc: 'Manage policy docs',
            nav: 'knowledge' as NavSection,
            icon: BookOpen,
          },
        ].map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.nav}
              type="button"
              onClick={() => onNavigate(action.nav)}
              className={`surface-card surface-card-hover rounded-xl p-3.5 text-left flex items-center gap-3 cursor-pointer ${
                action.accent ? 'border-[#F07878]/35' : ''
              }`}
            >
              <span
                className={`rounded-lg p-2 shrink-0 ${
                  action.accent
                    ? 'bg-[#E85D68] text-white'
                    : 'bg-[#F4F4F5] dark:bg-[#242427] text-[#252525] dark:text-[#F5F5F5]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[12.5px] font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  {action.label}
                </span>
                <span className="block truncate text-[11.5px] text-[#6B7280] dark:text-neutral-400">
                  {action.desc}
                </span>
              </span>
            </button>
          );
        })}
      </section>

      {!loading && !operationalDataAvailable && (
        <section className="surface-card rounded-xl px-6 py-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Activity className="h-5 w-5 text-[#C4454F] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
                  No live operational data yet
                </h2>
                <p className="mt-0.5 text-[13px] text-neutral-600 dark:text-neutral-400">
                  Overview metrics exclude demo samples. Submit a complaint in New AI Analysis or
                  load samples in Workspace Settings to explore the dashboard.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#C4454F] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View All Tickets
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Charts Row */}
      <section className="grid gap-5 xl:grid-cols-2">
        <article className="surface-card rounded-xl p-6">
          <div className="mb-5">
            <h2 className="font-display text-[17px] font-bold text-[#252525] dark:text-[#F5F5F5]">
              Complaint Volume Trends
            </h2>
            <p className="mt-0.5 text-[13px] text-neutral-500">
              New and resolved complaints across the selected period
            </p>
          </div>
          {loading && !analytics ? (
            <div className="h-64 animate-pulse rounded-lg bg-[#F4F4F5] dark:bg-[#242427]" />
          ) : !operationalDataAvailable ? (
            <EmptyPanel />
          ) : (
            <LineChart points={linePoints} />
          )}
        </article>

        <article className="surface-card rounded-xl p-6">
          <div className="mb-5">
            <h2 className="font-display text-[17px] font-bold text-[#252525] dark:text-[#F5F5F5]">
              Complaint Priority Distribution
            </h2>
            <p className="mt-0.5 text-[13px] text-neutral-500">
              Actual ticket counts by current priority
            </p>
          </div>
          {loading && !analytics ? (
            <div className="h-44 animate-pulse rounded-lg bg-[#F4F4F5] dark:bg-[#242427]" />
          ) : operationalDataAvailable && analytics ? (
            <PriorityDonut analytics={analytics} />
          ) : (
            <EmptyPanel />
          )}
        </article>
      </section>

      {/* Operational Triad */}
      <section className="grid gap-5 xl:grid-cols-3">
        <article className="surface-card rounded-xl p-6">
          <div className="mb-5 flex items-center gap-2.5">
            <Users className="h-4.5 w-4.5 text-[#C4454F]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
                Department Workload
              </h2>
              <p className="text-[12.5px] text-neutral-500">Open queue and resolved work</p>
            </div>
          </div>
          {!operationalDataAvailable || !analytics?.byDepartment.some((item) => item.count > 0) ? (
            <EmptyPanel />
          ) : (
            <div className="space-y-4">
              {analytics.byDepartment
                .filter((department) => department.count > 0)
                .map((department) => {
                  const maxOpen = Math.max(
                    1,
                    ...analytics.byDepartment.map((item) => item.open)
                  );
                  return (
                    <div key={department.label} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-[13px]">
                        <span className="truncate font-medium text-[#252525] dark:text-neutral-200">
                          {department.label}
                        </span>
                        <span className="shrink-0 font-mono text-[12px] tabular-nums text-neutral-500">
                          {department.open} open · {department.resolved} resolved
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#F4F4F5] dark:bg-[#242427]">
                        <div
                          className="h-full rounded-full bg-[#E85D68] transition-all duration-300"
                          style={{ width: `${(department.open / maxOpen) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </article>

        <article className="surface-card rounded-xl p-6">
          <div className="mb-5 flex items-center gap-2.5">
            <CheckCircle2 className="h-4.5 w-4.5 text-[#15803D] dark:text-[#4ADE80]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
                Resolution Performance
              </h2>
              <p className="text-[12.5px] text-neutral-500">Completed cases and handling time</p>
            </div>
          </div>
          {!operationalDataAvailable || !analytics ? (
            <EmptyPanel />
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-[#F4F4F5] dark:bg-[#242427] p-4">
                <div className="text-[12px] text-neutral-500">Resolution rate</div>
                <div className="mt-1 font-display text-3xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5]">
                  {Math.round((analytics.resolvedComplaints / analytics.totalComplaints) * 100)}%
                </div>
                <div className="mt-1 text-[12px] text-neutral-500">
                  {analytics.resolvedComplaints} of {analytics.totalComplaints} complaints resolved
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <span className="inline-flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                  <Clock3 className="h-4 w-4" />
                  Average resolution time
                </span>
                <span className="font-mono font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  {analytics.avgResolutionMinutes === null
                    ? 'Not available'
                    : formatDuration(analytics.avgResolutionMinutes)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E5E7EB] dark:border-[#29292B]">
                <div>
                  <div className="text-[12px] text-neutral-500">AI-assisted</div>
                  <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[#252525] dark:text-[#F5F5F5]">
                    {analytics.aiAssistedResolutions}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] text-neutral-500">Human-assisted</div>
                  <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[#252525] dark:text-[#F5F5F5]">
                    {analytics.humanAssistedResolutions}
                  </div>
                </div>
              </div>
            </div>
          )}
        </article>

        <article className="surface-card rounded-xl p-6">
          <div className="mb-5 flex items-center gap-2.5">
            <ShieldCheck className="h-4.5 w-4.5 text-[#C4454F]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-1.5">
                SLA Health
                <InfoTip text="SLA (Service Level Agreement) tracks whether complaints are resolved within the expected time target." />
              </h2>
              <p className="text-[12.5px] text-neutral-500">Expected resolution time targets</p>
            </div>
          </div>
          {!operationalDataAvailable || !analytics ? (
            <EmptyPanel />
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-[#F4F4F5] dark:bg-[#242427] p-4">
                <div className="text-[12px] text-neutral-500">Compliance rate</div>
                <div
                  className={`mt-1 font-display text-3xl font-bold tabular-nums ${
                    analytics.slaComplianceRate < 90
                      ? 'text-[#C4454F]'
                      : 'text-[#15803D] dark:text-[#4ADE80]'
                  }`}
                >
                  {analytics.slaComplianceRate}%
                </div>
                <div className="mt-1 text-[12px] text-neutral-500">
                  {analytics.totalComplaints} complaints in selected period
                </div>
              </div>
              <div className="flex items-center justify-between text-[13px] border-b border-[#E5E7EB] dark:border-[#29292B] pb-2">
                <span className="text-neutral-600 dark:text-neutral-400">Overdue</span>
                <span className="font-mono font-semibold text-[#C4454F] tabular-nums">
                  {analytics.overdueSlaCount}
                </span>
              </div>
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-neutral-600 dark:text-neutral-400">At risk</span>
                <span className="font-mono font-semibold text-[#B45309] dark:text-[#FBBF24] tabular-nums">
                  {analytics.atRiskSlaCount}
                </span>
              </div>
            </div>
          )}
        </article>
      </section>

      {/* Recent Complaints + Recent Activities */}
      <section className="grid gap-5 xl:grid-cols-2">
        <article className="surface-card rounded-xl p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Ticket className="h-4.5 w-4.5 text-[#C4454F]" />
              <div>
                <h2 className="font-display text-[17px] font-bold text-[#252525] dark:text-[#F5F5F5]">
                  Recent Complaints
                </h2>
                <p className="text-[12.5px] text-[#6B7280]">Latest live tickets received</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#C4454F] hover:underline cursor-pointer whitespace-nowrap"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {recentComplaints.length === 0 ? (
            <EmptyPanel message="No live complaints submitted yet" />
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#29292B]">
              {recentComplaints.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => onSelectTicket(ticket.id)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[#F4F4F5]/60 dark:hover:bg-[#242427]/60 px-2 -mx-2 rounded-lg cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-[11.5px]">
                      <span className="font-mono font-semibold text-[#252525] dark:text-[#F5F5F5]">
                        {ticket.id}
                      </span>
                      <span className="text-neutral-300 dark:text-neutral-600">·</span>
                      <span
                        className={
                          ticket.finalUrgency === 'Critical'
                            ? 'font-semibold text-[#C4454F]'
                            : 'text-[#6B7280] dark:text-neutral-400'
                        }
                      >
                        {ticket.finalUrgency}
                      </span>
                      <span className="text-neutral-300 dark:text-neutral-600">·</span>
                      <span className="text-[#6B7280] dark:text-neutral-400">{ticket.category}</span>
                    </div>
                    <div className="truncate text-[13px] font-medium text-[#252525] dark:text-[#F5F5F5]">
                      {ticket.title}
                    </div>
                  </div>
                  <div className="shrink-0 text-right space-y-0.5">
                    <div className="text-[11.5px] font-medium text-[#252525] dark:text-neutral-300">
                      {ticket.status}
                    </div>
                    <div className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                      {formatShortDateTime(ticket.createdAt)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </article>

        <article className="surface-card rounded-xl p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Activity className="h-4.5 w-4.5 text-[#C4454F]" />
              <div>
                <h2 className="font-display text-[17px] font-bold text-[#252525] dark:text-[#F5F5F5]">
                  Recent Activities
                </h2>
                <p className="text-[12.5px] text-[#6B7280]">Latest recorded support events</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#C4454F] hover:underline cursor-pointer whitespace-nowrap"
            >
              Conversations
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {recentActivities.length === 0 ? (
            <EmptyPanel message="No recent activity recorded" />
          ) : (
            <ol className="divide-y divide-[#E5E7EB] dark:divide-[#29292B]">
              {recentActivities.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => onSelectTicket(entry.ticketId)}
                    className="flex w-full items-start justify-between gap-3 py-3 text-left transition-colors hover:bg-[#F4F4F5]/60 dark:hover:bg-[#242427]/60 px-2 -mx-2 rounded-lg cursor-pointer"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]">
                        {entry.action}
                      </span>
                      <span className="mt-0.5 block text-[12px] text-[#6B7280] font-mono">
                        {entry.ticketId} · {entry.actor}
                      </span>
                    </span>
                    <time
                      dateTime={entry.timestamp}
                      className="shrink-0 text-[11.5px] font-mono tabular-nums text-[#6B7280]"
                    >
                      {formatShortDateTime(entry.timestamp)}
                    </time>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </article>
      </section>

      {/* AI Operations */}
      <section>
        <article className="surface-card rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-4.5 w-4.5 text-[#C4454F]" />
            <div>
              <h2 className="font-display text-[17px] font-bold text-[#252525] dark:text-[#F5F5F5]">
                AI Operations
              </h2>
              <p className="text-[12.5px] text-[#6B7280]">
                Provider readiness and diagnosis activity
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3 border-y border-[#E5E7EB] dark:border-[#29292B] py-4 text-[13px]">
            <div>
              <div className="text-[12px] text-[#6B7280]">Provider</div>
              <div className="mt-1 font-semibold capitalize text-[#252525] dark:text-[#F5F5F5]">
                {health?.aiProvider ?? 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-[#6B7280]">Active model</div>
              <div className="mt-1 break-all font-mono text-[12.5px] text-[#252525] dark:text-[#F5F5F5]">
                {health?.model ?? 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-[#6B7280]">API configuration status</div>
              <div
                className={`mt-1 font-semibold ${
                  health?.status === 'ok' && health.aiConfigured
                    ? 'text-[#15803D] dark:text-[#4ADE80]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {health?.status !== 'ok'
                  ? 'Backend unavailable'
                  : health.aiConfigured
                    ? 'Server connected · provider key configured'
                    : 'Provider key not configured'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Total diagnoses', value: diagnoses?.total },
              { label: 'Successful', value: diagnoses?.successful },
              { label: 'Failed', value: diagnoses?.failed },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-[#F4F4F5] dark:bg-[#242427] p-3.5">
                <div className="text-[12px] text-[#6B7280]">{item.label}</div>
                <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5]">
                  {item.value ?? '—'}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[12px] text-[#6B7280]">
            Diagnosis counts are measured since this server process started.
          </p>
        </article>
      </section>
    </main>
  );
}
