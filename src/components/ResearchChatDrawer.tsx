import { Fragment, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  MessageSquare,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ChatMessage, ChatPersona, ResearchSession } from '../types/research';

interface ResearchChatDrawerProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  session: ResearchSession | null;
  messages: ChatMessage[];
  persona: ChatPersona;
  isStreaming: boolean;
  error: string | null;
  onChangePersona: (persona: ChatPersona) => void;
  onSendMessage: (text: string) => void;
  onStopStreaming: () => void;
  onClearMessages: () => void;
  onInspectSource: (sourceIndex: number) => void;
}

const PERSONA_OPTIONS: { id: ChatPersona; label: string; description: string }[] = [
  {
    id: 'strategist',
    label: 'Strategist',
    description: 'Market sizing, competitive positioning, and growth entry strategy.',
  },
  {
    id: 'auditor',
    label: 'Risk Auditor',
    description: 'Scrutinizes policy dependencies, data gaps, and source credibility.',
  },
  {
    id: 'briefer',
    label: 'Quick Brief',
    description: 'Fast, board-ready bulleted answers and executive takeaways.',
  },
];

function renderFormattedLine(
  line: string,
  hasSources: boolean,
  onInspectSource: (idx: number) => void
) {
  // Split bold **...** and citations [1] safely using React elements
  const tokens = line.split(/(\*\*[^*]+\*\*|\[\d+\])/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-slate-900 dark:text-slate-50">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    const citMatch = tok.match(/^\[(\d+)\]$/);
    if (citMatch && hasSources) {
      const idx = Number(citMatch[1]);
      return (
        <button
          key={i}
          type="button"
          onClick={() => onInspectSource(idx)}
          className="inline-block font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline mx-0.5 cursor-pointer"
        >
          [{idx}]
        </button>
      );
    }
    return <Fragment key={i}>{tok}</Fragment>;
  });
}

function FormattedModelText({
  text,
  hasSources,
  onInspectSource,
}: {
  text: string;
  hasSources: boolean;
  onInspectSource: (idx: number) => void;
}) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ') || trimmed.startsWith('* ')) {
          const content = trimmed.slice(2);
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-slate-400 dark:text-slate-500 mt-0.5">•</span>
              <span className="flex-1">
                {renderFormattedLine(content, hasSources, onInspectSource)}
              </span>
            </div>
          );
        }
        return (
          <p key={idx}>{renderFormattedLine(trimmed, hasSources, onInspectSource)}</p>
        );
      })}
    </div>
  );
}

