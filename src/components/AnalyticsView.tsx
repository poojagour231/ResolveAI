import { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { AnalyticsSummary, COMPLAINT_CATEGORIES, WorkspaceSettings } from '../types';
import { api } from '../api/client';
import { formatDuration } from '../utils/sla';

interface AnalyticsViewProps {
  settings: WorkspaceSettings;
  complaintsCount: number;
  onSelectTicket: (ticketId: string) => void;
}

export function AnalyticsView({
  settings,
  complaintsCount,
  onSelectTicket,
}: AnalyticsViewProps) {
  const [includeDemo, setIncludeDemo] = useState(true);
  const [category, setCategory] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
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

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
            Analytics & Business Intelligence
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Transparent resolution metrics, SLA compliance, AI vs human outcomes, and workload
            telemetry calculated strictly from persisted tickets.
          </p>
        </div>
        <a
          href={exportUrl}
          className="px-3.5 py-2 rounded-md bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-medium flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          Export Filtered CSV
        </a>
      </div>

      {/* Filters */}
      <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 flex flex-wrap items-center gap-3 text-xs">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 text-xs"
        >
          <option value="All">All Categories</option>
          {COMPLAINT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">From:</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1 text-xs"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">To:</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1 text-xs"
          />
        </div>

        <label className="ml-auto flex items-center gap-2 cursor-pointer text-slate-600 dark:text-[#94A3B8]">
          <input
            type="checkbox"
            checked={includeDemo}
            onChange={(e) => setIncludeDemo(e.target.checked)}
            className="rounded border-slate-400 dark:border-[#26344B] text-[#8B5CF6]"
          />
          Include Demo Samples
        </label>
      </div>

      {loading || !analytics ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#8B5CF6]" />
          Computing BI metrics...
        </div>
      ) : (
        <>
          {/* Summary BI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Resolution Rate</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-[#22C55E] mt-1">
                {analytics.totalComplaints === 0
                  ? '0%'
                  : `${Math.round(
                      (analytics.resolvedComplaints / analytics.totalComplaints) * 100
                    )}%`}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {analytics.resolvedComplaints} / {analytics.totalComplaints} resolved
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">SLA Compliance</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-[#22D3EE] mt-1">
                {analytics.slaComplianceRate}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {analytics.overdueSlaCount} breached ({analytics.slaBreachRate}%)
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Avg First Response</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1">
                {analytics.avgFirstResponseMinutes === null
                  ? '—'
                  : formatDuration(analytics.avgFirstResponseMinutes)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Draft review or resolve</div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Avg Resolution Time</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1">
                {analytics.avgResolutionMinutes === null
                  ? '—'
                  : formatDuration(analytics.avgResolutionMinutes)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Created to resolved</div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Escalation Rate</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-[#F59E0B] mt-1">
                {analytics.escalationRate}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {analytics.escalatedComplaints} flagged
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Reopened Rate</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-[#EF4444] mt-1">
                {analytics.reopenRate}%
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {analytics.reopenedComplaints} reopened
              </div>
            </div>
          </div>

          {/* Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Department Table */}
            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-3">
              <h2 className="text-sm font-semibold">Department Performance Breakdown</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#26344B] text-left text-[11px] text-slate-500">
                      <th className="py-2 pr-2">Department</th>
                      <th className="py-2 px-2 text-right">Total</th>
                      <th className="py-2 px-2 text-right">Open</th>
                      <th className="py-2 px-2 text-right">Resolved</th>
                      <th className="py-2 px-2 text-right">Escalated</th>
                      <th className="py-2 pl-2 text-right">Avg Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#26344B]">
                    {analytics.byDepartment.map((d) => (
                      <tr key={d.label}>
                        <td className="py-2 pr-2 font-medium">{d.label}</td>
                        <td className="py-2 px-2 text-right font-mono">{d.count}</td>
                        <td className="py-2 px-2 text-right font-mono text-[#F59E0B]">{d.open}</td>
                        <td className="py-2 px-2 text-right font-mono text-[#22C55E]">
                          {d.resolved}
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-[#EF4444]">
                          {d.escalated}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono text-slate-500">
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
            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-3">
              <h2 className="text-sm font-semibold">Agent Workload & Resolution Throughput</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#26344B] text-left text-[11px] text-slate-500">
                      <th className="py-2 pr-2">Agent</th>
                      <th className="py-2 px-2">Department</th>
                      <th className="py-2 px-2 text-right">Open</th>
                      <th className="py-2 px-2 text-right">Resolved</th>
                      <th className="py-2 pl-2 text-right">Avg Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#26344B]">
                    {analytics.byAgent.map((a) => (
                      <tr key={a.agent}>
                        <td className="py-2 pr-2 font-medium">{a.agent}</td>
                        <td className="py-2 px-2 text-slate-500">{a.department}</td>
                        <td className="py-2 px-2 text-right font-mono text-[#F59E0B]">{a.open}</td>
                        <td className="py-2 px-2 text-right font-mono text-[#22C55E]">
                          {a.resolved}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono text-slate-500">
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
            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-3">
              <h2 className="text-sm font-semibold">Recurring Complaint Patterns</h2>
              {analytics.recurringPatterns.length === 0 ? (
                <p className="text-xs text-slate-500">No recurring patterns recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {analytics.recurringPatterns.map((p, i) => (
                    <div
                      key={i}
                      className="rounded border border-slate-200 dark:border-[#26344B] bg-slate-50 dark:bg-[#17243A] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#8B5CF6]">{p.category}</div>
                        <div className="font-medium truncate">{p.pattern}</div>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {p.sampleTicketIds.map((id) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onSelectTicket(id)}
                              className="font-mono text-[11px] text-[#22D3EE] hover:underline"
                            >
                              {id}
                            </button>
                          ))}
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-sm shrink-0">{p.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-3">
              <h2 className="text-sm font-semibold">Metric Calculation Methodology</h2>
              <div className="space-y-2 text-xs text-slate-600 dark:text-[#94A3B8]">
                {Object.entries(analytics.metricDefinitions).map(([k, desc]) => (
                  <div
                    key={k}
                    className="border-b border-slate-200 dark:border-[#26344B] pb-2 last:border-0"
                  >
                    <span className="font-mono text-[11px] text-[#22D3EE] mr-2">{k}:</span>
                    <span>{desc}</span>
                  </div>
                ))}
                <div className="text-[11px] text-slate-500 pt-1">
                  Workspace SLA Targets: Critical {settings.slaPoliciesMinutes.Critical}m · High{' '}
                  {settings.slaPoliciesMinutes.High}m · Medium {settings.slaPoliciesMinutes.Medium}m
                  · Low {settings.slaPoliciesMinutes.Low}m.
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
