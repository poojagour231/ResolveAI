import { useEffect, useState } from 'react';
import { ChevronDown, Download, Loader2 } from 'lucide-react';
import { AnalyticsSummary, COMPLAINT_CATEGORIES, WorkspaceSettings } from '../types';
import { api } from '../api/client';
import { formatDuration } from '../utils/sla';
import { useToast } from './ui/Primitives';
import { InfoTip } from './ui/InfoTip';

interface AnalyticsViewProps {
  settings: WorkspaceSettings;
  complaintsCount: number;
  onSelectTicket: (ticketId: string) => void;
}

const FILTER_INPUT_CLS =
  'rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1C1C1E] px-2.5 py-1.5 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors';

const URGENCY_BAR_COLORS: Record<string, string> = {
  Critical: '#E85D68',
  High: '#D97706',
  Medium: '#171717',
  Low: '#9CA3AF',
};

export function AnalyticsView({
  settings,
  complaintsCount,
  onSelectTicket,
}: AnalyticsViewProps) {
  const { pushToast } = useToast();
  const [includeDemo, setIncludeDemo] = useState(true);
  const [category, setCategory] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getAnalytics({ includeDemo, category, dateFrom, dateTo })
      .then((res) => {
        if (active) setAnalytics(res.analytics);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [includeDemo, category, dateFrom, dateTo, complaintsCount]);

  const exportUrl = `/api/export/csv?includeDemo=${includeDemo}&category=${encodeURIComponent(
    category
  )}${dateFrom ? `&dateFrom=${encodeURIComponent(dateFrom)}` : ''}${
    dateTo ? `&dateTo=${encodeURIComponent(dateTo)}` : ''
  }`;

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await api.downloadCsv(exportUrl, 'resolveai-analytics.csv');
      pushToast({ type: 'success', title: 'CSV exported', message: 'Filtered analytics exported.' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Export failed',
        message: err instanceof Error ? err.message : 'Unable to export CSV.',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5]">
            Analytics &amp; Business Intelligence
          </h1>
          <p className="text-[13px] text-[#6B7280] dark:text-[#A3A3A3] mt-0.5">
            Track resolution progress, common complaint categories, priorities, and team timing
            across your saved support tickets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExportCsv()}
          disabled={exporting}
          className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
        >
          {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          Export Filtered CSV
        </button>
      </div>

      {/* Filters */}
      <div className="surface-card p-4 flex flex-wrap items-center gap-3 text-xs">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter analytics by category"
          className={FILTER_INPUT_CLS}
        >
          <option value="All">All Categories</option>
          {COMPLAINT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <span className="text-[#737373] dark:text-[#9CA3AF]">From:</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={FILTER_INPUT_CLS}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[#737373] dark:text-[#9CA3AF]">To:</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={FILTER_INPUT_CLS}
          />
        </div>

        <label className="sm:ml-auto flex items-center gap-2 cursor-pointer select-none text-[#525252] dark:text-[#A3A3A3]">
          <input
            type="checkbox"
            checked={includeDemo}
            onChange={(e) => setIncludeDemo(e.target.checked)}
            className="rounded border-[#D1D5DB] dark:border-[#3A3A3E] accent-[#E85D68]"
          />
          Include Demo Samples
        </label>
      </div>

      {loading || !analytics ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#737373] dark:text-[#9CA3AF]">
          <Loader2 className="w-4 h-4 animate-spin text-[#C4454F]" />
          Computing BI metrics...
        </div>
      ) : (
        <>
          {/* Summary BI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
            <div className="surface-card p-4">
              <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF] inline-flex items-center gap-1">
                Resolution Rate
                <InfoTip text="Percentage of all complaints in this view that have been confirmed resolved." />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#15803D] dark:text-[#4ADE80] mt-1.5">
                {analytics.totalComplaints === 0
                  ? '0%'
                  : `${Math.round(
                      (analytics.resolvedComplaints / analytics.totalComplaints) * 100
                    )}%`}
              </div>
              <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF] mt-1 font-mono tabular-nums">
                {analytics.resolvedComplaints} / {analytics.totalComplaints} resolved
              </div>
            </div>

            <div className="surface-card p-4">
              <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF] inline-flex items-center gap-1">
                On-Time (SLA)
                <InfoTip text="Share of complaints that stayed within the expected resolution time target." />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5] mt-1.5">
                {analytics.slaComplianceRate}%
              </div>
              <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF] mt-1 font-mono tabular-nums">
                {analytics.overdueSlaCount} overdue ({analytics.slaBreachRate}%)
              </div>
            </div>

            <div className="surface-card p-4">
              <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF] inline-flex items-center gap-1">
                First Response
                <InfoTip text="Average time from when a complaint arrived until an agent first reviewed or responded to it." />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5] mt-1.5">
                {analytics.avgFirstResponseMinutes === null
                  ? '—'
                  : formatDuration(analytics.avgFirstResponseMinutes)}
              </div>
              <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF] mt-1">
                Average wait time
              </div>
            </div>

            <div className="surface-card p-4">
              <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF] inline-flex items-center gap-1">
                Resolution Time
                <InfoTip text="Average total time from ticket creation until it was marked resolved." />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5] mt-1.5">
                {analytics.avgResolutionMinutes === null
                  ? '—'
                  : formatDuration(analytics.avgResolutionMinutes)}
              </div>
              <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF] mt-1">
                Start to finished
              </div>
            </div>

            <div className="surface-card p-4">
              <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF] inline-flex items-center gap-1">
                Escalation Rate
                <InfoTip text="Percentage of complaints sent to a senior team or supervisor for review." />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#B45309] dark:text-[#FBBF24] mt-1.5">
                {analytics.escalationRate}%
              </div>
              <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF] mt-1 font-mono tabular-nums">
                {analytics.escalatedComplaints} escalated
              </div>
            </div>

            <div className="surface-card p-4">
              <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF] inline-flex items-center gap-1">
                Reopened Rate
                <InfoTip align="right" text="Percentage of complaints that were marked resolved and later reopened." />
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-[#C4454F] mt-1.5">
                {analytics.reopenRate}%
              </div>
              <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF] mt-1 font-mono tabular-nums">
                {analytics.reopenedComplaints} reopened
              </div>
            </div>
          </div>

          {/* Visual Charts Row: Category-wise Analysis + Priority Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="surface-card rounded-xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  Category-wise Analysis
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Complaint volume distribution across operational categories
                </p>
              </div>
              {analytics.totalComplaints === 0 ? (
                <p className="text-xs text-[#6B7280] py-6">No complaints match these filters.</p>
              ) : (
                <div className="space-y-3">
                  {analytics.byCategory.map((item) => {
                    const maxCat = Math.max(1, ...analytics.byCategory.map((c) => c.count));
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#252525] dark:text-[#F5F5F5]">
                            {item.label}
                          </span>
                          <span className="font-mono tabular-nums text-[#6B7280]">
                            {item.count} ({item.percentage}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#F4F4F5] dark:bg-[#242427] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#171717] dark:bg-[#F5F5F5] transition-all duration-300"
                            style={{ width: `${(item.count / maxCat) * 100}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="surface-card rounded-xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  Priority Distribution
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Active and closed ticket share by assigned urgency level
                </p>
              </div>
              {analytics.totalComplaints === 0 ? (
                <p className="text-xs text-[#6B7280] py-6">No complaints match these filters.</p>
              ) : (
                <div className="space-y-4">
                  <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-[#F4F4F5] dark:bg-[#242427]">
                    {analytics.byUrgency
                      .filter((u) => u.count > 0)
                      .map((u) => (
                        <div
                          key={u.label}
                          style={{
                            width: `${(u.count / analytics.totalComplaints) * 100}%`,
                            backgroundColor: URGENCY_BAR_COLORS[u.label] ?? '#9CA3AF',
                          }}
                          title={`${u.label}: ${u.count} (${u.percentage}%)`}
                        />
                      ))}
                  </div>
                  <div className="space-y-2.5">
                    {analytics.byUrgency.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between text-xs border-b border-[#F4F4F5] dark:border-[#242427] pb-2 last:border-0 last:pb-0"
                      >
                        <span className="inline-flex items-center gap-2 font-medium text-[#252525] dark:text-[#F5F5F5]">
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: URGENCY_BAR_COLORS[item.label] ?? '#9CA3AF' }}
                          />
                          {item.label}
                        </span>
                        <span className="font-mono tabular-nums text-[#6B7280]">
                          {item.count} · {item.percentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Department Table */}
            <div className="surface-card p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
                Department Performance Breakdown
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] dark:border-[#29292B] text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF]">
                      <th className="py-2.5 pr-2">Department</th>
                      <th className="py-2.5 px-2 text-right">Total</th>
                      <th className="py-2.5 px-2 text-right">Open</th>
                      <th className="py-2.5 px-2 text-right">Resolved</th>
                      <th className="py-2.5 px-2 text-right">Escalated</th>
                      <th className="py-2.5 pl-2 text-right">Avg Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#29292B]">
                    {analytics.byDepartment.map((d) => (
                      <tr key={d.label} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E1E20]">
                        <td className="py-2.5 pr-2 font-medium text-[#252525] dark:text-[#F5F5F5]">
                          {d.label}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#252525] dark:text-[#F5F5F5]">
                          {d.count}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                          {d.open}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#15803D] dark:text-[#4ADE80]">
                          {d.resolved}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#C4454F]">
                          {d.escalated}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#737373] dark:text-[#9CA3AF]">
                          {d.avgResolutionMinutes === null
                            ? '—'
                            : formatDuration(d.avgResolutionMinutes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Agent Workload */}
            <div className="surface-card p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
                Agent Workload & Resolution Throughput
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] dark:border-[#29292B] text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF]">
                      <th className="py-2.5 pr-2">Agent</th>
                      <th className="py-2.5 px-2">Department</th>
                      <th className="py-2.5 px-2 text-right">Open</th>
                      <th className="py-2.5 px-2 text-right">Resolved</th>
                      <th className="py-2.5 pl-2 text-right">Avg Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#29292B]">
                    {analytics.byAgent.map((a) => (
                      <tr key={a.agent} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1E1E20]">
                        <td className="py-2.5 pr-2 font-medium text-[#252525] dark:text-[#F5F5F5]">
                          {a.agent}
                        </td>
                        <td className="py-2.5 px-2 text-[#525252] dark:text-[#A3A3A3]">
                          {a.department}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                          {a.open}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#15803D] dark:text-[#4ADE80]">
                          {a.resolved}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#737373] dark:text-[#9CA3AF]">
                          {a.avgResolutionMinutes === null
                            ? '—'
                            : formatDuration(a.avgResolutionMinutes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Recurring Issue Clusters + Metric Formulas */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="surface-card p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
                Recurring Complaint Patterns
              </h2>
              {analytics.recurringPatterns.length === 0 ? (
                <p className="text-xs text-[#737373] dark:text-[#9CA3AF]">
                  No recurring patterns recorded yet.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {analytics.recurringPatterns.map((p, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-[#E5E7EB] dark:border-[#29292B] bg-[#F9FAFB] dark:bg-[#1E1E20] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#C4454F]">
                          {p.category}
                        </div>
                        <div className="font-medium text-[#252525] dark:text-[#F5F5F5] truncate">
                          {p.pattern}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          {p.sampleTicketIds.map((id) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onSelectTicket(id)}
                              className="font-mono text-[11px] font-medium text-[#C4454F] hover:underline cursor-pointer"
                            >
                              {id}
                            </button>
                          ))}
                        </div>
                      </div>
                      <span className="font-display font-bold text-lg tabular-nums text-[#252525] dark:text-[#F5F5F5] shrink-0">
                        {p.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <details className="surface-card rounded-xl p-5 group">
              <summary className="list-none flex items-center justify-between cursor-pointer font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
                <span>Metric Calculation Methodology</span>
                <ChevronDown className="w-4 h-4 text-[#6B7280] transition-transform group-open:rotate-180" />
              </summary>
              <div className="space-y-2.5 text-xs text-[#6B7280] dark:text-[#A3A3A3] pt-4 mt-3 border-t border-[#E5E7EB] dark:border-[#29292B]">
                {Object.entries(analytics.metricDefinitions).map(([k, desc]) => (
                  <div
                    key={k}
                    className="border-b border-[#E5E7EB] dark:border-[#29292B] pb-2.5 last:border-0"
                  >
                    <span className="font-mono text-[11px] font-semibold text-[#C4454F] mr-2">
                      {k}:
                    </span>
                    <span>{desc}</span>
                  </div>
                ))}
                <div className="text-[11px] font-mono text-[#6B7280] dark:text-[#9CA3AF] pt-1">
                  Workspace SLA Targets: Critical {settings.slaPoliciesMinutes.Critical}m · High{' '}
                  {settings.slaPoliciesMinutes.High}m · Medium {settings.slaPoliciesMinutes.Medium}m
                  · Low {settings.slaPoliciesMinutes.Low}m.
                </div>
              </div>
            </details>
          </div>
        </>
      )}
    </div>
  );
}
