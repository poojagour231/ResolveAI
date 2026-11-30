// Compatibility facade re-exporting the OpenRouter AI service.
export {
  AIServiceError,
  AIServiceError as GenAIServiceError,
  DEFAULT_OPENROUTER_FALLBACK_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  analyzeComplaintWithAI,
  analyzeComplaintWithAI as analyzeComplaintWithGemma,
  explainSimilarityWithAI,
  explainSimilarityWithAI as explainSimilarityWithGemma,
  filterSuppliedMissingInfo,
  generateCopilotReplyWithAI,
  generateCopilotReplyWithAI as generateCopilotReplyWithGemma,
  getActiveModel,
  getFallbackModel,
  isOpenRouterKeyConfigured,
  sanitizeLogText,
  sanitizeNoUnverifiedRefundPromise,
  stripJsonCodeFences,
  validateAnalysisPayload,
  verifyResolutionStepWithAI,
  verifyResolutionStepWithAI as verifyResolutionStepWithGemma,
} from './openrouter';
export type { CopilotMode, ResolutionVerifyResult } from './openrouter';
