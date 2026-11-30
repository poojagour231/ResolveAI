import { FormEvent, useState } from 'react';
import { Check, Database, Info, Loader2, RefreshCw, Save, Trash2, Wifi } from 'lucide-react';
import { WorkspaceSettings } from '../types';
import { ApiError, api, HealthResponse } from '../api/client';
import { ConfirmModal, useToast } from './ui/Primitives';

interface SettingsViewProps {
  settings: WorkspaceSettings;
  providerHealth: HealthResponse | null;
  demoCount: number;
  liveCount: number;
  onSettingsSaved: (next: WorkspaceSettings) => void;
  onDemoChanged: () => Promise<void>;
}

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
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-lg font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
          Workspace Settings
        </h1>
        <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
          Configure SLA policy targets, routing departments, workspace theme, and demo sample data.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#EF4444]">
          {errorMsg}
        </div>
      )}

      <section className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Wifi className="w-4 h-4 text-[#22D3EE]" />
            AI Provider & Persistence
          </div>
          <button
            type="button"
            onClick={() => void refreshProviderHealth()}
            disabled={refreshingHealth}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#17243A] px-3 py-2 text-sm font-medium hover:border-[#8B5CF6] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshingHealth ? 'animate-spin' : ''}`} />
            Refresh status
          </button>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div className="rounded-md bg-slate-50 dark:bg-[#17243A] p-3">
            <dt className="text-slate-500 dark:text-[#94A3B8]">Provider</dt>
            <dd className="mt-1 font-medium">OpenRouter</dd>
          </div>
          <div className="rounded-md bg-slate-50 dark:bg-[#17243A] p-3">
            <dt className="text-slate-500 dark:text-[#94A3B8]">Primary model</dt>
            <dd className="mt-1 font-mono break-all">{healthInfo?.model || 'Loading status…'}</dd>
          </div>
          <div className="rounded-md bg-slate-50 dark:bg-[#17243A] p-3">
            <dt className="text-slate-500 dark:text-[#94A3B8]">Fallback model</dt>
            <dd className="mt-1 font-mono break-all">
              {healthInfo?.fallbackModel || 'Not reported'}
            </dd>
          </div>
          <div className="rounded-md bg-slate-50 dark:bg-[#17243A] p-3">
            <dt className="text-slate-500 dark:text-[#94A3B8]">API configuration</dt>
            <dd
              className={`mt-1 font-medium ${
                healthInfo?.aiConfigured ? 'text-[#22C55E]' : 'text-[#F59E0B]'
              }`}
            >
              {healthInfo?.aiConfigured ? 'Server key configured' : 'Server key missing'}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600 dark:text-[#94A3B8]">
          <span>
            Persistence: <strong className="text-slate-900 dark:text-[#F8FAFC]">Local file store</strong>
            {healthInfo?.persistenceMode ? ` (${healthInfo.persistenceMode})` : ''}
          </span>
          <span className={healthInfo?.status === 'ok' ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
            {healthInfo?.status === 'ok' ? 'Backend connected' : 'Backend status unavailable'}
          </span>
        </div>
        <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
          API credentials remain on the server and are never returned to the browser. Configure
          <code className="mx-1 font-mono">OPENROUTER_API_KEY</code>,
          <code className="mx-1 font-mono">OPENROUTER_MODEL</code>, and
          <code className="mx-1 font-mono">OPENROUTER_FALLBACK_MODEL</code> in the server
          environment.
        </p>
      </section>

      <form
        onSubmit={handleSave}
        className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-5 text-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="font-medium">Workspace Name</label>
            <input
              type="text"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              required
              minLength={2}
              className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="font-medium">Interface Theme</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
              className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs"
            >
              <option value="dark">Enterprise Dark (#0B1020)</option>
              <option value="light">Light Workspace</option>
            </select>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#26344B]">
          <div className="font-semibold">SLA Target Windows (Minutes)</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-[#EF4444] mb-1">Critical</label>
              <input
                type="number"
                min={5}
                step={1}
                value={slaCritical}
                onChange={(e) => setSlaCritical(Number(e.target.value))}
                className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#F59E0B] mb-1">High</label>
              <input
                type="number"
                min={10}
                step={1}
                value={slaHigh}
                onChange={(e) => setSlaHigh(Number(e.target.value))}
                className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#22D3EE] mb-1">Medium</label>
              <input
                type="number"
                min={15}
                step={1}
                value={slaMedium}
                onChange={(e) => setSlaMedium(Number(e.target.value))}
                className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Low</label>
              <input
                type="number"
                min={30}
                step={1}
                value={slaLow}
                onChange={(e) => setSlaLow(Number(e.target.value))}
                className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-[#26344B]">
          <div className="space-y-1">
            <label className="font-medium">Support Departments (one per line)</label>
            <textarea
              rows={6}
              value={departmentsText}
              onChange={(e) => setDepartmentsText(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] p-2.5 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="font-medium">Complaint Categories (one per line)</label>
            <textarea
              rows={6}
              value={categoriesText}
              onChange={(e) => setCategoriesText(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] p-2.5 text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-md bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Configuration
          </button>
          {savedNotice && (
            <span className="text-[#22C55E] flex items-center gap-1 font-medium">
              <Check className="w-3.5 h-3.5" /> Saved
            </span>
          )}
        </div>
      </form>

      {/* Demo Data Controls */}
      <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Database className="w-4 h-4 text-[#22D3EE]" />
          Sample Demo Dataset & Storage
        </div>
        <p className="text-slate-500 dark:text-[#94A3B8]">
          Currently stored: <strong className="font-mono text-slate-900 dark:text-[#F8FAFC]">{liveCount}</strong> live
          ticket(s) and <strong className="font-mono text-slate-900 dark:text-[#F8FAFC]">{demoCount}</strong> demo
          sample(s) in local server persistence (<code className="font-mono">data/resolveai-store.json</code>).
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={demoLoading}
            onClick={() => void handleSeedDemo()}
            className="px-3.5 py-2 rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#17243A] hover:border-[#8B5CF6] font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Load Sample Dataset (5)
          </button>
          <button
            type="button"
            disabled={demoLoading || demoCount === 0}
            onClick={() => setResetConfirmationOpen(true)}
            className="px-3.5 py-2 rounded border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444] font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove Demo Samples
          </button>
        </div>
      </div>

      {/* Honest Platform Capability Disclosure */}
      <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 flex items-start gap-3 text-xs text-slate-600 dark:text-[#94A3B8]">
        <Info className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Operational Scope & Honesty Disclosure
          </div>
          <p>
            AI diagnosis, troubleshooting, and reply refinement use OpenRouter through server-side
            requests. Tickets, knowledge base documents, notes, and audit logs persist in local
            server storage. Role-based authentication (RBAC) and outbound email/SMS dispatch are not
            configured; reply drafts remain local for human review.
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
