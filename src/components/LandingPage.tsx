import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock3,
  FileSearch,
  GitBranch,
  Layers,
  Menu,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { ComplaintRecord, NavSection, PublicStats } from '../types';

interface LandingPageProps {
  complaints: ComplaintRecord[];
  publicStats: PublicStats | null;
  knowledgeCount: number;
  agentCount: number;
  isAuthenticated: boolean;
  onEnterDashboard: (section?: NavSection) => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
}

const ARCH_IMG = '/src/assets/images/resolveai_ops_architecture_1798260124997.jpg';
const TEAM_IMG = '/src/assets/images/resolveai_team_studio_1798260125983.jpg';
const EVIDENCE_IMG = '/src/assets/images/resolveai_evidence_desk_1798260126013.jpg';

type PreviewTab = 'overview' | 'diagnosis' | 'escalations';

function EditorialImage({
  src,
  alt,
  className = '',
  fallbackLabel,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F4F4F5] text-neutral-500 border border-[#E5E7EB] ${className}`}
      >
        <Layers className="w-7 h-7 text-[#C4454F] mb-2" aria-hidden="true" />
        <span className="text-xs font-medium">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function LandingPage({
  complaints,
  publicStats,
  knowledgeCount,
  agentCount,
  isAuthenticated,
  onEnterDashboard,
  onOpenAuth,
}: LandingPageProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('overview');

  const totalCount = complaints.length > 0 ? complaints.length : (publicStats?.ticketCount ?? 0);
  const openCount =
    complaints.length > 0
      ? complaints.filter((c) => c.status !== 'Resolved').length
      : (publicStats?.openCount ?? 0);
  const resolvedCount =
    complaints.length > 0
      ? complaints.filter((c) => c.status === 'Resolved').length
      : (publicStats?.resolvedCount ?? 0);
  const criticalCount =
    complaints.length > 0
      ? complaints.filter((c) => c.status !== 'Resolved' && c.finalUrgency === 'Critical').length
      : (publicStats?.criticalCount ?? 0);
  const escalatedCount =
    complaints.length > 0
      ? complaints.filter(
          (c) =>
            c.status !== 'Resolved' &&
            c.escalationRequired &&
            c.escalationStatus !== 'Resolved'
        ).length
      : (publicStats?.escalatedCount ?? 0);
  const effectiveKnowledgeCount =
    knowledgeCount > 0 ? knowledgeCount : (publicStats?.knowledgeCount ?? 5);
  const effectiveAgentCount =
    agentCount > 0 ? agentCount : (publicStats?.agentCount ?? 5);
  const hasRealRecords = complaints.length > 0;
  const hasAggregateRecords = totalCount > 0;

  const handlePrimaryAction = (section: NavSection = 'overview') => {
    if (isAuthenticated) {
      onEnterDashboard(section);
    } else {
      onOpenAuth('signup');
    }
  };

  const sampleTicket = complaints[0] ?? null;

  const previewRows = hasRealRecords
    ? complaints.slice(0, 4).map((c) => ({
        id: c.id,
        title: c.title,
        category: c.category,
        urgency: c.finalUrgency,
        status: c.status,
        dept: c.assignedDepartment,
      }))
    : [
        {
          id: 'CMP-1042',
          title: 'Charged twice after checkout timeout on order #NS-91042',
          category: 'Payment',
          urgency: 'Critical',
          status: 'Open',
          dept: 'Billing & Payments',
        },
        {
          id: 'CMP-1041',
          title: '2FA verification returns immediate session expired loop',
          category: 'Account',
          urgency: 'High',
          status: 'In Progress',
          dept: 'Account Security',
        },
        {
          id: 'CMP-1040',
          title: 'Express delivery stalled 4 days past committed window',
          category: 'Delivery',
          urgency: 'Medium',
          status: 'Open',
          dept: 'Logistics & Fulfillment',
        },
        {
          id: 'CMP-1039',
          title: 'Glass carafe arrived cracked inside protective parcel',
          category: 'Product Quality',
          urgency: 'Medium',
          status: 'Waiting for Customer',
          dept: 'Quality Assurance',
        },
      ];

  const scrollTo = (id: string) => {
    setMobileNavOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-white text-[#252525] flex flex-col">
      {/* Top Navigation Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-40 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-5 sm:px-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#171717] font-display text-sm font-bold text-white">
              R
            </span>
            <span className="font-display text-[17px] font-bold tracking-tight text-[#252525]">
              Resolve<span className="text-[#C4454F]">AI</span>
            </span>
          </button>

          {/* Zone 2: Clean single-line text nav links (Home, Features, How It Works, About, Login) */}
          <nav
            className="hidden md:flex items-center gap-7 text-[13.5px] font-medium text-[#6B7280]"
            aria-label="Primary navigation"
          >
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="resolve-nav-underline hover:text-[#252525] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => scrollTo('features')}
              className="resolve-nav-underline hover:text-[#252525] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollTo('how-it-works')}
              className="resolve-nav-underline hover:text-[#252525] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollTo('about')}
              className="resolve-nav-underline hover:text-[#252525] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => (isAuthenticated ? onEnterDashboard('overview') : onOpenAuth('login'))}
              className="resolve-nav-underline hover:text-[#252525] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAuthenticated ? 'Dashboard' : 'Login'}
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handlePrimaryAction('overview')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E85D68] px-4 py-2 text-[13px] font-semibold text-white transition-all hover:bg-[#D94C58] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAuthenticated ? 'Open Dashboard' : 'Get Started'}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#252525] cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile menu dropdown */}
        {mobileNavOpen && (
          <div className="md:hidden border-t border-[#E5E7EB] bg-white px-5 py-4 space-y-1">
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="block w-full text-left py-2.5 text-sm font-medium text-[#252525] hover:text-[#E85D68] border-b border-[#F4F4F5]"
            >
              Home
            </button>
            {[
              { id: 'features', label: 'Features' },
              { id: 'how-it-works', label: 'How It Works' },
              { id: 'about', label: 'About' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                className="block w-full text-left py-2.5 text-sm font-medium text-[#252525] hover:text-[#E85D68] border-b border-[#F4F4F5]"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                if (isAuthenticated) {
                  onEnterDashboard('overview');
                } else {
                  onOpenAuth('login');
                }
              }}
              className="block w-full text-left py-2.5 text-sm font-semibold text-[#C4454F]"
            >
              {isAuthenticated ? 'Open Dashboard' : 'Login'}
            </button>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section id="home" className="relative overflow-hidden border-b border-[#E5E7EB] bg-white">
          {/* Subtle animated architectural grid & crimson ambient backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#F4F4F5_1px,transparent_1px),linear-gradient(to_bottom,#F4F4F5_1px,transparent_1px)] bg-[size:64px_64px] opacity-70 [mask-image:radial-gradient(ellipse_75%_60%_at_50%_0%,#000_55%,transparent_100%)]"
          />
          <div
            aria-hidden="true"
            className="hero-ambient-glow pointer-events-none absolute -top-24 left-1/2 h-[340px] w-[720px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(217,54,70,0.08)_0%,rgba(217,54,70,0.02)_48%,transparent_75%)] blur-2xl"
          />

          <div className="relative mx-auto max-w-[1280px] px-5 pt-16 pb-16 sm:px-8 sm:pt-22 sm:pb-24">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="mx-auto max-w-3xl text-center"
            >
              <p className="text-[13px] font-medium text-[#C4454F] tracking-normal mb-4">
                Enterprise AI complaint intelligence &amp; resolution platform
              </p>
              <h1 className="font-display text-[clamp(2.35rem,4.6vw,4rem)] font-bold leading-[1.06] tracking-[-0.03em] text-[#252525]">
                Turn Customer Complaints Into Intelligent Resolutions.
              </h1>
              <p className="mx-auto mt-6 max-w-2xl text-[15.5px] sm:text-[17px] leading-[1.65] text-[#6B7280]">
                ResolveAI analyzes complaint descriptions and supporting evidence, identifies root
                causes grounded in your company policies, enforces SLA priorities, and guides your
                support team to verified resolutions.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                <button
                  type="button"
                  onClick={() => handlePrimaryAction('overview')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#E85D68] px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition-all hover:bg-[#D94C58] hover:-translate-y-[1px] cursor-pointer"
                >
                  {isAuthenticated ? 'Open Dashboard' : 'Get Started'}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollTo('features')}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-6 py-3 text-[14px] font-semibold text-[#252525] transition-all hover:bg-[#F4F4F5] cursor-pointer"
                >
                  Explore Features
                </button>
              </div>
            </motion.div>

            {/* Full-width Operational Metrics Strip */}
            <div className="mx-auto mt-14 max-w-4xl grid grid-cols-2 sm:grid-cols-4 border-y border-[#E5E7EB] divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB] bg-white/90">
              <div className="px-4 py-4 text-center">
                <div className="font-display text-2xl font-bold tabular-nums text-[#252525]">
                  10
                </div>
                <div className="mt-0.5 text-[12px] text-[#6B7280]">Integrated Modules</div>
              </div>
              <div className="px-4 py-4 text-center">
                <div className="font-display text-2xl font-bold tabular-nums text-[#252525]">
                  {hasAggregateRecords ? totalCount : '4'}
                </div>
                <div className="mt-0.5 text-[12px] text-[#6B7280]">
                  {hasAggregateRecords ? 'Tracked Complaints' : 'SLA Urgency Tiers'}
                </div>
              </div>
              <div className="px-4 py-4 text-center">
                <div className="font-display text-2xl font-bold tabular-nums text-[#252525]">
                  {effectiveKnowledgeCount}
                </div>
                <div className="mt-0.5 text-[12px] text-[#6B7280]">Knowledge Base Docs</div>
              </div>
              <div className="px-4 py-4 text-center">
                <div className="font-display text-2xl font-bold tabular-nums text-[#252525]">
                  {effectiveAgentCount}
                </div>
                <div className="mt-0.5 text-[12px] text-[#6B7280]">Support Operators</div>
              </div>
            </div>

            {/* Interactive Actual ResolveAI Dashboard Preview */}
            <motion.div
              id="preview"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              className="mt-12 rounded-2xl border border-[#E5E7EB] bg-[#F4F4F5] p-2 sm:p-3 shadow-[0_24px_60px_-24px_rgba(23,23,23,0.16)]"
            >
              <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                {/* Preview App Chrome */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#171717] font-display text-[11px] font-bold text-white">
                      R
                    </span>
                    <span className="text-[12.5px] font-semibold text-[#252525]">
                      ResolveAI Workspace
                    </span>
                    <span className="text-neutral-300" aria-hidden="true">
                      /
                    </span>
                    <span className="text-[12px] text-neutral-500">
                      {hasRealRecords ? 'Live workspace snapshot' : 'Interactive interface preview'}
                    </span>
                  </div>

                  {/* Interactive Preview Mode Switcher */}
                  <div
                    role="tablist"
                    aria-label="Dashboard preview views"
                    className="flex items-center gap-1 rounded-lg bg-[#F4F4F5] p-1 border border-[#E5E7EB]"
                  >
                    {(
                      [
                        { id: 'overview', label: 'Overview' },
                        { id: 'diagnosis', label: 'AI Diagnosis' },
                        { id: 'escalations', label: 'Escalations' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        role="tab"
                        aria-selected={previewTab === tab.id}
                        type="button"
                        onClick={() => setPreviewTab(tab.id)}
                        className={`rounded-md px-3 py-1 text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                          previewTab === tab.id
                            ? 'bg-white text-[#252525] shadow-xs'
                            : 'text-neutral-600 hover:text-[#252525]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preview Inner Shell */}
                <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[380px]">
                  {/* Mini Sidebar */}
                  <div className="hidden lg:flex lg:col-span-2 flex-col border-r border-[#E5E7EB] bg-[#F9FAFB] p-3 space-y-1">
                    {[
                      { label: 'Overview', active: previewTab === 'overview', nav: 'overview' as NavSection },
                      { label: 'Customer Inbox', active: false, nav: 'inbox' as NavSection },
                      { label: 'All Tickets', active: false, nav: 'tickets' as NavSection },
                      { label: 'AI Resolution', active: previewTab === 'diagnosis', nav: 'resolution' as NavSection },
                      { label: 'Escalations', active: previewTab === 'escalations', nav: 'escalations' as NavSection },
                      { label: 'Customers', active: false, nav: 'customers' as NavSection },
                      { label: 'Knowledge Base', active: false, nav: 'knowledge' as NavSection },
                      { label: 'Analytics', active: false, nav: 'analytics' as NavSection },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => handlePrimaryAction(item.nav)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                          item.active
                            ? 'bg-[#E85D68] text-white'
                            : 'text-[#6B7280] hover:bg-[#F4F4F5] hover:text-[#252525]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  {/* Preview Canvas */}
                  <div className="lg:col-span-10 p-5 sm:p-6 space-y-5 bg-white">
                    {previewTab === 'overview' && (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                          {[
                            {
                              label: 'Total Tickets',
                              value: hasAggregateRecords ? totalCount : 128,
                              note: hasAggregateRecords ? 'Workspace records' : 'Sample layout count',
                            },
                            {
                              label: 'Open Queue',
                              value: hasAggregateRecords ? openCount : 24,
                              note: 'Awaiting resolution',
                            },
                            {
                              label: 'Critical Priority',
                              value: hasAggregateRecords ? criticalCount : 3,
                              note: '15m SLA target',
                              accent: true,
                            },
                            {
                              label: 'Resolved',
                              value: hasAggregateRecords ? resolvedCount : 104,
                              note: 'Verified closure',
                            },
                          ].map((stat) => (
                            <div
                              key={stat.label}
                              className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3.5"
                            >
                              <div className="text-[11.5px] text-neutral-500">{stat.label}</div>
                              <div
                                className={`mt-1 font-display text-2xl font-bold tabular-nums ${
                                  stat.accent ? 'text-[#C4454F]' : 'text-[#252525]'
                                }`}
                              >
                                {stat.value}
                              </div>
                              <div className="mt-0.5 text-[11px] text-neutral-500">{stat.note}</div>
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                          {/* Mini SVG Volume Chart */}
                          <div className="xl:col-span-7 rounded-lg border border-[#E5E7EB] p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-[13px] font-semibold font-display text-[#252525]">
                                  Complaint Volume &amp; Closure Pace
                                </div>
                                <div className="text-[11.5px] text-neutral-500">
                                  Daily intake vs resolved trend
                                </div>
                              </div>
                              <div className="flex items-center gap-3 text-[11px] text-neutral-500">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="h-2 w-2 rounded-sm bg-[#171717]" />
                                  Received
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="h-2 w-2 rounded-sm bg-[#E85D68]" />
                                  Resolved
                                </span>
                              </div>
                            </div>
                            <svg
                              viewBox="0 0 460 120"
                              className="h-28 w-full"
                              role="img"
                              aria-label="Preview chart of complaint volume and resolutions"
                            >
                              {[20, 55, 90].map((y) => (
                                <line
                                  key={y}
                                  x1="0"
                                  x2="460"
                                  y1={y}
                                  y2={y}
                                  stroke="#F4F4F5"
                                  strokeWidth="1"
                                />
                              ))}
                              <polyline
                                fill="none"
                                stroke="#171717"
                                strokeWidth="2.2"
                                strokeLinejoin="round"
                                points="10,82 75,68 140,74 205,46 270,58 335,34 400,42 450,24"
                              />
                              <polyline
                                fill="none"
                                stroke="#E85D68"
                                strokeWidth="2.2"
                                strokeLinejoin="round"
                                points="10,94 75,84 140,80 205,62 270,66 335,44 400,48 450,32"
                              />
                            </svg>
                          </div>

                          {/* Priority Queue */}
                          <div className="xl:col-span-5 rounded-lg border border-[#E5E7EB] overflow-hidden">
                            <div className="border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2.5 text-[12px] font-semibold font-display text-[#252525]">
                              Active Queue
                            </div>
                            <div className="divide-y divide-[#E5E7EB]">
                              {previewRows.map((row) => (
                                <div
                                  key={row.id}
                                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12px]"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 text-[11px]">
                                      <span className="font-mono font-semibold text-[#252525]">
                                        {row.id}
                                      </span>
                                      <span className="text-neutral-300">·</span>
                                      <span
                                        className={
                                          row.urgency === 'Critical'
                                            ? 'text-[#C4454F] font-semibold'
                                            : 'text-neutral-500'
                                        }
                                      >
                                        {row.urgency}
                                      </span>
                                    </div>
                                    <div className="truncate font-medium text-[#252525]">
                                      {row.title}
                                    </div>
                                  </div>
                                  <span className="shrink-0 text-[11px] text-neutral-500">
                                    {row.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    {previewTab === 'diagnosis' && (
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                        <div className="md:col-span-7 space-y-4">
                          <div className="border-b border-[#E5E7EB] pb-3">
                            <div className="flex items-center gap-2 text-[12px] text-neutral-500">
                              <span className="font-mono font-semibold text-[#252525]">
                                {sampleTicket?.id ?? 'CMP-1042'}
                              </span>
                              <span>·</span>
                              <span className="text-[#C4454F] font-semibold">
                                {sampleTicket?.finalUrgency ?? 'Critical'}
                              </span>
                              <span>·</span>
                              <span>{sampleTicket?.category ?? 'Payment'}</span>
                            </div>
                            <div className="mt-1 font-display text-lg font-bold text-[#252525]">
                              {sampleTicket?.title ??
                                'Charged twice for order #NS-91042 after checkout timeout'}
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[12.5px]">
                            <div className="space-y-1.5">
                              <div className="font-semibold text-[#252525]">Confirmed Facts</div>
                              <p className="text-neutral-600 leading-relaxed">
                                {sampleTicket?.diagnosis.confirmedFacts[0] ??
                                  'Customer submitted checkout payment once, experienced gateway timeout, and observed two matching card entries.'}
                              </p>
                            </div>
                            <div className="space-y-1.5">
                              <div className="font-semibold text-[#C4454F]">
                                Root Cause Hypothesis
                              </div>
                              <p className="text-neutral-600 leading-relaxed">
                                {sampleTicket?.diagnosis.rootCauseHypothesis ??
                                  'Possible pending pre-authorization paired with a retry capture; requires gateway ledger confirmation.'}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="md:col-span-5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-3 text-[12.5px]">
                          <div className="font-semibold font-display text-[#252525]">
                            Guided Resolution Steps
                          </div>
                          <ol className="space-y-2.5 text-neutral-700">
                            <li className="flex gap-2.5">
                              <span className="font-mono text-[11px] font-semibold text-[#C4454F] mt-0.5">
                                01
                              </span>
                              <span>Verify settled captures vs pending holds in billing ledger.</span>
                            </li>
                            <li className="flex gap-2.5">
                              <span className="font-mono text-[11px] font-semibold text-[#C4454F] mt-0.5">
                                02
                              </span>
                              <span>Request missing bank transaction reference only.</span>
                            </li>
                            <li className="flex gap-2.5">
                              <span className="font-mono text-[11px] font-semibold text-[#C4454F] mt-0.5">
                                03
                              </span>
                              <span>Verify outcome with customer before closing ticket.</span>
                            </li>
                          </ol>
                          <button
                            type="button"
                            onClick={() => handlePrimaryAction('resolution')}
                            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#C4454F] hover:underline cursor-pointer pt-1"
                          >
                            Open AI Resolution Center
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {previewTab === 'escalations' && (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
                          <div>
                            <div className="font-display text-base font-bold text-[#252525]">
                              Escalation Oversight Queue
                            </div>
                            <div className="text-[12px] text-neutral-500">
                              Tracked separately from ticket lifecycle status for audit clarity
                            </div>
                          </div>
                          <span className="font-mono text-[12px] font-semibold text-[#C4454F] tabular-nums">
                            {hasAggregateRecords ? `${escalatedCount} active` : '2 active'}
                          </span>
                        </div>
                        <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-lg">
                          {previewRows.slice(0, 3).map((row) => (
                            <div
                              key={row.id}
                              className="p-4 flex flex-wrap items-center justify-between gap-3 text-[12.5px]"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2 text-[11.5px]">
                                  <span className="font-mono font-semibold text-[#252525]">
                                    {row.id}
                                  </span>
                                  <span className="text-neutral-300">·</span>
                                  <span className="text-neutral-500">{row.dept}</span>
                                </div>
                                <div className="font-medium text-[#252525]">{row.title}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handlePrimaryAction('escalations')}
                                className="text-[12px] font-semibold text-[#C4454F] hover:underline cursor-pointer"
                              >
                                Review case
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Features Section — Asymmetric Enterprise Bento Grid */}
        <section id="features" className="py-20 sm:py-24 bg-[#F4F4F5] border-b border-[#E5E7EB]">
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8 space-y-12">
            <div className="max-w-2xl space-y-3">
              <p className="text-[13px] font-medium text-[#C4454F]">Platform capabilities</p>
              <h2 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.12] tracking-tight text-[#252525]">
                Structured intelligence across every stage of complaint handling.
              </h2>
              <p className="text-[15px] text-neutral-600 leading-relaxed">
                Every diagnosis separates confirmed intake facts from unverified hypotheses and
                ties action plans back to your operational policies.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Feature 1: Wide spotlight */}
              <div className="lg:col-span-7 surface-card surface-card-hover rounded-2xl p-7 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#C4454F]">
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>01. AI-Powered Complaint Analysis</span>
                  </div>
                  <h3 className="font-display text-2xl font-bold text-[#252525]">
                    Root-cause diagnosis grounded in intake evidence
                  </h3>
                  <p className="text-[14.5px] text-neutral-600 leading-relaxed max-w-xl">
                    Submit raw multi-channel complaints to generate structured problem statements,
                    customer intent, confirmed facts, possible root causes, diagnostic questions,
                    and explicit confidence limitations — never unverified refund promises.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#E5E7EB] pt-5 text-[13px]">
                  <div>
                    <div className="font-semibold text-[#252525]">Facts vs hypotheses</div>
                    <div className="text-neutral-500 mt-0.5">Clear epistemic separation</div>
                  </div>
                  <div>
                    <div className="font-semibold text-[#252525]">Duplicate detection</div>
                    <div className="text-neutral-500 mt-0.5">Order ID &amp; token similarity</div>
                  </div>
                  <div>
                    <div className="font-semibold text-[#252525]">Policy citations</div>
                    <div className="text-neutral-500 mt-0.5">Linked Knowledge Base docs</div>
                  </div>
                </div>
              </div>

              {/* Feature 2: Visual card with Evidence desk image */}
              <div className="lg:col-span-5 surface-card surface-card-hover rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-[4/3] w-full overflow-hidden border-b border-[#E5E7EB] bg-[#F4F4F5]">
                  <EditorialImage
                    src={EVIDENCE_IMG}
                    alt="Minimalist evidence dossier and structured analytical notes"
                    fallbackLabel="Evidence Analysis Dossier"
                    className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                  />
                </div>
                <div className="p-6 space-y-2 flex-1">
                  <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#C4454F]">
                    <FileSearch className="w-4 h-4" aria-hidden="true" />
                    <span>02. Evidence Analysis</span>
                  </div>
                  <h3 className="font-display text-xl font-bold text-[#252525]">
                    Metadata checks that stop redundant questions
                  </h3>
                  <p className="text-[14px] text-neutral-600 leading-relaxed">
                    Tracks supplied order IDs, customer emails, attachment references, and policy
                    uploads (`.txt`, `.md`, `.csv`, `.json`) so agents only request genuinely
                    missing verification details.
                  </p>
                </div>
              </div>

              {/* Feature 3 */}
              <div className="lg:col-span-5 surface-card surface-card-hover rounded-2xl p-7 space-y-4">
                <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#C4454F]">
                  <GitBranch className="w-4 h-4" aria-hidden="true" />
                  <span>03. Smart Categorization &amp; Routing</span>
                </div>
                <h3 className="font-display text-xl font-bold text-[#252525]">
                  Deterministic urgency paired with department assignment
                </h3>
                <p className="text-[14px] text-neutral-600 leading-relaxed">
                  Policy rules evaluate safety, fraud, financial deductions, account lockouts, and
                  repeat complaint signals alongside AI classification to recommend the right
                  department and available operator.
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2 text-[12.5px] text-neutral-600 border-t border-[#E5E7EB]">
                  <span>Payment</span>
                  <span className="text-neutral-300">·</span>
                  <span>Delivery</span>
                  <span className="text-neutral-300">·</span>
                  <span>Product Quality</span>
                  <span className="text-neutral-300">·</span>
                  <span>Technical Issue</span>
                  <span className="text-neutral-300">·</span>
                  <span>Account</span>
                  <span className="text-neutral-300">·</span>
                  <span>Refund</span>
                </div>
              </div>

              {/* Feature 4 */}
              <div className="lg:col-span-7 surface-card surface-card-hover rounded-2xl p-7 space-y-4">
                <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#C4454F]">
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                  <span>04. Resolution Recommendations &amp; Verification Loop</span>
                </div>
                <h3 className="font-display text-xl font-bold text-[#252525]">
                  Actionable plans with draft copilot and structured handoffs
                </h3>
                <p className="text-[14.5px] text-neutral-600 leading-relaxed">
                  Receive step-by-step troubleshooting instructions classified by resolution path
                  (Self-Service, Employee-Assisted, Technical Investigation, or Company Approval).
                  Refine reply drafts with tone and translation controls, verify customer outcomes,
                  and auto-generate supervisor handoff dossiers when escalations trigger.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => handlePrimaryAction('resolution')}
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#C4454F] hover:underline cursor-pointer"
                  >
                    Launch AI Resolution Center
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="py-20 sm:py-24 bg-white border-b border-[#E5E7EB]">
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8 space-y-12">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-[13px] font-medium text-[#C4454F]">Operational workflow</p>
                <h2 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.12] tracking-tight text-[#252525]">
                  How ResolveAI moves cases from intake to verified closure.
                </h2>
              </div>
              <button
                type="button"
                onClick={() => handlePrimaryAction('inbox')}
                className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[#252525] hover:text-[#E85D68] transition-colors cursor-pointer whitespace-nowrap"
              >
                Open Conversations
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border-y border-[#E5E7EB] divide-y md:divide-y-0 md:divide-x divide-[#E5E7EB]">
              {[
                {
                  num: '01',
                  title: 'Capture complaint & context',
                  desc: 'Log subject, full description, channel, order ID, customer email, attachment reference, and original contact time.',
                },
                {
                  num: '02',
                  title: 'Run grounded AI diagnosis',
                  desc: 'Analyze facts vs hypotheses against verified Knowledge Base guides, policy priority rules, and existing ticket similarity.',
                },
                {
                  num: '03',
                  title: 'Guide & refine response',
                  desc: 'Assign to the right department and operator, execute troubleshooting steps, and review Reply Copilot drafts before sending.',
                },
                {
                  num: '04',
                  title: 'Verify or escalate cleanly',
                  desc: 'Close confirmed resolutions or automatically trigger an escalation with a structured human handoff report and SLA audit trail.',
                },
              ].map((step) => (
                <div key={step.num} className="py-8 md:px-6 first:md:pl-0 last:md:pr-0 space-y-3">
                  <div className="font-mono text-[13px] font-semibold text-[#C4454F] tabular-nums">
                    {step.num}
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#252525] leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-[14px] text-neutral-600 leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* About & Benefits Section */}
        <section id="about" className="py-20 sm:py-24 bg-[#F4F4F5] border-b border-[#E5E7EB]">
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8 space-y-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 space-y-6 flex flex-col justify-between">
                <div className="space-y-3">
                  <p className="text-[13px] font-medium text-[#C4454F]">About ResolveAI</p>
                  <h2 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.12] tracking-tight text-[#252525]">
                    Built for accountability, SLA discipline, and transparent reporting.
                  </h2>
                  <p className="text-[15px] text-[#6B7280] leading-relaxed">
                    ResolveAI helps enterprise support teams separate confirmed evidence from
                    unverified assumptions, coordinate escalations cleanly, and resolve complaints
                    faster with human oversight at every critical step.
                  </p>
                </div>

                <div className="divide-y divide-[#E5E7EB] border-y border-[#E5E7EB] bg-white rounded-xl px-6">
                  {[
                    {
                      icon: ShieldAlert,
                      title: 'Separated lifecycle & escalation states',
                      desc: 'Track ticket progress independently from escalation acknowledgment, review, and clearance.',
                    },
                    {
                      icon: Clock3,
                      title: 'Configurable SLA monitoring',
                      desc: 'Set per-priority minute targets with live On Track, At Risk, and Breached tracking.',
                    },
                    {
                      icon: BarChart3,
                      title: 'Audit-ready analytics & CSV exports',
                      desc: 'Measure resolution rates, department throughput, recurring patterns, and filtered exports.',
                    },
                    {
                      icon: Users,
                      title: 'Team workload & operator routing',
                      desc: 'Manage agent availability, monitor unassigned queues, and route based on active capacity.',
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="py-4 flex items-start gap-3.5">
                        <Icon
                          className="w-4.5 h-4.5 text-[#C4454F] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <div className="text-[14px] font-semibold text-[#252525]">
                            {item.title}
                          </div>
                          <p className="text-[13px] text-neutral-600 mt-0.5 leading-relaxed">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-6 grid grid-rows-2 gap-5">
                <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
                  <EditorialImage
                    src={TEAM_IMG}
                    alt="Enterprise support operations leaders collaborating at a modern white desk"
                    fallbackLabel="Support Operations Collaboration"
                    className="h-full min-h-[220px] w-full object-cover"
                  />
                </div>
                <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
                  <EditorialImage
                    src={ARCH_IMG}
                    alt="Minimalist white and charcoal enterprise headquarters interior"
                    fallbackLabel="Enterprise Workspace Architecture"
                    className="h-full min-h-[220px] w-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Conversion Band */}
        <section className="py-20 bg-[#171717] text-white">
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-tight tracking-tight text-white">
                Ready to inspect your live support operations workspace?
              </h2>
              <p className="text-[15px] text-neutral-300 leading-relaxed">
                Open the ResolveAI dashboard to review ticket queues, run AI problem diagnosis,
                update Knowledge Base policies, and track SLA compliance.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => handlePrimaryAction('overview')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#E85D68] px-6 py-3 text-[14px] font-semibold text-white transition-all hover:bg-[#D94C58] cursor-pointer whitespace-nowrap"
              >
                {isAuthenticated ? 'Open Dashboard' : 'Get Started'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => (isAuthenticated ? onEnterDashboard('resolution') : onOpenAuth('login'))}
                className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/5 px-6 py-3 text-[14px] font-semibold text-white transition-all hover:bg-white/10 cursor-pointer whitespace-nowrap"
              >
                {isAuthenticated ? 'Try AI Resolution Center' : 'Sign In'}
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Professional Footer */}
      <footer className="border-t border-[#E5E7EB] bg-white">
        <div className="mx-auto max-w-[1280px] px-5 py-12 sm:px-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-[#E5E7EB]">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#171717] font-display text-sm font-bold text-white">
                  R
                </span>
                <span className="font-display text-[17px] font-bold tracking-tight text-[#252525]">
                  Resolve<span className="text-[#C4454F]">AI</span>
                </span>
              </div>
              <p className="text-[13.5px] text-neutral-600 max-w-sm leading-relaxed">
                AI-powered complaint intelligence, evidence-grounded diagnosis, SLA monitoring, and
                resolution operations platform.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-[13px]">
              <div className="font-semibold text-[#252525]">Platform</div>
              <ul className="space-y-2 text-neutral-600">
                <li>
                  <button
                    type="button"
                    onClick={() => scrollTo('features')}
                    className="hover:text-[#E85D68] cursor-pointer"
                  >
                    Features
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollTo('preview')}
                    className="hover:text-[#E85D68] cursor-pointer"
                  >
                    Dashboard Preview
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollTo('how-it-works')}
                    className="hover:text-[#E85D68] cursor-pointer"
                  >
                    How It Works
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollTo('about')}
                    className="hover:text-[#E85D68] cursor-pointer"
                  >
                    About
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => (isAuthenticated ? onEnterDashboard('overview') : onOpenAuth('login'))}
                    className="hover:text-[#E85D68] cursor-pointer"
                  >
                    {isAuthenticated ? 'Operations Overview' : 'Login'}
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4 space-y-2.5 text-[13px]">
              <div className="font-semibold text-[#252525]">Workspace Modules</div>
              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-[#6B7280]">
                {(
                  [
                    ['overview', 'Operations Overview'],
                    ['resolution', 'AI Resolution Center'],
                    ['tickets', 'All Support Tickets'],
                    ['escalations', 'Escalation Center'],
                    ['customers', 'Customer Directory'],
                    ['knowledge', 'Knowledge Base'],
                    ['inbox', 'Conversations'],
                    ['analytics', 'Analytics & BI'],
                  ] as Array<[NavSection, string]>
                ).map(([nav, label]) => (
                  <button
                    key={nav}
                    type="button"
                    onClick={() => handlePrimaryAction(nav)}
                    className="text-left hover:text-[#E85D68] cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-wrap items-center justify-between gap-4 text-[12.5px] text-neutral-500">
            <span>© {new Date().getFullYear()} ResolveAI. Enterprise Support Operations.</span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#252525]" aria-hidden="true" />
              All workspace data stays connected to your live server API.
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
