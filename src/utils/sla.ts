import { ComplaintRecord, SlaEvaluation, UrgencyLevel } from '../types';

export function evaluateSla(
  complaint: Pick<
    ComplaintRecord,
    'finalUrgency' | 'status' | 'createdAt' | 'resolvedAt'
  > & { slaStartAt?: string },
  policiesMinutes: Record<UrgencyLevel, number>,
  nowMs: number = Date.now()
): SlaEvaluation {
  const targetMinutes = Math.max(1, policiesMinutes[complaint.finalUrgency] ?? 240);
  const startIso = complaint.slaStartAt || complaint.createdAt;
  const startMsRaw = new Date(startIso).getTime();
  const createdMs = Number.isFinite(startMsRaw)
    ? startMsRaw
    : new Date(complaint.createdAt).getTime();
  const slaStartAt = new Date(createdMs).toISOString();
  const targetMs = createdMs + targetMinutes * 60_000;
  const targetAt = new Date(targetMs).toISOString();

  if (complaint.status === 'Resolved') {
    const resolvedMs = complaint.resolvedAt ? new Date(complaint.resolvedAt).getTime() : nowMs;
    const elapsedMinutes = Math.max(0, Math.round((resolvedMs - createdMs) / 60_000));
    const withinSla = elapsedMinutes <= targetMinutes;
    return {
      slaStartAt,
      targetMinutes,
      targetAt,
      elapsedMinutes,
      remainingMinutes: Math.max(0, targetMinutes - elapsedMinutes),
      status: 'Resolved',
      label: withinSla ? 'Within SLA' : `Resolved (${formatDuration(elapsedMinutes - targetMinutes)} late)`,
    };
  }

  const elapsedMinutes = Math.max(0, Math.round((nowMs - createdMs) / 60_000));
  const remainingMinutes = Math.round((targetMs - nowMs) / 60_000);

  if (remainingMinutes <= 0) {
    return {
      slaStartAt,
      targetMinutes,
      targetAt,
      elapsedMinutes,
      remainingMinutes,
      status: 'Breached',
      label: `Breached by ${formatDurationLong(Math.abs(remainingMinutes))}`,
    };
  }

  const ratioRemaining = remainingMinutes / targetMinutes;
  if (ratioRemaining <= 0.25 || remainingMinutes <= 15) {
    return {
      slaStartAt,
      targetMinutes,
      targetAt,
      elapsedMinutes,
      remainingMinutes,
      status: 'At Risk',
      label: `${formatDurationLong(remainingMinutes)} remaining`,
    };
  }

  return {
    slaStartAt,
    targetMinutes,
    targetAt,
    elapsedMinutes,
    remainingMinutes,
    status: 'On Track',
    label: `${formatDurationLong(remainingMinutes)} remaining`,
  };
}

export function formatDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export function formatDurationLong(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 1) return 'less than 1 minute';
  if (mins === 1) return '1 minute';
  if (mins < 60) return `${mins} minutes`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    const hLabel = hours === 1 ? '1 hour' : `${hours} hours`;
    if (remMins === 0) return hLabel;
    const mLabel = remMins === 1 ? '1 minute' : `${remMins} minutes`;
    return hours >= 4 ? hLabel : `${hLabel} ${mLabel}`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  const dLabel = days === 1 ? '1 day' : `${days} days`;
  if (remHours === 0) return dLabel;
  const hLabel = remHours === 1 ? '1 hour' : `${remHours} hours`;
  return `${dLabel} ${hLabel}`;
}
