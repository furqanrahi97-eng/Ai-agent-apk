import React, { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Download,
  FileCode2,
  FilePlus2,
  FolderPlus,
  History,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { runCodingStudioAction } from '../services/apiClient';
import type {
  AvatarState,
  LanguagePreference,
  MemoryItem,
  ProjectFile,
  WorkspaceProject,
} from '../types';
import { exportProjectAsZip } from '../utils/zipExport';
import { MarkdownRenderer } from './MarkdownRenderer';

interface CodingStudioProps {
  isAuthenticated: boolean;
  projects: WorkspaceProject[];
  activeProjectId: string | null;
  files: ProjectFile[];
  language: LanguagePreference;
  memoryItems: MemoryItem[];
  onSelectProject: (projectId: string) => void;
  onCreateProject: (bundle: {
    name: string;
    kind: 'coding' | 'website';
    framework: WorkspaceProject['framework'];
    description: string;
    entryFile: string;
    files: Array<{ path: string; language: string; content: string }>;
  }) => Promise<WorkspaceProject>;
  onSaveFile: (
    projectId: string,
    file: { id?: string; path: string; language: string; content: string; backupContent?: string },
  ) => Promise<ProjectFile>;
  onDeleteFile: (projectId: string, fileId: string) => Promise<void>;
  onSetAvatarState: (state: AvatarState) => void;
  onLogActivity: (action: string, module: string, detail: string, status: 'success' | 'warning' | 'error' | 'blocked') => void;
  onRequestSignIn: () => void;
}

function inferLanguage(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    py: 'python',
    html: 'html',
    css: 'css',
    json: 'json',
    md: 'markdown',
    sql: 'sql',
    kt: 'kotlin',
    java: 'java',
    cpp: 'cpp',
    c: 'c',
    dart: 'dart',
    php: 'php',
  };
  return map[ext] || 'plaintext';
}

