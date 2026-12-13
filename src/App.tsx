import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DashboardStatsBar } from './components/DashboardStatsBar';
import { HistoryView } from './components/HistoryView';
import { PipelineBoard } from './components/PipelineBoard';
import {
  RESEARCH_PRESETS,
  ResearchComposer,
  type ResearchPreset,
} from './components/ResearchComposer';
import { ReportView } from './components/ReportView';
import { ResearchChatDrawer } from './components/ResearchChatDrawer';
import { SourcesView } from './components/SourcesView';
import { type ActiveTab, TopBar } from './components/TopBar';
import { TrendAnalysisView } from './components/TrendAnalysisView';
import {
  PIPELINE_STAGES,
  type BriefingOutput,
  type ChatMessage,
  type ChatPersona,
  type DomainRules,
  type DraftingOutput,
  type PlannerOutput,
  type ResearchDepth,
  type ResearchSession,
  type StageId,
  type StageState,
  type SynthesisOutput,
  type TrendAnalysisOutput,
  type TrendTimeframe,
  type VerificationOutput,
  type WebResearchOutput,
} from './types/research';

const HISTORY_STORAGE_KEY = 'meridian_research_history_v1';
const THEME_STORAGE_KEY = 'meridian_theme_v1';
const CHAT_STORAGE_KEY = 'meridian_chat_threads_v1';
const DOMAIN_RULES_STORAGE_KEY = 'meridian_domain_rules_v1';

function createInitialStages(): Record<StageId, StageState> {
  return {
    planner: { status: 'pending', summary: 'Waiting to start' },
    web_research: { status: 'pending', summary: 'Waiting for research plan' },
    verification: { status: 'pending', summary: 'Waiting for web sources' },
    synthesis: { status: 'pending', summary: 'Waiting for verified evidence' },
    drafting: { status: 'pending', summary: 'Waiting for synthesis' },
    briefing: { status: 'pending', summary: 'Waiting for report draft' },
  };
}

