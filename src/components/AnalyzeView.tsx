import { ChangeEvent, FormEvent, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Loader2,
  Paperclip,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  COMPLAINT_CHANNELS,
  ComplaintChannel,
  ComplaintRecord,
} from '../types';
import { ApiError, api } from '../api/client';

interface AnalyzeViewProps {
  currentActor: string;
  aiConfigured: boolean | null;
  activeModel: string;
  onAnalysisComplete: (ticket: ComplaintRecord) => void;
  onOpenTicket?: (ticketId: string) => void;
}

const SAMPLE_SCENARIOS: Array<{
  label: string;
  title: string;
  description: string;
  channel: ComplaintChannel;
  customerName: string;
  customerEmail: string;
  orderId: string;
  attachmentRef: string;
}> = [
  {
    label: 'Duplicate Payment',
    title: 'Charged twice for order #NS-91042 after checkout timeout',
    description:
      'I submitted payment of $218.50 using my Visa card and the checkout spinner timed out. My bank app now shows two pending/posted deductions of $218.50 each, and I never received an order confirmation email.',
    channel: 'Chat',
    customerName: 'Jordan Vance',
    customerEmail: 'jordan.vance@example.com',
    orderId: 'NS-91042',
    attachmentRef: 'bank_charges_capture.png',
  },
  {
    label: 'Login Failure',
    title: 'Cannot sign in — 2FA code throws immediate Session Expired loop',
    description:
      'Since this morning every login attempt fails right after I enter my 6-digit 2FA code with "Session expired, please try again". I tested Chrome and Firefox and cleared cookies twice. Completely locked out of my account.',
    channel: 'Website',
    customerName: 'Samira Patel',
    customerEmail: 'samira.p@example.com',
    orderId: '',
    attachmentRef: '',
  },
  {
    label: 'Delayed Delivery',
    title: 'Express order #NS-90218 stuck in transit 4 days past promised date',
    description:
      'I paid extra for 2-day express shipping on order #NS-90218, promised for November 25. Carrier tracking has not moved since leaving the regional hub 4 days ago.',
    channel: 'Email',
    customerName: 'Daniel Park',
    customerEmail: 'dpark@example.com',
    orderId: 'NS-90218',
    attachmentRef: '',
  },
  {
    label: 'Damaged Product',
    title: 'Glass carafe arrived cracked inside order #NS-90884',
    description:
      'Received order #NS-90884 today. Outer box had no visible dent, but inside the glass carafe had no protective foam and arrived shattered into pieces.',
    channel: 'Website',
    customerName: 'Claire Moreau',
    customerEmail: 'c.moreau@example.com',
    orderId: 'NS-90884',
    attachmentRef: 'shattered_carafe.jpg',
  },
  {
    label: 'Website Technical Issue',
    title: 'Checkout coupon apply button throws HTTP 500 error',
    description:
      'Whenever I enter promo code AUTUMN15 at checkout on desktop Safari 18, the page freezes and network panel shows a 500 Internal Server Error on /cart/apply-code.',
    channel: 'Website',
    customerName: 'Liam OConnor',
    customerEmail: 'liam.oc@example.com',
    orderId: '',
    attachmentRef: 'console_error.png',
  },
];

const FIELD_CLS =
  'w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#141416] px-3.5 py-2.5 text-[13.5px] text-[#252525] dark:text-[#F5F5F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#66666B] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors';

