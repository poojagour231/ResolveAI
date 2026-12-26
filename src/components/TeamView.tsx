import { FormEvent, useMemo, useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import {
  AGENT_AVAILABILITIES,
  AgentAvailability,
  AgentOption,
  ComplaintRecord,
  WorkspaceSettings,
} from '../types';
import { ApiError, api } from '../api/client';
import { formatDuration } from '../utils/sla';
import { AvailabilityBadge, StatusBadge, UrgencyBadge } from './StatusVisuals';
import { ConfirmModal, useToast } from './ui/Primitives';
import { InfoTip } from './ui/InfoTip';

interface TeamViewProps {
  settings: WorkspaceSettings;
  complaints: ComplaintRecord[];
  currentActor: string;
  onSettingsUpdated: (settings: WorkspaceSettings) => void;
  onWorkspaceRefresh: () => Promise<void>;
  onSelectTicket: (ticketId: string) => void;
}

const INPUT_CLS =
  'w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#141416] px-3 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors';

export function TeamView({
  settings,
  complaints,
  currentActor,
  onSettingsUpdated,
  onWorkspaceRefresh,
  onSelectTicket,
}: TeamViewProps) {
  const { pushToast } = useToast();
  const [selectedAgentId, setSelectedAgentId] = useState<string>(
    settings.agents[0]?.id ?? ''
  );
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [agentName, setAgentName] = useState('');
  const [agentDepartment, setAgentDepartment] = useState(settings.departments[0] ?? '');
  const [agentRole, setAgentRole] = useState<AgentOption['role']>('Agent');
  const [agentAvailability, setAgentAvailability] = useState<AgentAvailability>('Available');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingAgent, setDeletingAgent] = useState(false);

  const agentStats = useMemo(() => {
    return settings.agents.map((ag) => {
      const assigned = complaints.filter((c) => c.assignedAgent === ag.name);
      const open = assigned.filter((c) => c.status !== 'Resolved');
      const resolved = assigned.filter((c) => c.status === 'Resolved');
      const resTimes = resolved
        .filter((c) => c.resolvedAt)
        .map((c) =>
          Math.max(
            0,
            Math.round(
              (new Date(c.resolvedAt!).getTime() - new Date(c.createdAt).getTime()) / 60_000
            )
          )
        );
      const avgRes =
        resTimes.length === 0
          ? null
          : Math.round(resTimes.reduce((s, v) => s + v, 0) / resTimes.length);

      return {
        agent: ag,
        assigned,
        openCount: open.length,
        resolvedCount: resolved.length,
        avgResMinutes: avgRes,
      };
    });
  }, [settings.agents, complaints]);

  const activeStat =
    agentStats.find((s) => s.agent.id === selectedAgentId) ?? agentStats[0] ?? null;

  const unassignedOpen = useMemo(
    () => complaints.filter((c) => c.status !== 'Resolved' && c.assignedAgent === 'Unassigned'),
    [complaints]
  );

  const departmentWorkload = useMemo(
    () =>
      settings.departments.map((department) => {
        const tickets = complaints.filter((complaint) => complaint.assignedDepartment === department);
        const openTickets = tickets.filter((ticket) => ticket.status !== 'Resolved');
        return {
          department,
          total: tickets.length,
          open: openTickets.length,
          critical: openTickets.filter((ticket) => ticket.finalUrgency === 'Critical').length,
        };
      }),
    [complaints, settings.departments]
  );

  const handleAvailabilityChange = async (
    agent: AgentOption,
    availability: AgentAvailability
  ) => {
    setUpdatingId(agent.id);
    setErrorMsg(null);
    try {
      const res = await api.updateAgentAvailability(agent.id, { availability });
      onSettingsUpdated(res.settings);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to update availability.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCreateAgent = async (event: FormEvent) => {
    event.preventDefault();
    const name = agentName.trim();
    if (name.length < 2 || !settings.departments.includes(agentDepartment)) {
      setErrorMsg('Enter a valid agent name and choose a configured department.');
      return;
    }

    setUpdatingId('new-agent');
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const result = await api.createAgent({
        name,
        department: agentDepartment,
        role: agentRole,
        availability: agentAvailability,
      });
      onSettingsUpdated(result.settings);
      setSelectedAgentId(result.agent.id);
      setAgentName('');
      setAddFormOpen(false);
      setSuccessMsg(`${result.agent.name} was added to the team.`);
      pushToast({
        type: 'success',
        title: 'Agent added',
        message: `${result.agent.name} is now on the team.`,
      });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to add this team member.';
      setErrorMsg(message);
      pushToast({ type: 'error', title: 'Unable to add agent', message });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteAgent = async () => {
    if (!activeStat) return;
    setDeletingAgent(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const result = await api.deleteAgent(activeStat.agent.id);
      onSettingsUpdated(result.settings);
      setSelectedAgentId(result.agents[0]?.id ?? '');
      setDeleteConfirmOpen(false);
      await onWorkspaceRefresh();
      setSuccessMsg(`${activeStat.agent.name} was removed from the team.`);
      pushToast({
        type: 'success',
        title: 'Agent removed',
        message: `${activeStat.agent.name} was removed from the roster.`,
      });
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to remove this team member.';
      setErrorMsg(message);
      pushToast({ type: 'error', title: 'Unable to remove agent', message });
    } finally {
      setDeletingAgent(false);
    }
  };

  const handleAssignUnassigned = async (ticketId: string, agentName: string) => {
    if (!agentName || agentName === 'Unassigned') return;
    setUpdatingId(ticketId);
    setErrorMsg(null);
    try {
      await api.updateComplaint(ticketId, {
        assignedAgent: agentName,
        actor: currentActor,
      });
      await onWorkspaceRefresh();
      pushToast({
        type: 'success',
        title: 'Ticket assigned',
        message: `${ticketId} assigned to ${agentName}.`,
      });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to assign ticket.';
      setErrorMsg(message);
      pushToast({ type: 'error', title: 'Assignment failed', message });
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-2">
            Team &amp; Workload Management
            <InfoTip text="Workload is the number of open complaints currently assigned to a team member or department." />
          </h1>
          <p className="text-[13px] text-[#525252] dark:text-[#A3A3A3] mt-0.5">
            See who is available, how many open complaints each person handles, and assign
            unassigned tickets directly.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs font-mono text-[#525252] dark:text-[#A3A3A3]">
            Unassigned Open Queue:{' '}
            <strong className="tabular-nums text-[#B45309] dark:text-[#FBBF24]">
              {unassignedOpen.length}
            </strong>
          </div>
          <button
            type="button"
            onClick={() => setAddFormOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D68] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D94C58] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add agent
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-[#F07878]/35 bg-[#F07878]/8 p-3 text-xs text-[#C4454F]"
        >
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div
          role="status"
          className="rounded-lg border border-[#15803D]/35 bg-[#15803D]/10 p-3 text-xs text-[#15803D] dark:text-[#4ADE80]"
        >
          {successMsg}
        </div>
      )}

      {addFormOpen && (
        <form
          onSubmit={(event) => void handleCreateAgent(event)}
          className="surface-card grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5"
        >
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#252525] dark:text-[#F5F5F5]">Agent name</span>
            <input
              required
              minLength={2}
              maxLength={80}
              value={agentName}
              onChange={(event) => setAgentName(event.target.value)}
              placeholder="e.g., Alex Rivera"
              className={INPUT_CLS}
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#252525] dark:text-[#F5F5F5]">Department</span>
            <select
              required
              value={agentDepartment}
              onChange={(event) => setAgentDepartment(event.target.value)}
              className={INPUT_CLS}
            >
              {settings.departments.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#252525] dark:text-[#F5F5F5]">Role</span>
            <select
              value={agentRole}
              onChange={(event) => setAgentRole(event.target.value as AgentOption['role'])}
              className={INPUT_CLS}
            >
              <option value="Agent">Agent</option>
              <option value="Manager">Manager</option>
              <option value="Admin">Admin</option>
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#252525] dark:text-[#F5F5F5]">Availability</span>
            <select
              value={agentAvailability}
              onChange={(event) =>
                setAgentAvailability(event.target.value as AgentAvailability)
              }
              className={INPUT_CLS}
            >
              {AGENT_AVAILABILITIES.map((availability) => (
                <option key={availability} value={availability}>
                  {availability}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={updatingId === 'new-agent'}
              className="w-full rounded-lg bg-[#E85D68] hover:bg-[#D94C58] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 transition-colors cursor-pointer"
            >
              {updatingId === 'new-agent' ? 'Adding…' : 'Create agent'}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-3">
        <h2 className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
          Department workload
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {departmentWorkload.map((item) => (
            <div key={item.department} className="surface-card p-4">
              <h3 className="truncate text-xs font-semibold text-[#525252] dark:text-[#A3A3A3]">
                {item.department}
              </h3>
              <div className="mt-2.5 flex items-end justify-between gap-2">
                <div>
                  <div className="font-display text-2xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5]">
                    {item.open}
                  </div>
                  <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF]">open tickets</div>
                </div>
                <div className="text-right text-[11px] font-mono tabular-nums text-[#737373] dark:text-[#9CA3AF]">
                  <div>{item.total} total</div>
                  <div className={item.critical > 0 ? 'text-[#C4454F] font-semibold' : ''}>
                    {item.critical} critical
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Roster Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5 content-start">
          {agentStats.map(({ agent, openCount, resolvedCount, avgResMinutes }) => {
            const selected = activeStat?.agent.id === agent.id;
            return (
              <div
                key={agent.id}
                onClick={() => setSelectedAgentId(agent.id)}
                className={`surface-card p-4 space-y-3 cursor-pointer transition-all ${
                  selected
                    ? 'border-[#F07878] ring-1 ring-[#F07878]/25'
                    : 'hover:border-[#9CA3AF] dark:hover:border-[#404045]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-sm font-semibold text-[#252525] dark:text-[#F5F5F5]">
                      {agent.name}
                    </div>
                    <div className="text-xs text-[#737373] dark:text-[#9CA3AF]">
                      {agent.role} · {agent.department}
                    </div>
                  </div>
                  <AvailabilityBadge availability={agent.availability} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs pt-0.5">
                  <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-2.5">
                    <div className="text-[10px] uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF]">
                      Open
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24] mt-0.5">
                      {openCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-2.5">
                    <div className="text-[10px] uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF]">
                      Resolved
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums text-[#15803D] dark:text-[#4ADE80] mt-0.5">
                      {resolvedCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-2.5">
                    <div className="text-[10px] uppercase tracking-[0.04em] text-[#737373] dark:text-[#9CA3AF]">
                      Avg Time
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums text-[#252525] dark:text-[#F5F5F5] mt-0.5">
                      {avgResMinutes === null ? '—' : formatDuration(avgResMinutes)}
                    </div>
                  </div>
                </div>

                <div
                  className="pt-2.5 border-t border-[#E5E7EB] dark:border-[#29292B] flex items-center justify-between gap-2 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] text-[#737373] dark:text-[#9CA3AF]">
                    Availability
                  </span>
                  <select
                    disabled={updatingId === agent.id}
                    value={agent.availability}
                    aria-label={`${agent.name} availability`}
                    onChange={(e) =>
                      void handleAvailabilityChange(agent, e.target.value as AgentAvailability)
                    }
                    className="rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1C1C1E] px-2.5 py-1 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:border-[#F07878]"
                  >
                    {AGENT_AVAILABILITIES.map((av) => (
                      <option key={av} value={av}>
                        {av}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Agent Queue + Unassigned Queue */}
        <div className="lg:col-span-5 space-y-4">
          {activeStat && (
            <div className="surface-card p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2 font-display text-sm font-semibold text-[#252525] dark:text-[#F5F5F5]">
                <Users className="w-4 h-4 text-[#C4454F]" />
                <span>
                  {activeStat.agent.name}&apos;s Assigned Tickets ({activeStat.assigned.length})
                </span>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  disabled={settings.agents.length <= 1}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#F07878]/35 px-2.5 py-1 text-xs font-medium text-[#C4454F] hover:bg-[#F07878]/10 disabled:cursor-not-allowed disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                  aria-label={`Remove ${activeStat.agent.name} from team`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove agent
                </button>
              </div>
              {activeStat.assigned.length === 0 ? (
                <p className="text-xs text-[#737373] dark:text-[#9CA3AF] py-4 text-center">
                  No tickets assigned to {activeStat.agent.name} yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E5E7EB] dark:divide-[#29292B] max-h-72 overflow-y-auto">
                  {activeStat.assigned.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTicket(t.id)}
                      className="w-full text-left py-2.5 hover:text-[#E85D68] space-y-1 text-xs transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#C4454F]">{t.id}</span>
                        <div className="flex items-center gap-2">
                          <UrgencyBadge urgency={t.finalUrgency} />
                          <span className="text-[#D1D5DB] dark:text-[#404045]">·</span>
                          <StatusBadge status={t.status} />
                        </div>
                      </div>
                      <div className="font-medium text-[#252525] dark:text-[#F5F5F5] truncate">
                        {t.title}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="surface-card p-5 space-y-3">
            <div className="font-display text-sm font-semibold text-[#B45309] dark:text-[#FBBF24]">
              Unassigned Open Tickets ({unassignedOpen.length})
            </div>
            {unassignedOpen.length === 0 ? (
              <p className="text-xs text-[#737373] dark:text-[#9CA3AF]">
                All open tickets have assigned owners.
              </p>
            ) : (
              <div className="divide-y divide-[#E5E7EB] dark:divide-[#29292B] max-h-72 overflow-y-auto">
                {unassignedOpen.map((t) => (
                  <div key={t.id} className="py-3 space-y-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectTicket(t.id)}
                      className="w-full text-left space-y-0.5 hover:text-[#E85D68] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#C4454F]">{t.id}</span>
                        <span className="text-[11px] text-[#737373] dark:text-[#9CA3AF]">
                          Suggested: {t.suggestedAgent}
                        </span>
                      </div>
                      <div className="font-medium text-[#252525] dark:text-[#F5F5F5] truncate">
                        {t.title}
                      </div>
                    </button>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Assign ${t.id} to team member`}
                        defaultValue=""
                        disabled={updatingId === t.id}
                        onChange={(e) => void handleAssignUnassigned(t.id, e.target.value)}
                        className="flex-1 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1C1C1E] px-2.5 py-1.5 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:border-[#F07878]"
                      >
                        <option value="" disabled>
                          Assign to...
                        </option>
                        {settings.agents.map((ag) => (
                          <option key={ag.id} value={ag.name}>
                            {ag.name} ({ag.availability})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={deleteConfirmOpen}
        title="Remove team member?"
        description={`Remove ${activeStat?.agent.name ?? 'this agent'} from the roster? Their open ticket assignments will be cleared and recorded in the activity timeline.`}
        confirmLabel="Remove agent"
        loading={deletingAgent}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={() => void handleDeleteAgent()}
      />
    </div>
  );
}
