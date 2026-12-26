import { useMemo, useState } from 'react';
import { Download, Loader2, Plus, Search } from 'lucide-react';
import {
  COMPLAINT_CATEGORIES,
  ComplaintRecord,
  ESCALATION_STATUSES,
  TICKET_STATUSES,
  URGENCY_LEVELS,
  WorkspaceSettings,
} from '../types';
import { api } from '../api/client';
import { evaluateSla } from '../utils/sla';
import { useToast } from './ui/Primitives';
import { InfoTip } from './ui/InfoTip';
import {
  EscalationBadge,
  SlaPill,
  StatusBadge,
  UrgencyBadge,
  formatShortDateTime,
} from './StatusVisuals';

interface AllComplaintsViewProps {
  complaints: ComplaintRecord[];
  settings: WorkspaceSettings;
  globalSearch: string;
  onSelectTicket: (ticketId: string) => void;
  onNavigateToAnalyze: () => void;
}

const FILTER_SELECT_CLS =
  'w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1C1C1E] px-2.5 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors';

export function AllComplaintsView({
  complaints,
  settings,
  globalSearch,
  onSelectTicket,
  onNavigateToAnalyze,
}: AllComplaintsViewProps) {
  const { pushToast } = useToast();
  const [search, setSearch] = useState(globalSearch);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [urgencyFilter, setUrgencyFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [escalationFilter, setEscalationFilter] = useState('All');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [includeDemo, setIncludeDemo] = useState(true);
  const [exporting, setExporting] = useState(false);

  const effectiveQuery = (search || globalSearch).trim().toLowerCase();

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const qs = new URLSearchParams();
      qs.set('includeDemo', String(includeDemo));
      if (categoryFilter !== 'All') qs.set('category', categoryFilter);
      if (urgencyFilter !== 'All') qs.set('urgency', urgencyFilter);
      if (statusFilter !== 'All') qs.set('status', statusFilter);
      if (escalationFilter !== 'All') qs.set('escalationStatus', escalationFilter);
      if (departmentFilter !== 'All') qs.set('department', departmentFilter);
      if (effectiveQuery) qs.set('q', effectiveQuery);
      await api.downloadCsv(`/api/export/csv?${qs.toString()}`, 'resolveai-complaints.csv');
      pushToast({ type: 'success', title: 'CSV exported', message: 'Filtered tickets downloaded.' });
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

  const filtered = useMemo(() => {
    return complaints.filter((c) => {
      if (!includeDemo && c.isDemo) return false;
      if (categoryFilter !== 'All' && c.category !== categoryFilter) return false;
      if (urgencyFilter !== 'All' && c.finalUrgency !== urgencyFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (escalationFilter !== 'All' && c.escalationStatus !== escalationFilter) return false;
      if (departmentFilter !== 'All' && c.assignedDepartment !== departmentFilter) return false;
      if (effectiveQuery) {
        const hay = [
          c.id,
          c.title,
          c.customer.name,
          c.customer.email,
          c.customer.orderId,
          c.assignedDepartment,
          c.assignedAgent,
          c.category,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }
      return true;
    });
  }, [
    complaints,
    includeDemo,
    categoryFilter,
    urgencyFilter,
    statusFilter,
    escalationFilter,
    departmentFilter,
    effectiveQuery,
  ]);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5]">
            All Support Tickets
          </h1>
          <p className="text-[13px] text-[#525252] dark:text-[#A3A3A3] mt-0.5">
            Search, filter, and open any customer complaint to view its full AI analysis and
            suggested solution.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={exporting}
            className="px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#171717] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] disabled:opacity-60 text-xs font-medium text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Export CSV
          </button>
          <button
            type="button"
            onClick={onNavigateToAnalyze}
            className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New AI Analysis
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="surface-card p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, title, customer..."
              className="w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1C1C1E] pl-9 pr-3 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#66666B] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className={FILTER_SELECT_CLS}
          >
            <option value="All">All Categories</option>
            {COMPLAINT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={urgencyFilter}
            onChange={(e) => setUrgencyFilter(e.target.value)}
            aria-label="Filter by priority"
            className={FILTER_SELECT_CLS}
          >
            <option value="All">All Priorities</option>
            {URGENCY_LEVELS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by ticket status"
            className={FILTER_SELECT_CLS}
          >
            <option value="All">All Statuses</option>
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={escalationFilter}
            onChange={(e) => setEscalationFilter(e.target.value)}
            aria-label="Filter by escalation"
            className={FILTER_SELECT_CLS}
          >
            <option value="All">All Escalations</option>
            {ESCALATION_STATUSES.map((es) => (
              <option key={es} value={es}>
                {es === 'None' ? 'Not escalated' : `Escalated: ${es}`}
              </option>
            ))}
          </select>

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Filter by department"
            className={FILTER_SELECT_CLS}
          >
            <option value="All">All Departments</option>
            {settings.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525252] dark:text-[#A3A3A3]">
          <span>
            Showing{' '}
            <strong className="font-mono tabular-nums text-[#252525] dark:text-[#F5F5F5]">
              {filtered.length}
            </strong>{' '}
            of <span className="font-mono tabular-nums">{complaints.length}</span> tickets
          </span>
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
              className="rounded border-[#D1D5DB] dark:border-[#3A3A3E] accent-[#E85D68]"
            />
            Show demo samples
          </label>
        </div>
      </div>

      {/* Table */}
      <div className="surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#29292B] bg-[#F9FAFB] dark:bg-[#1E1E20] text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF]">
                <th className="py-3 px-4">Ticket ID / Title</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Priority</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Assigned Agent</th>
                <th className="py-3 px-3">
                  <span className="inline-flex items-center gap-1">
                    SLA
                    <InfoTip text="Expected time remaining to resolve this complaint based on its priority." />
                  </span>
                </th>
                <th className="py-3 px-4 text-right">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#29292B]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#737373] dark:text-[#9CA3AF]">
                    No matching support tickets found. Try clearing your filters or run a New AI
                    Analysis.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const sla = evaluateSla(c, settings.slaPoliciesMinutes);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelectTicket(c.id)}
                      className="hover:bg-[#F4F4F5] dark:hover:bg-[#1E1E20] cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-4 max-w-[280px]">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[#C4454F] font-semibold">
                            {c.id}
                          </span>
                          {c.isDemo && (
                            <span className="text-[11px] font-medium text-[#737373] dark:text-[#9CA3AF]">
                              Demo
                            </span>
                          )}
                        </div>
                        <div className="font-medium text-[#252525] dark:text-[#F5F5F5] truncate mt-0.5">
                          {c.title}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-medium text-[#252525] dark:text-[#F5F5F5]">
                          {c.customer.name}
                        </div>
                        <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF] font-mono">
                          {c.customer.orderId || c.customer.email || c.channel}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-[#525252] dark:text-[#D4D4D8] whitespace-nowrap">
                        {c.category}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <UrgencyBadge urgency={c.finalUrgency} />
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <StatusBadge status={c.status} />
                        {c.escalationStatus !== 'None' && (
                          <div className="mt-0.5">
                            <EscalationBadge status={c.escalationStatus} />
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="text-[#252525] dark:text-[#F5F5F5]">
                          {c.assignedAgent === 'Unassigned' ? (
                            <span className="text-[#B45309] dark:text-[#FBBF24]">Unassigned</span>
                          ) : (
                            c.assignedAgent
                          )}
                        </div>
                        <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF]">
                          {c.assignedDepartment}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <SlaPill sla={sla} />
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-[11px] tabular-nums text-[#737373] dark:text-[#9CA3AF] whitespace-nowrap">
                        {formatShortDateTime(c.createdAt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
