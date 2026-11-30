import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  HelpCircle,
  Loader2,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  COMPLAINT_CHANNELS,
  ComplaintChannel,
  ComplaintRecord,
} from '../types';
import { ApiError, api } from '../api/client';
import {
  ClassificationBadge,
  EscalationBadge,
  StatusBadge,
  UrgencyBadge,
} from './StatusVisuals';

interface AnalyzeViewProps {
  currentActor: string;
  aiConfigured: boolean | null;
  activeModel: string;
  onTicketCreated: (ticket: ComplaintRecord) => void;
  onOpenTicket: (ticketId: string) => void;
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

export function AnalyzeView({
  currentActor,
  aiConfigured,
  activeModel,
  onTicketCreated,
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

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultTicket, setResultTicket] = useState<ComplaintRecord | null>(null);

  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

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
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setVerifyError(null);
    setSubmitting(true);

    try {
      const res = await api.analyzeComplaint({
        title,
        description,
        channel,
        customerName: customerName.trim() || undefined,
        customerEmail: customerEmail.trim() || undefined,
        orderId: orderId.trim() || undefined,
        attachmentRef: attachmentRef.trim() || undefined,
        originalContactAt: originalContactAt
          ? new Date(originalContactAt).toISOString()
          : undefined,
        actor: currentActor,
      });

      setResultTicket(res.complaint);
      onTicketCreated(res.complaint);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Unable to complete AI problem diagnosis.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolutionVerify = async (
    outcome: 'Resolved' | 'Partially Resolved' | 'Unresolved'
  ) => {
    if (!resultTicket) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await api.verifyResolution(resultTicket.id, {
        outcome,
        customerFeedback: verifyFeedback.trim() || undefined,
        actor: currentActor,
      });
      setResultTicket(res.complaint);
      setVerifyFeedback('');
      onTicketCreated(res.complaint);
    } catch (err) {
      setVerifyError(
        err instanceof ApiError ? err.message : 'Failed to verify resolution outcome.'
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="p-6 max-w-[1550px] mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
            AI Resolution Center
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Diagnose customer problems with OpenRouter, ground guidance in the Knowledge Base,
            verify resolution steps, and coordinate escalation handoffs.
          </p>
        </div>
        <div className="text-xs text-slate-500 dark:text-[#94A3B8] font-mono">
          Model:{' '}
          <span className="text-slate-900 dark:text-[#F8FAFC]">
            {activeModel || 'not configured'}
          </span>
          {aiConfigured === false && (
            <span className="ml-2 text-amber-500">(AI unavailable)</span>
          )}
        </div>
      </div>

      {aiConfigured === false && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
          <strong>OpenRouter is not configured.</strong> AI diagnosis is unavailable until
          <code className="mx-1 font-mono">OPENROUTER_API_KEY</code> is configured on the server.
          Existing tickets and workflows remain available.
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Intake Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Customer Problem Intake
            </h2>
          </div>

          {/* Quick Scenario Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
              Load Test Scenario
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_SCENARIOS.map((s, idx) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => applySample(idx)}
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-[#26344B] bg-slate-50 dark:bg-[#17243A] hover:border-[#8B5CF6] text-[11px] text-slate-700 dark:text-[#F8FAFC] transition-colors"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 flex items-start gap-2.5 text-xs text-[#EF4444]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">AI Diagnosis Failed</div>
                <div className="mt-0.5">{errorMsg}</div>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-[#F8FAFC]">
              Complaint Subject / Title <span className="text-[#EF4444]">*</span>
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Charged twice for order #NS-91042 after timeout"
              className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-[#F8FAFC]">
              Full Problem Description <span className="text-[#EF4444]">*</span>
            </label>
            <textarea
              required
              minLength={10}
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Paste the customer's exact complaint, observed error messages, what they already tried, and impact..."
              className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as ComplaintChannel)}
                className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-2 text-xs"
              >
                {COMPLAINT_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Order / Reference ID
              </label>
              <input
                type="text"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="e.g., NS-91042"
                className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-2 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Customer Name
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g., Jordan Vance"
                className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-2 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Customer Email
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="customer@example.com"
                className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-2 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Attachment Reference
              </label>
              <input
                type="text"
                value={attachmentRef}
                onChange={(e) => setAttachmentRef(e.target.value)}
                placeholder="e.g., receipt_screenshot.png"
                className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-2 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]">
                Original Contact Time (optional)
              </label>
              <input
                type="datetime-local"
                value={originalContactAt}
                onChange={(e) => setOriginalContactAt(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-md bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Running OpenRouter complaint diagnosis...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Diagnose & Generate Resolution Plan
              </>
            )}
          </button>
        </form>

        {/* Diagnosis & Resolution Output */}
        <div className="xl:col-span-7 space-y-5">
          {!resultTicket ? (
            <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-10 text-center space-y-3">
              <Wrench className="w-8 h-8 text-[#8B5CF6] mx-auto" />
              <div className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Problem Diagnosis & Resolution Workspace Ready
              </div>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] max-w-md mx-auto">
                Submit a customer issue on the left to inspect confirmed facts vs hypotheses,
                knowledge-grounded troubleshooting steps, solution classification, and interactive
                resolution verification.
              </p>
            </div>
          ) : (
            <>
              {/* Ticket Header Bar */}
              <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[#22D3EE]">
                      {resultTicket.id}
                    </span>
                    <UrgencyBadge urgency={resultTicket.finalUrgency} />
                    <StatusBadge status={resultTicket.status} />
                    <EscalationBadge status={resultTicket.escalationStatus} />
                    <ClassificationBadge
                      classification={resultTicket.resolutionPlan.solutionClassification}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenTicket(resultTicket.id)}
                    className="text-xs text-[#8B5CF6] hover:underline flex items-center gap-1 font-medium"
                  >
                    Open in Inbox <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {resultTicket.title}
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-[#26344B] text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Category</div>
                    <div className="font-medium mt-0.5">{resultTicket.category}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Department</div>
                    <div className="font-medium mt-0.5">{resultTicket.assignedDepartment}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Suggested Agent
                    </div>
                    <div className="font-medium mt-0.5 text-[#22D3EE]">
                      {resultTicket.suggestedAgent}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      AI-Generated Confidence Estimate
                    </div>
                    <div className="font-mono font-medium mt-0.5">
                      {Math.round(resultTicket.diagnosis.confidenceEstimate * 100)}%
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  <strong>Confidence Limitations:</strong>{' '}
                  {resultTicket.diagnosis.confidenceLimitations}
                </p>
              </div>

              {/* Phase 4: Structured Problem Diagnosis */}
              <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  <ClipboardList className="w-4 h-4 text-[#22D3EE]" />
                  AI Problem Diagnosis (Facts vs Hypotheses)
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-md bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3 space-y-1.5">
                    <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Problem Statement
                    </div>
                    <p className="text-slate-600 dark:text-[#94A3B8]">
                      {resultTicket.diagnosis.problemStatement}
                    </p>
                    <div className="pt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Customer Intent
                    </div>
                    <p className="text-slate-600 dark:text-[#94A3B8]">
                      {resultTicket.diagnosis.customerIntent}
                    </p>
                  </div>

                  <div className="rounded-md bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3 space-y-1.5">
                    <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Root Cause Hypothesis (Unverified)
                    </div>
                    <p className="text-slate-600 dark:text-[#94A3B8]">
                      {resultTicket.diagnosis.rootCauseHypothesis}
                    </p>
                    <div className="pt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Affected Functionality
                    </div>
                    <p className="text-slate-600 dark:text-[#94A3B8]">
                      {resultTicket.diagnosis.affectedFunctionality}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-[#16A34A] dark:text-[#22C55E] mb-1.5">
                      Confirmed Facts (From Submission)
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                      {resultTicket.diagnosis.confirmedFacts.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="font-semibold text-[#D97706] dark:text-[#F59E0B] mb-1.5">
                      Possible Causes (Hypotheses)
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                      {resultTicket.diagnosis.possibleCauses.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {(resultTicket.diagnosis.missingInformation.length > 0 ||
                  resultTicket.diagnosis.diagnosticQuestions.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-[#26344B] text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-[#F8FAFC] mb-1">
                        Missing Verification Details
                      </div>
                      {resultTicket.diagnosis.missingInformation.length === 0 ? (
                        <p className="text-slate-500">None flagged.</p>
                      ) : (
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                          {resultTicket.diagnosis.missingInformation.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-[#F8FAFC] mb-1">
                        Targeted Follow-Up Questions
                      </div>
                      {resultTicket.diagnosis.diagnosticQuestions.length === 0 ? (
                        <p className="text-slate-500">No extra questions needed.</p>
                      ) : (
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                          {resultTicket.diagnosis.diagnosticQuestions.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Phase 5: Resolution Plan & Verification Loop */}
              <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    <BookOpen className="w-4 h-4 text-[#8B5CF6]" />
                    Resolution Plan & Guided Troubleshooting
                  </div>
                  {resultTicket.resolutionPlan.policyClarificationNeeded && (
                    <span className="text-[11px] font-medium text-[#F59E0B]">
                      Requires Policy / Company Approval Verification
                    </span>
                  )}
                </div>

                {resultTicket.resolutionPlan.citedKnowledgeTitles.length > 0 && (
                  <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Grounded in KB:{' '}
                    <span className="text-[#22D3EE] font-medium">
                      {resultTicket.resolutionPlan.citedKnowledgeTitles.join(' · ')}
                    </span>
                  </div>
                )}

                <div className="rounded-md bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3.5 text-xs space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Customer-Friendly Explanation
                  </div>
                  <p className="text-slate-600 dark:text-[#94A3B8] leading-relaxed">
                    {resultTicket.resolutionPlan.customerFriendlyExplanation}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Step-by-Step Troubleshooting
                  </div>
                  <div className="space-y-2">
                    {resultTicket.resolutionPlan.troubleshootingSteps.map((step) => (
                      <div
                        key={step.stepNumber}
                        className="rounded-md border border-slate-200 dark:border-[#26344B] p-3 text-xs space-y-1"
                      >
                        <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                          <span className="font-mono text-[#8B5CF6] mr-1.5">
                            Step {step.stepNumber}.
                          </span>
                          {step.title}
                        </div>
                        <p className="text-slate-600 dark:text-[#94A3B8]">{step.instruction}</p>
                        <div className="text-[11px] text-[#22D3EE]">
                          Expected: {step.expectedOutcome}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Resolution Verification Loop */}
                <div className="pt-4 border-t border-slate-200 dark:border-[#26344B] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      <HelpCircle className="w-4 h-4 text-[#22D3EE]" />
                      {resultTicket.resolutionPlan.verificationPrompt}
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">
                      Status: {resultTicket.resolutionPlan.verificationStatus}
                    </span>
                  </div>

                  {verifyError && (
                    <div className="text-xs text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/30 rounded p-2.5">
                      {verifyError}
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={verifyFeedback}
                    onChange={(e) => setVerifyFeedback(e.target.value)}
                    placeholder="Optional customer follow-up feedback (e.g., 'Clock sync worked' or 'Still seeing session expired error on Safari')..."
                    className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs"
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => void handleResolutionVerify('Resolved')}
                      className="px-3 py-1.5 rounded-md bg-[#22C55E] hover:bg-[#16A34A] text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Yes, problem resolved
                    </button>
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => void handleResolutionVerify('Partially Resolved')}
                      className="px-3 py-1.5 rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#D97706] dark:text-[#F59E0B] text-xs font-medium disabled:opacity-50"
                    >
                      Partially resolved
                    </button>
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => void handleResolutionVerify('Unresolved')}
                      className="px-3 py-1.5 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/15 text-[#EF4444] text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      No, problem still exists
                    </button>
                    {verifying && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8B5CF6]" />
                        Updating with OpenRouter...
                      </span>
                    )}
                  </div>
                </div>

                {/* Human Handoff Dossier */}
                {resultTicket.resolutionPlan.handoffReport && (
                  <div className="rounded-md border border-[#EF4444]/35 bg-[#EF4444]/5 p-4 space-y-2 text-xs">
                    <div className="font-semibold text-[#EF4444]">
                      Structured Human Support Handoff Report
                    </div>
                    <p className="text-slate-600 dark:text-[#94A3B8]">
                      <strong>AI Diagnosis:</strong>{' '}
                      {resultTicket.resolutionPlan.handoffReport.aiDiagnosis}
                    </p>
                    <p className="text-slate-600 dark:text-[#94A3B8]">
                      <strong>Recommended Department:</strong>{' '}
                      {resultTicket.resolutionPlan.handoffReport.recommendedDepartment} ·{' '}
                      <strong>Next Action:</strong>{' '}
                      {resultTicket.resolutionPlan.handoffReport.recommendedNextAction}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
