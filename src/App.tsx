import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bot,
  Brain,
  CheckSquare,
  Cpu,
  FileCode2,
  FolderOpen,
  Globe,
  Layers,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { AdBannerSlot } from './components/AdBannerSlot';
import { AgentWorkspace } from './components/AgentWorkspace';
import { CodingStudio } from './components/CodingStudio';
import {
  EcosystemWorkspace,
  MemoryWorkspace,
  ModelsWorkspace,
  SecurityLogWorkspace,
  SettingsWorkspace,
  TasksWorkspace,
} from './components/EcosystemWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeWorkspace } from './components/HomeWorkspace';
import { FilesWorkspace, ResearchWorkspace } from './components/ResearchAndFilesWorkspace';
import { WebsiteBuilder } from './components/WebsiteBuilder';
import { auth, signInWithGoogle, signOutUser, testFirestoreConnection } from './firebase';
import { checkApiHealth } from './services/apiClient';
import {
  addChatMessage,
  appendActivityLog,
  createAgentTask,
  createReminder,
  createThread,
  createWorkspaceProject,
  deleteMemoryItem,
  deleteProjectFile,
  deleteReminder,
  deleteThread,
  ensureUserWorkspace,
  listActivityLogs,
  listAgentTasks,
  listMemoryItems,
  listMessages,
  listProjectFiles,
  listProjects,
  listReminders,
  listThreads,
  saveMemoryItem,
  saveUserSettings,
  updateAgentTask,
  updateReminderStatus,
  updateThreadMeta,
  upsertProjectFile,
} from './services/firestoreService';
import type {
  ActivityLog,
  AgentTask,
  AvatarState,
  ChatMessage,
  ChatThread,
  ExecutionMode,
  MemoryItem,
  ProjectFile,
  ReminderTask,
  UserSettings,
  WorkspaceProject,
  WorkspaceView,
} from './types';
import { downloadJsonFile } from './utils/zipExport';

const NAV_ITEMS: Array<{ id: WorkspaceView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home & Chat', icon: MessageSquare },
  { id: 'agent', label: 'Agent Engine', icon: Bot },
  { id: 'coding', label: 'Coding Studio', icon: FileCode2 },
  { id: 'website', label: 'Website Builder', icon: Globe },
  { id: 'research', label: 'Web Research', icon: Search },
  { id: 'files', label: 'File Manager AI', icon: FolderOpen },
  { id: 'models', label: 'Gemini Models', icon: Cpu },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'tasks', label: 'Task Manager', icon: CheckSquare },
  { id: 'security', label: 'Security Log', icon: Shield },
  { id: 'ecosystem', label: 'Companion Modules', icon: Layers },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DEFAULT_SETTINGS: UserSettings = {
  uid: '',
  preferredMode: 'assist',
  preferredLanguage: 'auto',
  defaultModel: 'gemini-4-hydrogen',
  voiceAutoSpeak: false,
  voiceName: 'Kore',
  memoryEnabled: true,
  avatarStyle: 'orbital',
};

function FurquanWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);

  const [activeView, setActiveView] = useState<WorkspaceView>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarState, setAvatarState] = useState<AvatarState>('idle');

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [agentTasks, setAgentTasks] = useState<AgentTask[]>([]);
  const [agentGoalSeed, setAgentGoalSeed] = useState<string | null>(null);

  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);

  const [memoryItems, setMemoryItems] = useState<MemoryItem[]>([]);
  const [reminders, setReminders] = useState<ReminderTask[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  useEffect(() => {
    testFirestoreConnection().catch(() => {});
    checkApiHealth().catch(() => {});

    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(async (signedUser: User) => {
    setLoadingCloud(true);
    try {
      const [loadedSettings, loadedThreads, loadedTasks, loadedProjects, loadedMemory, loadedReminders, loadedLogs] =
        await Promise.all([
          ensureUserWorkspace(signedUser),
          listThreads(signedUser.uid),
          listAgentTasks(signedUser.uid),
          listProjects(signedUser.uid),
          listMemoryItems(signedUser.uid),
          listReminders(signedUser.uid),
          listActivityLogs(signedUser.uid),
        ]);

      setSettings(loadedSettings);
      setThreads(loadedThreads);
      setAgentTasks(loadedTasks);
      setProjects(loadedProjects);
      setMemoryItems(loadedMemory);
      setReminders(loadedReminders);
      setActivityLogs(loadedLogs);

      if (loadedThreads[0]) {
        setActiveThreadId(loadedThreads[0].id);
        const msgs = await listMessages(signedUser.uid, loadedThreads[0].id);
        setMessages(msgs);
      } else {
        setActiveThreadId(null);
        setMessages([]);
      }

      if (loadedProjects[0]) {
        setActiveProjectId(loadedProjects[0].id);
        const files = await listProjectFiles(signedUser.uid, loadedProjects[0].id);
        setProjectFiles(files);
      } else {
        setActiveProjectId(null);
        setProjectFiles([]);
      }
    } finally {
      setLoadingCloud(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (user) {
      loadWorkspaceData(user).catch((err) => {
        setAuthError(err instanceof Error ? err.message : 'Failed to sync cloud workspace.');
      });
    } else {
      setSettings(DEFAULT_SETTINGS);
      setThreads([]);
      setActiveThreadId(null);
      setMessages([]);
      setAgentTasks([]);
      setProjects([]);
      setActiveProjectId(null);
      setProjectFiles([]);
      setMemoryItems([]);
      setReminders([]);
      setActivityLogs([]);
    }
  }, [authReady, user, loadWorkspaceData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const logActivity = useCallback(
    (action: string, module: string, detail: string, status: ActivityLog['status']) => {
      if (!user) return;
      appendActivityLog(user.uid, { action, module, detail, status })
        .then((entry) => setActivityLogs((prev) => [entry, ...prev].slice(0, 50)))
        .catch(() => {});
    },
    [user],
  );

  const handleUpdateSettings = async (patch: Partial<Omit<UserSettings, 'uid' | 'updatedAt'>>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (user) {
      await saveUserSettings(user.uid, patch);
    }
  };

  const handleSelectThread = async (threadId: string) => {
    if (!user) return;
    setActiveThreadId(threadId);
    const msgs = await listMessages(user.uid, threadId);
    setMessages(msgs);
  };

  const handleNewThread = () => {
    setActiveThreadId(null);
    setMessages([]);
  };

  const handleDeleteThread = async (threadId: string) => {
    if (!user) return;
    await deleteThread(user.uid, threadId);
    setThreads((prev) => prev.filter((t) => t.id !== threadId));
    if (activeThreadId === threadId) {
      setActiveThreadId(null);
      setMessages([]);
    }
  };

  const handleSendMessagePersisted = async (params: {
    userText: string;
    assistantText: string;
    usedModel: string;
    sources?: Array<{ url: string; title?: string }>;
  }) => {
    if (!user) return;

    let targetThreadId = activeThreadId;
    if (!targetThreadId) {
      const created = await createThread(user.uid, {
        title: params.userText.slice(0, 60),
        language: settings.preferredLanguage,
        model: params.usedModel,
        mode: settings.preferredMode,
      });
      targetThreadId = created.id;
      setThreads((prev) => [created, ...prev]);
      setActiveThreadId(targetThreadId);
    }

    const userMsg = await addChatMessage(user.uid, targetThreadId, {
      role: 'user',
      content: params.userText,
      model: params.usedModel,
      mode: settings.preferredMode,
    });

    const assistantMsg = await addChatMessage(user.uid, targetThreadId, {
      role: 'assistant',
      content: params.assistantText,
      model: params.usedModel,
      mode: settings.preferredMode,
      sources: params.sources,
    });

    const newCount = messages.length + 2;
    await updateThreadMeta(user.uid, targetThreadId, {
      messageCount: newCount,
      model: params.usedModel,
      mode: settings.preferredMode,
    });

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
  };

  const handleSelectProject = async (projectId: string) => {
    if (!user || !projectId) return;
    setActiveProjectId(projectId);
    const loadedFiles = await listProjectFiles(user.uid, projectId);
    setProjectFiles(loadedFiles);
  };

  const handleCreateProject = async (bundle: {
    name: string;
    kind: 'coding' | 'website';
    framework: WorkspaceProject['framework'];
    description: string;
    entryFile: string;
    files: Array<{ path: string; language: string; content: string }>;
  }): Promise<WorkspaceProject> => {
    if (!user) throw new Error('Sign in required to save projects.');
    const created = await createWorkspaceProject(user.uid, bundle);
    setProjects((prev) => [created.project, ...prev]);
    setActiveProjectId(created.project.id);
    setProjectFiles(created.files);
    return created.project;
  };

  const handleSaveProjectFile = async (
    projectId: string,
    file: { id?: string; path: string; language: string; content: string; backupContent?: string },
  ) => {
    if (!user) throw new Error('Sign in required.');
    const saved = await upsertProjectFile(user.uid, projectId, file);
    setProjectFiles((prev) => {
      const idx = prev.findIndex((f) => f.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [...prev, saved].sort((a, b) => a.path.localeCompare(b.path));
    });
    return saved;
  };

  const handleDeleteProjectFile = async (projectId: string, fileId: string) => {
    if (!user) return;
    await deleteProjectFile(user.uid, projectId, fileId);
    setProjectFiles((prev) => prev.filter((f) => f.id !== fileId));
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeView) || NAV_ITEMS[0];
  const effectiveMemory = settings.memoryEnabled ? memoryItems : [];

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#030508] text-slate-100 flex flex-col holo-grid">
      {/* 3-Zone Top Navigation Bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-sky-500/15 bg-[#050810]/90 backdrop-blur-md flex items-center justify-between gap-8 shrink-0 z-20">
        {/* Zone 1: Single-line Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-1.5 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
            aria-label="Toggle workspace menu"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            FURQUAN AI
          </button>
        </div>

        {/* Zone 2: Clean Breadcrumb */}
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 truncate">
          <span>Workspace</span>
          <span aria-hidden="true">/</span>
          <span className="text-slate-100 font-medium whitespace-nowrap">{activeNav.label}</span>
        </div>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {!authReady ? (
            <span className="text-xs text-slate-400">Initializing...</span>
          ) : user ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-slate-800 hover:border-sky-500/40 bg-slate-900/80 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
            >
              <span className="max-w-[140px] truncate">{user.displayName || user.email}</span>
              <LogOut className="w-3.5 h-3.5 text-slate-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In with Google
            </button>
          )}
        </div>
      </header>

      {authError && (
        <div className="px-4 sm:px-6 py-2 bg-rose-950/70 border-b border-rose-500/40 text-xs text-rose-200 flex items-center justify-between">
          <span>{authError}</span>
          <button type="button" onClick={() => setAuthError(null)} className="text-rose-300 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!user && authReady && (
        <div className="px-4 sm:px-6 py-2.5 bg-blue-950/40 border-b border-sky-500/25 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-sky-100">
            Sign in with Google to sync conversations, agent plans, Coding Studio projects, and persistent memory to Cloud Firestore.
          </span>
          <button
            type="button"
            onClick={handleSignIn}
            className="px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium whitespace-nowrap shrink-0"
          >
            Connect Account
          </button>
        </div>
      )}

      {/* Body: Left Workspace Rail + Active Viewport */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Sidebar Navigation */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-14 left-0 z-30 flex' : 'hidden'
          } md:static md:flex w-60 flex-col border-r border-sky-500/15 bg-[#050810]/95 backdrop-blur-md p-3 overflow-y-auto shrink-0`}
        >
          <div className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-600/20 text-sky-300 border border-sky-500/35'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/60 border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-400' : 'text-slate-500'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-auto pt-4 border-t border-slate-800/80 px-2 space-y-1 text-[11px] text-slate-500">
            <div>Core: Gemini 4 Hydrogen</div>
            <div>{loadingCloud ? 'Syncing cloud state...' : user ? 'Cloud Sync Active' : 'Local Preview Session'}</div>
          </div>
        </aside>

        {/* Active Workspace Content */}
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
          {activeView === 'home' && (
            <HomeWorkspace
              isAuthenticated={Boolean(user)}
              threads={threads}
              activeThreadId={activeThreadId}
              messages={messages}
              mode={settings.preferredMode}
              language={settings.preferredLanguage}
              model={settings.defaultModel}
              avatarStyle={settings.avatarStyle}
              avatarState={avatarState}
              voiceAutoSpeak={settings.voiceAutoSpeak}
              voiceName={settings.voiceName}
              memoryItems={effectiveMemory}
              onChangeMode={(m: ExecutionMode) => handleUpdateSettings({ preferredMode: m })}
              onChangeModel={(m: string) => handleUpdateSettings({ defaultModel: m })}
              onSetAvatarState={setAvatarState}
              onSelectThread={handleSelectThread}
              onNewThread={handleNewThread}
              onDeleteThread={handleDeleteThread}
              onSendMessagePersisted={handleSendMessagePersisted}
              onLaunchAgentGoal={(goal) => {
                setAgentGoalSeed(goal);
                setActiveView('agent');
              }}
              onOpenView={setActiveView}
              onLogActivity={logActivity}
              onRequestSignIn={handleSignIn}
            />
          )}

          {activeView === 'agent' && (
            <AgentWorkspace
              isAuthenticated={Boolean(user)}
              tasks={agentTasks}
              activeGoalSeed={agentGoalSeed}
              mode={settings.preferredMode}
              language={settings.preferredLanguage}
              memoryItems={effectiveMemory}
              onClearGoalSeed={() => setAgentGoalSeed(null)}
              onCreateTask={async (task) => {
                if (!user) throw new Error('Sign in required.');
                const created = await createAgentTask(user.uid, task);
                setAgentTasks((prev) => [created, ...prev]);
                return created;
              }}
              onUpdateTask={async (taskId, patch) => {
                if (!user) return;
                await updateAgentTask(user.uid, taskId, patch);
                setAgentTasks((prev) =>
                  prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
                );
              }}
              onCreateProjectFromAgent={handleCreateProject}
              onSaveReminderFromAgent={async (rem) => {
                if (!user) return;
                const created = await createReminder(user.uid, rem);
                setReminders((prev) => [created, ...prev]);
              }}
              onSetAvatarState={setAvatarState}
              onOpenView={setActiveView}
              onLogActivity={logActivity}
              onRequestSignIn={handleSignIn}
            />
          )}

          {activeView === 'coding' && (
            <CodingStudio
              isAuthenticated={Boolean(user)}
              projects={projects}
              activeProjectId={activeProjectId}
              files={projectFiles}
              language={settings.preferredLanguage}
              memoryItems={effectiveMemory}
              onSelectProject={handleSelectProject}
              onCreateProject={handleCreateProject}
              onSaveFile={handleSaveProjectFile}
              onDeleteFile={handleDeleteProjectFile}
              onSetAvatarState={setAvatarState}
              onLogActivity={logActivity}
              onRequestSignIn={handleSignIn}
            />
          )}

          {activeView === 'website' && (
            <WebsiteBuilder
              isAuthenticated={Boolean(user)}
              projects={projects}
              activeProjectId={activeProjectId}
              files={projectFiles}
              language={settings.preferredLanguage}
              memoryItems={effectiveMemory}
              onSelectProject={handleSelectProject}
              onCreateProject={handleCreateProject}
              onOpenView={setActiveView}
              onSetAvatarState={setAvatarState}
              onLogActivity={logActivity}
              onRequestSignIn={handleSignIn}
            />
          )}

          {activeView === 'research' && (
            <ResearchWorkspace
              language={settings.preferredLanguage}
              memoryItems={effectiveMemory}
              onSetAvatarState={setAvatarState}
              onLogActivity={logActivity}
            />
          )}

          {activeView === 'files' && (
            <FilesWorkspace
              language={settings.preferredLanguage}
              memoryItems={effectiveMemory}
              onSetAvatarState={setAvatarState}
              onLogActivity={logActivity}
            />
          )}

          {activeView === 'models' && (
            <ModelsWorkspace
              activeModel={settings.defaultModel}
              onSelectModel={(modelId) => handleUpdateSettings({ defaultModel: modelId })}
              onLogActivity={logActivity}
            />
          )}

          {activeView === 'memory' && (
            <MemoryWorkspace
              memoryItems={memoryItems}
              memoryEnabled={settings.memoryEnabled}
              onToggleMemory={(enabled) => handleUpdateSettings({ memoryEnabled: enabled })}
              onSaveMemory={async (item) => {
                if (!user) {
                  handleSignIn();
                  return;
                }
                const saved = await saveMemoryItem(user.uid, item);
                setMemoryItems((prev) => [saved, ...prev]);
                logActivity('Memory Saved', 'Memory', `${item.category}: ${item.key}`, 'success');
              }}
              onDeleteMemory={async (id) => {
                if (!user) return;
                await deleteMemoryItem(user.uid, id);
                setMemoryItems((prev) => prev.filter((m) => m.id !== id));
              }}
            />
          )}

          {activeView === 'tasks' && (
            <TasksWorkspace
              reminders={reminders}
              onCreateReminder={async (rem) => {
                if (!user) {
                  handleSignIn();
                  return;
                }
                const created = await createReminder(user.uid, rem);
                setReminders((prev) => [created, ...prev]);
                logActivity('Reminder Created', 'Task Manager', rem.title, 'success');
              }}
              onToggleReminder={async (id, status) => {
                if (!user) return;
                await updateReminderStatus(user.uid, id, status);
                setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
              }}
              onDeleteReminder={async (id) => {
                if (!user) return;
                await deleteReminder(user.uid, id);
                setReminders((prev) => prev.filter((r) => r.id !== id));
              }}
            />
          )}

          {activeView === 'security' && <SecurityLogWorkspace logs={activityLogs} />}

          {activeView === 'ecosystem' && (
            <EcosystemWorkspace
              onLaunchPrompt={(prompt) => {
                setAgentGoalSeed(prompt);
                setActiveView('agent');
              }}
            />
          )}

          {activeView === 'settings' && (
            <SettingsWorkspace
              settings={settings}
              userEmail={user?.email}
              onUpdateSettings={handleUpdateSettings}
              onExportBackup={() =>
                downloadJsonFile('furquan-ai-backup.json', {
                  exportedAt: new Date().toISOString(),
                  settings,
                  memoryItems,
                  reminders,
                  projects,
                  agentTasks,
                })
              }
            />
          )}
        </main>
      </div>
      <AdBannerSlot />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FurquanWorkspace />
    </ErrorBoundary>
  );
}
