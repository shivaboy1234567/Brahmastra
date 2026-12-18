export const CHAT_CONNECTION_TIMEOUT_MS = 90_000;
export const CHAT_STREAM_IDLE_TIMEOUT_MS = 90_000;
export const SSE_KEEPALIVE_INTERVAL_MS = 10_000;

export interface ReasoningStreamState {
  isInsideThinkTag: boolean;
  hasClosedThinkTag: boolean;
  hasEmittedContent: boolean;
  hasEmittedReasoning: boolean;
  accumulatedContent: string;
}

export function createReasoningStreamState(): ReasoningStreamState {
  return {
    isInsideThinkTag: false,
    hasClosedThinkTag: false,
    hasEmittedContent: false,
    hasEmittedReasoning: false,
    accumulatedContent: '',
  };
}

export interface UpstreamDeltaInput {
  content?: string | null;
  reasoning?: string | null;
  text?: string | null;
}

/**
 * Normalizes OpenAI/NVIDIA NIM streaming deltas (reasoning_content + content + legacy text)
 * into live SSE text chunks, wrapping streamed reasoning in <think>...</think> so
 * MessageItem renders reasoning live and the client stream never stalls waiting for final content.
 */
export function processUpstreamDelta(
  delta: UpstreamDeltaInput,
  state: ReasoningStreamState
): string[] {
  const chunks: string[] = [];

  if (typeof delta.reasoning === 'string' && delta.reasoning.length > 0) {
    state.hasEmittedReasoning = true;
    if (!state.isInsideThinkTag && !state.hasClosedThinkTag) {
      state.isInsideThinkTag = true;
      chunks.push('<think>\n');
    }
    chunks.push(delta.reasoning);
  }

  const answerChunk =
    typeof delta.content === 'string' && delta.content.length > 0
      ? delta.content
      : typeof delta.text === 'string' && delta.text.length > 0
      ? delta.text
      : null;

  if (answerChunk !== null) {
    if (state.isInsideThinkTag && !state.hasClosedThinkTag) {
      state.isInsideThinkTag = false;
      state.hasClosedThinkTag = true;
      chunks.push('\n</think>\n\n');
    }
    state.hasEmittedContent = true;
    state.accumulatedContent += answerChunk;
    chunks.push(answerChunk);
  }

  return chunks;
}

/**
 * Ensures any open <think> block is closed cleanly if the upstream stream finishes
 * without emitting final answer content.
 */
export function finalizeReasoningStream(state: ReasoningStreamState): string[] {
  if (state.isInsideThinkTag && !state.hasClosedThinkTag) {
    state.isInsideThinkTag = false;
    state.hasClosedThinkTag = true;
    return ['\n</think>'];
  }
  return [];
}

/**
 * Strips closed and trailing unclosed <think>...</think> or <thought>...</thought>
 * reasoning blocks, returning only user-facing message text.
 */
export function stripReasoningBlocks(rawText: string): string {
  if (typeof rawText !== 'string' || !rawText) return '';
  return rawText
    .replace(/<(think|thought)>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<(think|thought)>[\s\S]*$/gi, '')
    .trim();
}
