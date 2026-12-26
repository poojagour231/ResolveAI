import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import { BookOpen, FileUp, Plus, Search, Trash2 } from 'lucide-react';
import { KNOWLEDGE_CATEGORIES, KnowledgeCategory, KnowledgeDoc } from '../types';
import { ApiError, api } from '../api/client';
import { formatShortDateTime } from './StatusVisuals';
import { ConfirmModal } from './ui/Primitives';

interface KnowledgeBaseViewProps {
  knowledgeBase: KnowledgeDoc[];
  onKnowledgeChanged: (docs: KnowledgeDoc[]) => void;
}

const INPUT_CLS =
  'w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#141416] px-3 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#66666B] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors';

export function KnowledgeBaseView({
  knowledgeBase,
  onKnowledgeChanged,
}: KnowledgeBaseViewProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    knowledgeBase[0]?.id ?? null
  );

  const [editingNew, setEditingNew] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<KnowledgeCategory>('FAQ');
  const [tagsInput, setTagsInput] = useState('');
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [docToDeleteId, setDocToDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return knowledgeBase.filter((doc) => {
      if (catFilter !== 'All' && doc.category !== catFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.content.toLowerCase().includes(q) ||
        doc.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [knowledgeBase, search, catFilter]);

  const activeDoc = useMemo(() => {
    if (editingNew) return null;
    return filtered.find((d) => d.id === selectedDocId) ?? filtered[0] ?? null;
  }, [editingNew, filtered, selectedDocId]);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250_000) {
      setErrorMsg('Uploaded text document must be under 250 KB.');
      return;
    }
    const text = await file.text();
    setEditingNew(true);
    setTitle(file.name.replace(/\.[^/.]+$/, ''));
    setFileName(file.name);
    setContent(text.slice(0, 12000));
    setErrorMsg(null);
  };

  const handleCreateDoc = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await api.createKnowledgeDoc({
        title,
        category,
        content,
        tags,
        fileName,
      });
      onKnowledgeChanged(res.knowledgeBase);
      setEditingNew(false);
      setSelectedDocId(res.doc.id);
      setTitle('');
      setTagsInput('');
      setContent('');
      setFileName(undefined);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to save Knowledge Base document.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDoc = async () => {
    if (!docToDeleteId) return;
    setErrorMsg(null);
    setDeleting(true);
    try {
      const res = await api.deleteKnowledgeDoc(docToDeleteId);
      onKnowledgeChanged(res.knowledgeBase);
      if (selectedDocId === docToDeleteId) {
        setSelectedDocId(res.knowledgeBase[0]?.id ?? null);
      }
      setDocToDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to delete document.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5]">
            Knowledge Base
          </h1>
          <p className="text-[13px] text-[#525252] dark:text-[#A3A3A3] mt-0.5">
            Searchable help guides, refund rules, and support policies. Relevant articles are
            automatically shown alongside AI recommendations on every ticket result page.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#171717] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
            <FileUp className="w-3.5 h-3.5 text-[#C4454F]" />
            Upload .txt / .md
            <input
              type="file"
              accept=".txt,.md,.csv,.json"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setEditingNew(true);
              setTitle('');
              setTagsInput('');
              setContent('');
              setFileName(undefined);
              setErrorMsg(null);
            }}
            className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Policy / Guide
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="lg:col-span-5 surface-card overflow-hidden flex flex-col">
          <div className="p-3.5 border-b border-[#E5E7EB] dark:border-[#29292B] space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search guides, policies, tags..."
                className="w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1C1C1E] pl-9 pr-3 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#66666B] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              aria-label="Filter knowledge base category"
              className="w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1C1C1E] px-2.5 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:border-[#F07878]"
            >
              <option value="All">All Knowledge Categories ({knowledgeBase.length})</option>
              {KNOWLEDGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[#E5E7EB] dark:divide-[#29292B] max-h-[65vh] overflow-y-auto">
            {filtered.map((doc) => {
              const selected = !editingNew && activeDoc?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    setEditingNew(false);
                    setSelectedDocId(doc.id);
                  }}
                  className={`w-full text-left p-4 space-y-1 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#F07878]/[0.07] dark:bg-[#F07878]/12 shadow-[inset_2px_0_0_#E85D68]'
                      : 'hover:bg-[#F4F4F5] dark:hover:bg-[#1E1E20]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#C4454F] font-semibold">{doc.category}</span>
                    <span className="font-mono text-[#737373] dark:text-[#9CA3AF]">{doc.id}</span>
                  </div>
                  <div className="text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]">
                    {doc.title}
                  </div>
                  <p className="text-xs text-[#525252] dark:text-[#A3A3A3] line-clamp-2">
                    {doc.content}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Detail / Create Form */}
        <div className="lg:col-span-7 surface-card p-5 sm:p-6">
          {editingNew ? (
            <form onSubmit={handleCreateDoc} className="space-y-4 text-xs">
              <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB] dark:border-[#29292B]">
                <h2 className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  Add Verified Policy / Troubleshooting Doc
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingNew(false)}
                  className="text-[#525252] dark:text-[#A3A3A3] hover:text-[#E85D68] font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#252525] dark:text-[#F5F5F5]">
                  Document Title *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., International Customs & Duty Delay Policy"
                  className={INPUT_CLS}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-[#252525] dark:text-[#F5F5F5]">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                    className={INPUT_CLS}
                  >
                    {KNOWLEDGE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-[#252525] dark:text-[#F5F5F5]">
                    Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="customs, shipping, delay"
                    className={INPUT_CLS}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#252525] dark:text-[#F5F5F5]">
                  Verified Content *
                </label>
                <textarea
                  required
                  minLength={15}
                  rows={10}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write exact verified troubleshooting steps, rules, eligibility criteria, and escalation requirements..."
                  className={`${INPUT_CLS} leading-relaxed`}
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white font-semibold disabled:opacity-50 transition-colors cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save to Knowledge Base'}
              </button>
            </form>
          ) : activeDoc ? (
            <div className="space-y-4 text-xs">
              <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] dark:border-[#29292B] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#C4454F] font-semibold">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{activeDoc.category}</span>
                    <span className="font-mono font-normal text-[#737373] dark:text-[#9CA3AF]">
                      · {activeDoc.id}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#252525] dark:text-[#F5F5F5] mt-1.5">
                    {activeDoc.title}
                  </h2>
                  {activeDoc.fileName && (
                    <div className="text-[11px] text-[#737373] dark:text-[#9CA3AF] mt-1 font-mono">
                      Uploaded file: {activeDoc.fileName}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDocToDeleteId(activeDoc.id)}
                  className="p-2 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] hover:border-[#F07878] hover:bg-[#F07878]/10 text-[#737373] hover:text-[#E85D68] transition-colors cursor-pointer"
                  title="Delete document"
                  aria-label={`Delete ${activeDoc.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] border border-[#E5E7EB] dark:border-[#29292B] p-4 whitespace-pre-wrap text-[13px] text-[#252525] dark:text-[#E5E5E5] leading-relaxed">
                {activeDoc.content}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#737373] dark:text-[#9CA3AF]">
                <div className="flex flex-wrap gap-2">
                  {activeDoc.tags.map((t) => (
                    <span key={t} className="font-mono text-[#525252] dark:text-[#A3A3A3]">
                      #{t}
                    </span>
                  ))}
                </div>
                <span className="font-mono tabular-nums">
                  Updated {formatShortDateTime(activeDoc.updatedAt)}
                </span>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-[#737373] dark:text-[#9CA3AF]">
              Select a document or create a new policy guide.
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={docToDeleteId !== null}
        title="Delete Knowledge Base document?"
        description="This document will no longer be available as source material for future AI diagnosis and resolution suggestions."
        confirmLabel="Delete document"
        loading={deleting}
        onCancel={() => setDocToDeleteId(null)}
        onConfirm={() => void handleDeleteDoc()}
      />
    </div>
  );
}
