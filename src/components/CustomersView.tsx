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
    <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5]">
            Customer Directory
          </h1>
          <p className="text-[13px] text-[#525252] dark:text-[#A3A3A3] mt-0.5">
            Consolidated customer profiles computed from persisted complaint records, order IDs,
            and unresolved history.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or order ID..."
            className="w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#171717] pl-9 pr-3 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#66666B] focus:outline-none focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card p-12 text-center space-y-2.5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#F07878]/10 text-[#C4454F]">
            <Users className="w-6 h-6" />
          </div>
          <div className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
            No customer records found
          </div>
          <p className="text-xs text-[#737373] dark:text-[#9CA3AF]">
            Customer profiles appear automatically as complaints are logged.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Customer List */}
          <div className="lg:col-span-5 surface-card overflow-hidden divide-y divide-[#E5E7EB] dark:divide-[#29292B] max-h-[72vh] overflow-y-auto">
            {filtered.map((cust) => {
              const selected = activeCustomer?.customerKey === cust.customerKey;
              return (
                <button
                  key={cust.customerKey}
                  type="button"
                  onClick={() => setSelectedKey(cust.customerKey)}
                  className={`w-full text-left p-4 space-y-1 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#F07878]/[0.07] dark:bg-[#F07878]/12 shadow-[inset_2px_0_0_#E85D68]'
                      : 'hover:bg-[#F4F4F5] dark:hover:bg-[#1E1E20]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]">
                      {cust.name}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#737373] dark:text-[#9CA3AF]">
                      {cust.totalTickets} ticket(s)
                    </span>
                  </div>
                  <div className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                    {cust.email || 'No email provided'}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] pt-1">
                    <span
                      className={
                        cust.unresolvedTickets > 0
                          ? 'text-[#B45309] dark:text-[#FBBF24] font-medium'
                          : 'text-[#15803D] dark:text-[#4ADE80] font-medium'
                      }
                    >
                      {cust.unresolvedTickets} unresolved
                    </span>
                    {cust.orderIds.length > 0 && (
                      <span className="font-mono text-[#C4454F]">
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
            <div className="lg:col-span-7 surface-card p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E7EB] dark:border-[#29292B] pb-4">
                <div>
                  <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#252525] dark:text-[#F5F5F5]">
                    {activeCustomer.name}
                  </h2>
                  <div className="flex items-center gap-1.5 text-xs text-[#525252] dark:text-[#A3A3A3] mt-1">
                    <Mail className="w-3.5 h-3.5 text-[#737373]" />
                    {activeCustomer.email || 'No email on record'}
                  </div>
                </div>
                <div className="text-right text-[11px] text-[#737373] dark:text-[#9CA3AF] font-mono tabular-nums">
                  Last Contact: {formatShortDateTime(activeCustomer.lastContactAt)}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-3.5">
                  <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF]">Total Tickets</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5] mt-0.5">
                    {activeCustomer.totalTickets}
                  </div>
                </div>
                <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-3.5">
                  <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF]">Unresolved</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-[#B45309] dark:text-[#FBBF24] mt-0.5">
                    {activeCustomer.unresolvedTickets}
                  </div>
                </div>
                <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-3.5">
                  <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF]">Resolved</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-[#15803D] dark:text-[#4ADE80] mt-0.5">
                    {activeCustomer.resolvedTickets}
                  </div>
                </div>
                <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-3.5">
                  <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF]">Escalated</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-[#C4454F] mt-0.5">
                    {activeCustomer.escalatedCount}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="font-display text-sm font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  Complaint & Order History
                </div>
                <div className="divide-y divide-[#E5E7EB] dark:divide-[#29292B] border border-[#E5E7EB] dark:border-[#29292B] rounded-lg overflow-hidden">
                  {customerTickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTicket(t.id)}
                      className="w-full text-left p-3.5 bg-white dark:bg-[#141416] hover:bg-[#F4F4F5] dark:hover:bg-[#1E1E20] flex flex-wrap items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[#C4454F] font-semibold">{t.id}</span>
                          <span className="text-[#D1D5DB] dark:text-[#404045]">·</span>
                          <UrgencyBadge urgency={t.finalUrgency} />
                          <span className="text-[#D1D5DB] dark:text-[#404045]">·</span>
                          <StatusBadge status={t.status} />
                        </div>
                        <div className="font-medium text-[#252525] dark:text-[#F5F5F5] truncate">
                          {t.title}
                        </div>
                      </div>
                      <div className="text-right font-mono text-[11px] tabular-nums text-[#737373] dark:text-[#9CA3AF]">
                        <div>{t.customer.orderId ? `#${t.customer.orderId}` : t.category}</div>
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
