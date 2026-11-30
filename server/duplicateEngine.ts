import { ComplaintRecord, DuplicateCandidate } from '../src/types';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'that',
  'this',
  'with',
  'from',
  'have',
  'been',
  'was',
  'were',
  'are',
  'not',
  'but',
  'you',
  'your',
  'our',
  'my',
  'still',
  'please',
  'help',
  'issue',
  'problem',
  'complaint',
  'order',
  'customer',
  'when',
  'what',
  'where',
  'which',
  'about',
  'there',
  'their',
  'they',
  'into',
  'over',
  'after',
  'before',
  'since',
  'even',
  'also',
  'very',
  'just',
  'more',
  'than',
]);

export function tokenizeNormalized(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

function buildBigrams(tokens: string[]): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i += 1) {
    bigrams.add(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function findDuplicateCandidates(
  input: {
    id?: string;
    title: string;
    description: string;
    orderId?: string;
  },
  existingComplaints: ComplaintRecord[],
  limit = 4
): DuplicateCandidate[] {
  const sourceTokens = tokenizeNormalized(`${input.title} ${input.description}`);
  const sourceSet = new Set(sourceTokens);
  const sourceBigrams = buildBigrams(sourceTokens);
  const normalizedOrderId = (input.orderId ?? '').trim().toLowerCase();

  const matches: DuplicateCandidate[] = [];

  for (const existing of existingComplaints) {
    if (input.id && existing.id === input.id) continue;

    const targetTokens = tokenizeNormalized(`${existing.title} ${existing.description}`);
    const targetSet = new Set(targetTokens);
    const targetBigrams = buildBigrams(targetTokens);

    const tokenSim = jaccardSimilarity(sourceSet, targetSet);
    const bigramSim = jaccardSimilarity(sourceBigrams, targetBigrams);

    const existingOrderId = (existing.customer.orderId ?? '').trim().toLowerCase();
    const sameOrderId =
      normalizedOrderId.length >= 4 &&
      existingOrderId.length >= 4 &&
      normalizedOrderId === existingOrderId;

    let score = tokenSim * 0.65 + bigramSim * 0.35;
    if (sameOrderId) {
      score = Math.min(0.99, Math.max(score + 0.35, 0.72));
    }

    const matchedTerms: string[] = [];
    for (const token of sourceSet) {
      if (targetSet.has(token) && matchedTerms.length < 6) {
        matchedTerms.push(token);
      }
    }

    if (score >= 0.18 || sameOrderId) {
      matches.push({
        ticketId: existing.id,
        title: existing.title,
        category: existing.category,
        status: existing.status,
        similarityScore: Number(score.toFixed(2)),
        matchedTerms,
        sameOrderId,
        createdAt: existing.createdAt,
      });
    }
  }

  return matches.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, limit);
}
