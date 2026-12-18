import { AttachedFilePayload } from '../types/chat.ts';
import { formatAttachmentsForPrompt, summarizeFileStructure } from '../lib/fileUpload.ts';
import { stripReasoningBlocks } from '../lib/streamConfig.ts';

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
  activeFiles: AttachedFilePayload[];
}

const DEFAULT_MAX_CONTEXT_CHARS = 38_000;
const DEFAULT_MAX_RECENT_MESSAGES = 14;
const MAX_PRESERVED_CONVERSATION_FILES = 5;

/**
 * Builds a bounded, context-preserving message list for inference.
 * Keeps the opening topic anchor, a compact digest of skipped middle turns,
 * and preserves uploaded files (including multi-turn historical files for comparison
 * and follow-up Q&A) with query-targeted chunk retrieval.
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
      activeFiles: [],
    };
  }

  const latestUserQuery =
    [...history].reverse().find(m => m.role === 'user')?.content || '';

  // Collect all distinct files uploaded across the conversation (newest first, up to 5)
  const fileByName = new Map<string, { file: AttachedFilePayload; msgIndex: number }>();
  for (let i = history.length - 1; i >= 0; i--) {
    const atts = history[i].attachments;
    if (!atts || atts.length === 0) continue;
    for (const att of atts) {
      if (!fileByName.has(att.name) && fileByName.size < MAX_PRESERVED_CONVERSATION_FILES) {
        fileByName.set(att.name, { file: att, msgIndex: i });
      }
    }
  }

  // Current turn attachments take precedence for identical names
  for (const att of currentAttachments) {
    fileByName.set(att.name, { file: att, msgIndex: history.length - 1 });
  }

  const activeFiles = Array.from(fileByName.values()).map(v => v.file);
  const preservedAttachmentNames = activeFiles.map(f => f.name);

  // Track which message indices hold the most recent copy of preserved historical files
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
    const rawText = msg.content.trim();
    const text =
      msg.role === 'assistant'
        ? stripReasoningBlocks(rawText) || '[Completed internal reasoning]'
        : rawText;

    if (isLastMessage && currentAttachments.length > 0) {
      // Combine current attachments with earlier files if comparing across turns
      const combined = [...currentAttachments];
      for (const f of activeFiles) {
        if (!combined.some(c => c.name === f.name)) {
          combined.push(f);
        }
      }
      return `${text}${formatAttachmentsForPrompt(combined, latestUserQuery)}`;
    }

    if (msg.attachments && msg.attachments.length > 0) {
      if (index === latestHistoricalAttachmentIdx) {
        return `${text}${formatAttachmentsForPrompt(activeFiles, latestUserQuery)}`;
      }

      const summaryList = msg.attachments
        .map(f => `${f.name} (${f.structureSummary || summarizeFileStructure(f)})`)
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
    const anchor = skippedMessages[0];
    const anchorVisible =
      anchor.role === 'assistant' ? stripReasoningBlocks(anchor.content) : anchor.content;
    const anchorSnippet = anchorVisible.replace(/\s+/g, ' ').trim().slice(0, 220);
    const middleSnippets = skippedMessages
      .slice(1, 7)
      .map((m, idx) => {
        const prefix = m.role === 'user' ? 'User' : 'Assistant';
        const visible = m.role === 'assistant' ? stripReasoningBlocks(m.content) : m.content;
        const normalized = visible.replace(/\s+/g, ' ').trim();
        const snippet = normalized.slice(0, 140);
        return `${idx + 2}. ${prefix}: ${snippet}${normalized.length > 140 ? '...' : ''}`;
      })
      .join('\n');

    const digestLines = [
      `CONVERSATION CONTEXT DIGEST (${skippedMessages.length} earlier messages compressed to fit context budget):`,
      `- Initial user request: ${anchorSnippet}${anchor.content.length > 220 ? '...' : ''}`,
    ];
    if (middleSnippets) {
      digestLines.push(`- Subsequent turns summary:\n${middleSnippets}`);
    }

    // Preserve active uploaded files even if all attachment turns fell outside recent window
    if (
      activeFiles.length > 0 &&
      latestHistoricalAttachmentIdx >= 0 &&
      latestHistoricalAttachmentIdx < firstIncludedIndex
    ) {
      digestLines.push(formatAttachmentsForPrompt(activeFiles, latestUserQuery));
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
    preservedAttachmentNames,
    activeFiles,
  };
}
