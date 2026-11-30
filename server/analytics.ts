import {
  AgentWorkloadRow,
  AnalyticsSummary,
  COMPLAINT_CATEGORIES,
  ComplaintCategory,
  ComplaintRecord,
  CustomerProfileSummary,
  DepartmentPerformanceRow,
  TICKET_STATUSES,
  URGENCY_LEVELS,
  WorkspaceSettings,
} from '../src/types';
import { evaluateSla } from '../src/utils/sla';
import { tokenizeNormalized } from './duplicateEngine';

export interface AnalyticsFilterOptions {
  includeDemo?: boolean;
  category?: string;
  urgency?: string;
  status?: string;
  escalationStatus?: string;
  department?: string;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function filterComplaintsForAnalytics(
  complaints: ComplaintRecord[],
  options: AnalyticsFilterOptions
): ComplaintRecord[] {
  const query = (options.q ?? '').trim().toLowerCase();
  return complaints.filter((c) => {
    if (!options.includeDemo && c.isDemo) return false;
    if (options.category && options.category !== 'All' && c.category !== options.category) {
      return false;
    }
    if (options.urgency && options.urgency !== 'All' && c.finalUrgency !== options.urgency) {
      return false;
    }
    if (options.status && options.status !== 'All' && c.status !== options.status) {
      return false;
    }
    if (
      options.escalationStatus &&
      options.escalationStatus !== 'All' &&
      c.escalationStatus !== options.escalationStatus
    ) {
      return false;
    }
    if (
      options.department &&
      options.department !== 'All' &&
      c.assignedDepartment !== options.department
    ) {
      return false;
    }
    if (query) {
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
      if (!hay.includes(query)) return false;
    }
    const createdMs = new Date(c.createdAt).getTime();
    if (options.dateFrom) {
      const fromMs = new Date(`${options.dateFrom}T00:00:00.000Z`).getTime();
      if (Number.isFinite(fromMs) && createdMs < fromMs) return false;
    }
    if (options.dateTo) {
      const toMs = new Date(`${options.dateTo}T23:59:59.999Z`).getTime();
      if (Number.isFinite(toMs) && createdMs > toMs) return false;
    }
    return true;
  });
}

function getIsoWeekLabel(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate.slice(0, 10);
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeAnalytics(
  allComplaints: ComplaintRecord[],
  settings: WorkspaceSettings,
  options: AnalyticsFilterOptions = {}
): AnalyticsSummary {
  const demoCount = allComplaints.filter((c) => c.isDemo).length;
  const liveCount = allComplaints.length - demoCount;
  const filtered = filterComplaintsForAnalytics(allComplaints, options);
  const total = filtered.length;
  const nowMs = Date.now();

  let openComplaints = 0;
  let criticalComplaints = 0;
  let highPriorityComplaints = 0;
  let resolvedComplaints = 0;
  let reopenedComplaints = 0;
  let aiAssistedResolutions = 0;
  let humanAssistedResolutions = 0;
  let escalatedComplaints = 0;
  let overdueSlaCount = 0;
  let atRiskSlaCount = 0;

  const firstResponseSamples: number[] = [];
  const resolutionSamples: number[] = [];

  const categoryCounts = new Map<string, number>();
  for (const cat of settings.categories) categoryCounts.set(cat, 0);
  for (const cat of COMPLAINT_CATEGORIES) {
    if (!categoryCounts.has(cat)) categoryCounts.set(cat, 0);
  }

  const urgencyCounts = new Map<(typeof URGENCY_LEVELS)[number], number>(
    URGENCY_LEVELS.map((u) => [u, 0])
  );
  const statusCounts = new Map<(typeof TICKET_STATUSES)[number], number>(
    TICKET_STATUSES.map((s) => [s, 0])
  );

  const deptBuckets = new Map<
    string,
    { count: number; resolved: number; open: number; escalated: number; resSamples: number[] }
  >();
  for (const dept of settings.departments) {
    deptBuckets.set(dept, { count: 0, resolved: 0, open: 0, escalated: 0, resSamples: [] });
  }

  const agentBuckets = new Map<
    string,
    {
      department: string;
      availability: WorkspaceSettings['agents'][number]['availability'];
      total: number;
      open: number;
      resolved: number;
      escalated: number;
      resSamples: number[];
    }
  >();
  for (const ag of settings.agents) {
    agentBuckets.set(ag.name, {
      department: ag.department,
      availability: ag.availability ?? 'Available',
      total: 0,
      open: 0,
      resolved: 0,
      escalated: 0,
      resSamples: [],
    });
  }

  const trendByDay = new Map<
    string,
    { count: number; criticalOrHigh: number; resolved: number; open: number }
  >();
  const trendByWeek = new Map<string, { count: number; resolved: number; open: number }>();

  for (const c of filtered) {
    const isResolved = c.status === 'Resolved';
    const isEscalated = c.escalationRequired || (c.escalationStatus && c.escalationStatus !== 'None');
    let ticketResMins: number | null = null;

    if (isResolved) {
      resolvedComplaints += 1;
      if (c.resolutionPlan?.resolutionType === 'AI-Assisted') {
        aiAssistedResolutions += 1;
      } else {
        humanAssistedResolutions += 1;
      }
      if (c.resolvedAt) {
        ticketResMins = Math.max(
          0,
          Math.round((new Date(c.resolvedAt).getTime() - new Date(c.createdAt).getTime()) / 60_000)
        );
        resolutionSamples.push(ticketResMins);
      }
    } else {
      openComplaints += 1;
    }

    if (c.status === 'Reopened' || (c.reopenedCount ?? 0) > 0) {
      reopenedComplaints += 1;
    }

    if (c.firstRespondedAt) {
      const frMins = Math.max(
        0,
        Math.round(
          (new Date(c.firstRespondedAt).getTime() - new Date(c.createdAt).getTime()) / 60_000
        )
      );
      firstResponseSamples.push(frMins);
    }

    if (c.finalUrgency === 'Critical') criticalComplaints += 1;
    if (c.finalUrgency === 'High') highPriorityComplaints += 1;
    if (isEscalated) escalatedComplaints += 1;

    const sla = evaluateSla(c, settings.slaPoliciesMinutes, nowMs);
    if (sla.status === 'Breached') overdueSlaCount += 1;
    if (sla.status === 'At Risk') atRiskSlaCount += 1;

    categoryCounts.set(c.category, (categoryCounts.get(c.category) ?? 0) + 1);
    urgencyCounts.set(c.finalUrgency, (urgencyCounts.get(c.finalUrgency) ?? 0) + 1);
    statusCounts.set(c.status, (statusCounts.get(c.status) ?? 0) + 1);

    const deptEntry = deptBuckets.get(c.assignedDepartment) ?? {
      count: 0,
      resolved: 0,
      open: 0,
      escalated: 0,
      resSamples: [],
    };
    deptEntry.count += 1;
    if (isResolved) {
      deptEntry.resolved += 1;
      if (ticketResMins !== null) deptEntry.resSamples.push(ticketResMins);
    } else {
      deptEntry.open += 1;
    }
    if (isEscalated) deptEntry.escalated += 1;
    deptBuckets.set(c.assignedDepartment, deptEntry);

    const agentName = c.assignedAgent || 'Unassigned';
    const agEntry = agentBuckets.get(agentName) ?? {
      department: agentName === 'Unassigned' ? 'Queue' : c.assignedDepartment,
      availability: 'Available',
      total: 0,
      open: 0,
      resolved: 0,
      escalated: 0,
      resSamples: [],
    };
    agEntry.total += 1;
    if (isResolved) {
      agEntry.resolved += 1;
      if (ticketResMins !== null) agEntry.resSamples.push(ticketResMins);
    } else {
      agEntry.open += 1;
    }
    if (isEscalated) agEntry.escalated += 1;
    agentBuckets.set(agentName, agEntry);

    const dayKey = c.createdAt.slice(0, 10);
    const prevDay = trendByDay.get(dayKey) ?? {
      count: 0,
      criticalOrHigh: 0,
      resolved: 0,
      open: 0,
    };
    prevDay.count += 1;
    if (c.finalUrgency === 'Critical' || c.finalUrgency === 'High') {
      prevDay.criticalOrHigh += 1;
    }
    if (isResolved) prevDay.resolved += 1;
    else prevDay.open += 1;
    trendByDay.set(dayKey, prevDay);

    const weekKey = getIsoWeekLabel(c.createdAt);
    const prevWeek = trendByWeek.get(weekKey) ?? { count: 0, resolved: 0, open: 0 };
    prevWeek.count += 1;
    if (isResolved) prevWeek.resolved += 1;
    else prevWeek.open += 1;
    trendByWeek.set(weekKey, prevWeek);
  }

  const pct = (n: number, denom = total) => (denom === 0 ? 0 : Math.round((n / denom) * 100));
  const avg = (arr: number[]) =>
    arr.length === 0 ? null : Math.round(arr.reduce((sum, v) => sum + v, 0) / arr.length);

  const byCategory = Array.from(categoryCounts.entries())
    .map(([label, count]) => ({ label, count, percentage: pct(count) }))
    .sort((a, b) => b.count - a.count);

  const byUrgency = URGENCY_LEVELS.map((label) => {
    const count = urgencyCounts.get(label) ?? 0;
    return { label, count, percentage: pct(count) };
  });

  const byStatus = TICKET_STATUSES.map((label) => {
    const count = statusCounts.get(label) ?? 0;
    return { label, count, percentage: pct(count) };
  });

  const byDepartment: DepartmentPerformanceRow[] = Array.from(deptBuckets.entries())
    .map(([label, val]) => ({
      label,
      count: val.count,
      resolved: val.resolved,
      open: val.open,
      escalated: val.escalated,
      avgResolutionMinutes: avg(val.resSamples),
    }))
    .filter((d) => d.count > 0 || settings.departments.includes(d.label))
    .sort((a, b) => b.count - a.count);

  const byAgent: AgentWorkloadRow[] = Array.from(agentBuckets.entries())
    .map(([agent, val]) => ({
      agent,
      department: val.department,
      availability: val.availability,
      total: val.total,
      open: val.open,
      resolved: val.resolved,
      escalated: val.escalated,
      avgResolutionMinutes: avg(val.resSamples),
    }))
    .sort((a, b) => b.open - a.open || b.total - a.total);

  const trendsOverTime = Array.from(trendByDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, val]) => ({
      date,
      count: val.count,
      criticalOrHigh: val.criticalOrHigh,
      resolved: val.resolved,
      open: val.open,
    }));