export function ResearchChatDrawer({
  isOpen,
  onOpen,
  onClose,
  session,
  messages,
  persona,
  isStreaming,
  error,
  onChangePersona,
  onSendMessage,
  onStopStreaming,
  onClearMessages,
  onInspectSource,
}: ResearchChatDrawerProps) {
  const [input, setInput] = useState('');
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      window.setTimeout(() => {
        scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        inputRef.current?.focus();
      }, 120);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const activePersona = PERSONA_OPTIONS.find((p) => p.id === persona) ?? PERSONA_OPTIONS[0];
  const hasSources = Boolean(session?.webResearch?.sources?.length);

  const starterPrompts = session?.drafting || session?.synthesis
    ? [
        `Summarize the strongest market drivers for ${session.market || 'this market'}`,
        'Which competitors are best positioned and why?',
        'Audit the biggest data gaps and policy risks',
      ]
    : [
        'How should I structure an emerging-market entry study?',
        'What metrics matter most when comparing EV adoption?',
        'How does the 6-stage pipeline verify web sources?',
      ];

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    onSendMessage(trimmed);
  };

  return (
    <>
      {/* Floating Launcher Button when closed */}
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={onOpen}
            className="no-print fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 h-11 px-4 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold shadow-lg hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            <span>Ask Analyst</span>
            {messages.length > 0 && (
              <span className="font-mono text-[11px] opacity-80 tabular-nums">
                ({messages.length})
              </span>
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* Slide-Over Research Chat Drawer */}
      <AnimatePresence>
        {isOpen && (
          <div className="no-print fixed inset-0 z-50 flex justify-end">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={onClose}
              className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px]"
              aria-hidden="true"
            />

            {/* Drawer Panel */}
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 36 }}
              aria-label="Research Analyst Chat"
              className="relative z-10 w-full sm:w-[460px] h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
            >
              {/* Drawer Header */}
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                      Research Analyst
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {session
                        ? `${session.topic} · ${session.webResearch?.sources.length ?? 0} sources`
                        : 'General Market Intelligence Mode'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {messages.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearMessages}
                        disabled={isStreaming}
                        title="Clear conversation"
                        aria-label="Clear conversation"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close chat panel"
                      className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Role / Persona Segmented Selector */}
                <div>
                  <div className="grid grid-cols-3 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/60">
                    {PERSONA_OPTIONS.map((opt) => {
                      const active = persona === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangePersona(opt.id)}
                          className={`relative py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'text-slate-900 dark:text-slate-50'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          {active && (
                            <motion.div
                              layoutId="chat-persona-bg"
                              transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                              className="absolute inset-0 bg-white dark:bg-slate-900 rounded-md shadow-xs"
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {activePersona.description}
                  </p>
                </div>
              </div>

              {/* Scrollable Conversation Thread */}
              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
                {messages.length === 0 && (
                  <div className="py-6 space-y-5">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Multi-Turn Research Companion
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {session
                          ? 'Ask follow-up questions about verified metrics, competitive players, regulatory risks, or source citations from your current brief.'
                          : 'Ask strategic research questions now, or run a 6-stage pipeline to ground answers in live web sources.'}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <span className="block text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        Suggested Questions
                      </span>
                      {starterPrompts.map((prompt) => (
                        <motion.button
                          key={prompt}
                          type="button"
                          whileHover={{ x: 2 }}
                          whileTap={{ scale: 0.99 }}
                          onClick={() => onSendMessage(prompt)}
                          className="w-full text-left px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-colors cursor-pointer"
                        >
                          {prompt}
                        </motion.button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const isWaitingFirstChunk =
                    !isUser && isStreaming && msg.text.trim().length === 0;

                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl px-4 py-3 ${
                          isUser
                            ? 'bg-blue-600 text-white text-[13px] leading-relaxed'
                            : 'bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {isUser ? (
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        ) : isWaitingFirstChunk ? (
                          <div className="flex items-center gap-1.5 py-1" aria-label="Generating response">
                            {[0, 1, 2].map((dot) => (
                              <motion.span
                                key={dot}
                                animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                                transition={{
                                  repeat: Infinity,
                                  duration: 0.9,
                                  delay: dot * 0.15,
                                }}
                                className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500"
                              />
                            ))}
                          </div>
                        ) : (
                          <FormattedModelText
                            text={msg.text}
                            hasSources={hasSources}
                            onInspectSource={(idx) => {
                              onClose();
                              onInspectSource(idx);
                            }}
                          />
                        )}
                      </div>

                      <span className="mt-1 px-1 text-[10px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                        {isUser ? 'You' : activePersona.label} ·{' '}
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </motion.div>
                  );
                })}

                {error && (
                  <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/30 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <div ref={scrollEndRef} />
              </div>

              {/* Composer Input */}
              <form
                onSubmit={handleSubmit}
                className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <div className="flex items-end gap-2">
                  <textarea
                    ref={inputRef}
                    rows={2}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSubmit();
                      }
                    }}
                    placeholder="Ask a follow-up question..."
                    className="flex-1 px-3.5 py-2.5 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                  />

                  {!isStreaming ? (
                    <motion.button
                      type="submit"
                      disabled={!input.trim()}
                      whileTap={{ scale: 0.95 }}
                      aria-label="Send message"
                      className="h-10 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <Send className="w-4 h-4" />
                    </motion.button>
                  ) : (
                    <button
                      type="button"
                      onClick={onStopStreaming}
                      aria-label="Stop generating"
                      className="h-10 px-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                  )}
                </div>
              </form>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
