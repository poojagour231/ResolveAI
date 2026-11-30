import { useMemo, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import {
  COMPLAINT_CATEGORIES,
  ComplaintRecord,
  ESCALATION_STATUSES,
  TICKET_STATUSES,
  URGENCY_LEVELS,
  WorkspaceSettings,
} from '../types';
import { evaluateSla } from '../utils/sla';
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

export function AllComplaintsView({
  complaints,
  settings,
  globalSearch,
  onSelectTicket,
  onNavigateToAnalyze,
}: AllComplaintsViewProps) {
  const [search, setSearch] = useState(globalSearch);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [urgencyFilter, setUrgencyFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [escalationFilter, setEscalationFilter] = useState('All');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [includeDemo, setIncludeDemo] = useState(true);

  const effectiveQuery = (search || globalSearch).trim().toLowerCase();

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
    <div className="p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
            All Support Tickets
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Complete operations ledger with separated lifecycle status, escalation status, SLA
            countdown, and resolution tracking.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <a
            href={`/api/export/csv?includeDemo=${includeDemo}&category=${encodeURIComponent(
              categoryFilter
            )}`}
            className="px-3 py-2 rounded-md border border-slate-300 dark:border-[#26344B] bg-white dark:bg-[#111B2E] hover:bg-slate-50 dark:hover:bg-[#17243A] text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
          <button
            type="button"
            onClick={onNavigateToAnalyze}
            className="px-3.5 py-2 rounded-md bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Diagnose New Problem
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="relative md:col-span-2 lg:col-span-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, title, customer..."
              className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 text-xs"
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
            className="rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 text-xs"
          >
            <option value="All">All Urgencies</option>
            {URGENCY_LEVELS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 text-xs"
          >
            <option value="All">All Lifecycle Statuses</option>
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={escalationFilter}
            onChange={(e) => setEscalationFilter(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 text-xs"
          >
            <option value="All">All Escalation States</option>
            {ESCALATION_STATUSES.map((es) => (
              <option key={es} value={es}>
                Escalation: {es}
              </option>
            ))}
          </select>

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 text-xs"
          >
            <option value="All">All Departments</option>
            {settings.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
          <span>
            Showing <strong className="font-mono text-slate-900 dark:text-[#F8FAFC]">{filtered.length}</strong> of{' '}
            {complaints.length} tickets
          </span>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
              className="rounded border-slate-400 dark:border-[#26344B] text-[#8B5CF6]"
            />
            Show demo samples
          </label>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#26344B] bg-slate-50 dark:bg-[#17243A] text-left text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                <th className="py-2.5 px-4">Ticket</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Urgency</th>
                <th className="py-2.5 px-3">Lifecycle</th>
                <th className="py-2.5 px-3">Escalation</th>
                <th className="py-2.5 px-3">Department / Agent</th>
                <th className="py-2.5 px-3">SLA</th>
                <th className="py-2.5 px-4 text-right">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#26344B]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No matching tickets found.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const sla = evaluateSla(c, settings.slaPoliciesMinutes);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelectTicket(c.id)}
                      className="hover:bg-slate-50 dark:hover:bg-[#17243A]/70 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 max-w-[280px]">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[#0284C7] dark:text-[#22D3EE] font-medium">
                            {c.id}
                          </span>
                          {c.isDemo && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#26344B] text-slate-600 dark:text-[#94A3B8]">
                              Demo
                            </span>
                          )}
                        </div>
                        <div className="font-medium text-slate-900 dark:text-[#F8FAFC] truncate mt-0.5">
                          {c.title}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800 dark:text-[#F8FAFC]">
                          {c.customer.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] font-mono">
                          {c.customer.orderId || c.customer.email || c.channel}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-[#F8FAFC]">{c.category}</td>
                      <td className="py-3 px-3">
                        <UrgencyBadge urgency={c.finalUrgency} />
                      </td>
                      <td className="py-3 px-3">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="py-3 px-3">
                        {c.escalationStatus === 'None' ? (
                          <span className="text-slate-400">None</span>
                        ) : (
                          <EscalationBadge status={c.escalationStatus} />
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-800 dark:text-[#F8FAFC]">
                          {c.assignedDepartment}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {c.assignedAgent === 'Unassigned' ? (
                            <span className="text-[#F59E0B]">
                              Unassigned (Sug: {c.suggestedAgent})
                            </span>
                          ) : (
                            c.assignedAgent
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <SlaPill sla={sla} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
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