  const weeklyTrends = Array.from(trendByWeek.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([week, val]) => ({
      week,
      count: val.count,
      resolved: val.resolved,
      open: val.open,
    }));

  const patternBuckets = new Map<
    string,
    { category: ComplaintCategory; pattern: string; ticketIds: string[] }
  >();
  for (const c of filtered) {
    const keyIssue = c.keyIssues[0] || c.title;
    const tokens = tokenizeNormalized(keyIssue).slice(0, 2);
    const clusterKey = `${c.category}::${tokens.join(' ') || c.category.toLowerCase()}`;
    const existing = patternBuckets.get(clusterKey);
    if (existing) {
      existing.ticketIds.push(c.id);
    } else {
      patternBuckets.set(clusterKey, {
        category: c.category,
        pattern: keyIssue,
        ticketIds: [c.id],
      });
    }
  }

  const recurringPatterns = Array.from(patternBuckets.values())
    .filter((b) => b.ticketIds.length >= 1)
    .sort((a, b) => b.ticketIds.length - a.ticketIds.length)
    .slice(0, 6)
    .map((b) => ({
      pattern: b.pattern,
      category: b.category,
      count: b.ticketIds.length,
      sampleTicketIds: b.ticketIds.slice(0, 4),
    }));

  const slaBreachRate = pct(overdueSlaCount);
  const slaComplianceRate = total === 0 ? 100 : Math.max(0, 100 - slaBreachRate);

