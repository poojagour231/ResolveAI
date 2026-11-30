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

interface TeamViewProps {
  settings: WorkspaceSettings;
  complaints: ComplaintRecord[];
  onSettingsUpdated: (settings: WorkspaceSettings) => void;
  onWorkspaceRefresh: () => Promise<void>;
  onSelectTicket: (ticketId: string) => void;
}

export function TeamView({
  settings,
  complaints,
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

  return (
    <div className="p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
            Team & Workload Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Manage operator availability status, active department workload, and unassigned queues.
            Availability updates persist and guide suggested agent routing.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-sm font-mono text-slate-500 dark:text-[#94A3B8]">
            Unassigned Open Queue:{' '}
            <strong className="text-[#F59E0B]">{unassignedOpen.length}</strong>
          </div>
          <button
            type="button"
            onClick={() => setAddFormOpen((open) => !open)}
            className="inline-flex items-center gap-2 rounded-md bg-[#8B5CF6] px-3 py-2 text-sm font-medium text-white hover:bg-[#7C3AED]"
          >
            <Plus className="h-4 w-4" />
            Add agent
          </button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-sm text-[#EF4444]">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div role="status" className="rounded border border-[#22C55E]/40 bg-[#22C55E]/10 p-3 text-sm text-[#22C55E]">
          {successMsg}
        </div>
      )}

      {addFormOpen && (
        <form
          onSubmit={(event) => void handleCreateAgent(event)}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-[#26344B] dark:bg-[#111B2E] sm:grid-cols-2 lg:grid-cols-5"
        >
          <label className="space-y-1 text-sm">
            <span className="font-medium">Agent name</span>
            <input
              required
              minLength={2}
              maxLength={80}
              value={agentName}
              onChange={(event) => setAgentName(event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 dark:border-[#26344B] dark:bg-[#080D19]"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Department</span>
            <select
              required
              value={agentDepartment}
              onChange={(event) => setAgentDepartment(event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 dark:border-[#26344B] dark:bg-[#080D19]"
            >
              {settings.departments.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Role</span>
            <select
              value={agentRole}
              onChange={(event) => setAgentRole(event.target.value as AgentOption['role'])}
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 dark:border-[#26344B] dark:bg-[#080D19]"
            >
              <option value="Agent">Agent</option>
              <option value="Manager">Manager</option>
              <option value="Admin">Admin</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Availability</span>
            <select
              value={agentAvailability}
              onChange={(event) =>
                setAgentAvailability(event.target.value as AgentAvailability)
              }
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 dark:border-[#26344B] dark:bg-[#080D19]"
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
              className="w-full rounded-md bg-[#8B5CF6] px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {updatingId === 'new-agent' ? 'Adding…' : 'Create agent'}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold font-display">Department workload</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {departmentWorkload.map((item) => (
            <div
              key={item.department}
              className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#26344B] dark:bg-[#111B2E]"
            >
              <h3 className="truncate text-sm font-medium">{item.department}</h3>
              <div className="mt-3 flex items-end justify-between gap-2">
                <div>
                  <div className="font-mono text-2xl font-semibold tabular-nums">{item.open}</div>
                  <div className="text-sm text-slate-500 dark:text-[#94A3B8]">open tickets</div>
                </div>
                <div className="text-right text-sm text-slate-500 dark:text-[#94A3B8]">
                  <div>{item.total} total</div>
                  <div className={item.critical > 0 ? 'text-[#EF4444]' : ''}>
                    {item.critical} critical
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Roster Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5 content-start">
          {agentStats.map(({ agent, openCount, resolvedCount, avgResMinutes }) => {
            const selected = activeStat?.agent.id === agent.id;
            return (
              <div
                key={agent.id}
                onClick={() => setSelectedAgentId(agent.id)}
                className={`rounded-lg border p-4 space-y-3 cursor-pointer transition-colors bg-white dark:bg-[#111B2E] ${
                  selected
                    ? 'border-[#8B5CF6]'
                    : 'border-slate-200 dark:border-[#26344B] hover:border-slate-400 dark:hover:border-slate-500'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      {agent.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      {agent.role} · {agent.department}
                    </div>
                  </div>
                  <AvailabilityBadge availability={agent.availability} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                  <div className="rounded bg-slate-50 dark:bg-[#17243A] p-2">
                    <div className="text-[10px] text-slate-500">Active Open</div>
                    <div className="font-mono font-semibold text-[#F59E0B]">{openCount}</div>
                  </div>
                  <div className="rounded bg-slate-50 dark:bg-[#17243A] p-2">
                    <div className="text-[10px] text-slate-500">Resolved</div>
                    <div className="font-mono font-semibold text-[#22C55E]">{resolvedCount}</div>
                  </div>
                  <div className="rounded bg-slate-50 dark:bg-[#17243A] p-2">
                    <div className="text-[10px] text-slate-500">Avg Time</div>
                    <div className="font-mono font-semibold">
                      {avgResMinutes === null ? '—' : formatDuration(avgResMinutes)}
                    </div>
                  </div>
                </div>

                <div
                  className="pt-2 border-t border-slate-200 dark:border-[#26344B] flex items-center justify-between gap-2 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] text-slate-500">Availability</span>
                  <select
                    disabled={updatingId === agent.id}
                    value={agent.availability}
                    onChange={(e) =>
                      void handleAvailabilityChange(agent, e.target.value as AgentAvailability)
                    }
                    className="rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2 py-1 text-xs"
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
            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Users className="w-4 h-4 text-[#22D3EE]" />
                {activeStat.agent.name}&apos;s Assigned Tickets ({activeStat.assigned.length})
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  disabled={settings.agents.length <= 1}
                  className="ml-auto inline-flex items-center gap-1 rounded-md border border-[#EF4444]/40 px-2 py-1 text-xs font-medium text-[#EF4444] hover:bg-[#EF4444]/10 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label={`Remove ${activeStat.agent.name} from team`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove agent
                </button>
              </div>
              {activeStat.assigned.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No tickets assigned to {activeStat.agent.name} yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#26344B] max-h-72 overflow-y-auto">
                  {activeStat.assigned.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTicket(t.id)}
                      className="w-full text-left py-2.5 hover:text-[#8B5CF6] space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[#22D3EE]">{t.id}</span>
                        <div className="flex items-center gap-1.5">
                          <UrgencyBadge urgency={t.finalUrgency} />
                          <StatusBadge status={t.status} />
                        </div>
                      </div>
                      <div className="font-medium truncate">{t.title}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-3">
            <div className="text-sm font-semibold text-[#F59E0B]">
              Unassigned Open Tickets ({unassignedOpen.length})
            </div>
            {unassignedOpen.length === 0 ? (
              <p className="text-xs text-slate-500">All open tickets have assigned owners.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#26344B] max-h-60 overflow-y-auto">
                {unassignedOpen.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTicket(t.id)}
                    className="w-full text-left py-2.5 space-y-1 text-xs hover:text-[#8B5CF6]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[#22D3EE]">{t.id}</span>
                      <span className="text-[11px] text-slate-400">
                        Suggested: {t.suggestedAgent}
                      </span>
                    </div>
                    <div className="font-medium truncate">{t.title}</div>
                  </button>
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
