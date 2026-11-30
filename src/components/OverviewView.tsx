import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Cpu,
  Inbox,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react';
import { ActivityEntry, AnalyticsSummary, ComplaintRecord, NavSection } from '../types';
import { api, ApiError, HealthResponse } from '../api/client';
import { formatDuration } from '../utils/sla';
import { formatShortDateTime } from './StatusVisuals';
import { useToast } from './ui/Primitives';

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
  Critical: '#EF4444',
  High: '#F59E0B',
  Medium: '#22D3EE',
  Low: '#64748B',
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
  return `${delta > 0 ? '+' : ''}${delta}% vs prior period`;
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
      const x = values.length === 1 ? left + usableWidth / 2 : left + (index / (values.length - 1)) * usableWidth;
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
              <line x1={left} x2={right} y1={y} y2={y} stroke="#26344B" strokeDasharray="3 5" />
              <text x="0" y={y + 4} fill="#94A3B8" fontSize="12">
                {value}
              </text>
            </g>
          );
        })}
        <path d={totalPath} fill="none" stroke="#8B5CF6" strokeWidth="3" strokeLinejoin="round" />
        <path
          d={resolvedPath}
          fill="none"
          stroke="#22D3EE"
          strokeWidth="2"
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
              fill="#8B5CF6"
              stroke="#111B2E"
              strokeWidth="2"
            >
              <title>
                {formatDateLabel(point.date)}: {point.total} complaints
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
              fill="#94A3B8"
              fontSize="12"
            >
              {formatDateLabel(points[index].date)}
            </text>
          );
        })}
      </svg>
      <div className="flex flex-wrap gap-5 border-t border-[#26344B] pt-3 text-sm text-slate-400">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#8B5CF6]" />
          Complaints received
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE]" />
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
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#26344B" strokeWidth="18" />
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
                  stroke={PRIORITY_COLORS[item.label] ?? '#64748B'}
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
          <span className="font-display text-3xl font-semibold tabular-nums text-white">{total}</span>
          <span className="text-sm text-slate-400">complaints</span>
        </div>
      </div>
      <div className="w-full space-y-3">
        {analytics.byUrgency.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-4 text-sm">
            <span className="inline-flex items-center gap-2 text-slate-300">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: PRIORITY_COLORS[item.label] ?? '#64748B' }}
              />
              {item.label}
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {item.count}
              <span className="ml-2 text-slate-500">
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
    <div className="flex min-h-44 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[#26344B] bg-[#0D1424]/60 px-5 text-center">
      <Activity className="h-5 w-5 text-slate-500" aria-hidden="true" />
      <p className="text-sm text-slate-400">{message}</p>
    </div>
  );
}

