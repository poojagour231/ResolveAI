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
    customerEmail?: string;
    customerName?: string;
    createdAt?: string;
  },
  existingComplaints: ComplaintRecord[],
  limit = 4
): DuplicateCandidate[] {
  const sourceTokens = tokenizeNormalized(`${input.title} ${input.description}`);
  const sourceSet = new Set(sourceTokens);
  const sourceBigrams = buildBigrams(sourceTokens);
  const normalizedOrderId = (input.orderId ?? '').trim().toLowerCase();
  const normalizedEmail = (input.customerEmail ?? '').trim().toLowerCase();
  const normalizedName = (input.customerName ?? '').trim().toLowerCase();
  const sourceMs = input.createdAt ? new Date(input.createdAt).getTime() : Date.now();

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

    const existingEmail = (existing.customer.email ?? '').trim().toLowerCase();
    const customerEmailMatch =
      Boolean(normalizedEmail) && Boolean(existingEmail) && normalizedEmail === existingEmail;

    const existingName = (existing.customer.name ?? '').trim().toLowerCase();
    const customerNameMatch =
      Boolean(normalizedName) &&
      Boolean(existingName) &&
      normalizedName !== 'anonymous customer' &&
      existingName !== 'anonymous customer' &&
      normalizedName === existingName;

    const sameCustomer = customerEmailMatch || customerNameMatch;

    const existingMs = new Date(existing.createdAt).getTime();
    const minutesApart =
      Number.isFinite(sourceMs) && Number.isFinite(existingMs)
        ? Math.round(Math.abs(sourceMs - existingMs) / 60_000)
        : undefined;

    const rawTextScore = tokenSim * 0.65 + bigramSim * 0.35;
    let score = rawTextScore;
    if (sameOrderId) {
      score = Math.min(0.99, Math.max(score + 0.35, 0.72));
    }
    if (sameCustomer && rawTextScore >= 0.6) {
      score = Math.min(0.99, score + 0.12);
    }

    // Confirmed duplicate requires the SAME customer plus either same order with strong overlap
    // or very high complaint text similarity. Similar issues from different customers stay separate.
    const isConfirmedDuplicate =
      sameCustomer &&
      ((sameOrderId && rawTextScore >= 0.45) ||
        rawTextScore >= 0.8 ||
        (input.title.trim().toLowerCase() === existing.title.trim().toLowerCase() &&
          input.description.trim().toLowerCase() === existing.description.trim().toLowerCase()));

    const relationship = isConfirmedDuplicate
      ? 'confirmed_duplicate'
      : sameOrderId
        ? 'same_order_related'
        : 'similar_pattern';

    const matchedTerms: string[] = [];
    for (const token of sourceSet) {
      if (targetSet.has(token) && matchedTerms.length < 6) {
        matchedTerms.push(token);
      }
    }

    if (score >= 0.18 || sameOrderId) {
      const explanation = isConfirmedDuplicate
        ? `Matches ${existing.id} from the same customer${sameOrderId ? ` and order #${existing.customer.orderId}` : ''}${minutesApart !== undefined ? ` (${minutesApart}m apart)` : ''}.`
        : sameOrderId
          ? `Related to the same order #${existing.customer.orderId} as ${existing.id}.`
          : `Similar wording to ${existing.id}, but submitted by a different customer — kept as a separate ticket.`;

      matches.push({
        ticketId: existing.id,
        title: existing.title,
        category: existing.category,
        status: existing.status,
        similarityScore: Number(score.toFixed(2)),
        matchedTerms,
        sameOrderId,
        sameCustomer,
        customerEmailMatch,
        customerNameMatch,
        minutesApart,
        relationship,
        createdAt: existing.createdAt,
        explanation,
      });
    }
  }

  return matches
    .sort((a, b) => {
      const rank = { confirmed_duplicate: 3, same_order_related: 2, similar_pattern: 1 };
      const rA = rank[a.relationship ?? 'similar_pattern'];
      const rB = rank[b.relationship ?? 'similar_pattern'];
      if (rB !== rA) return rB - rA;
      if (b.similarityScore !== a.similarityScore) return b.similarityScore - a.similarityScore;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    })
    .slice(0, limit);
}
