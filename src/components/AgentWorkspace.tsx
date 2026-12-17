import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Circle,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  executeAgentStep,
  generateAgentPlan,
  generateWebsiteBundle,
  runCodingStudioAction,
} from '../services/apiClient';
import type {
  AgentStep,
  AgentTask,
  AvatarState,
  ExecutionMode,
  LanguagePreference,
  MemoryItem,
  WorkspaceProject,
  WorkspaceView,
} from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface AgentWorkspaceProps {
  isAuthenticated: boolean;
  tasks: AgentTask[];
  activeGoalSeed: string | null;
  mode: ExecutionMode;
  language: LanguagePreference;
  memoryItems: MemoryItem[];
  onClearGoalSeed: () => void;
  onCreateTask: (task: Omit<AgentTask, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<AgentTask>;
  onUpdateTask: (taskId: string, patch: Partial<Pick<AgentTask, 'status' | 'currentStage' | 'steps' | 'linkedProjectId' | 'reportSummary'>>) => Promise<void>;
  onCreateProjectFromAgent: (bundle: {
    name: string;
    kind: 'coding' | 'website';
    framework: WorkspaceProject['framework'];
    description: string;
    entryFile: string;
    files: Array<{ path: string; language: string; content: string }>;
  }) => Promise<WorkspaceProject>;
  onSaveReminderFromAgent: (rem: { title: string; scheduleType: 'once' | 'daily' | 'weekly'; dueAt: string; notes: string }) => Promise<void>;
  onSetAvatarState: (state: AvatarState) => void;
  onOpenView: (view: WorkspaceView) => void;
  onLogActivity: (action: string, module: string, detail: string, status: 'success' | 'warning' | 'error' | 'blocked') => void;
  onRequestSignIn: () => void;
}

export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  isAuthenticated,
  tasks,
  activeGoalSeed,
  mode,
  language,
  memoryItems,
  onClearGoalSeed,
  onCreateTask,
  onUpdateTask,
  onCreateProjectFromAgent,
  onSaveReminderFromAgent,
  onSetAvatarState,
  onOpenView,
  onLogActivity,
  onRequestSignIn,
}) => {
  const [goalInput, setGoalInput] = useState(activeGoalSeed || '');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(tasks[0]?.id || null);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingPlanMeta, setPendingPlanMeta] = useState<{
    intent: string;
    suggestedProjectName: string;
    suggestedFramework: WorkspaceProject['framework'];
  } | null>(null);

  React.useEffect(() => {
    if (activeGoalSeed) {
      setGoalInput(activeGoalSeed);
      onClearGoalSeed();
    }
  }, [activeGoalSeed, onClearGoalSeed]);

  const activeTask = tasks.find((t) => t.id === selectedTaskId) || tasks[0] || null;

  const executeAllSteps = async (
    task: AgentTask,
    meta: { intent: string; suggestedProjectName: string; suggestedFramework: WorkspaceProject['framework'] },
    startFromIndex = 0,
  ) => {
    setIsBusy(true);
    setErrorMsg(null);
    onSetAvatarState('executing');

    let workingSteps = [...task.steps];
    let linkedProjectId = task.linkedProjectId || '';
    const collectedContext: Record<string, unknown> = { files: [], summary: '' };

    try {
      for (let i = startFromIndex; i < workingSteps.length; i++) {
        const current = workingSteps[i];
        if (current.status === 'completed') continue;

        workingSteps = workingSteps.map((s, idx) =>
          idx === i ? { ...s, status: 'in_progress', error: undefined } : s,
        );
        await onUpdateTask(task.id, {
          status: 'running',
          currentStage: current.title,
          steps: workingSteps,
        });

        let stepOutput = '';

        if (current.tool === 'website_builder') {
          onSetAvatarState('coding');
          const bundle = await generateWebsiteBundle({
            prompt: task.goal,
            framework: meta.suggestedFramework === 'react' ? 'react' : 'html',
            language,
            memoryItems,
          });
          const created = await onCreateProjectFromAgent({
            name: bundle.projectName || meta.suggestedProjectName,
            kind: 'website',
            framework: meta.suggestedFramework === 'react' ? 'react' : 'html',
            description: bundle.description,
            entryFile: bundle.entryFile || 'index.html',
            files: bundle.files,
          });
          linkedProjectId = created.id;
          collectedContext.files = bundle.files;
          stepOutput = `Generated website project "${created.name}" (${bundle.files.length} files). Ready for live preview and ZIP export.`;
          onLogActivity('Agent Built Website', 'Website Builder', `Created ${created.name}`, 'success');
        } else if (current.tool === 'coding_studio') {
          onSetAvatarState('coding');
          const codeRes = await runCodingStudioAction({
            action: 'generate',
            instruction: task.goal,
            files: [],
            framework: meta.suggestedFramework || 'typescript',
            language,
            memoryItems,
          });
          const filesToSave =
            codeRes.modifiedFiles.length > 0
              ? codeRes.modifiedFiles
              : [
                  {
                    path: 'README.md',
                    language: 'markdown',
                    content: `# ${meta.suggestedProjectName}\n\n${codeRes.explanation}`,
                  },
                ];
          const created = await onCreateProjectFromAgent({
            name: meta.suggestedProjectName || 'agent-code-project',
            kind: 'coding',
            framework: meta.suggestedFramework || 'typescript',
            description: codeRes.summary,
            entryFile: filesToSave[0].path,
            files: filesToSave,
          });
          linkedProjectId = created.id;
          collectedContext.files = filesToSave;
          stepOutput = `${codeRes.summary} (${filesToSave.length} files saved to Coding Studio).`;
          onLogActivity('Agent Generated Code', 'Coding Studio', `Created ${created.name}`, 'success');
        } else {
          if (current.tool === 'research') onSetAvatarState('researching');
          const res = await executeAgentStep({
            goal: task.goal,
            step: current,
            context: collectedContext,
            language,
            memoryItems,
          });
          stepOutput = res.output;
          collectedContext.summary = `${String(collectedContext.summary || '')}\n${res.output}`;
          if (res.reminder) {
            await onSaveReminderFromAgent(res.reminder);
            onLogActivity('Agent Created Reminder', 'Task Manager', res.reminder.title, 'success');
          }
        }

        workingSteps = workingSteps.map((s, idx) =>
          idx === i ? { ...s, status: 'completed', output: stepOutput } : s,
        );

        await onUpdateTask(task.id, {
          status: i === workingSteps.length - 1 ? 'completed' : 'running',
          currentStage: i === workingSteps.length - 1 ? 'Completed' : workingSteps[i + 1].title,
          steps: workingSteps,
          linkedProjectId,
          ...(i === workingSteps.length - 1
            ? {
                reportSummary: workingSteps
                  .map((s, idx) => `${idx + 1}. **${s.title}**: ${s.output || 'Done'}`)
                  .join('\n'),
              }
            : {}),
        });
      }

      onSetAvatarState('completed');
      setTimeout(() => onSetAvatarState('idle'), 1500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution interrupted.';
      setErrorMsg(msg);
      const failedIdx = workingSteps.findIndex((s) => s.status === 'in_progress');
      if (failedIdx >= 0) {
        workingSteps[failedIdx] = {
          ...workingSteps[failedIdx],
          status: 'error',
          error: msg,
        };
      }
      await onUpdateTask(task.id, {
        status: 'error',
        currentStage: 'Error Recovery Needed',
        steps: workingSteps,
        linkedProjectId,
      });
      onSetAvatarState('error');
      onLogActivity('Agent Task Error', 'Agent Engine', msg, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleStartPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanGoal = goalInput.trim();
    if (!cleanGoal || isBusy) return;
    if (!isAuthenticated) {
      onRequestSignIn();
      return;
    }

    setIsBusy(true);
    setErrorMsg(null);
    onSetAvatarState('thinking');

    try {
      const plan = await generateAgentPlan({
        goal: cleanGoal,
        mode,
        language,
        memoryItems,
      });

      const steps: AgentStep[] = plan.steps.map((s, idx) => ({
        id: s.id || `step-${idx + 1}`,
        title: s.title,
        tool: s.tool,
        description: s.description,
        status: mode === 'assist' && idx === 0 ? 'awaiting_approval' : 'pending',
      }));

      const meta = {
        intent: plan.intent,
        suggestedProjectName: plan.suggestedProjectName || 'furquan-project',
        suggestedFramework: plan.suggestedFramework || 'html',
      };
      setPendingPlanMeta(meta);

      const created = await onCreateTask({
        goal: cleanGoal,
        mode,
        status: mode === 'assist' ? 'awaiting_approval' : 'running',
        currentStage: mode === 'assist' ? 'Awaiting User Approval' : steps[0]?.title || 'Starting',
        steps,
        reportSummary: plan.summary,
      });

      setSelectedTaskId(created.id);
      setGoalInput('');
      onLogActivity('Agent Plan Created', 'Agent Engine', `${created.goal} (${mode} mode)`, 'success');

      if (mode === 'agent' || mode === 'chat') {
        await executeAllSteps(created, meta, 0);
      } else {
        setIsBusy(false);
        onSetAvatarState('idle');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to plan task.';
      setErrorMsg(msg);
      setIsBusy(false);
      onSetAvatarState('error');
    }
  };

  const completedCount = activeTask
    ? activeTask.steps.filter((s) => s.status === 'completed').length
    : 0;
  const totalCount = activeTask ? activeTask.steps.length : 0;

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      {/* Left Rail: Goal Launcher & Task History */}
      <div className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-sky-500/15 bg-[#060b16] p-4 flex flex-col gap-4 overflow-y-auto shrink-0">
        <div>
          <h2 className="text-base font-semibold text-white">Autonomous Agent Engine</h2>
          <p className="text-xs text-slate-400 mt-1">
            Plans multi-step tasks, selects tools, executes coding or website builds, and verifies output.
          </p>
        </div>

        <form onSubmit={handleStartPlan} className="space-y-2.5">
          <textarea
            rows={3}
            value={goalInput}
            onChange={(e) => setGoalInput(e.target.value)}
            placeholder="Describe any task (e.g., Mere liye portfolio website banao, ya Python CSV parser likho)..."
            className="w-full rounded-xl bg-slate-900/90 border border-slate-800 focus:border-sky-500 focus:outline-none p-3 text-xs text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={isBusy || !goalInput.trim()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-xs font-medium text-white transition-colors"
          >
            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {mode === 'assist' ? 'Plan & Request Approval' : 'Plan & Execute Task'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-800/80 space-y-2">
          <div className="text-xs font-medium text-slate-400">Recent Agent Tasks</div>
          {tasks.length === 0 ? (
            <p className="text-xs text-slate-500">No agent tasks run yet.</p>
          ) : (
            <div className="space-y-1.5">
              {tasks.map((t) => {
                const done = t.steps.filter((s) => s.status === 'completed').length;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTaskId(t.id)}
                    className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors ${
                      activeTask?.id === t.id
                        ? 'border-sky-500/50 bg-blue-950/35 text-white'
                        : 'border-slate-800 bg-slate-900/40 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-medium truncate">{t.goal}</div>
                    <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                      {t.status.replace('_', ' ')} · {done}/{t.steps.length} steps
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Canvas: Real Execution Stepper & Verification */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!activeTask ? (
          <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center max-w-md mx-auto gap-3">
            <Bot className="w-10 h-10 text-sky-400" />
            <h3 className="text-lg font-semibold text-white">Ready for Multi-Step Execution</h3>
            <p className="text-sm text-slate-400">
              Enter a goal on the left to watch FURQUAN AI decompose the plan, select tools, execute steps, and verify results.
            </p>
          </div>
        ) : (
          <div className="max-w-3xl space-y-5">
            {/* Task Header + Real Progress */}
            <div className="glass-panel rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs text-slate-400">
                    Mode: {activeTask.mode.toUpperCase()} · Stage: {activeTask.currentStage}
                  </div>
                  <h3 className="text-lg font-semibold text-white">{activeTask.goal}</h3>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-semibold text-sky-300">
                    {completedCount} / {totalCount} steps
                  </div>
                  <div className="text-xs text-slate-400 capitalize">
                    {activeTask.status.replace('_', ' ')}
                  </div>
                </div>
              </div>

              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-300"
                  style={{ width: `${totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0}%` }}
                />
              </div>

              {activeTask.status === 'awaiting_approval' && (
                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800">
                  <div className="flex items-center gap-2 text-xs text-amber-300">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Assist Mode paused for your approval before executing this plan.</span>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      executeAllSteps(
                        activeTask,
                        pendingPlanMeta || {
                          intent: 'coding',
                          suggestedProjectName: 'furquan-project',
                          suggestedFramework: 'html',
                        },
                        0,
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Approve & Execute
                  </button>
                </div>
              )}

              {activeTask.status === 'error' && (
                <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-800">
                  <span className="text-xs text-rose-300">An execution error occurred. You can retry recovery from the failed step.</span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const errIdx = Math.max(0, activeTask.steps.findIndex((s) => s.status === 'error'));
                      executeAllSteps(
                        activeTask,
                        pendingPlanMeta || {
                          intent: 'coding',
                          suggestedProjectName: 'furquan-project',
                          suggestedFramework: 'html',
                        },
                        errIdx,
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry Recovery
                  </button>
                </div>
              )}
            </div>

            {/* Step List */}
            <div className="space-y-3">
              {activeTask.steps.map((step, idx) => (
                <div key={step.id} className="glass-panel rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      {step.status === 'completed' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                      ) : step.status === 'in_progress' ? (
                        <Loader2 className="w-4 h-4 text-sky-400 animate-spin mt-0.5 shrink-0" />
                      ) : step.status === 'error' ? (
                        <AlertTriangle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                      )}
                      <div>
                        <div className="text-sm font-medium text-white">
                          {idx + 1}. {step.title}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Tool: {step.tool} · {step.description}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 capitalize whitespace-nowrap">
                      {step.status.replace('_', ' ')}
                    </span>
                  </div>

                  {step.output && (
                    <div className="pl-6 pt-2 border-t border-slate-800/70">
                      <MarkdownRenderer content={step.output} />
                    </div>
                  )}
                  {step.error && (
                    <div className="pl-6 text-xs text-rose-300">{step.error}</div>
                  )}
                </div>
              ))}
            </div>

            {activeTask.linkedProjectId && (
              <div className="glass-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-300">
                  Workspace project created and synced to cloud storage.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenView('coding')}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-sky-500/40 text-xs text-white"
                  >
                    Open in Coding Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenView('website')}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                  >
                    Preview in Website Builder
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