export const CodingStudio: React.FC<CodingStudioProps> = ({
  isAuthenticated,
  projects,
  activeProjectId,
  files,
  language,
  memoryItems,
  onSelectProject,
  onCreateProject,
  onSaveFile,
  onDeleteFile,
  onSetAvatarState,
  onLogActivity,
  onRequestSignIn,
}) => {
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [dirty, setDirty] = useState(false);

  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectFramework, setNewProjectFramework] = useState<WorkspaceProject['framework']>('typescript');

  const [showNewFile, setShowNewFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');

  const [aiAction, setAiAction] = useState<'generate' | 'explain' | 'debug' | 'refactor' | 'test' | 'security_audit'>('generate');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiOutput, setAiOutput] = useState<{ summary: string; explanation: string; findings: string[] } | null>(null);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0] || null;

  useEffect(() => {
    if (files.length > 0) {
      const stillExists = files.find((f) => f.id === activeFileId);
      const target = stillExists || files[0];
      setActiveFileId(target.id);
      setEditorContent(target.content);
      setDirty(false);
    } else {
      setActiveFileId(null);
      setEditorContent('');
      setDirty(false);
    }
  }, [activeProject?.id, files]);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) || null,
    [files, activeFileId],
  );

  const lineNumbers = useMemo(() => {
    const count = Math.max(1, editorContent.split('\n').length);
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [editorContent]);

  const handleSaveCurrentFile = async () => {
    if (!activeProject || !activeFile) return;
    await onSaveFile(activeProject.id, {
      id: activeFile.id,
      path: activeFile.path,
      language: activeFile.language,
      content: editorContent,
    });
    setDirty(false);
    setStatusNote(`Saved ${activeFile.path} to cloud.`);
    setTimeout(() => setStatusNote(null), 2000);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequestSignIn();
      return;
    }
    const name = newProjectName.trim();
    if (!name) return;

    const starterMap: Record<WorkspaceProject['framework'], { path: string; lang: string; content: string }> = {
      typescript: {
        path: 'src/index.ts',
        lang: 'typescript',
        content: `export function greet(operator: string): string {\n  return \`FURQUAN AI workspace initialized for \${operator}.\`;\n}\n\nconsole.log(greet('Developer'));\n`,
      },
      react: {
        path: 'src/App.tsx',
        lang: 'typescript',
        content: `import React from 'react';\n\nexport default function App() {\n  return <main className="p-6"><h1>${name}</h1></main>;\n}\n`,
      },
      python: {
        path: 'main.py',
        lang: 'python',
        content: `def main():\n    print("Project ${name} initialized")\n\nif __name__ == "__main__":\n    main()\n`,
      },
      node: {
        path: 'server.js',
        lang: 'javascript',
        content: `import http from 'node:http';\n\nconst server = http.createServer((_req, res) => {\n  res.end('OK');\n});\nserver.listen(3000);\n`,
      },
      javascript: {
        path: 'index.js',
        lang: 'javascript',
        content: `export const version = '1.0.0';\n`,
      },
      html: {
        path: 'index.html',
        lang: 'html',
        content: `<!doctype html>\n<html lang="en">\n<head><meta charset="UTF-8" /><title>${name}</title></head>\n<body><h1>${name}</h1></body>\n</html>\n`,
      },
      multi: {
        path: 'README.md',
        lang: 'markdown',
        content: `# ${name}\n\nCreated in FURQUAN AI Coding Studio.\n`,
      },
    };

    const starter = starterMap[newProjectFramework];
    const created = await onCreateProject({
      name,
      kind: 'coding',
      framework: newProjectFramework,
      description: `${newProjectFramework} workspace`,
      entryFile: starter.path,
      files: [{ path: starter.path, language: starter.lang, content: starter.content }],
    });
    onSelectProject(created.id);
    setNewProjectName('');
    setShowNewProject(false);
    onLogActivity('Project Created', 'Coding Studio', `Created ${created.name} (${created.framework})`, 'success');
  };

  const handleAddFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !newFilePath.trim()) return;
    const cleanPath = newFilePath.trim().replace(/^\/+/, '');
    const created = await onSaveFile(activeProject.id, {
      path: cleanPath,
      language: inferLanguage(cleanPath),
      content: `// ${cleanPath}\n`,
    });
    setActiveFileId(created.id);
    setEditorContent(created.content);
    setNewFilePath('');
    setShowNewFile(false);
  };

  const handleRestoreBackup = async () => {
    if (!activeProject || !activeFile?.backupContent) return;
    await onSaveFile(activeProject.id, {
      id: activeFile.id,
      path: activeFile.path,
      language: activeFile.language,
      content: activeFile.backupContent,
    });
    setEditorContent(activeFile.backupContent);
    setDirty(false);
    setStatusNote(`Restored snapshot backup for ${activeFile.path}.`);
    onLogActivity('Backup Restored', 'Coding Studio', `Restored ${activeFile.path}`, 'success');
  };

  const handleRunAiAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequestSignIn();
      return;
    }
    if (!activeProject || !aiPrompt.trim() || isAiBusy) return;

    setIsAiBusy(true);
    setStatusNote(null);
    onSetAvatarState('coding');

    try {
      const currentFiles = files.map((f) => ({
        path: f.path,
        content: f.id === activeFile?.id ? editorContent : f.content,
      }));

      const res = await runCodingStudioAction({
        action: aiAction,
        instruction: aiPrompt.trim(),
        files: currentFiles,
        activePath: activeFile?.path,
        framework: activeProject.framework,
        language,
        memoryItems,
      });

      // Persist modified files while preserving backups of existing files
      for (const mod of res.modifiedFiles) {
        const existing = files.find((f) => f.path === mod.path);
        const saved = await onSaveFile(activeProject.id, {
          id: existing?.id,
          path: mod.path,
          language: mod.language || inferLanguage(mod.path),
          content: mod.content,
          backupContent: existing ? existing.content : '',
        });
        if (existing?.id === activeFile?.id || (!activeFile && saved)) {
          setEditorContent(mod.content);
          setDirty(false);
        }
      }

      setAiOutput({
        summary: res.summary,
        explanation: res.explanation,
        findings: res.findings,
      });
      setAiPrompt('');
      onSetAvatarState('completed');
      onLogActivity('Coding AI Executed', 'Coding Studio', `${aiAction}: ${res.summary}`, 'success');
      setTimeout(() => onSetAvatarState('idle'), 1500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Coding action failed.';
      setStatusNote(msg);
      onSetAvatarState('error');
      onLogActivity('Coding AI Error', 'Coding Studio', msg, 'error');
    } finally {
      setIsAiBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-sky-500/15 bg-[#060a14]/80">
        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="Active Coding Project"
            value={activeProject?.id || ''}
            onChange={(e) => onSelectProject(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white focus:border-sky-500 focus:outline-none max-w-[220px]"
          >
            {projects.length === 0 && <option value="">No Projects Yet</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.framework})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowNewProject((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 hover:border-sky-500/40 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-3.5 h-3.5 text-sky-400" />
            New Project
          </button>

          {activeProject && (
            <button
              type="button"
              onClick={() => setShowNewFile((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 hover:border-sky-500/40 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-sky-400" />
              New File
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeFile?.backupContent && (
            <button
              type="button"
              onClick={handleRestoreBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/30 text-xs text-amber-300 hover:text-white whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              Restore Backup
            </button>
          )}
          {activeFile && (
            <button
              type="button"
              onClick={handleSaveCurrentFile}
              disabled={!dirty}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5 text-sky-400" />
              {dirty ? 'Save Changes' : 'Saved'}
            </button>
          )}
          {activeProject && files.length > 0 && (
            <button
              type="button"
              onClick={() => exportProjectAsZip(activeProject.name, files)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export ZIP
            </button>
          )}
        </div>
      </div>

      {/* Inline Create Project / File Bars */}
      {showNewProject && (
        <form onSubmit={handleCreateProject} className="px-4 sm:px-6 py-3 border-b border-sky-500/15 bg-slate-900/70 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            placeholder="Project name (e.g. invoice-api)"
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:border-sky-500 focus:outline-none min-w-[200px]"
          />
          <select
            value={newProjectFramework}
            onChange={(e) => setNewProjectFramework(e.target.value as WorkspaceProject['framework'])}
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
          >
            <option value="typescript">TypeScript</option>
            <option value="react">React</option>
            <option value="python">Python</option>
            <option value="node">Node.js</option>
            <option value="javascript">JavaScript</option>
            <option value="html">HTML / CSS</option>
            <option value="multi">Multi-Language</option>
          </select>
          <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white">
            Create Project
          </button>
        </form>
      )}

      {showNewFile && (
        <form onSubmit={handleAddFile} className="px-4 sm:px-6 py-2.5 border-b border-sky-500/15 bg-slate-900/70 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newFilePath}
            onChange={(e) => setNewFilePath(e.target.value)}
            placeholder="File path (e.g. src/utils/validator.ts)"
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:border-sky-500 focus:outline-none min-w-[240px]"
          />
          <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white">
            Add File
          </button>
        </form>
      )}

      {statusNote && (
        <div className="px-4 sm:px-6 py-2 bg-slate-900/90 border-b border-sky-500/20 text-xs text-sky-300">
          {statusNote}
        </div>
      )}

      {/* Main Studio Body */}
      {!activeProject ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto gap-3">
          <FileCode2 className="w-10 h-10 text-sky-400" />
          <h3 className="text-lg font-semibold text-white">Coding Studio Ready</h3>
          <p className="text-sm text-slate-400">
            Create a new multi-language project or ask the Agent Engine to scaffold one for you. Every AI edit preserves a snapshot backup before modifying files.
          </p>
          <button
            type="button"
            onClick={() => setShowNewProject(true)}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
          >
            Create First Project
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* File Explorer */}
          <div className="w-full lg:w-60 border-b lg:border-b-0 lg:border-r border-sky-500/15 bg-[#050912] p-3 overflow-y-auto shrink-0">
            <div className="text-[11px] font-medium text-slate-400 px-2 pb-2">
              Explorer · {files.length} files
            </div>
            <div className="space-y-1">
              {files.map((f) => (
                <div
                  key={f.id}
                  className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg text-xs ${
                    f.id === activeFile?.id
                      ? 'bg-blue-950/50 text-sky-300 border border-sky-500/30'
                      : 'text-slate-300 hover:bg-slate-900/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFileId(f.id);
                      setEditorContent(f.content);
                      setDirty(false);
                    }}
                    className="truncate text-left flex-1 font-mono"
                  >
                    {f.path}
                  </button>
                  {files.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteFile(activeProject.id, f.id)}
                      className="text-slate-500 hover:text-rose-400 shrink-0"
                      aria-label={`Delete ${f.path}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Code Editor */}
          <div className="flex-1 flex flex-col min-w-0 min-h-[280px] bg-[#030508]">
            {activeFile && (
              <div className="px-4 py-2 border-b border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono text-slate-200">{activeFile.path}</span>
                <span>{activeFile.language} · {lineNumbers.length} lines</span>
              </div>
            )}
            <div className="flex-1 flex overflow-auto font-mono text-xs leading-6">
              <div className="py-3 px-3 text-right text-slate-600 select-none border-r border-slate-900 bg-[#04070d] tabular-nums">
                {lineNumbers.map((n) => (
                  <div key={n}>{n}</div>
                ))}
              </div>
              <textarea
                value={editorContent}
                onChange={(e) => {
                  setEditorContent(e.target.value);
                  setDirty(true);
                }}
                spellCheck={false}
                className="flex-1 p-3 bg-transparent text-slate-100 focus:outline-none resize-none font-mono text-xs leading-6 min-h-[260px]"
              />
            </div>
          </div>

          {/* AI Coding Assistant Panel */}
          <div className="w-full lg:w-96 border-t lg:border-t-0 lg:border-l border-sky-500/15 bg-[#060b16] p-4 flex flex-col gap-3 overflow-y-auto shrink-0">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">AI Coding Engineer</h3>
              <span className="text-[11px] text-slate-400">Backup-Safe Edits</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'generate', label: 'Generate', icon: Sparkles },
                  { id: 'debug', label: 'Debug', icon: Bug },
                  { id: 'refactor', label: 'Refactor', icon: Wand2 },
                  { id: 'explain', label: 'Explain', icon: FileCode2 },
                  { id: 'test', label: 'Tests', icon: ShieldCheck },
                  { id: 'security_audit', label: 'Security', icon: ShieldCheck },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAiAction(item.id)}
                    className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                      aiAction === item.id
                        ? 'bg-blue-600/25 border-sky-500/50 text-sky-200'
                        : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleRunAiAction} className="space-y-2">
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={`Describe what to ${aiAction.replace('_', ' ')} across this project...`}
                className="w-full rounded-xl bg-slate-900/90 border border-slate-800 focus:border-sky-500 focus:outline-none p-3 text-xs text-white placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={isAiBusy || !aiPrompt.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-xs font-medium text-white"
              >
                {isAiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Run {aiAction.replace('_', ' ')}
              </button>
            </form>

            {aiOutput && (
              <div className="pt-3 border-t border-slate-800/80 space-y-3">
                <div className="text-xs font-semibold text-sky-300">{aiOutput.summary}</div>
                <MarkdownRenderer content={aiOutput.explanation} />
                {aiOutput.findings.length > 0 && (
                  <div className="space-y-1 pt-2 border-t border-slate-800/70">
                    <div className="text-xs font-medium text-slate-300">Findings & Checks</div>
                    {aiOutput.findings.map((f, i) => (
                      <div key={i} className="text-xs text-slate-400">
                        · {f}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