  return {
    totalComplaints: total,
    openComplaints,
    criticalComplaints,
    highPriorityComplaints,
    resolvedComplaints,
    reopenedComplaints,
    reopenRate: pct(reopenedComplaints),
    aiAssistedResolutions,
    humanAssistedResolutions,
    aiAssistedResolutionRate: pct(aiAssistedResolutions, resolvedComplaints),
    escalatedComplaints,
    escalationRate: pct(escalatedComplaints),
    overdueSlaCount,
    atRiskSlaCount,
    slaComplianceRate,
    slaBreachRate,
    avgFirstResponseMinutes: avg(firstResponseSamples),
    avgResolutionMinutes: avg(resolutionSamples),
    byCategory,
    byUrgency,
    byStatus,
    byDepartment,
    byAgent,
    trendsOverTime,
    weeklyTrends,
    recurringPatterns,
    metricDefinitions: {
      avgResolutionTime: 'Mean minutes from ticket createdAt to resolvedAt across resolved tickets.',
      avgFirstResponseTime:
        'Mean minutes from createdAt to firstRespondedAt (draft reviewed or status resolved).',
      slaBreachRate:
        'Percentage of unresolved tickets whose elapsed time from slaStartAt exceeds urgency SLA target.',
      aiAssistedResolutionRate:
        'Share of resolved tickets confirmed resolved via AI troubleshooting guidance.',
      reopenRate:
        'Percentage of filtered tickets currently in Reopened status or previously reopened.',
    },
    demoCount,
    liveCount,
  };
}

