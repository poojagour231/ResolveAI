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
    <div className="p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
            Knowledge Base & Company Policies
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Verified FAQs, troubleshooting guides, refund rules, and SLA policies used by OpenRouter
            during complaint diagnosis and resolution planning.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="px-3 py-2 rounded-md border border-slate-300 dark:border-[#26344B] bg-white dark:bg-[#111B2E] hover:bg-slate-50 dark:hover:bg-[#17243A] text-xs font-medium flex items-center gap-1.5 cursor-pointer">
            <FileUp className="w-3.5 h-3.5 text-[#22D3EE]" />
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
            className="px-3.5 py-2 rounded-md bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            New Policy / Guide
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#EF4444]">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] overflow-hidden flex flex-col">
          <div className="p-3 border-b border-slate-200 dark:border-[#26344B] space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search guides, policies, tags..."
                className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-1.5 text-xs"
            >
              <option value="All">All Knowledge Categories ({knowledgeBase.length})</option>
              {KNOWLEDGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-[#26344B] max-h-[65vh] overflow-y-auto">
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
                  className={`w-full text-left p-4 space-y-1 transition-colors ${
                    selected
                      ? 'bg-[#8B5CF6]/10'
                      : 'hover:bg-slate-50 dark:hover:bg-[#17243A]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#22D3EE] font-medium">{doc.category}</span>
                    <span className="font-mono text-slate-400">{doc.id}</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {doc.title}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] line-clamp-2">
                    {doc.content}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Detail / Create Form */}
        <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5">
          {editingNew ? (
            <form onSubmit={handleCreateDoc} className="space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Add Verified Policy / Troubleshooting Doc</h2>
                <button
                  type="button"
                  onClick={() => setEditingNew(false)}
                  className="text-slate-500 hover:underline"
                >
                  Cancel
                </button>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Document Title *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., International Customs & Duty Delay Policy"
                  className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                    className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2.5 py-2 text-xs"
                  >
                    {KNOWLEDGE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Tags (comma separated)</label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="customs, shipping, delay"
                    className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Verified Content *</label>
                <textarea
                  required
                  minLength={15}
                  rows={10}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write exact verified troubleshooting steps, rules, eligibility criteria, and escalation requirements..."
                  className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] p-3 text-xs leading-relaxed"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-md bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-medium disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save to Knowledge Base'}
              </button>
            </form>
          ) : activeDoc ? (
            <div className="space-y-4 text-xs">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-[#26344B] pb-3">
                <div>
                  <div className="flex items-center gap-2 text-[11px] text-[#22D3EE]">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{activeDoc.category}</span>
                    <span className="font-mono text-slate-400">· {activeDoc.id}</span>
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC] mt-1">
                    {activeDoc.title}
                  </h2>
                  {activeDoc.fileName && (
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Uploaded file: {activeDoc.fileName}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDocToDeleteId(activeDoc.id)}
                  className="p-1.5 rounded border border-slate-200 dark:border-[#26344B] hover:border-[#EF4444] text-slate-400 hover:text-[#EF4444]"
                  title="Delete document"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-4 whitespace-pre-wrap text-slate-700 dark:text-[#F8FAFC] leading-relaxed">
                {activeDoc.content}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <div className="flex flex-wrap gap-1.5">
                  {activeDoc.tags.map((t) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B]"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
                <span className="font-mono">Updated {formatShortDateTime(activeDoc.updatedAt)}</span>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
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