function MetricCard({
  title,
  value,
  detail,
  trend,
  icon: Icon,
  accent,
}: {
  title: string;
  value: string | number;
  detail: string;
  trend: string | null;
  icon: typeof Ticket;
  accent: string;
}) {
  const increasing = trend?.startsWith('+') ?? false;
  const decreasing = trend?.startsWith('-') ?? false;
  const favorableChange =
    (title === 'Resolved Complaints' && increasing) ||
    ((title === 'Open Complaints' || title === 'Critical Complaints') && decreasing);
  const unfavorableChange =
    ((title === 'Open Complaints' || title === 'Critical Complaints') && increasing) ||
    (title === 'Resolved Complaints' && decreasing);
  const trendColor = favorableChange
    ? 'text-[#22C55E]'
    : unfavorableChange
      ? 'text-[#EF4444]'
      : 'text-slate-400';

  return (
    <section className="rounded-xl border border-[#26344B] bg-[#111B2E] p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-slate-400">{title}</h2>
          <p className="mt-3 font-display text-3xl font-semibold tabular-nums tracking-tight text-white">
            {value}
          </p>
        </div>
        <span className={`rounded-lg bg-[#17243A] p-2.5 ${accent}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-3 flex min-h-5 flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-slate-500">{detail}</span>
        {trend && (
          <span
            className={`inline-flex items-center gap-1 ${trendColor}`}
          >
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
    () => new Set(complaints.filter((complaint) => !complaint.isDemo).map((complaint) => complaint.id)),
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

  const kpis = useMemo(() => {
    if (!analytics) return [];
    const total = analytics.totalComplaints;
    const previousTotal = previousAnalytics?.totalComplaints;
    const previousOpen = previousAnalytics?.openComplaints;
    const previousCritical = previousAnalytics?.criticalComplaints;
    const previousResolved = previousAnalytics?.resolvedComplaints;

    return [
      {
        title: 'Total Complaints',
        value: total,
        detail: 'Cases created in selected period',
        trend: previousTotal !== undefined ? percentChange(total, previousTotal) : null,
        icon: Ticket,
        accent: 'text-[#8B5CF6]',
      },
      {
        title: 'Open Complaints',
        value: analytics.openComplaints,
        detail: 'Awaiting resolution',
        trend:
          previousOpen !== undefined ? percentChange(analytics.openComplaints, previousOpen) : null,
        icon: Inbox,
        accent: 'text-[#22D3EE]',
      },
      {
        title: 'Critical Complaints',
        value: analytics.criticalComplaints,
        detail: 'At critical priority in selected period',
        trend:
          previousCritical !== undefined
            ? percentChange(analytics.criticalComplaints, previousCritical)
            : null,
        icon: AlertCircle,
        accent: 'text-[#EF4444]',
      },
      {
        title: 'Resolved Complaints',
        value: analytics.resolvedComplaints,
        detail: 'Resolved in selected period',
        trend:
          previousResolved !== undefined
            ? percentChange(analytics.resolvedComplaints, previousResolved)
            : null,
        icon: CheckCircle2,
        accent: 'text-[#22C55E]',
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
  const backendStatusColor =
    health?.status === 'ok'
      ? 'text-[#22C55E]'
      : refreshing
        ? 'text-[#F59E0B]'
        : 'text-[#EF4444]';

  return (
    <main className="mx-auto max-w-[1600px] space-y-7 p-5 sm:p-7 xl:p-9">
      <header className="overflow-hidden rounded-2xl border border-[#26344B] bg-gradient-to-br from-[#111B2E] via-[#111B2E] to-[#17243A]">
        <div className="flex flex-col gap-6 p-5 sm:p-7 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-sm text-slate-400">
              <CalendarDays className="h-4 w-4 text-[#22D3EE]" />
              {todayLabel}
            </div>
            <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">
              ResolveAI
            </h1>
            <p className="mt-2 text-base font-semibold text-[#22D3EE] sm:text-lg">
              AI-Powered Complaint Analysis &amp; Resolution Platform
            </p>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
              Bring complaint intake, AI-assisted triage, resolution tracking, and SLA oversight
              together in one operational workspace.
            </p>
            <div
              className={`mt-4 inline-flex items-center gap-2 rounded-full border border-[#26344B] bg-[#0D1424]/80 px-3 py-1.5 text-sm font-medium ${backendStatusColor}`}
              role="status"
              aria-live="polite"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health?.status === 'ok'
                    ? 'bg-[#22C55E]'
                    : refreshing
                      ? 'animate-pulse bg-[#F59E0B]'
                      : 'bg-[#EF4444]'
                }`}
              />
              {backendStatusLabel}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 xl:justify-end">
            <label className="flex items-center gap-2 text-sm text-slate-400">
              <span className="sr-only">Dashboard date range</span>
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <select
                value={dateRange}
                onChange={(event) => setDateRange(event.target.value as DateRange)}
                className="rounded-lg border border-[#26344B] bg-[#111B2E] px-3 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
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
              className="inline-flex items-center gap-2 rounded-lg border border-[#26344B] bg-[#111B2E] px-3.5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-[#8B5CF6]/70 hover:bg-[#17243A] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('resolution')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#7C3AED]"
            >
              New analysis
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-sm text-[#FCA5A5]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            className="font-medium text-white underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      <section
        aria-label="Key performance indicators"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {loading && !analytics
          ? Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="h-36 animate-pulse rounded-xl border border-[#26344B] bg-[#111B2E]"
              />
            ))
          : kpis.map((item) => <MetricCard key={item.title} {...item} />)}
      </section>

      {!loading && !operationalDataAvailable && (
        <section className="rounded-xl border border-[#26344B] bg-[#111B2E] px-5 py-6 sm:px-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <span className="rounded-lg bg-[#17243A] p-2.5 text-[#22D3EE]">
              <Activity className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                No operational data available yet
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                This dashboard excludes demo complaints. Real support metrics will appear here as
                customer cases are analyzed and managed.
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="grid gap-5 xl:grid-cols-2">
        <article className="rounded-xl border border-[#26344B] bg-[#111B2E] p-5 sm:p-6">
          <div className="mb-5">
            <h2 className="font-display text-lg font-semibold text-white">Complaint Volume Trends</h2>
            <p className="mt-1 text-sm text-slate-400">
              New and resolved complaints across the selected period
            </p>
          </div>
          {loading && !analytics ? (
            <div className="h-64 animate-pulse rounded-lg bg-[#17243A]" />
          ) : !operationalDataAvailable ? (
            <EmptyPanel />
          ) : (
            <LineChart points={linePoints} />
          )}
        </article>

        <article className="rounded-xl border border-[#26344B] bg-[#111B2E] p-5 sm:p-6">
          <div className="mb-5">
            <h2 className="font-display text-lg font-semibold text-white">
              Complaint Priority Distribution
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Actual ticket counts by current priority
            </p>
          </div>
          {loading && !analytics ? (
            <div className="h-44 animate-pulse rounded-lg bg-[#17243A]" />
          ) : operationalDataAvailable && analytics ? (
            <PriorityDonut analytics={analytics} />
          ) : (
            <EmptyPanel />
          )}
        </article>
      </section>

      <section className="grid gap-5 xl:grid-cols-3">
        <article className="rounded-xl border border-[#26344B] bg-[#111B2E] p-5">
          <div className="mb-5 flex items-center gap-2">
            <Users className="h-5 w-5 text-[#22D3EE]" />
            <div>
              <h2 className="font-display text-base font-semibold text-white">Department Workload</h2>
              <p className="text-sm text-slate-400">Open queue and resolved work</p>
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
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="truncate text-slate-300">{department.label}</span>
                        <span className="shrink-0 font-mono tabular-nums text-slate-400">
                          {department.open} open · {department.resolved} resolved
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#17243A]">
                        <div
                          className="h-full rounded-full bg-[#22D3EE]"
                          style={{ width: `${(department.open / maxOpen) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </article>

        <article className="rounded-xl border border-[#26344B] bg-[#111B2E] p-5">
          <div className="mb-5 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-[#22C55E]" />
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Resolution Performance
              </h2>
              <p className="text-sm text-slate-400">Completed cases and handling time</p>
            </div>
          </div>
          {!operationalDataAvailable || !analytics ? (
            <EmptyPanel />
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-[#17243A] p-4">
                <div className="text-sm text-slate-400">Resolution rate</div>
                <div className="mt-1 font-display text-2xl font-semibold text-white">
                  {Math.round((analytics.resolvedComplaints / analytics.totalComplaints) * 100)}%
                </div>
                <div className="mt-1 text-sm text-slate-500">
                  {analytics.resolvedComplaints} of {analytics.totalComplaints} complaints resolved
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="inline-flex items-center gap-2 text-slate-400">
                  <Clock3 className="h-4 w-4" />
                  Average resolution time
                </span>
                <span className="font-medium text-white">
                  {analytics.avgResolutionMinutes === null
                    ? 'Not available'
                    : formatDuration(analytics.avgResolutionMinutes)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#26344B] p-3">
                  <div className="text-sm text-slate-500">AI-assisted</div>
                  <div className="mt-1 font-mono text-lg text-white">
                    {analytics.aiAssistedResolutions}
                  </div>
                </div>
                <div className="rounded-lg border border-[#26344B] p-3">
                  <div className="text-sm text-slate-500">Human-assisted</div>
                  <div className="mt-1 font-mono text-lg text-white">
                    {analytics.humanAssistedResolutions}
                  </div>
                </div>
              </div>
            </div>
          )}
        </article>

        <article className="rounded-xl border border-[#26344B] bg-[#111B2E] p-5">
          <div className="mb-5 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#F59E0B]" />
            <div>
              <h2 className="font-display text-base font-semibold text-white">SLA Health</h2>
              <p className="text-sm text-slate-400">Current response target performance</p>
            </div>
          </div>
          {!operationalDataAvailable || !analytics ? (
            <EmptyPanel />
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-[#17243A] p-4">
                <div className="text-sm text-slate-400">Compliance</div>
                <div
                  className={`mt-1 font-display text-2xl font-semibold ${
                    analytics.slaComplianceRate < 90 ? 'text-[#F59E0B]' : 'text-[#22C55E]'
                  }`}
                >
                  {analytics.slaComplianceRate}%
                </div>
                <div className="mt-1 text-sm text-slate-500">
                  {analytics.totalComplaints} complaints in selected period
                </div>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Overdue</span>
                <span className="font-mono text-[#EF4444]">{analytics.overdueSlaCount}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">At risk</span>
                <span className="font-mono text-[#F59E0B]">{analytics.atRiskSlaCount}</span>
              </div>
            </div>
          )}
        </article>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
        <article className="rounded-xl border border-[#26344B] bg-[#111B2E] p-5 sm:p-6">
          <div className="mb-5 flex items-center gap-2">
            <Cpu className="h-5 w-5 text-[#8B5CF6]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-white">AI Operations</h2>
              <p className="text-sm text-slate-400">Provider readiness and diagnosis activity</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-[#26344B] bg-[#0D1424] p-4">
              <div className="text-sm text-slate-500">Provider</div>
              <div className="mt-1 font-medium capitalize text-white">
                {health?.aiProvider ?? 'Unavailable'}
              </div>
            </div>
            <div className="rounded-lg border border-[#26344B] bg-[#0D1424] p-4">
              <div className="text-sm text-slate-500">Active model</div>
              <div className="mt-1 break-all font-mono text-sm text-white">
                {health?.model ?? 'Unavailable'}
              </div>
            </div>
            <div className="rounded-lg border border-[#26344B] bg-[#0D1424] p-4 sm:col-span-2">
              <div className="text-sm text-slate-500">API connection status</div>
              <div className="mt-1 inline-flex items-center gap-2 font-medium text-white">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    health?.status === 'ok' && health.aiConfigured
                      ? 'bg-[#22C55E]'
                      : 'bg-[#F59E0B]'
                  }`}
                />
                {health?.status !== 'ok'
                  ? 'Backend unavailable'
                  : health.aiConfigured
                    ? 'Server connected · provider key configured'
                    : 'Provider key not configured'}
              </div>
              <p className="mt-1 text-sm text-slate-500">
                Configuration status only; no live provider call is made from the dashboard.
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              { label: 'Total diagnoses', value: diagnoses?.total },
              { label: 'Successful', value: diagnoses?.successful },
              { label: 'Failed', value: diagnoses?.failed },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-[#17243A] p-3">
                <div className="text-sm text-slate-400">{item.label}</div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
                  {item.value ?? '—'}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-500">
            Diagnosis counts are measured since this server process started.
          </p>
        </article>

        <article className="rounded-xl border border-[#26344B] bg-[#111B2E] p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-[#22D3EE]" />
              <div>
                <h2 className="font-display text-lg font-semibold text-white">Recent Activity</h2>
                <p className="text-sm text-slate-400">Latest recorded support events</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="inline-flex items-center gap-1 text-sm font-medium text-[#22D3EE] hover:text-white"
            >
              View tickets
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          {recentActivities.length === 0 ? (
            <EmptyPanel message="No recent activity recorded" />
          ) : (
            <ol className="space-y-1">
              {recentActivities.map((entry, index) => (
                <li key={entry.id} className="relative">
                  {index < recentActivities.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-[15px] top-9 w-px bg-[#26344B]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectTicket(entry.ticketId)}
                    className="relative flex w-full items-start gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-[#17243A]"
                  >
                    <span className="z-10 mt-0.5 rounded-full border border-[#26344B] bg-[#0D1424] p-1.5 text-[#22D3EE]">
                      <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="truncate text-sm font-medium text-slate-200">
                          {entry.action}
                        </span>
                        <time
                          dateTime={entry.timestamp}
                          className="shrink-0 text-sm text-slate-500"
                        >
                          {formatShortDateTime(entry.timestamp)}
                        </time>
                      </span>
                      <span className="mt-1 block text-sm text-slate-400">
                        {entry.ticketId} · {entry.actor}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </article>
      </section>
    </main>
  );
}
