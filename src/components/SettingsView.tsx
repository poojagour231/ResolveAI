import { FormEvent, useState } from 'react';
import { Check, Database, Info, Loader2, RefreshCw, Save, Trash2, Wifi } from 'lucide-react';
import { WorkspaceSettings } from '../types';
import { ApiError, api, HealthResponse } from '../api/client';
import { ConfirmModal, useToast } from './ui/Primitives';
import { InfoTip } from './ui/InfoTip';

interface SettingsViewProps {
  settings: WorkspaceSettings;
  providerHealth: HealthResponse | null;
  demoCount: number;
  liveCount: number;
  onSettingsSaved: (next: WorkspaceSettings) => void;
  onDemoChanged: () => Promise<void>;
}

const INPUT_CLS =
  'w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#141416] px-3 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors';

export function SettingsView({
  settings,
  providerHealth,
  demoCount,
  liveCount,
  onSettingsSaved,
  onDemoChanged,
}: SettingsViewProps) {
  const { pushToast } = useToast();
  const [workspaceName, setWorkspaceName] = useState(settings.workspaceName);
  const [theme, setTheme] = useState<'dark' | 'light'>(settings.theme);
  const [slaCritical, setSlaCritical] = useState(settings.slaPoliciesMinutes.Critical);
  const [slaHigh, setSlaHigh] = useState(settings.slaPoliciesMinutes.High);
  const [slaMedium, setSlaMedium] = useState(settings.slaPoliciesMinutes.Medium);
  const [slaLow, setSlaLow] = useState(settings.slaPoliciesMinutes.Low);
  const [departmentsText, setDepartmentsText] = useState(settings.departments.join('\n'));
  const [categoriesText, setCategoriesText] = useState(settings.categories.join('\n'));

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [refreshingHealth, setRefreshingHealth] = useState(false);
  const [healthInfo, setHealthInfo] = useState(providerHealth);
  const [resetConfirmationOpen, setResetConfirmationOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshProviderHealth = async () => {
    setRefreshingHealth(true);
    setErrorMsg(null);
    try {
      setHealthInfo(await api.health());
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Unable to refresh provider status.';
      setErrorMsg(message);
      pushToast({ type: 'error', title: 'Provider status unavailable', message });
    } finally {
      setRefreshingHealth(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const departments = departmentsText
      .split('\n')
      .map((department) => department.trim())
      .filter(Boolean);
    const categories = categoriesText
      .split('\n')
      .map((category) => category.trim())
      .filter(Boolean);
    const departmentKeys = departments.map((department) => department.toLocaleLowerCase());
    const categoryKeys = categories.map((category) => category.toLocaleLowerCase());
    const slaTargets = [slaCritical, slaHigh, slaMedium, slaLow];

    if (workspaceName.trim().length < 2) {
      setErrorMsg('Workspace name must be at least 2 characters.');
      return;
    }
    if (
      departments.length === 0 ||
      departments.length > 20 ||
      departments.some((department) => department.length > 60) ||
      new Set(departmentKeys).size !== departments.length
    ) {
      setErrorMsg('Enter 1–20 unique departments, each no longer than 60 characters.');
      return;
    }
    if (
      categories.length === 0 ||
      categories.length > 20 ||
      categories.some((category) => category.length > 40) ||
      new Set(categoryKeys).size !== categories.length
    ) {
      setErrorMsg('Enter 1–20 unique categories, each no longer than 40 characters.');
      return;
    }
    if (
      !slaTargets.every(Number.isSafeInteger) ||
      slaCritical < 5 ||
      slaHigh < 10 ||
      slaMedium < 15 ||
      slaLow < 30
    ) {
      setErrorMsg('SLA targets must be whole minutes at or above each priority minimum.');
      return;
    }

    setSaving(true);
    setSavedNotice(false);
    setErrorMsg(null);

    try {
      const nextSettings: WorkspaceSettings = {
        ...settings,
        workspaceName: workspaceName.trim() || settings.workspaceName,
        theme,
        slaPoliciesMinutes: {
          Critical: Math.max(5, Number(slaCritical) || 15),
          High: Math.max(10, Number(slaHigh) || 60),
          Medium: Math.max(15, Number(slaMedium) || 240),
          Low: Math.max(30, Number(slaLow) || 1440),
        },
        departments,
        categories,
      };

      const res = await api.updateSettings(nextSettings);
      onSettingsSaved(res.settings);
      setSavedNotice(true);
      pushToast({ type: 'success', title: 'Settings saved' });
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to save settings.';
      setErrorMsg(message);
      pushToast({ type: 'error', title: 'Settings not saved', message });
    } finally {
      setSaving(false);
    }
  };

  const handleSeedDemo = async () => {
    setDemoLoading(true);
    setErrorMsg(null);
    try {
      await api.seedDemo();
      await onDemoChanged();
      pushToast({ type: 'success', title: 'Sample tickets loaded' });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to seed sample data.';
      setErrorMsg(message);
      pushToast({ type: 'error', title: 'Unable to load samples', message });
    } finally {
      setDemoLoading(false);
    }
  };

  const handleResetDemo = async () => {
    setDemoLoading(true);
    setErrorMsg(null);
    try {
      await api.resetDemo();
      await onDemoChanged();
      setResetConfirmationOpen(false);
      pushToast({ type: 'success', title: 'Sample tickets removed' });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to reset sample data.';
      setErrorMsg(message);
      pushToast({ type: 'error', title: 'Unable to remove samples', message });
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-6 animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5]">
          Workspace Settings
        </h1>
        <p className="text-[13px] text-[#525252] dark:text-[#A3A3A3] mt-0.5">
          Configure SLA policy targets, routing departments, workspace theme, and demo sample data.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-[#F07878]/35 bg-[#F07878]/8 p-3 text-xs text-[#C4454F]"
        >
          {errorMsg}
        </div>
      )}

      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#252525] dark:text-[#F5F5F5]">
            <Wifi className="w-4 h-4 text-[#C4454F]" />
            AI Provider & Persistence
          </div>
          <button
            type="button"
            onClick={() => void refreshProviderHealth()}
            disabled={refreshingHealth}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1E1E20] px-3 py-1.5 text-xs font-medium text-[#252525] dark:text-[#F5F5F5] hover:border-[#F07878] hover:text-[#E85D68] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingHealth ? 'animate-spin' : ''}`} />
            Refresh status
          </button>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-3">
            <dt className="text-[#737373] dark:text-[#9CA3AF]">Provider</dt>
            <dd className="mt-1 font-semibold text-[#252525] dark:text-[#F5F5F5]">OpenRouter</dd>
          </div>
          <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-3">
            <dt className="text-[#737373] dark:text-[#9CA3AF]">Primary model</dt>
            <dd className="mt-1 font-mono text-[#252525] dark:text-[#F5F5F5] break-all">
              {healthInfo?.model || 'Loading status…'}
            </dd>
          </div>
          <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-3">
            <dt className="text-[#737373] dark:text-[#9CA3AF]">Fallback model</dt>
            <dd className="mt-1 font-mono text-[#252525] dark:text-[#F5F5F5] break-all">
              {healthInfo?.fallbackModel || 'Not reported'}
            </dd>
          </div>
          <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-3">
            <dt className="text-[#737373] dark:text-[#9CA3AF]">API configuration</dt>
            <dd
              className={`mt-1 font-semibold ${
                healthInfo?.aiConfigured
                  ? 'text-[#15803D] dark:text-[#4ADE80]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
              }`}
            >
              {healthInfo?.aiConfigured ? 'Server key configured' : 'Server key missing'}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525252] dark:text-[#A3A3A3]">
          <span>
            Persistence:{' '}
            <strong className="text-[#252525] dark:text-[#F5F5F5]">Local file store</strong>
            {healthInfo?.persistenceMode ? ` (${healthInfo.persistenceMode})` : ''}
          </span>
          <span
            className={`font-medium ${
              healthInfo?.status === 'ok'
                ? 'text-[#15803D] dark:text-[#4ADE80]'
                : 'text-[#B45309] dark:text-[#FBBF24]'
            }`}
          >
            {healthInfo?.status === 'ok' ? 'Backend connected' : 'Backend status unavailable'}
          </span>
        </div>
        <p className="text-xs text-[#737373] dark:text-[#9CA3AF] leading-relaxed">
          API credentials remain on the server and are never returned to the browser. Configure
          <code className="mx-1 font-mono text-[#252525] dark:text-[#F5F5F5]">
            OPENROUTER_API_KEY
          </code>
          ,
          <code className="mx-1 font-mono text-[#252525] dark:text-[#F5F5F5]">
            OPENROUTER_MODEL
          </code>
          , and
          <code className="mx-1 font-mono text-[#252525] dark:text-[#F5F5F5]">
            OPENROUTER_FALLBACK_MODEL
          </code>{' '}
          in the server environment.
        </p>
      </section>

      <form onSubmit={handleSave} className="surface-card p-5 space-y-5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="font-medium text-[#252525] dark:text-[#F5F5F5]">
              Workspace Name
            </label>
            <input
              type="text"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              required
              minLength={2}
              className={INPUT_CLS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="font-medium text-[#252525] dark:text-[#F5F5F5]">
              Interface Theme
            </label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
              className={INPUT_CLS}
            >
              <option value="light">Light Workspace</option>
              <option value="dark">Charcoal Dark Mode</option>
            </select>
          </div>
        </div>

        <div className="space-y-2.5 pt-4 border-t border-[#E5E7EB] dark:border-[#29292B]">
          <div className="font-display text-sm font-semibold text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-1.5">
            Expected Resolution Time (SLA) in Minutes
            <InfoTip text="Set how many minutes your team aims to resolve complaints at each priority level." />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#C4454F] mb-1">
                Critical
              </label>
              <input
                type="number"
                min={5}
                step={1}
                value={slaCritical}
                onChange={(e) => setSlaCritical(Number(e.target.value))}
                className={`${INPUT_CLS} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#B45309] dark:text-[#FBBF24] mb-1">
                High
              </label>
              <input
                type="number"
                min={10}
                step={1}
                value={slaHigh}
                onChange={(e) => setSlaHigh(Number(e.target.value))}
                className={`${INPUT_CLS} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#252525] dark:text-[#E5E5E5] mb-1">
                Medium
              </label>
              <input
                type="number"
                min={15}
                step={1}
                value={slaMedium}
                onChange={(e) => setSlaMedium(Number(e.target.value))}
                className={`${INPUT_CLS} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#737373] dark:text-[#9CA3AF] mb-1">
                Low
              </label>
              <input
                type="number"
                min={30}
                step={1}
                value={slaLow}
                onChange={(e) => setSlaLow(Number(e.target.value))}
                className={`${INPUT_CLS} font-mono tabular-nums`}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E5E7EB] dark:border-[#29292B]">
          <div className="space-y-1.5">
            <label className="font-medium text-[#252525] dark:text-[#F5F5F5]">
              Support Departments (one per line)
            </label>
            <textarea
              rows={6}
              value={departmentsText}
              onChange={(e) => setDepartmentsText(e.target.value)}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div className="space-y-1.5">
            <label className="font-medium text-[#252525] dark:text-[#F5F5F5]">
              Complaint Categories (one per line)
            </label>
            <textarea
              rows={6}
              value={categoriesText}
              onChange={(e) => setCategoriesText(e.target.value)}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Configuration
          </button>
          {savedNotice && (
            <span className="text-[#15803D] dark:text-[#4ADE80] inline-flex items-center gap-1 font-medium">
              <Check className="w-3.5 h-3.5" /> Saved
            </span>
          )}
        </div>
      </form>

      {/* Demo Data Controls */}
      <div className="surface-card p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#252525] dark:text-[#F5F5F5]">
          <Database className="w-4 h-4 text-[#C4454F]" />
          Sample Demo Dataset & Storage
        </div>
        <p className="text-[#525252] dark:text-[#A3A3A3]">
          Currently stored:{' '}
          <strong className="font-mono tabular-nums text-[#252525] dark:text-[#F5F5F5]">
            {liveCount}
          </strong>{' '}
          live ticket(s) and{' '}
          <strong className="font-mono tabular-nums text-[#252525] dark:text-[#F5F5F5]">
            {demoCount}
          </strong>{' '}
          demo sample(s) in local server persistence (
          <code className="font-mono text-[#252525] dark:text-[#F5F5F5]">
            data/resolveai-store.json
          </code>
          ).
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={demoLoading}
            onClick={() => void handleSeedDemo()}
            className="px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1E1E20] hover:border-[#F07878] hover:text-[#E85D68] text-[#252525] dark:text-[#F5F5F5] font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Load Sample Dataset (5)
          </button>
          <button
            type="button"
            disabled={demoLoading || demoCount === 0}
            onClick={() => setResetConfirmationOpen(true)}
            className="px-3.5 py-2 rounded-lg border border-[#F07878]/35 bg-[#F07878]/10 text-[#C4454F] hover:bg-[#F07878]/15 font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove Demo Samples
          </button>
        </div>
      </div>

      {/* Honest Platform Capability Disclosure */}
      <div className="surface-card p-4 flex items-start gap-3 text-xs text-[#525252] dark:text-[#A3A3A3]">
        <Info className="w-4 h-4 text-[#C4454F] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-display font-semibold text-[#252525] dark:text-[#F5F5F5]">
            Operational Scope & Honesty Disclosure
          </div>
          <p className="leading-relaxed">
            AI diagnosis, troubleshooting, and reply refinement use OpenRouter through server-side
            requests. User accounts, hashed credentials, tickets, knowledge base documents, notes,
            and audit logs persist in local server storage. Outbound email/SMS dispatch and
            automated password-reset emails are not configured; reply drafts remain local for human
            review.
          </p>
        </div>
      </div>

      <ConfirmModal
        open={resetConfirmationOpen}
        title="Remove demo tickets?"
        description="Only tickets marked as demo data will be removed. Live tickets and workspace settings will remain unchanged."
        confirmLabel="Remove demo tickets"
        loading={demoLoading}
        onCancel={() => setResetConfirmationOpen(false)}
        onConfirm={() => void handleResetDemo()}
      />
    </div>
  );
}
