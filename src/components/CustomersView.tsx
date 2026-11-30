import { useMemo, useState } from 'react';
import { Mail, Search, Users } from 'lucide-react';
import { ComplaintRecord, CustomerProfileSummary } from '../types';
import { StatusBadge, UrgencyBadge, formatShortDateTime } from './StatusVisuals';

interface CustomersViewProps {
  customers: CustomerProfileSummary[];
  complaints: ComplaintRecord[];
  onSelectTicket: (ticketId: string) => void;
}

export function CustomersView({
  customers,
  complaints,
  onSelectTicket,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.orderIds.some((o) => o.toLowerCase().includes(q))
    );
  }, [customers, search]);

  const activeCustomer = useMemo(() => {
    if (selectedKey) {
      const found = filtered.find((c) => c.customerKey === selectedKey);
      if (found) return found;
    }
    return filtered[0] ?? null;
  }, [selectedKey, filtered]);

  const customerTickets = useMemo(() => {
    if (!activeCustomer) return [];
    const set = new Set(activeCustomer.ticketIds);
    return complaints.filter((c) => set.has(c.id));
  }, [activeCustomer, complaints]);

  return (
    <div className="p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
            Customer Directory
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Consolidated customer profiles computed from persisted complaint records, order IDs,
            and unresolved history.
          </p>
        </div>
        <div className="relative w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or order ID..."
            className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-white dark:bg-[#111B2E] pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-10 text-center space-y-2">
          <Users className="w-7 h-7 text-[#8B5CF6] mx-auto" />
          <div className="text-sm font-semibold">No customer records found</div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Customer profiles appear automatically as complaints are logged.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Customer List */}
          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] divide-y divide-slate-200 dark:divide-[#26344B] max-h-[70vh] overflow-y-auto">
            {filtered.map((cust) => {
              const selected = activeCustomer?.customerKey === cust.customerKey;
              return (
                <button
                  key={cust.customerKey}
                  type="button"
                  onClick={() => setSelectedKey(cust.customerKey)}
                  className={`w-full text-left p-4 space-y-1 transition-colors ${
                    selected
                      ? 'bg-[#8B5CF6]/10'
                      : 'hover:bg-slate-50 dark:hover:bg-[#17243A]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      {cust.name}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      {cust.totalTickets} ticket(s)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    {cust.email || 'No email provided'}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] pt-1">
                    <span
                      className={
                        cust.unresolvedTickets > 0 ? 'text-[#F59E0B] font-medium' : 'text-[#22C55E]'
                      }
                    >
                      {cust.unresolvedTickets} unresolved
                    </span>
                    {cust.orderIds.length > 0 && (
                      <span className="font-mono text-[#22D3EE]">
                        Orders: {cust.orderIds.join(', ')}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Profile Inspector */}
          {activeCustomer && (
            <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-[#26344B] pb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {activeCustomer.name}
                  </h2>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
                    <Mail className="w-3.5 h-3.5" />
                    {activeCustomer.email || 'No email on record'}
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-500 font-mono">
                  Last Contact: {formatShortDateTime(activeCustomer.lastContactAt)}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3">
                  <div className="text-[11px] text-slate-500">Total Tickets</div>
                  <div className="text-lg font-mono font-semibold mt-0.5">
                    {activeCustomer.totalTickets}
                  </div>
                </div>
                <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3">
                  <div className="text-[11px] text-slate-500">Unresolved</div>
                  <div className="text-lg font-mono font-semibold text-[#F59E0B] mt-0.5">
                    {activeCustomer.unresolvedTickets}
                  </div>
                </div>
                <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3">
                  <div className="text-[11px] text-slate-500">Resolved</div>
                  <div className="text-lg font-mono font-semibold text-[#22C55E] mt-0.5">
                    {activeCustomer.resolvedTickets}
                  </div>
                </div>
                <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3">
                  <div className="text-[11px] text-slate-500">Escalated</div>
                  <div className="text-lg font-mono font-semibold text-[#EF4444] mt-0.5">
                    {activeCustomer.escalatedCount}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold">Complaint & Order History</div>
                <div className="divide-y divide-slate-200 dark:divide-[#26344B] border border-slate-200 dark:border-[#26344B] rounded-md">
                  {customerTickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTicket(t.id)}
                      className="w-full text-left p-3 hover:bg-slate-50 dark:hover:bg-[#17243A] flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[#22D3EE] font-semibold">{t.id}</span>
                          <UrgencyBadge urgency={t.finalUrgency} />
                          <StatusBadge status={t.status} />
                        </div>
                        <div className="font-medium text-slate-900 dark:text-[#F8FAFC] truncate">
                          {t.title}
                        </div>
                      </div>
                      <div className="text-right font-mono text-[11px] text-slate-500">
                        {t.customer.orderId ? `#${t.customer.orderId}` : t.category}
                        <div>{formatShortDateTime(t.createdAt)}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
