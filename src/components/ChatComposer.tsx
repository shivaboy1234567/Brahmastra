import React, { useRef, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Square,
  Globe,
  Paperclip,
  Mic,
  MicOff,
  ChevronDown,
  SlidersHorizontal,
  X,
  FileText,
  FileSpreadsheet,
  FileCode2,
  Presentation,
  Loader2,
  AlertTriangle,
  Upload,
} from 'lucide-react';
import { AttachedFilePayload, EffortLevel, EFFORT_OPTIONS } from '../types/chat.ts';
import { getAuthHeaders } from '../lib/firebase.ts';
import {
  MAX_FILES_PER_MESSAGE,
  readAndValidateBrowserFile,
  SUPPORTED_FILE_EXTENSIONS,
} from '../lib/fileUpload.ts';
import { EffortSlider } from './EffortSlider.tsx';

interface ChatComposerProps {
  onSendMessage: (content: string, webSearch: boolean, attachments?: AttachedFilePayload[]) => void;
  onStopGeneration: () => void;
  isGenerating: boolean;
  effort: EffortLevel;
  onEffortChange: (effort: EffortLevel) => void;
  searchStatus?: { status: string; query: string } | null;
  initialPrompt?: string;
  isCentered?: boolean;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  onSendMessage,
  onStopGeneration,
  isGenerating,
  effort,
  onEffortChange,
  searchStatus,
  initialPrompt,
  isCentered = false,
}) => {
  const [content, setContent] = useState('');
  const [webSearch, setWebSearch] = useState(false);
  const [isEffortOpen, setIsEffortOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFilePayload[]>([]);
  const [isParsingFiles, setIsParsingFiles] = useState(false);
  const [parsingFileName, setParsingFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const effortMenuRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const voiceBaseContentRef = useRef<string>('');

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(scrollHeight, 180)}px`;
    }
  }, [content]);

  useEffect(() => {
    if (initialPrompt) {
      setContent(initialPrompt);
      textareaRef.current?.focus();
    }
  }, [initialPrompt]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (effortMenuRef.current && !effortMenuRef.current.contains(e.target as Node)) {
        setIsEffortOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsEffortOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const canSubmit = (content.trim().length > 0 || attachedFiles.length > 0) && !isGenerating && !isParsingFiles;

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSubmit) return;

    const promptText =
      content.trim() ||
      `Analyze the attached file${attachedFiles.length > 1 ? 's' : ''} (${attachedFiles.map(f => f.name).join(', ')}) and summarize the key contents.`;

    onSendMessage(promptText, webSearch, attachedFiles.length > 0 ? attachedFiles : undefined);
    setContent('');
    setAttachedFiles([]);
    setFileError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const processIncomingFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;

    setFileError(null);
    setIsParsingFiles(true);
    const errors: string[] = [];
    const validAdditions: AttachedFilePayload[] = [];
    let currentCount = attachedFiles.length;

    try {
      for (let i = 0; i < files.length; i++) {
        if (currentCount >= MAX_FILES_PER_MESSAGE) {
          errors.push(`Maximum ${MAX_FILES_PER_MESSAGE} files allowed per message.`);
          break;
        }

        const file = files[i];
        setParsingFileName(file.name);
        const result = await readAndValidateBrowserFile(file, getAuthHeaders);
        if (result.ok) {
          validAdditions.push(result.file);
          currentCount++;
        } else {
          errors.push(result.error);
        }
      }
    } finally {
      setIsParsingFiles(false);
      setParsingFileName(null);
    }

    if (validAdditions.length > 0) {
      setAttachedFiles(prev => [...prev, ...validAdditions]);
    }
    if (errors.length > 0) {
      setFileError(errors.join(' '));
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await processIncomingFiles(files);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isGenerating && !isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isGenerating) return;
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      await processIncomingFiles(e.dataTransfer.files);
    }
  };

  const renderAttachmentIcon = (file: AttachedFilePayload) => {
    if (file.category === 'spreadsheet' || file.extension === '.csv') {
      return <FileSpreadsheet className="w-3.5 h-3.5 text-[#F5B82E] shrink-0" />;
    }
    if (file.category === 'presentation') {
      return <Presentation className="w-3.5 h-3.5 text-[#F5B82E] shrink-0" />;
    }
    if (file.category === 'code' || file.category === 'data') {
      return <FileCode2 className="w-3.5 h-3.5 text-[#F5B82E] shrink-0" />;
    }
    return <FileText className="w-3.5 h-3.5 text-[#F5B82E] shrink-0" />;
  };

  const toggleSpeechRecognition = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceNotice('Speech-to-text is not supported in this browser.');
      setTimeout(() => setVoiceNotice(null), 4000);
      return;
    }

    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';
      voiceBaseContentRef.current = content.trim();

      recognition.onstart = () => {
        setIsRecording(true);
      };

      recognition.onresult = (event: any) => {
        let sessionTranscript = '';
        for (let i = 0; i < event.results.length; i++) {
          sessionTranscript += event.results[i][0].transcript;
        }
        const cleanTranscript = sessionTranscript.trim();
        const base = voiceBaseContentRef.current;
        setContent(base ? (cleanTranscript ? `${base} ${cleanTranscript}` : base) : cleanTranscript);
      };

      recognition.onerror = () => {
        setIsRecording(false);
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsRecording(false);
    }
  };

  const currentEffortObj = EFFORT_OPTIONS.find(o => o.level === effort) || EFFORT_OPTIONS[1];

  return (
    <div className={`w-full max-w-[800px] mx-auto px-3 sm:px-6 ${isCentered ? 'pb-2' : 'pb-safe pt-2 pb-3 sm:pb-4'}`}>
      {/* Live web searching indicator */}
      {searchStatus?.status === 'searching' && (
        <div className="mb-2 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F5B82E]/12 text-[#18181A] dark:text-[#F3F3F0] text-xs border border-[#F5B82E]/35 w-fit mx-auto">
          <Globe className="w-3.5 h-3.5 text-[#F5B82E] animate-pulse shrink-0" />
          <span className="truncate max-w-[260px] sm:max-w-md">
            Searching the web…{searchStatus.query ? ` (${searchStatus.query})` : ''}
          </span>
        </div>
      )}

      {/* Voice notice */}
      {voiceNotice && (
        <div className="mb-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bm-elevated text-[#5C5C57] dark:text-[#A4A4A0] text-xs border w-fit mx-auto">
          <span>{voiceNotice}</span>
          <button
            type="button"
            onClick={() => setVoiceNotice(null)}
            className="text-[#8A8A84] hover:text-[#18181A] dark:hover:text-[#F3F3F0] cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* File validation error notice */}
      {fileError && (
        <div className="mb-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs border border-rose-500/30 max-w-2xl mx-auto">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{fileError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFileError(null)}
            className="text-rose-400 hover:text-rose-600 dark:hover:text-rose-200 cursor-pointer shrink-0"
            aria-label="Dismiss file error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Quiet Primary Composer */}
      <form
        onSubmit={handleSubmit}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative bm-composer border rounded-[22px] shadow-xs focus-within:border-[var(--border-strong)] transition-[border-color,box-shadow] p-2.5 sm:p-3 flex flex-col gap-1.5 text-left ${
          isDragging ? 'border-[#F5B82E] ring-2 ring-[#F5B82E]/30' : ''
        }`}
      >
        {isDragging && (
          <div className="absolute inset-0 z-20 rounded-[22px] bg-[#FAF9F6]/92 dark:bg-[#191A1D]/92 border-2 border-dashed border-[#F5B82E] flex items-center justify-center gap-2 text-xs font-medium text-[#18181A] dark:text-[#F3F3F0] pointer-events-none">
            <Upload className="w-4 h-4 text-[#F5B82E]" />
            <span>Drop PDF, Word, Excel, PowerPoint, CSV, or code files to attach</span>
          </div>
        )}

        {/* File extraction progress */}
        {isParsingFiles && (
          <div className="flex items-center gap-2 px-2 py-1 text-xs text-[#5C5C57] dark:text-[#A4A4A0]">
            <Loader2 className="w-3.5 h-3.5 text-[#F5B82E] animate-spin shrink-0" />
            <span className="truncate">
              Reading &amp; extracting{parsingFileName ? ` ${parsingFileName}` : ' file'}…
            </span>
          </div>
        )}

        {/* Attached files */}
        {attachedFiles.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1.5 pt-0.5 pb-1">
            {attachedFiles.map((file, idx) => {
              const hasWarning = Boolean(
                file.truncated || file.partialNote || (file.metadata?.warnings && file.metadata.warnings.length > 0)
              );
              const detailText =
                file.extension === '.pdf' && file.metadata?.pageCount
                  ? `PDF · ${file.metadata.pageCount}p · ${file.sizeLabel}`
                  : file.extension === '.xlsx' && file.metadata?.sheetNames?.length
                  ? `XLSX · ${file.metadata.sheetNames.length}sh · ${file.sizeLabel}`
                  : file.extension === '.pptx' && file.metadata?.slideCount
                  ? `PPTX · ${file.metadata.slideCount}sl · ${file.sizeLabel}`
                  : file.extension === '.docx'
                  ? `DOCX · ${file.lineCount}L · ${file.sizeLabel}`
                  : `${file.lineCount}L · ${file.sizeLabel}`;

              return (
                <div
                  key={file.id || idx}
                  title={file.partialNote || file.structureSummary || file.name}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] bm-elevated text-[#18181A] dark:text-[#F3F3F0] text-xs border"
                >
                  {renderAttachmentIcon(file)}
                  <span className="font-medium truncate max-w-[130px] sm:max-w-[170px]">{file.name}</span>
                  <span className="text-[11px] font-mono tabular-nums text-[#8A8A84] dark:text-[#777A80]">
                    {detailText}
                  </span>
                  {hasWarning && (
                    <AlertTriangle
                      className="w-3 h-3 text-amber-500 shrink-0"
                      aria-label={file.partialNote || 'Partially extracted'}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setAttachedFiles(prev => prev.filter((_, i) => i !== idx))}
                    className="hover:text-rose-500 p-0.5 ml-0.5 cursor-pointer"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Text Input Area (text-base prevents mobile auto-zoom) */}
        <textarea
          ref={textareaRef}
          value={content}
          onChange={e => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask Brahmāstra anything…"
          rows={1}
          disabled={isGenerating}
          className="w-full px-1.5 py-1.5 text-base sm:text-[15px] bg-transparent text-[#18181A] dark:text-[#F3F3F0] placeholder-[#8A8A84] dark:placeholder-[#777A80] resize-none focus:outline-hidden leading-relaxed max-h-[160px] sm:max-h-[180px]"
        />

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={SUPPORTED_FILE_EXTENSIONS.join(',')}
          onChange={handleFileSelect}
          className="hidden"
        />

        {/* Single-Row Balanced Control Strip */}
        <div className="flex items-center justify-between gap-2 pt-1">
          {/* Left: Attach, Web Search, Effort Slider Popover */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isGenerating || isParsingFiles}
              className="w-9 h-9 rounded-[11px] text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-40"
              title="Attach PDF, Word, Excel, PowerPoint, text, or code file"
              aria-label="Attach file"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setWebSearch(prev => !prev)}
              aria-pressed={webSearch}
              className={`h-9 px-2.5 sm:px-3 rounded-[11px] flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap border ${
                webSearch
                  ? 'bg-[#F5B82E]/15 border-[#F5B82E]/45 text-[#8F5E00] dark:text-[#F5B82E] font-semibold'
                  : 'border-transparent text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
              title="Live web search grounding"
            >
              <Globe className={`w-4 h-4 shrink-0 ${webSearch ? 'text-[#F5B82E]' : ''}`} />
              <span className="hidden xs:inline sm:inline">Search</span>
            </button>

            {/* Reasoning Effort Popover */}
            <div className="relative inline-block shrink-0" ref={effortMenuRef}>
              <button
                type="button"
                onClick={() => setIsEffortOpen(prev => !prev)}
                aria-expanded={isEffortOpen}
                aria-label={`Reasoning effort: ${currentEffortObj.label}`}
                className={`h-9 px-2.5 sm:px-3 rounded-[11px] flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                  isEffortOpen
                    ? 'bg-black/[0.05] dark:bg-white/[0.07] border-[var(--border-strong)] text-[#18181A] dark:text-[#F3F3F0]'
                    : 'border-transparent text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                }`}
                title="Adjust reasoning effort"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#F5B82E] shrink-0" />
                <span>Effort: {currentEffortObj.label}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#8A8A84] dark:text-[#777A80] shrink-0 transition-transform duration-150 ${
                    isEffortOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isEffortOpen && (
                <div
                  role="dialog"
                  aria-label="Reasoning effort selector"
                  className="fixed inset-x-3 bottom-24 sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-2.5 sm:w-[300px] bm-popover border rounded-2xl shadow-2xl p-4 z-50"
                >
                  <EffortSlider
                    value={effort}
                    onChange={onEffortChange}
                    onAfterSelect={() => setIsEffortOpen(false)}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Right: Voice Input & Primary Send / Stop */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleSpeechRecognition}
              disabled={isGenerating}
              className={`w-9 h-9 rounded-[11px] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 ${
                isRecording
                  ? 'bg-rose-500 text-white'
                  : 'text-[#5C5C57] dark:text-[#A4A4A0] hover:text-[#18181A] dark:hover:text-[#F3F3F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
              title={isRecording ? 'Stop voice dictation' : 'Voice input'}
              aria-label={isRecording ? 'Stop voice dictation' : 'Voice input'}
            >
              {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            {isGenerating ? (
              <button
                type="button"
                onClick={onStopGeneration}
                className="w-9 h-9 rounded-xl bg-[#18181A] hover:bg-[#2A2A2E] dark:bg-[#F3F3F0] dark:hover:bg-white text-white dark:text-[#141416] flex items-center justify-center transition-colors cursor-pointer"
                title="Stop generation"
                aria-label="Stop generation"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSubmit}
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                  canSubmit
                    ? 'bg-[#F5B82E] hover:bg-[#F7C752] text-[#18181A] cursor-pointer shadow-2xs'
                    : 'bg-[#E8E6DF] dark:bg-[#24262A] text-[#8A8A84] dark:text-[#777A80] cursor-not-allowed'
                }`}
                title="Send message"
                aria-label="Send message"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.25]" />
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Quiet disclaimer */}
      {!isCentered && (
        <div className="text-center mt-1.5">
          <p className="text-[11px] text-[#8A8A84] dark:text-[#777A80]">
            Brahmāstra can make mistakes. Verify critical information.
          </p>
        </div>
      )}
    </div>
  );
};