function loadSavedHistory(): ResearchSession[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ResearchSession[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadSavedChatThreads(): Record<string, ChatMessage[]> {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ChatMessage[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function loadSavedDomainRules(): DomainRules {
  try {
    const raw = localStorage.getItem(DOMAIN_RULES_STORAGE_KEY);
    if (!raw) return { whitelist: [], blacklist: [] };
    const parsed = JSON.parse(raw) as DomainRules;
    return {
      whitelist: Array.isArray(parsed?.whitelist) ? parsed.whitelist : [],
      blacklist: Array.isArray(parsed?.blacklist) ? parsed.blacklist : [],
    };
  } catch {
    return { whitelist: [], blacklist: [] };
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('pipeline');
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [topic, setTopic] = useState('');
  const [market, setMarket] = useState('');
  const [focusNotes, setFocusNotes] = useState('');
  const [depth, setDepth] = useState<ResearchDepth>('standard');

  const [history, setHistory] = useState<ResearchSession[]>(loadSavedHistory);
  const [currentSession, setCurrentSession] = useState<ResearchSession | null>(null);
  const [highlightedSourceIndex, setHighlightedSourceIndex] = useState<number | null>(null);
  const [domainRules, setDomainRules] = useState<DomainRules>(loadSavedDomainRules);

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatPersona, setChatPersona] = useState<ChatPersona>('strategist');
  const [chatThreads, setChatThreads] = useState<Record<string, ChatMessage[]>>(loadSavedChatThreads);
  const [isChatStreaming, setIsChatStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [standaloneTrend, setStandaloneTrend] = useState<TrendAnalysisOutput | null>(null);
  const [isTrendLoading, setIsTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);

  const topicInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // ignore storage errors
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chatThreads));
    } catch {
      // ignore storage errors
    }
  }, [chatThreads]);

  useEffect(() => {
    try {
      localStorage.setItem(DOMAIN_RULES_STORAGE_KEY, JSON.stringify(domainRules));
    } catch {
      // ignore storage errors
    }
  }, [domainRules]);

  const upsertHistory = (session: ResearchSession) => {
    setHistory((prev) => {
      const idx = prev.findIndex((item) => item.id === session.id);
      if (idx === -1) return [session, ...prev].slice(0, 20);
      const copy = [...prev];
      copy[idx] = session;
      return copy;
    });
  };

  const executePipeline = async (
    baseSession: ResearchSession,
    startStage: StageId,
    stopAfterPlanner = false
  ) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const stageOrder: StageId[] = PIPELINE_STAGES.map((s) => s.id);
    const startIdx = stageOrder.indexOf(startStage);
    const stagesToRun = stopAfterPlanner ? (['planner'] as StageId[]) : stageOrder.slice(startIdx);

    let working: ResearchSession = {
      ...baseSession,
      status: 'running',
      failedStage: undefined,
      errorMessage: undefined,
      stages: { ...baseSession.stages },
    };

    // Reset statuses for stages we are about to run
    for (const sId of stagesToRun) {
      working.stages[sId] = {
        status: 'pending',
        summary: 'Queued',
      };
    }

    setCurrentSession(working);
    setActiveTab('pipeline');

    try {
      for (const stageId of stagesToRun) {
        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }

        const startedAt = Date.now();
        working = {
          ...working,
          activeStage: stageId,
          stages: {
            ...working.stages,
            [stageId]: {
              status: 'running',
              summary: 'Running...',
              startedAt,
            },
          },
        };
        setCurrentSession(working);

        const response = await fetch('/api/research/stage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            stage: stageId,
            topic: working.topic,
            market: working.market,
            focusNotes: working.focusNotes,
            depth: working.depth,
            domainRules,
            context: {
              planner: working.planner,
              webResearch: working.webResearch,
              verification: working.verification,
              synthesis: working.synthesis,
              drafting: working.drafting,
            },
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          const errMsg = data?.error || `Stage ${stageId} failed (${response.status})`;
          const finishedAt = Date.now();
          working = {
            ...working,
            status: 'failed',
            activeStage: undefined,
            failedStage: stageId,
            errorMessage: errMsg,
            stages: {
              ...working.stages,
              [stageId]: {
                status: 'failed',
                summary: errMsg,
                startedAt,
                finishedAt,
                durationMs: finishedAt - startedAt,
                error: errMsg,
              },
            },
          };
          setCurrentSession(working);
          upsertHistory(working);
          return;
        }

        const finishedAt = Date.now();
        const updatedStage: StageState = {
          status: 'completed',
          summary: data.summary,
          startedAt,
          finishedAt,
          durationMs: finishedAt - startedAt,
        };

        working = {
          ...working,
          stages: {
            ...working.stages,
            [stageId]: updatedStage,
          },
        };

        if (stageId === 'planner') working.planner = data.result as PlannerOutput;
        if (stageId === 'web_research') working.webResearch = data.result as WebResearchOutput;
        if (stageId === 'verification') working.verification = data.result as VerificationOutput;
        if (stageId === 'synthesis') working.synthesis = data.result as SynthesisOutput;
        if (stageId === 'drafting') working.drafting = data.result as DraftingOutput;
        if (stageId === 'briefing') working.briefing = data.result as BriefingOutput;

        setCurrentSession({ ...working });
      }

      working = {
        ...working,
        status: stopAfterPlanner ? 'idle' : 'completed',
        activeStage: undefined,
        completedAt: stopAfterPlanner ? undefined : new Date().toISOString(),
      };
      setCurrentSession(working);
      upsertHistory(working);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const stoppedStage = working.activeStage;
        const nextStages = { ...working.stages };
        if (stoppedStage && nextStages[stoppedStage].status === 'running') {
          nextStages[stoppedStage] = {
            status: 'failed',
            summary: 'Stopped by user',
            error: 'Pipeline was cancelled before completion.',
          };
        }
        working = {
          ...working,
          status: 'failed',
          activeStage: undefined,
          failedStage: stoppedStage,
          errorMessage: 'Research run stopped. You can resume from the interrupted stage anytime.',
          stages: nextStages,
        };
        setCurrentSession(working);
        upsertHistory(working);
        return;
      }

      const message = err instanceof Error ? err.message : 'Network error connecting to research server.';
      const failedStage = working.activeStage || startStage;
      working = {
        ...working,
        status: 'failed',
        activeStage: undefined,
        failedStage,
        errorMessage: message,
        stages: {
          ...working.stages,
          [failedStage]: {
            status: 'failed',
            summary: message,
            error: message,
          },
        },
      };
      setCurrentSession(working);
      upsertHistory(working);
    }
  };

  const buildNewSession = (
    customTopic = topic,
    customMarket = market,
    customFocus = focusNotes
  ): ResearchSession => ({
    id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    topic: customTopic.trim(),
    market: customMarket.trim() || 'Global',
    focusNotes: customFocus.trim(),
    depth,
    createdAt: new Date().toISOString(),
    status: 'idle',
    stages: createInitialStages(),
  });

  const handleStartFullResearch = () => {
    if (topic.trim().length < 3) return;
    const session = buildNewSession();
    void executePipeline(session, 'planner', false);
  };

  const handleRunPlannerOnly = () => {
    if (topic.trim().length < 3) return;
    const session = buildNewSession();
    void executePipeline(session, 'planner', true);
  };

  const handleLaunchSample = () => {
    const sample = RESEARCH_PRESETS[0];
    setTopic(sample.topic);
    setMarket(sample.market);
    setFocusNotes(sample.focusNotes);
    const session = buildNewSession(sample.topic, sample.market, sample.focusNotes);
    void executePipeline(session, 'planner', false);
  };

  const handleApplyPreset = (preset: ResearchPreset) => {
    setTopic(preset.topic);
    setMarket(preset.market);
    setFocusNotes(preset.focusNotes);
  };

  const handleNewResearchClick = () => {
    setActiveTab('pipeline');
    window.setTimeout(() => {
      topicInputRef.current?.focus();
    }, 60);
  };

  const handleInspectSource = (sourceIndex: number) => {
    setHighlightedSourceIndex(sourceIndex);
    setActiveTab('sources');
    window.setTimeout(() => {
      const el = document.getElementById(`source-row-${sourceIndex}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  const activeThreadKey = currentSession?.id ?? 'general';
  const activeMessages = chatThreads[activeThreadKey] ?? [];

  const buildChatResearchContext = () => {
    if (!currentSession) return undefined;
    const metricsSummary = currentSession.verification?.metrics
      .slice(0, 8)
      .map((m) => `- ${m.label}: ${m.value} (${m.unitOrContext}, ${m.timeframe}) [${m.sourceIndex}]`)
      .join('\n');
    const sourcesSummary = currentSession.webResearch?.sources
      .slice(0, 12)
      .map((s) => `[${s.index}] ${s.title} (${s.domain})`)
      .join('\n');
    const synthesisSummary = currentSession.synthesis
      ? `Policy: ${currentSession.synthesis.policyEnvironment}\nPlayers: ${currentSession.synthesis.competitiveLandscape.map((p) => `${p.name} (${p.category})`).join(', ')}`
      : undefined;

    return {
      topic: currentSession.topic,
      market: currentSession.market,
      executiveSummary: currentSession.briefing?.executiveSummary || currentSession.drafting?.subtitle,
      metricsSummary,
      sourcesSummary,
      synthesisSummary,
    };
  };

  const handleSendChatMessage = async (text: string) => {
    const threadKey = activeThreadKey;
    const priorHistory = chatThreads[threadKey] ?? [];
    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };
    const modelMsgId = `msg-m-${Date.now() + 1}`;
    const placeholderModelMsg: ChatMessage = {
      id: modelMsgId,
      role: 'model',
      text: '',
      timestamp: new Date().toISOString(),
      persona: chatPersona,
    };

    setChatError(null);
    setIsChatStreaming(true);
    setChatThreads((prev) => ({
      ...prev,
      [threadKey]: [...(prev[threadKey] ?? []), userMsg, placeholderModelMsg],
    }));

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          persona: chatPersona,
          history: priorHistory,
          message: text,
          researchContext: buildChatResearchContext(),
        }),
      });

      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData?.error || `Chat request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim()) as {
            type: 'chunk' | 'done' | 'error';
            text?: string;
            error?: string;
          };
          if (payload.type === 'chunk' && payload.text) {
            accumulated += payload.text;
            setChatThreads((prev) => ({
              ...prev,
              [threadKey]: (prev[threadKey] ?? []).map((m) =>
                m.id === modelMsgId ? { ...m, text: accumulated } : m
              ),
            }));
          } else if (payload.type === 'error') {
            throw new Error(payload.error || 'Streaming error occurred.');
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setIsChatStreaming(false);
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to reach Research Analyst.';
      setChatError(msg);
      setChatThreads((prev) => ({
        ...prev,
        [threadKey]: (prev[threadKey] ?? []).filter(
          (m) => !(m.id === modelMsgId && m.text.trim().length === 0)
        ),
      }));
    } finally {
      setIsChatStreaming(false);
    }
  };

  const handleGenerateTrends = async (params: {
    topic: string;
    market: string;
    timeframe: TrendTimeframe;
    keywords?: string[];
  }) => {
    setTrendError(null);
    setIsTrendLoading(true);
    try {
      const response = await fetch('/api/trends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: params.topic,
          market: params.market,
          timeframe: params.timeframe,
          keywords: params.keywords,
          context:
            currentSession &&
            currentSession.topic.trim().toLowerCase() === params.topic.trim().toLowerCase()
              ? {
                  planner: currentSession.planner,
                  webResearch: currentSession.webResearch,
                  verification: currentSession.verification,
                  synthesis: currentSession.synthesis,
                }
              : undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `Trend analysis failed (${response.status})`);
      }

      const result = data.trendAnalysis as TrendAnalysisOutput;
      if (
        currentSession &&
        currentSession.topic.trim().toLowerCase() === params.topic.trim().toLowerCase()
      ) {
        const updatedSession: ResearchSession = {
          ...currentSession,
          trendAnalysis: result,
        };
        setCurrentSession(updatedSession);
        upsertHistory(updatedSession);
      } else {
        setStandaloneTrend(result);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate trend analysis.';
      setTrendError(msg);
    } finally {
      setIsTrendLoading(false);
    }
  };

  const isRunning = currentSession?.status === 'running';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 bg-editorial-grid text-slate-900 dark:text-slate-100 transition-colors duration-200 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewResearch={handleNewResearchClick}
      />

      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <AnimatePresence mode="wait">
          {activeTab === 'pipeline' && (
            <motion.div
              key="tab-pipeline"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <DashboardStatsBar
                session={currentSession}
                history={history}
                onJumpToHistory={() => setActiveTab('history')}
                onJumpToSources={() => setActiveTab('sources')}
                onJumpToReport={() => setActiveTab('report')}
              />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
                <div className="lg:col-span-5">
                  <ResearchComposer
                    topic={topic}
                    market={market}
                    focusNotes={focusNotes}
                    depth={depth}
                    isRunning={isRunning}
                    isDark={isDark}
                    topicInputRef={topicInputRef}
                    onTopicChange={setTopic}
                    onMarketChange={setMarket}
                    onFocusNotesChange={setFocusNotes}
                    onDepthChange={setDepth}
                    onStartFullResearch={handleStartFullResearch}
                    onRunPlannerOnly={handleRunPlannerOnly}
                    onStopResearch={() => abortRef.current?.abort()}
                    onResetComposer={() => {
                      setTopic('');
                      setMarket('');
                      setFocusNotes('');
                    }}
                    onToggleTheme={() => setIsDark((prev) => !prev)}
                    onApplyPreset={handleApplyPreset}
                  />
                </div>

                <div className="lg:col-span-7">
                  <PipelineBoard
                    session={currentSession}
                    onRetryFromStage={(stageId) => {
                      if (currentSession) {
                        void executePipeline(currentSession, stageId, false);
                      }
                    }}
                    onRunRemainingFromWeb={() => {
                      if (currentSession) {
                        void executePipeline(currentSession, 'web_research', false);
                      }
                    }}
                    onOpenSources={() => setActiveTab('sources')}
                    onOpenReport={() => setActiveTab('report')}
                    onLaunchSample={handleLaunchSample}
                    onInspectSource={handleInspectSource}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'sources' && (
            <motion.div
              key="tab-sources"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <SourcesView
                session={currentSession}
                highlightedSourceIndex={highlightedSourceIndex}
                domainRules={domainRules}
                isPipelineRunning={isRunning}
                onUpdateDomainRules={setDomainRules}
                onRerunWithDomainRules={() => {
                  if (currentSession?.planner) {
                    void executePipeline(currentSession, 'web_research', false);
                  }
                }}
                onBackToPipeline={() => setActiveTab('pipeline')}
              />
            </motion.div>
          )}

          {activeTab === 'trends' && (
            <motion.div
              key="tab-trends"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <TrendAnalysisView
                session={currentSession}
                trendData={currentSession?.trendAnalysis ?? standaloneTrend}
                isLoading={isTrendLoading}
                error={trendError}
                onGenerateTrends={(params) => void handleGenerateTrends(params)}
              />
            </motion.div>
          )}

          {activeTab === 'report' && (
            <motion.div
              key="tab-report"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <ReportView
                session={currentSession}
                onBackToPipeline={() => setActiveTab('pipeline')}
                onInspectSource={handleInspectSource}
                onOpenTrends={() => setActiveTab('trends')}
              />
            </motion.div>
          )}

          {activeTab === 'history' && (
            <motion.div
              key="tab-history"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              <HistoryView
                history={history}
                activeSessionId={currentSession?.id}
                onSelectSession={(session) => {
                  setCurrentSession(session);
                  setTopic(session.topic);
                  setMarket(session.market);
                  setFocusNotes(session.focusNotes);
                  setDepth(session.depth);
                  setActiveTab(session.drafting ? 'report' : 'pipeline');
                }}
                onDeleteSession={(id) => {
                  setHistory((prev) => prev.filter((item) => item.id !== id));
                  if (currentSession?.id === id) {
                    setCurrentSession(null);
                  }
                }}
                onNewResearch={handleNewResearchClick}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <ResearchChatDrawer
        isOpen={isChatOpen}
        onOpen={() => setIsChatOpen(true)}
        onClose={() => setIsChatOpen(false)}
        session={currentSession}
        messages={activeMessages}
        persona={chatPersona}
        isStreaming={isChatStreaming}
        error={chatError}
        onChangePersona={setChatPersona}
        onSendMessage={(msg) => void handleSendChatMessage(msg)}
        onStopStreaming={() => chatAbortRef.current?.abort()}
        onClearMessages={() => {
          setChatError(null);
          setChatThreads((prev) => ({ ...prev, [activeThreadKey]: [] }));
        }}
        onInspectSource={handleInspectSource}
      />
    </div>
  );
}
