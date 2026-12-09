import React, { useRef, useEffect, useState } from 'react';
import {
  ArrowUp,
  Square,
  Globe,
  Plus,
  Mic,
  MicOff,
  ChevronDown,
  X,
  FileText,
  Check,
  Sparkles,
  BookOpen,
  Layers,
  Eraser,
} from 'lucide-react';
import { EffortLevel, EFFORT_OPTIONS, CoreSkillId } from '../types/chat.ts';
import { CORE_SKILLS, resolveCoreSkillCombination } from '../skills/core_skills.ts';

interface ChatComposerProps {
  onSendMessage: (content: string, webSearch: boolean) => void;
  onStopGeneration: () => void;
  isGenerating: boolean;
  effort: EffortLevel;
  onEffortChange: (effort: EffortLevel) => void;
  activeCoreSkills: CoreSkillId[];
  onToggleCoreSkill: (skillId: CoreSkillId) => void;
  onClearCoreSkills: () => void;
  searchStatus?: { status: string; query: string } | null;
  initialPrompt?: string;
  isCentered?: boolean;
  onOpenWidgetCreator?: () => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  onSendMessage,
  onStopGeneration,
  isGenerating,
  effort,
  onEffortChange,
  activeCoreSkills,
  onToggleCoreSkill,
  onClearCoreSkills,
  searchStatus,
  initialPrompt,
  isCentered = false,
  onOpenWidgetCreator,
}) => {
  const [content, setContent] = useState('');
  const [webSearch, setWebSearch] = useState(false);
  const [isEffortOpen, setIsEffortOpen] = useState(false);
  const [isActionsSheetOpen, setIsActionsSheetOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [attachedFiles, setAttachedFiles] = useState<{ name: string; size: string }[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const effortMenuRef = useRef<HTMLDivElement>(null);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(scrollHeight, 200)}px`;
    }
  }, [content]);

  // Sync initialPrompt
  useEffect(() => {
    if (initialPrompt) {
      setContent(initialPrompt);
      textareaRef.current?.focus();
    }
  }, [initialPrompt]);

  // Close effort and actions sheet dropdown on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (effortMenuRef.current && !effortMenuRef.current.contains(e.target as Node)) {
        setIsEffortOpen(false);
      }
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setIsActionsSheetOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!content.trim() || isGenerating) return;

    let fullPrompt = content.trim();
    if (attachedFiles.length > 0) {
      const fileContext = attachedFiles.map(f => `[Attached file: ${f.name} (${f.size})]`).join('\n');
      fullPrompt = `${fileContext}\n\n${fullPrompt}`;
    }

    onSendMessage(fullPrompt, webSearch);
    setContent('');
    setAttachedFiles([]);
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

  // File upload handler
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newAttachments: { name: string; size: string }[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const kb = Math.round(f.size / 1024);
      newAttachments.push({
        name: f.name,
        size: kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`,
      });
    }

    setAttachedFiles(prev => [...prev, ...newAttachments]);
    e.target.value = '';
  };

  // Speech Recognition integration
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

      recognition.onstart = () => {
        setIsRecording(true);
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setContent(prev => (prev ? `${prev} ${transcript}` : transcript));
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
  const activeCombination = resolveCoreSkillCombination(activeCoreSkills);

  const getCoreSkillIcon = (id: CoreSkillId) => {
    if (id === 'note') return BookOpen;
    if (id === 'arrange') return Layers;
    return Eraser;
  };

  return (
    <div className={`w-full max-w-3xl mx-auto px-2.5 sm:px-4 ${isCentered ? 'pb-2' : 'pb-safe pb-2.5 sm:pb-4'}`}>
      {/* Live web searching status pill */}
      {searchStatus && (
        <div className="mb-2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-400/20 text-stone-800 dark:text-stone-200 text-xs border border-amber-400/40 animate-pulse w-fit mx-auto shadow-xs">
          <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="truncate max-w-[260px] sm:max-w-md">Searching the web for "{searchStatus.query}"...</span>
        </div>
      )}

      {/* Voice notice */}
      {voiceNotice && (
        <div className="mb-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs border border-stone-200 dark:border-stone-700 w-fit mx-auto">
          <span>{voiceNotice}</span>
          <button
            type="button"
            onClick={() => setVoiceNotice(null)}
            className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pill Composer Container */}
      <form
        onSubmit={handleSubmit}
        className="relative bg-white dark:bg-[#232321] border border-stone-200/90 dark:border-stone-800 rounded-3xl shadow-md hover:shadow-lg focus-within:border-amber-400/80 dark:focus-within:border-amber-400/60 focus-within:ring-2 focus-within:ring-amber-400/20 transition-all p-1.5 sm:p-2 flex flex-col"
      >
        {/* Active Core AI Skills Indicator */}
        {activeCoreSkills.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-3 pt-1.5 pb-1 text-[11px] text-stone-600 dark:text-stone-300 border-b border-stone-100 dark:border-stone-800/80 mx-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                {activeCombination.label}
              </span>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span className="truncate text-stone-500 dark:text-stone-400">
                {activeCombination.outcome}
              </span>
            </div>
            <button
              type="button"
              onClick={onClearCoreSkills}
              className="text-[11px] text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset
            </button>
          </div>
        )}

        {/* Attached files chips */}
        {attachedFiles.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-1.5 pb-1">
            {attachedFiles.map((file, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-xs border border-stone-200 dark:border-stone-700"
              >
                <FileText className="w-3 h-3 text-amber-500 shrink-0" />
                <span className="font-medium truncate max-w-[120px] sm:max-w-[150px]">{file.name}</span>
                <span className="text-[10px] text-stone-400">({file.size})</span>
                <button
                  type="button"
                  onClick={() => setAttachedFiles(prev => prev.filter((_, i) => i !== idx))}
                  className="hover:text-rose-500 p-0.5 ml-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Text Input Area (16px / text-base on mobile to prevent iOS Safari auto-zoom) */}
        <textarea
          ref={textareaRef}
          value={content}
          onChange={e => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            activeCoreSkills.length > 0
              ? `Paste text or describe what to process with ${activeCombination.label}...`
              : 'Ask Brahmāstra anything...'
          }
          rows={1}
          disabled={isGenerating}
          className="w-full px-3 sm:px-4 pt-2 sm:pt-2.5 pb-1.5 text-base sm:text-[15px] bg-transparent text-stone-900 dark:text-stone-100 placeholder-stone-400 dark:placeholder-stone-500 resize-none focus:outline-hidden leading-relaxed max-h-[160px] sm:max-h-[200px]"
        />

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          onChange={handleFileSelect}
          className="hidden"
        />

        {/* Bottom Control Strip */}
        <div className="flex items-center justify-between gap-1.5 px-1.5 sm:px-2 pt-1 pb-0.5">
          {/* Mobile + Action Sheet Trigger (Mobile View Only) */}
          <div className="relative sm:hidden" ref={actionsMenuRef}>
            <button
              type="button"
              onClick={() => setIsActionsSheetOpen(prev => !prev)}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                isActionsSheetOpen || webSearch || effort !== 'mid' || activeCoreSkills.length > 0
                  ? 'bg-amber-400 text-stone-950 shadow-xs'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
              }`}
              title="Open tools and actions"
              aria-label="Open tools"
            >
              <Plus className={`w-4 h-4 transition-transform ${isActionsSheetOpen ? 'rotate-45' : ''}`} />
            </button>

            {/* Mobile Actions Bottom Sheet / Popover */}
            {isActionsSheetOpen && (
              <div className="fixed inset-x-3 bottom-20 bg-white dark:bg-[#1f1f1d] border border-stone-200/90 dark:border-stone-800 rounded-2xl shadow-2xl p-2.5 z-50 text-xs space-y-2 backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 duration-150">
                <div className="flex items-center justify-between px-1 pb-1.5 border-b border-stone-100 dark:border-stone-800/80">
                  <span className="font-semibold text-stone-900 dark:text-stone-100">Actions & Tools</span>
                  <button
                    type="button"
                    onClick={() => setIsActionsSheetOpen(false)}
                    className="p-1 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {/* Web Search Grounding Toggle */}
                  <button
                    type="button"
                    onClick={() => setWebSearch(prev => !prev)}
                    className={`flex items-center gap-2 p-2 rounded-xl text-left transition-all cursor-pointer border ${
                      webSearch
                        ? 'bg-amber-400/20 border-amber-400/60 text-stone-900 dark:text-stone-100 font-semibold'
                        : 'bg-stone-50 dark:bg-stone-800/50 border-stone-200/60 dark:border-stone-700/50 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    <Globe className={`w-4 h-4 ${webSearch ? 'text-amber-500' : 'text-stone-400'}`} />
                    <div>
                      <div className="font-medium text-xs">Web Search</div>
                      <div className="text-[10px] text-stone-400">{webSearch ? 'Enabled' : 'Off'}</div>
                    </div>
                  </button>

                  {/* Attach File */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsActionsSheetOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex items-center gap-2 p-2 rounded-xl text-left bg-stone-50 dark:bg-stone-800/50 border border-stone-200/60 dark:border-stone-700/50 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-stone-400" />
                    <div>
                      <div className="font-medium text-xs">Attach File</div>
                      <div className="text-[10px] text-stone-400">Doc or image</div>
                    </div>
                  </button>

                  {/* Component / Skills Creator Launcher */}
                  {onOpenWidgetCreator && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsActionsSheetOpen(false);
                        onOpenWidgetCreator();
                      }}
                      className="col-span-2 flex items-center gap-2 p-2 rounded-xl text-left bg-amber-400/15 border border-amber-400/40 text-stone-900 dark:text-stone-100 hover:bg-amber-400/25 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                      <div>
                        <div className="font-semibold text-xs">Interactive Skills & Creator</div>
                        <div className="text-[10px] text-stone-400">Diagrams, tables, checklists, calculators</div>
                      </div>
                    </button>
                  )}
                </div>

                {/* Core AI Skills inside Mobile Sheet */}
                <div className="pt-1.5 border-t border-stone-100 dark:border-stone-800/80">
                  <div className="flex items-center justify-between mb-1.5 px-1">
                    <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">Core AI Skills</span>
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                      {activeCoreSkills.length > 0 ? activeCombination.label : 'Auto'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {CORE_SKILLS.map(skill => {
                      const isActive = activeCoreSkills.includes(skill.id);
                      const Icon = getCoreSkillIcon(skill.id);
                      return (
                        <button
                          key={skill.id}
                          type="button"
                          onClick={() => onToggleCoreSkill(skill.id)}
                          className={`flex items-center justify-center gap-1.5 py-1.5 text-[11px] rounded-lg font-medium transition-all ${
                            isActive
                              ? 'bg-amber-400 text-stone-950 font-semibold shadow-2xs'
                              : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                          }`}
                        >
                          <Icon className="w-3 h-3 shrink-0" />
                          <span>{skill.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Effort Selection Grid inside Mobile Sheet */}
                <div className="pt-1.5 border-t border-stone-100 dark:border-stone-800/80">
                  <div className="flex items-center justify-between mb-1.5 px-1">
                    <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">Reasoning Effort</span>
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold capitalize">{effort}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {EFFORT_OPTIONS.map(opt => (
                      <button
                        key={opt.level}
                        type="button"
                        onClick={() => onEffortChange(opt.level)}
                        className={`py-1.5 text-[11px] rounded-lg font-medium transition-all capitalize ${
                          effort === opt.level
                            ? 'bg-amber-400 text-stone-950 font-semibold shadow-2xs'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        {opt.level}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Desktop Left Controls (Hidden on mobile <640px) */}
          <div className="hidden sm:flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 max-w-[calc(100%-44px)]">
            {/* Attach button (+) */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-8 h-8 min-w-[32px] rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Attach files or images"
              aria-label="Attach file"
            >
              <Plus className="w-4 h-4" />
            </button>

            {/* Labeled Search Chip that fills yellow when on */}
            <button
              type="button"
              onClick={() => setWebSearch(prev => !prev)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer shrink-0 ${
                webSearch
                  ? 'bg-amber-400 text-stone-950 font-semibold shadow-xs'
                  : 'bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-700/60 hover:text-stone-900 dark:hover:text-stone-100 border border-stone-200/50 dark:border-stone-700/50'
              }`}
              title="Live web search grounding"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Search</span>
            </button>

            {/* Effort Selector Dropdown */}
            <div className="relative inline-block shrink-0" ref={effortMenuRef}>
              <button
                type="button"
                onClick={() => setIsEffortOpen(prev => !prev)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-700/60 hover:text-stone-900 dark:hover:text-stone-100 border border-stone-200/50 dark:border-stone-700/50 transition-colors cursor-pointer"
                title="Reasoning effort"
              >
                <span>Effort: </span>
                <span>{currentEffortObj.label}</span>
                <ChevronDown className="w-3 h-3 text-stone-400 shrink-0" />
              </button>

              {isEffortOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-64 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl shadow-2xl p-1.5 z-50 text-xs space-y-0.5">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold text-stone-400 border-b border-stone-100 dark:border-stone-800">
                    Reasoning Effort Level
                  </div>
                  {EFFORT_OPTIONS.map(opt => (
                    <button
                      key={opt.level}
                      type="button"
                      onClick={() => {
                        onEffortChange(opt.level);
                        setIsEffortOpen(false);
                      }}
                      className={`w-full flex items-start gap-2 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                        effort === opt.level
                          ? 'bg-amber-400/15 text-stone-900 dark:text-stone-100 font-medium'
                          : 'hover:bg-stone-100 dark:hover:bg-stone-800/60 text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{opt.label}</span>
                          {effort === opt.level && (
                            <Check className="w-3.5 h-3.5 text-amber-500" />
                          )}
                        </div>
                        <p className="text-[11px] text-stone-400 font-normal mt-0.5">
                          {opt.desc}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Core AI Skills Segmented Bar: Note · Arrange · Cleanup */}
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-full bg-stone-100 dark:bg-stone-800/80 border border-stone-200/50 dark:border-stone-700/50 shrink-0"
              role="group"
              aria-label="Core AI Skills"
            >
              {CORE_SKILLS.map(skill => {
                const isActive = activeCoreSkills.includes(skill.id);
                const Icon = getCoreSkillIcon(skill.id);
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => onToggleCoreSkill(skill.id)}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-amber-400 text-stone-950 font-semibold shadow-2xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                    title={`${skill.name}: ${skill.purpose} (${skill.corePrinciple})`}
                    aria-pressed={isActive}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span>{skill.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Component Creator Launcher */}
            {onOpenWidgetCreator && (
              <button
                type="button"
                onClick={onOpenWidgetCreator}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:border-amber-400 border border-stone-200/50 dark:border-stone-700/50 transition-colors cursor-pointer shrink-0"
                title="Open Interactive Component Creator"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Creator</span>
              </button>
            )}
          </div>

          {/* Right Action: Mic icon when empty, switching to yellow send button or stop button */}
          <div className="flex items-center gap-1 shrink-0">
            {isGenerating ? (
              <button
                type="button"
                onClick={onStopGeneration}
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95"
                title="Stop generation"
                aria-label="Stop generation"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : content.trim() ? (
              <button
                type="submit"
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-amber-400 hover:bg-amber-300 text-stone-950 flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95"
                title="Send message"
                aria-label="Send message"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.5]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={toggleSpeechRecognition}
                className={`w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                  isRecording
                    ? 'bg-rose-500 text-white animate-pulse'
                    : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800'
                }`}
                title={isRecording ? 'Listening (click to stop)...' : 'Dictate with voice'}
                aria-label="Dictate with voice"
              >
                {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Clean quiet footer */}
      <div className="text-center mt-1.5 sm:mt-2">
        <p className="text-[10px] sm:text-[11px] text-stone-400 dark:text-stone-500">
          Brahmāstra can make mistakes. Verify critical info.
        </p>
      </div>
    </div>
  );
};