export function AnalyzeView({
  currentActor,
  aiConfigured,
  activeModel,
  onAnalysisComplete,
  onOpenTicket,
}: AnalyzeViewProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [channel, setChannel] = useState<ComplaintChannel>('Email');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [orderId, setOrderId] = useState('');
  const [attachmentRef, setAttachmentRef] = useState('');
  const [originalContactAt, setOriginalContactAt] = useState('');
  const [contextOpen, setContextOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateConflict, setDuplicateConflict] = useState<{
    ticketId: string;
    title: string;
    sameOrderId: boolean;
    similarityScore: number;
    minutesApart?: number;
    explanation?: string;
  } | null>(null);

  const applySample = (idx: number) => {
    const s = SAMPLE_SCENARIOS[idx];
    if (!s) return;
    setTitle(s.title);
    setDescription(s.description);
    setChannel(s.channel);
    setCustomerName(s.customerName);
    setCustomerEmail(s.customerEmail);
    setOrderId(s.orderId);
    setAttachmentRef(s.attachmentRef);
    setContextOpen(Boolean(s.orderId || s.customerName || s.customerEmail || s.attachmentRef));
    setErrorMsg(null);
    setDuplicateConflict(null);
  };

  const handleEvidenceFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachmentRef(file.name);
    setContextOpen(true);
  };

  const runAnalysis = async (allowDuplicate = false) => {
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    if (trimmedTitle.length < 3) {
      setErrorMsg('Please enter a short complaint title (at least 3 characters).');
      return;
    }
    if (trimmedDesc.length < 10) {
      setErrorMsg('Please describe the complaint in a bit more detail (at least 10 characters).');
      return;
    }

    setErrorMsg(null);
    setDuplicateConflict(null);
    setSubmitting(true);

    try {
      const res = await api.analyzeComplaint({
        title: trimmedTitle,
        description: trimmedDesc,
        channel,
        customerName: customerName.trim() || undefined,
        customerEmail: customerEmail.trim() || undefined,
        orderId: orderId.trim() || undefined,
        attachmentRef: attachmentRef.trim() || undefined,
        originalContactAt: originalContactAt
          ? new Date(originalContactAt).toISOString()
          : undefined,
        actor: currentActor,
        allowDuplicate,
      });

      // Only navigate AFTER the server returns the saved ticket and AI analysis
      if (res?.complaint?.id) {
        onAnalysisComplete(res.complaint);
      } else {
        setErrorMsg('The server finished processing but did not return a ticket ID. Please retry.');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CONFIRMED_DUPLICATE') {
        const dup = err.data?.duplicateOf as
          | {
              ticketId?: string;
              title?: string;
              sameOrderId?: boolean;
              similarityScore?: number;
              minutesApart?: number;
              explanation?: string;
            }
          | undefined;
        if (dup?.ticketId) {
          setDuplicateConflict({
            ticketId: dup.ticketId,
            title: dup.title || 'Existing matching complaint',
            sameOrderId: Boolean(dup.sameOrderId),
            similarityScore: typeof dup.similarityScore === 'number' ? dup.similarityScore : 0.99,
            minutesApart: typeof dup.minutesApart === 'number' ? dup.minutesApart : undefined,
            explanation: dup.explanation,
          });
        } else {
          setErrorMsg(err.message);
        }
        return;
      }
      // Preserve every submitted field so the user can retry immediately
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'Unable to complete AI analysis. Your complaint text is still saved below so you can retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runAnalysis();
  };

  const currentStep = submitting ? 2 : 1;

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-6 animate-fade-up">
      {/* Page Header */}
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5]">
          New AI Analysis
        </h1>
        <p className="text-[13.5px] text-neutral-600 dark:text-neutral-400">
          Enter a customer complaint below. ResolveAI will analyze what happened, suggest the best
          solution, create a support ticket, and automatically open the result page.
        </p>
      </div>

      {/* Clear 3-Step Workflow Guide */}
      <ol
        aria-label="Analysis workflow steps"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
      >
        {[
          { num: 1, title: 'Enter Complaint', desc: 'Title, details & optional evidence' },
          { num: 2, title: 'AI Processing', desc: 'Categorize, check guides & plan fix' },
          { num: 3, title: 'View Result Page', desc: 'Review solution & take next action' },
        ].map((step) => {
          const active = currentStep === step.num;
          const done = currentStep > step.num;
          return (
            <li
              key={step.num}
              className={`rounded-xl px-4 py-3 border transition-colors ${
                active
                  ? 'border-[#F07878]/45 bg-[#FDF2F2] dark:bg-[#F07878]/12'
                  : done
                    ? 'border-[#15803D]/30 bg-[#15803D]/[0.05] dark:bg-[#15803D]/10'
                    : 'border-[#E5E7EB] dark:border-[#29292B] bg-white dark:bg-[#171717]'
              }`}
            >
              <div className="flex items-center gap-2 font-display font-semibold text-[#252525] dark:text-[#F5F5F5]">
                <span
                  className={`font-mono text-[11px] font-bold ${
                    active
                      ? 'text-[#C4454F]'
                      : done
                        ? 'text-[#15803D] dark:text-[#4ADE80]'
                        : 'text-neutral-400'
                  }`}
                >
                  0{step.num}
                </span>
                <span>{step.title}</span>
              </div>
              <div className="mt-0.5 text-[11.5px] text-neutral-500 dark:text-neutral-400">
                {step.desc}
              </div>
            </li>
          );
        })}
      </ol>

      {aiConfigured === false && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-[#92400E] dark:text-[#FCD34D]"
        >
          <strong>AI service is not configured yet.</strong> New AI analysis requires{' '}
          <code className="font-mono font-semibold">OPENROUTER_API_KEY</code> on the server.
          Existing tickets and workflows remain available.
        </div>
      )}

      {/* Main Submission Card */}
      <form onSubmit={handleSubmit} className="surface-card rounded-xl p-5 sm:p-7 space-y-5">
        {/* Quick Sample Scenarios */}
        <div className="space-y-2 pb-4 border-b border-[#E5E7EB] dark:border-[#29292B]">
          <div className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
            Try a sample complaint (optional)
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_SCENARIOS.map((s, idx) => (
              <button
                key={s.label}
                type="button"
                disabled={submitting}
                onClick={() => applySample(idx)}
                className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1E1E20] hover:border-[#F07878] hover:text-[#E85D68] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Clear Error Banner with Retry */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-[#F07878]/35 bg-[#F07878]/[0.07] p-4 flex flex-wrap items-start justify-between gap-3 text-xs text-[#A6323C] dark:text-[#F87171]"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5 text-[#C4454F]" />
              <div className="space-y-0.5">
                <div className="font-semibold text-[13px]">Analysis could not be completed</div>
                <div className="leading-relaxed">{errorMsg}</div>
                <div className="text-[11.5px] opacity-85 pt-0.5">
                  Your complaint details are preserved below — you can edit or retry right away.
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void runAnalysis()}
              className="px-3 py-1.5 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Analysis
            </button>
          </div>
        )}

        {duplicateConflict && (
          <div
            role="alert"
            className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-3 text-xs"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4.5 h-4.5 text-[#9A5B06] dark:text-[#FCD34D] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[13px] text-[#9A5B06] dark:text-[#FCD34D]">
                  Possible Duplicate Complaint Detected ({duplicateConflict.ticketId})
                </div>
                <p className="text-[#252525] dark:text-neutral-200 leading-relaxed">
                  {duplicateConflict.explanation ||
                    `This submission closely matches existing ticket ${duplicateConflict.ticketId} (${Math.round(
                      duplicateConflict.similarityScore * 100
                    )}% match) from the same customer${duplicateConflict.sameOrderId ? ' and order ID' : ''}.`}
                </p>
                <div className="text-neutral-600 dark:text-neutral-400">
                  Original ticket: <span className="font-medium">{duplicateConflict.title}</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-7">
              {onOpenTicket && (
                <button
                  type="button"
                  onClick={() => onOpenTicket(duplicateConflict.ticketId)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Open {duplicateConflict.ticketId}
                </button>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void runAnalysis(true)}
                className="px-3.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#1E1E21] text-[#252525] dark:text-[#F5F5F5] hover:bg-[#F4F4F5] dark:hover:bg-[#262629] text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                Submit as Separate Ticket Anyway
              </button>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="complaint-title"
            className="block text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]"
          >
            Complaint title <span className="text-[#C4454F]">*</span>
          </label>
          <input
            id="complaint-title"
            type="text"
            required
            minLength={3}
            disabled={submitting}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Example: Charged twice for order #NS-91042 after checkout timed out"
            className={FIELD_CLS}
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="complaint-description"
            className="block text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]"
          >
            Full complaint description <span className="text-[#C4454F]">*</span>
          </label>
          <textarea
            id="complaint-description"
            required
            minLength={10}
            rows={5}
            disabled={submitting}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Paste what the customer reported, any error messages, what they already tried, and how it affects them..."
            className={FIELD_CLS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="complaint-channel"
              className="block text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]"
            >
              How did the customer contact you?
            </label>
            <select
              id="complaint-channel"
              disabled={submitting}
              value={channel}
              onChange={(e) => setChannel(e.target.value as ComplaintChannel)}
              className={FIELD_CLS}
            >
              {COMPLAINT_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="complaint-evidence"
              className="block text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]"
            >
              Evidence reference (optional)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="complaint-evidence"
                type="text"
                disabled={submitting}
                value={attachmentRef}
                onChange={(e) => setAttachmentRef(e.target.value)}
                placeholder="e.g., receipt_screenshot.png"
                className={FIELD_CLS}
              />
              <label className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1E1E20] hover:border-[#F07878] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] cursor-pointer whitespace-nowrap">
                <Paperclip className="w-3.5 h-3.5 text-[#C4454F]" />
                Pick file
                <input
                  type="file"
                  disabled={submitting}
                  onChange={handleEvidenceFilePick}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Collapsible Optional Customer Context */}
        <div className="rounded-lg border border-[#E5E7EB] dark:border-[#29292B] bg-[#F9FAFB]/70 dark:bg-[#1A1A1D]">
          <button
            type="button"
            onClick={() => setContextOpen((open) => !open)}
            className="w-full px-4 py-3 flex items-center justify-between text-[13px] font-medium text-[#252525] dark:text-[#F5F5F5] cursor-pointer"
          >
            <span>
              Customer &amp; Order Details (optional)
              {(orderId || customerName || customerEmail) && (
                <span className="ml-2 text-xs font-normal text-[#C4454F]">· Added</span>
              )}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-neutral-500 transition-transform ${
                contextOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {contextOpen && (
            <div className="px-4 pb-4 pt-3 border-t border-[#E5E7EB] dark:border-[#29292B] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                  Customer name
                </label>
                <input
                  type="text"
                  disabled={submitting}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g., Jordan Vance"
                  className={FIELD_CLS}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                  Customer email
                </label>
                <input
                  type="email"
                  disabled={submitting}
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className={FIELD_CLS}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                  Order or reference ID
                </label>
                <input
                  type="text"
                  disabled={submitting}
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  placeholder="e.g., NS-91042"
                  className={FIELD_CLS}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                  Original contact date &amp; time
                </label>
                <input
                  type="datetime-local"
                  disabled={submitting}
                  value={originalContactAt}
                  onChange={(e) => setOriginalContactAt(e.target.value)}
                  className={FIELD_CLS}
                />
              </div>
            </div>
          )}
        </div>

        {/* Processing Status Feedback */}
        {submitting && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg bg-[#F4F4F5] dark:bg-[#1E1E20] px-4 py-3.5 flex items-center gap-3 text-[13px] text-[#252525] dark:text-[#F5F5F5]"
          >
            <Loader2 className="w-4.5 h-4.5 animate-spin text-[#C4454F] shrink-0" />
            <div>
              <div className="font-semibold">Analyzing complaint and creating ticket...</div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                Checking Knowledge Base guides, setting priority, and preparing your result page.
                Please wait a few seconds.
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">
            {activeModel ? `Using ${activeModel}` : 'Server-side AI analysis'}
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyzing Complaint...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Analyze Complaint
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
