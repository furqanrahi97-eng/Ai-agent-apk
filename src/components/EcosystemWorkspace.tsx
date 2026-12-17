import React, { useState } from 'react';
import {
  Activity,
  Brain,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  Plus,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import { testGeminiModel } from '../services/apiClient';
import type {
  ActivityLog,
  AvatarStyle,
  ExecutionMode,
  LanguagePreference,
  MemoryItem,
  ReminderTask,
  UserSettings,
} from '../types';
import { GEMINI_MODELS } from '../types';
import { downloadJsonFile } from '../utils/zipExport';
import { getAdSenseStatus } from './AdBannerSlot';

/* 1. AI Model Manager */
export const ModelsWorkspace: React.FC<{
  activeModel: string;
  onSelectModel: (modelId: string) => void;
  onLogActivity: (action: string, module: string, detail: string, status: 'success' | 'warning' | 'error' | 'blocked') => void;
}> = ({ activeModel, onSelectModel, onLogActivity }) => {
  const [testResults, setTestResults] = useState<
    Record<string, { loading: boolean; status?: string; latencyMs?: number; detail?: string }>
  >({});

  const handleTest = async (modelId: string) => {
    setTestResults((prev) => ({ ...prev, [modelId]: { loading: true } }));
    try {
      const res = await testGeminiModel(modelId);
      setTestResults((prev) => ({
        ...prev,
        [modelId]: {
          loading: false,
          status: res.ok ? 'Connected' : 'Error',
          latencyMs: res.latencyMs,
          detail: res.sampleReply || res.error,
        },
      }));
      onLogActivity(
        'Model Connection Test',
        'AI Model Manager',
        `${modelId}: ${res.ok ? `OK (${res.latencyMs}ms)` : res.error || 'Failed'}`,
        res.ok ? 'success' : 'error',
      );
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [modelId]: {
          loading: false,
          status: 'Error',
          detail: err instanceof Error ? err.message : 'Test failed',
        },
      }));
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-white">Built-In Gemini Model System</h2>
          <p className="text-sm text-slate-400 mt-1">
            All requests run securely through the backend Gemini SDK. Paid-tier models automatically fall back to Gemini 4 Hydrogen if unavailable on the active key.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {GEMINI_MODELS.map((m) => {
            const test = testResults[m.id];
            const isSelected = activeModel === m.id;
            return (
              <div
                key={m.id}
                className={`glass-panel rounded-xl p-5 space-y-3 ${
                  isSelected ? 'border-sky-400/50' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-white">{m.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {m.provider} · {m.tier}
                    </div>
                  </div>
                  {m.selectableForChat && (
                    <button
                      type="button"
                      onClick={() => onSelectModel(m.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      {isSelected ? 'Default Active' : 'Set Default'}
                    </button>
                  )}
                </div>

                <div className="text-xs text-sky-300/90">{m.category}</div>
                <div className="text-xs text-slate-400">
                  {m.capabilities.join(' · ')}
                </div>
                <div className="text-[11px] text-slate-500">{m.limits}</div>

                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={test?.loading}
                    onClick={() => handleTest(m.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200"
                  >
                    {test?.loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5 text-sky-400" />}
                    Test Connection
                  </button>
                  {test && !test.loading && (
                    <div className="text-right text-xs tabular-nums">
                      <span className={test.status === 'Connected' ? 'text-emerald-400' : 'text-rose-400'}>
                        {test.status}{test.latencyMs ? ` · ${test.latencyMs}ms` : ''}
                      </span>
                      {test.detail && <div className="text-[11px] text-slate-400 truncate max-w-[200px]">{test.detail}</div>}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* 2. Memory & Personalization */
export const MemoryWorkspace: React.FC<{
  memoryItems: MemoryItem[];
  memoryEnabled: boolean;
  onToggleMemory: (enabled: boolean) => void;
  onSaveMemory: (item: { category: MemoryItem['category']; key: string; value: string }) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
}> = ({ memoryItems, memoryEnabled, onToggleMemory, onSaveMemory, onDeleteMemory }) => {
  const [category, setCategory] = useState<MemoryItem['category']>('preference');
  const [keyInput, setKeyInput] = useState('');
  const [valueInput, setValueInput] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim() || !valueInput.trim()) return;
    await onSaveMemory({ category, key: keyInput.trim(), value: valueInput.trim() });
    setKeyInput('');
    setValueInput('');
  };

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">Memory & Personalization</h2>
            <p className="text-sm text-slate-400">
              Manage user-approved preferences and project context. Passwords and secrets are never stored in memory.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleMemory(!memoryEnabled)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                memoryEnabled
                  ? 'bg-blue-600/20 border-sky-500/50 text-sky-200'
                  : 'border-slate-700 text-slate-400'
              }`}
            >
              Memory: {memoryEnabled ? 'Enabled' : 'Paused'}
            </button>
            <button
              type="button"
              onClick={() => downloadJsonFile('furquan-ai-memory.json', memoryItems)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-200 hover:text-white"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        <form onSubmit={handleAdd} className="glass-panel rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
          >
            <option value="preference">Preference</option>
            <option value="language">Language</option>
            <option value="project">Project</option>
            <option value="workflow">Workflow</option>
            <option value="context">Context</option>
          </select>
          <input
            type="text"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="Key (e.g. Stack)"
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
          />
          <input
            type="text"
            value={valueInput}
            onChange={(e) => setValueInput(e.target.value)}
            placeholder="Value (e.g. React + Tailwind)"
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Save Memory
          </button>
        </form>

        {memoryItems.length === 0 ? (
          <div className="glass-panel rounded-xl p-8 text-center space-y-2">
            <Brain className="w-8 h-8 text-sky-400 mx-auto" />
            <div className="text-sm font-medium text-white">No Saved Memory Items</div>
            <p className="text-xs text-slate-400">Add preferences above so FURQUAN AI tailors code, tone, and language automatically.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {memoryItems.map((item) => (
              <div key={item.id} className="glass-panel rounded-xl px-4 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs text-sky-400 capitalize">{item.category} · {item.key}</div>
                  <div className="text-sm text-slate-200 break-words">{item.value}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteMemory(item.id)}
                  className="text-slate-500 hover:text-rose-400 shrink-0"
                  aria-label={`Delete memory ${item.key}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* 3. Task Manager & Reminders */
export const TasksWorkspace: React.FC<{
  reminders: ReminderTask[];
  onCreateReminder: (rem: { title: string; scheduleType: ReminderTask['scheduleType']; dueAt: string; notes?: string }) => Promise<void>;
  onToggleReminder: (id: string, status: 'pending' | 'completed') => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
}> = ({ reminders, onCreateReminder, onToggleReminder, onDeleteReminder }) => {
  const [title, setTitle] = useState('');
  const [scheduleType, setScheduleType] = useState<ReminderTask['scheduleType']>('once');
  const [dueAt, setDueAt] = useState(() => new Date(Date.now() + 3600_000).toISOString().slice(0, 16));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onCreateReminder({ title: title.trim(), scheduleType, dueAt });
    setTitle('');
  };

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-white">Task & Reminder Manager</h2>
          <p className="text-sm text-slate-400 mt-1">
            Cloud-synced reminders and schedules. Note: web browser sessions do not run background OS alarm daemons when closed.
          </p>
        </div>

        <form onSubmit={handleAdd} className="glass-panel rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task or study reminder..."
            className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
          />
          <select
            value={scheduleType}
            onChange={(e) => setScheduleType(e.target.value as ReminderTask['scheduleType'])}
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
          >
            <option value="once">One-Time</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
          <input
            type="datetime-local"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-mono"
          />
          <button
            type="submit"
            className="sm:col-span-4 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Reminder
          </button>
        </form>

        <div className="space-y-2">
          {reminders.length === 0 ? (
            <div className="glass-panel rounded-xl p-8 text-center text-xs text-slate-400">
              No reminders created yet.
            </div>
          ) : (
            reminders.map((r) => (
              <div key={r.id} className="glass-panel rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onToggleReminder(r.id, r.status === 'completed' ? 'pending' : 'completed')}
                  className="flex items-center gap-3 text-left flex-1 min-w-0"
                >
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      r.status === 'completed' ? 'text-emerald-400' : 'text-slate-600'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className={`text-sm font-medium truncate ${r.status === 'completed' ? 'line-through text-slate-500' : 'text-white'}`}>
                      {r.title}
                    </div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      {r.scheduleType} · {r.dueAt}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteReminder(r.id)}
                  className="text-slate-500 hover:text-rose-400 shrink-0"
                  aria-label={`Delete reminder ${r.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* 4. Security & Activity Log */
export const SecurityLogWorkspace: React.FC<{ logs: ActivityLog[] }> = ({ logs }) => (
  <div className="h-full overflow-y-auto p-5 sm:p-6">
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Security & Activity Audit Log</h2>
          <p className="text-sm text-slate-400 mt-1">
            Transparent record of every model call, file authorization, agent action, and blocked request.
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadJsonFile('furquan-activity-logs.json', logs)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-200"
        >
          <Download className="w-3.5 h-3.5" />
          Export Audit Log
        </button>
      </div>

      <div className="glass-panel rounded-xl overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            <Shield className="w-7 h-7 text-sky-400 mx-auto mb-2" />
            No activity events recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {logs.map((log) => (
              <div key={log.id} className="px-4 py-3 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-medium text-white">
                    {log.action} <span className="text-slate-500">· {log.module}</span>
                  </div>
                  <div className="text-slate-400 break-words">{log.detail}</div>
                </div>
                <span
                  className={`capitalize font-medium shrink-0 ${
                    log.status === 'success'
                      ? 'text-emerald-400'
                      : log.status === 'warning'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  </div>
);

/* 5. Settings & Companion Modules Directory */
export const SettingsWorkspace: React.FC<{
  settings: UserSettings;
  userEmail?: string | null;
  onUpdateSettings: (patch: Partial<Omit<UserSettings, 'uid' | 'updatedAt'>>) => Promise<void>;
  onExportBackup: () => void;
}> = ({ settings, userEmail, onUpdateSettings, onExportBackup }) => (
  <div className="h-full overflow-y-auto p-5 sm:p-6">
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-white">Workspace Settings</h2>
        <p className="text-sm text-slate-400 mt-1">
          Configure execution defaults, multilingual preferences, voice synthesis, and holographic core geometry.
        </p>
      </div>

      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Default Execution Mode</label>
            <select
              value={settings.preferredMode}
              onChange={(e) => onUpdateSettings({ preferredMode: e.target.value as ExecutionMode })}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
            >
              <option value="chat">Chat Mode (Conversational)</option>
              <option value="assist">Assist Mode (Plan & Approve)</option>
              <option value="agent">Agent Mode (Autonomous Reversible Steps)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Language Behavior</label>
            <select
              value={settings.preferredLanguage}
              onChange={(e) => onUpdateSettings({ preferredLanguage: e.target.value as LanguagePreference })}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
            >
              <option value="auto">Auto-Detect (English / Hindi / Hinglish)</option>
              <option value="en">English</option>
              <option value="hinglish">Hinglish (Latin Script)</option>
              <option value="hi">Hindi (Devanagari)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Holographic Core Geometry</label>
            <select
              value={settings.avatarStyle}
              onChange={(e) => onUpdateSettings({ avatarStyle: e.target.value as AvatarStyle })}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
            >
              <option value="orbital">Orbital Gyroscope</option>
              <option value="neural">Neural Hexagon</option>
              <option value="prisma">Prisma Diamond</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">TTS Voice Persona</label>
            <select
              value={settings.voiceName}
              onChange={(e) => onUpdateSettings({ voiceName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
            >
              <option value="Kore">Kore (Clear Balanced)</option>
              <option value="Puck">Puck (Energetic)</option>
              <option value="Charon">Charon (Deep)</option>
              <option value="Fenrir">Fenrir (Crisp)</option>
              <option value="Zephyr">Zephyr (Warm)</option>
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.voiceAutoSpeak}
              onChange={(e) => onUpdateSettings({ voiceAutoSpeak: e.target.checked })}
              className="rounded border-slate-700 bg-slate-900 text-blue-600"
            />
            Auto-speak assistant replies
          </label>

          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-sky-500/40 text-xs text-white"
          >
            <Download className="w-3.5 h-3.5" />
            Export Cloud Backup JSON
          </button>
        </div>

        {userEmail && (
          <div className="text-xs text-slate-400 pt-2 border-t border-slate-800">
            Signed in account: <span className="text-slate-200">{userEmail}</span>
          </div>
        )}
      </div>
    </div>
  </div>
);

/* 6. Honest Ecosystem & Companion Capabilities Directory */
export const EcosystemWorkspace: React.FC<{
  onLaunchPrompt: (prompt: string) => void;
}> = ({ onLaunchPrompt }) => {
  const adStatus = getAdSenseStatus();

  const modules = [
    {
      title: 'Monetization & Ads (Google AdSense / AdMob)',
      status: adStatus.configured ? 'AdSense Active' : 'Publisher ID Required',
      description: adStatus.configured
        ? 'Google AdSense slot is active with your configured publisher ID. Revenue is tracked directly in your Google AdSense dashboard.'
        : 'Real ad revenue requires an approved Google AdSense account (for Web) or Google AdMob (for Android). Set VITE_ADSENSE_CLIENT_ID and VITE_ADSENSE_SLOT_ID in environment config after approval.',
      prompt: 'Generate a complete Android 16 Kotlin Google AdMob Banner and Interstitial integration guide and helper class.',
    },
    {
      title: 'Education & Exam Coach',
      status: 'Active via Chat & Agent',
      description: 'Generate Hindi/English revision notes, MCQs, step-by-step math explanations, and study plans directly in Chat.',
      prompt: 'Class 12 Physics Electrostatics ke important concepts aur 5 practice MCQs Hindi aur English mein banao.',
    },
    {
      title: 'YouTube & Instagram Content Planner',
      status: 'Script & Strategy Ready',
      description: 'Draft Shorts/Reels scripts, hooks, titles, captions, and content calendars. Direct social publishing requires official OAuth approval.',
      prompt: 'Mere tech YouTube channel ke liye 60-second YouTube Short script aur title ideas likho.',
    },
    {
      title: 'Android 16 Phone Companion',
      status: 'Native App Required',
      description: 'Storage Access Framework, Android Intents, and system reminders require installing the native Kotlin Android app.',
      prompt: 'Generate an Android 16 Kotlin Storage Access Framework helper class with explicit permission rationale.',
    },
    {
      title: 'GitHub & Gradle APK Release Manager',
      status: 'Requires Local Runner / GitHub Token',
      description: 'Web sandboxes cannot compile Android Gradle APKs. Use Coding Studio to author Kotlin/Gradle files and export ZIP for GitHub Actions.',
      prompt: 'Create a GitHub Actions workflow YAML to build a signed Android release APK and attach it to GitHub Releases.',
    },
    {
      title: 'Image & Video Studio (Nano Banana / Omni Flash)',
      status: 'Paid Gemini Tier Required',
      description: 'High-resolution image and video generation models require a paid billing-tier Gemini key configured on the project.',
      prompt: null,
    },
  ];

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-white">Companion Modules & Platform Capabilities</h2>
          <p className="text-sm text-slate-400 mt-1">
            Transparent status across extended FURQUAN AI modules. Modules requiring native Android APIs, CI runners, or paid media tiers are labeled honestly.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {modules.map((mod) => (
            <div key={mod.title} className="glass-panel rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">{mod.title}</h3>
                  <span className="text-[11px] text-sky-300 whitespace-nowrap shrink-0">{mod.status}</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{mod.description}</p>
              </div>
              {mod.prompt ? (
                <button
                  type="button"
                  onClick={() => onLaunchPrompt(mod.prompt!)}
                  className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-sky-300"
                >
                  <Activity className="w-3.5 h-3.5" />
                  Launch in Workspace
                </button>
              ) : (
                <div className="text-[11px] text-slate-500 inline-flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" />
                  Requires paid Gemini billing key
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
