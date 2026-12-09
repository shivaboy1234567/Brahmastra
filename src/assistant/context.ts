import { AttachedFilePayload } from '../types/chat.ts';
import { formatAttachmentsForPrompt, summarizeFileStructure } from '../lib/fileUpload.ts';

export interface ContextMessageInput {
  role: 'user' | 'assistant';
  content: string;
  attachments?: AttachedFilePayload[];
}

export interface BuiltConversationContext {
  messages: { role: 'user' | 'assistant' | 'system'; content: string }[];
  droppedCount: number;
  summarizedTurns: number;
  preservedAttachmentNames: string[];
}

const DEFAULT_MAX_CONTEXT_CHARS = 28_000;
const DEFAULT_MAX_RECENT_MESSAGES = 14;

/**
 * Builds a bounded, context-preserving message list for inference.
 * Keeps the opening topic anchor and a compact digest of skipped middle turns
 * instead of blindly discarding history beyond a fixed slice.
 */
export function buildConversationContext(
  history: ContextMessageInput[],
  currentAttachments: AttachedFilePayload[] = [],
  options: { maxChars?: number; maxRecentMessages?: number } = {}
): BuiltConversationContext {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CONTEXT_CHARS;
  const maxRecent = options.maxRecentMessages ?? DEFAULT_MAX_RECENT_MESSAGES;

  if (history.length === 0) {
    return {
      messages: [],
      droppedCount: 0,
      summarizedTurns: 0,
      preservedAttachmentNames: [],
    };
  }

  const preservedAttachmentNames = new Set<string>(currentAttachments.map(f => f.name));

  // Find most recent historical message with attachments (in case user asks follow-up questions)
  let latestHistoricalAttachmentIdx = -1;
  if (currentAttachments.length === 0) {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].attachments && history[i].attachments!.length > 0) {
        latestHistoricalAttachmentIdx = i;
        break;
      }
    }
  }

  const renderMessageContent = (msg: ContextMessageInput, index: number): string => {
    const isLastMessage = index === history.length - 1;
    let text = msg.content.trim();

    if (isLastMessage && currentAttachments.length > 0) {
      return `${text}${formatAttachmentsForPrompt(currentAttachments)}`;
    }

    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        preservedAttachmentNames.add(att.name);
      }

      if (index === latestHistoricalAttachmentIdx) {
        return `${text}${formatAttachmentsForPrompt(msg.attachments)}`;
      }

      const summaryList = msg.attachments
        .map(f => `${f.name} (${summarizeFileStructure(f)})`)
        .join('; ');
      return `${text}\n\n[Previously attached files: ${summaryList}]`;
    }

    return text;
  };

  // Walk backwards from most recent turn while respecting message count and character budget
  const selectedIndices: number[] = [];
  let charBudget = 0;

  for (let i = history.length - 1; i >= 0; i--) {
    if (selectedIndices.length >= maxRecent) break;
    const rendered = renderMessageContent(history[i], i);
    const isLatest = i === history.length - 1;

    if (!isLatest && charBudget + rendered.length > maxChars) {
      break;
    }

    selectedIndices.unshift(i);
    charBudget += rendered.length;
  }

  const firstIncludedIndex = selectedIndices[0] ?? history.length;
  const skippedMessages = history.slice(0, firstIncludedIndex);
  const resultMessages: { role: 'user' | 'assistant' | 'system'; content: string }[] = [];

  if (skippedMessages.length > 0) {
    // Preserve opening anchor if skipped and build compact digest of omitted earlier turns
    const anchor = skippedMessages[0];
    const anchorSnippet = anchor.content.replace(/\s+/g, ' ').trim().slice(0, 220);
    const middleSnippets = skippedMessages
      .slice(1, 7)
      .map((m, idx) => {
        const prefix = m.role === 'user' ? 'User' : 'Assistant';
        const snippet = m.content.replace(/\s+/g, ' ').trim().slice(0, 140);
        return `${idx + 2}. ${prefix}: ${snippet}${m.content.length > 140 ? '...' : ''}`;
      })
      .join('\n');

    const digestLines = [
      `CONVERSATION CONTEXT DIGEST (${skippedMessages.length} earlier messages compressed to fit context budget):`,
      `- Initial user request: ${anchorSnippet}${anchor.content.length > 220 ? '...' : ''}`,
    ];
    if (middleSnippets) {
      digestLines.push(`- Subsequent turns summary:\n${middleSnippets}`);
    }

    // Include latest historical uploaded file even if its turn fell outside the recent slice
    if (latestHistoricalAttachmentIdx >= 0 && latestHistoricalAttachmentIdx < firstIncludedIndex) {
      const attFiles = history[latestHistoricalAttachmentIdx].attachments || [];
      for (const att of attFiles) {
        preservedAttachmentNames.add(att.name);
      }
      digestLines.push(formatAttachmentsForPrompt(attFiles));
    }

    resultMessages.push({
      role: 'system',
      content: digestLines.join('\n'),
    });
  }

  for (const idx of selectedIndices) {
    resultMessages.push({
      role: history[idx].role,
      content: renderMessageContent(history[idx], idx),
    });
  }

  return {
    messages: resultMessages,
    droppedCount: skippedMessages.length,
    summarizedTurns: skippedMessages.length,
    preservedAttachmentNames: Array.from(preservedAttachmentNames),
  };
}
