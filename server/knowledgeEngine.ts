import { KnowledgeDoc } from '../src/types';
import { tokenizeNormalized } from './duplicateEngine';

export interface KnowledgeMatch {
  doc: KnowledgeDoc;
  score: number;
  matchedTerms: string[];
}

export function matchKnowledgeDocs(
  query: { title: string; description: string; categoryHint?: string },
  docs: KnowledgeDoc[],
  limit = 4
): KnowledgeMatch[] {
  if (!docs || docs.length === 0) return [];

  const queryTokens = new Set(tokenizeNormalized(`${query.title} ${query.description}`));
  const categoryLower = (query.categoryHint ?? '').toLowerCase();

  const scored: KnowledgeMatch[] = [];

  for (const doc of docs) {
    const docText = `${doc.title} ${doc.category} ${doc.tags.join(' ')} ${doc.content}`;
    const docTokens = new Set(tokenizeNormalized(docText));
    const titleTokens = new Set(tokenizeNormalized(`${doc.title} ${doc.tags.join(' ')}`));

    const matchedTerms: string[] = [];
    let score = 0;

    for (const token of queryTokens) {
      if (titleTokens.has(token)) {
        score += 2.2;
        if (!matchedTerms.includes(token)) matchedTerms.push(token);
      } else if (docTokens.has(token)) {
        score += 1;
        if (!matchedTerms.includes(token)) matchedTerms.push(token);
      }
    }

    if (categoryLower && doc.category.toLowerCase().includes(categoryLower)) {
      score += 2.0;
    }

    if (score > 0) {
      scored.push({
        doc,
        score: Number(score.toFixed(2)),
        matchedTerms: matchedTerms.slice(0, 6),
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function buildKnowledgePromptContext(matches: KnowledgeMatch[]): string {
  if (matches.length === 0) {
    return 'No matching verified company Knowledge Base documents were found. Do NOT invent company policies, timelines, or refund guarantees; mark policy_clarification_needed=true if a policy decision is required.';
  }

  return matches
    .map(
      (m, idx) =>
        `[Doc ${idx + 1}] ID="${m.doc.id}" | Title="${m.doc.title}" | Category="${m.doc.category}"\nContent:\n${m.doc.content.slice(0, 1200)}`
    )
    .join('\n\n---\n\n');
}