export function buildCustomerDirectory(complaints: ComplaintRecord[]): CustomerProfileSummary[] {
  const map = new Map<string, CustomerProfileSummary & { lastMs: number }>();

  for (const c of complaints) {
    const email = (c.customer.email || '').trim().toLowerCase();
    const name = (c.customer.name || 'Anonymous Customer').trim();
    const key = email || `name:${name.toLowerCase()}`;
    const contactMs = new Date(c.originalContactAt || c.createdAt).getTime();

    const existing = map.get(key);
    const isResolved = c.status === 'Resolved';
    const isCriticalOrHigh = c.finalUrgency === 'Critical' || c.finalUrgency === 'High';
    const isEscalated = c.escalationRequired || c.escalationStatus !== 'None';

    if (!existing) {
      map.set(key, {
        customerKey: key,
        name,
        email: c.customer.email || '',
        totalTickets: 1,
        openTickets: isResolved ? 0 : 1,
        unresolvedTickets: isResolved ? 0 : 1,
        resolvedTickets: isResolved ? 1 : 0,
        criticalOrHighCount: isCriticalOrHigh ? 1 : 0,
        escalatedCount: isEscalated ? 1 : 0,
        orderIds: c.customer.orderId ? [c.customer.orderId] : [],
        lastContactAt: c.originalContactAt || c.createdAt,
        latestTicketId: c.id,
        ticketIds: [c.id],
        lastMs: contactMs,
      });
    } else {
      existing.totalTickets += 1;
      if (isResolved) existing.resolvedTickets += 1;
      else {
        existing.openTickets += 1;
        existing.unresolvedTickets += 1;
      }
      if (isCriticalOrHigh) existing.criticalOrHighCount += 1;
      if (isEscalated) existing.escalatedCount += 1;
      if (c.customer.orderId && !existing.orderIds.includes(c.customer.orderId)) {
        existing.orderIds.push(c.customer.orderId);
      }
      existing.ticketIds.push(c.id);
      if (contactMs > existing.lastMs) {
        existing.lastMs = contactMs;
        existing.lastContactAt = c.originalContactAt || c.createdAt;
        existing.latestTicketId = c.id;
      }
    }
  }

  return Array.from(map.values())
    .map(({ lastMs: _lastMs, ...rest }) => rest)
    .sort((a, b) => b.unresolvedTickets - a.unresolvedTickets || b.totalTickets - a.totalTickets);
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildComplaintsCsv(
  complaints: ComplaintRecord[],
  settings: WorkspaceSettings
): string {
  const headers = [
    'Ticket ID',
    'Record Type',
    'Title',
    'Customer Name',
    'Customer Email',
    'Order ID',
    'Channel',
    'Category',
    'AI Urgency',
    'Final Urgency',
    'Sentiment',
    'Lifecycle Status',
    'Escalation Status',
    'Assigned Department',
    'Assigned Agent',
    'Suggested Agent',
    'Escalation Required',
    'Escalation Reason',
    'Solution Classification',
    'Resolution Type',
    'SLA Status',
    'Recommended Action',
    'Original Contact At',
    'SLA Start At',
    'Created At',
    'Updated At',
    'Resolved At',
  ];

  const rows = complaints.map((c) => {
    const sla = evaluateSla(c, settings.slaPoliciesMinutes);
    return [
      c.id,
      c.isDemo ? 'Demo Sample' : 'Live Ticket',
      c.title,
      c.customer.name,
      c.customer.email,
      c.customer.orderId,
      c.channel,
      c.category,
      c.aiUrgency,
      c.finalUrgency,
      c.sentiment,
      c.status,
      c.escalationStatus,
      c.assignedDepartment,
      c.assignedAgent,
      c.suggestedAgent,
      c.escalationRequired ? 'Yes' : 'No',
      c.escalationReason ?? '',
      c.resolutionPlan?.solutionClassification ?? '',
      c.resolutionPlan?.resolutionType ?? '',
      `${sla.status} (${sla.label})`,
      c.recommendedAction,
      c.originalContactAt,
      c.slaStartAt,
      c.createdAt,
      c.updatedAt,
      c.resolvedAt ?? '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}
