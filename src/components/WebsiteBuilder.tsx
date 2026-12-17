import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  Globe,
  Laptop,
  Loader2,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import { generateWebsiteBundle } from '../services/apiClient';
import type {
  AvatarState,
  LanguagePreference,
  MemoryItem,
  ProjectFile,
  WorkspaceProject,
  WorkspaceView,
} from '../types';
import { exportProjectAsZip } from '../utils/zipExport';

interface WebsiteBuilderProps {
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
  onOpenView: (view: WorkspaceView) => void;
  onSetAvatarState: (state: AvatarState) => void;
  onLogActivity: (action: string, module: string, detail: string, status: 'success' | 'warning' | 'error' | 'blocked') => void;
  onRequestSignIn: () => void;
}

export const WebsiteBuilder: React.FC<WebsiteBuilderProps> = ({
  isAuthenticated,
  projects,
  activeProjectId,
  files,
  language,
  memoryItems,
  onSelectProject,
  onCreateProject,
  onOpenView,
  onSetAvatarState,
  onLogActivity,
  onRequestSignIn,
}) => {
  const [prompt, setPrompt] = useState('');
  const [framework, setFramework] = useState<'html' | 'react'>('html');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [auditNotes, setAuditNotes] = useState<{ seo: string[]; a11y: string[] } | null>(null);
  const [selectedCodePath, setSelectedCodePath] = useState<string>('');

  const websiteProjects = projects.filter((p) => p.kind === 'website');
  const activeProject =
    websiteProjects.find((p) => p.id === activeProjectId) || websiteProjects[0] || null;

  const previewHtml = useMemo(() => {
    if (!files || files.length === 0) return '';
    const entry =
      files.find((f) => f.path === activeProject?.entryFile) ||
      files.find((f) => f.path.endsWith('.html')) ||
      null;
    if (!entry) return '';

    let html = entry.content;
    const cssFile = files.find((f) => f.path.endsWith('.css'));
    const jsFile = files.find((f) => f.path.endsWith('.js'));

    if (cssFile && !html.includes(cssFile.content.slice(0, 40))) {
      html = html.replace('</head>', `<style>${cssFile.content}</style></head>`);
    }
    if (jsFile && !html.includes(jsFile.content.slice(0, 40))) {
      html = html.replace('</body>', `<script>${jsFile.content}</script></body>`);
    }
    return html;
  }, [files, activeProject?.entryFile]);

  const handleBuildWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequestSignIn();
      return;
    }
    const clean = prompt.trim();
    if (!clean || isGenerating) return;

    setIsGenerating(true);
    setErrorMsg(null);
    onSetAvatarState('coding');

    try {
      const bundle = await generateWebsiteBundle({
        prompt: clean,
        framework,
        language,
        memoryItems,
      });

      const created = await onCreateProject({
        name: bundle.projectName || 'generated-website',
        kind: 'website',
        framework,
        description: bundle.description,
        entryFile: bundle.entryFile || 'index.html',
        files: bundle.files,
      });

      onSelectProject(created.id);
      setAuditNotes({
        seo: bundle.seoNotes || [],
        a11y: bundle.accessibilityChecks || [],
      });
      setSelectedCodePath(bundle.files[0]?.path || '');
      setPrompt('');
      onSetAvatarState('completed');
      onLogActivity('Website Built', 'Website Builder', `Generated ${created.name} (${bundle.files.length} files)`, 'success');
      setTimeout(() => onSetAvatarState('idle'), 1500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Website generation failed.';
      setErrorMsg(msg);
      onSetAvatarState('error');
      onLogActivity('Website Build Error', 'Website Builder', msg, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const activeCodeFile =
    files.find((f) => f.path === selectedCodePath) || files[0] || null;

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-sky-500/15 bg-[#060a14]/80">
        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="Website Project"
            value={activeProject?.id || ''}
            onChange={(e) => onSelectProject(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white max-w-[220px]"
          >
            {websiteProjects.length === 0 && <option value="">No Websites Built Yet</option>}
            {websiteProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.framework})
              </option>
            ))}
          </select>

          <div className="flex items-center p-0.5 rounded-lg bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium ${
                viewMode === 'preview' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Live Preview
            </button>
            <button
              type="button"
              onClick={() => setViewMode('code')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium ${
                viewMode === 'code' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Source ({files.length})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {viewMode === 'preview' && (
            <div className="hidden sm:flex items-center p-0.5 rounded-lg bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setViewport('desktop')}
                title="Desktop viewport"
                className={`p-1.5 rounded-md ${viewport === 'desktop' ? 'bg-slate-800 text-sky-300' : 'text-slate-400'}`}
              >
                <Laptop className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewport('tablet')}
                title="Tablet viewport"
                className={`p-1.5 rounded-md ${viewport === 'tablet' ? 'bg-slate-800 text-sky-300' : 'text-slate-400'}`}
              >
                <Tablet className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewport('mobile')}
                title="Mobile viewport"
                className={`p-1.5 rounded-md ${viewport === 'mobile' ? 'bg-slate-800 text-sky-300' : 'text-slate-400'}`}
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeProject && (
            <>
              <button
                type="button"
                onClick={() => onOpenView('coding')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 hover:border-sky-500/40 text-xs text-slate-200 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                Edit in Coding Studio
              </button>
              <button
                type="button"
                onClick={() => exportProjectAsZip(activeProject.name, files)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export ZIP
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Generator Controls */}
        <div className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-sky-500/15 bg-[#060b16] p-4 space-y-4 overflow-y-auto shrink-0">
          <div>
            <h2 className="text-base font-semibold text-white">Website Builder Agent</h2>
            <p className="text-xs text-slate-400 mt-1">
              Describe your website in English, Hindi, or Hinglish. Generates responsive code with live preview and exportable ZIP.
            </p>
          </div>

          <form onSubmit={handleBuildWebsite} className="space-y-3">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setFramework('html')}
                className={`flex-1 py-1.5 rounded-md text-xs font-medium ${
                  framework === 'html' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                HTML + Tailwind
              </button>
              <button
                type="button"
                onClick={() => setFramework('react')}
                className={`flex-1 py-1.5 rounded-md text-xs font-medium ${
                  framework === 'react' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                React + Preview
              </button>
            </div>

            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g., FURQUAN AI, mere liye ek photography portfolio aur booking website banao..."
              className="w-full rounded-xl bg-slate-900/90 border border-slate-800 focus:border-sky-500 focus:outline-none p-3 text-xs text-white placeholder:text-slate-500"
            />

            <button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-xs font-medium text-white"
            >
              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {isGenerating ? 'Building Website...' : 'Build & Preview Website'}
            </button>
          </form>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {auditNotes && (
            <div className="pt-3 border-t border-slate-800/80 space-y-3 text-xs">
              {auditNotes.seo.length > 0 && (
                <div className="space-y-1">
                  <div className="font-medium text-slate-300">SEO Checks</div>
                  {auditNotes.seo.map((note, idx) => (
                    <div key={idx} className="flex items-start gap-1.5 text-slate-400">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{note}</span>
                    </div>
                  ))}
                </div>
              )}
              {auditNotes.a11y.length > 0 && (
                <div className="space-y-1">
                  <div className="font-medium text-slate-300">Accessibility Checks</div>
                  {auditNotes.a11y.map((note, idx) => (
                    <div key={idx} className="flex items-start gap-1.5 text-slate-400">
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                      <span>{note}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-slate-800/80 text-[11px] text-slate-500 leading-relaxed">
            Deployment honesty: Previews run locally in your browser sandbox. Export the ZIP bundle to deploy on Vercel, Netlify, or GitHub Pages.
          </div>
        </div>

        {/* Preview / Code Canvas */}
        <div className="flex-1 bg-[#030508] flex flex-col min-w-0 min-h-[360px] p-4">
          {!activeProject || !previewHtml ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center max-w-md mx-auto gap-3">
              <Globe className="w-10 h-10 text-sky-400" />
              <h3 className="text-lg font-semibold text-white">No Website Preview Active</h3>
              <p className="text-sm text-slate-400">
                Describe any landing page, business site, dashboard, or portfolio on the left to generate and preview it live.
              </p>
            </div>
          ) : viewMode === 'preview' ? (
            <div className="flex-1 flex items-center justify-center overflow-auto">
              <div
                className="h-full bg-white rounded-xl overflow-hidden border border-sky-500/30 transition-all duration-200"
                style={{
                  width: viewport === 'mobile' ? '375px' : viewport === 'tablet' ? '768px' : '100%',
                  minHeight: '520px',
                }}
              >
                <iframe
                  title={activeProject.name}
                  srcDoc={previewHtml}
                  sandbox="allow-scripts allow-forms"
                  className="w-full h-full min-h-[520px] border-0"
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col rounded-xl border border-slate-800 overflow-hidden bg-[#050912]">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-800 overflow-x-auto">
                {files.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedCodePath(f.path)}
                    className={`px-2.5 py-1 rounded text-xs font-mono whitespace-nowrap ${
                      activeCodeFile?.id === f.id
                        ? 'bg-blue-600/25 text-sky-300 border border-sky-500/30'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.path}
                  </button>
                ))}
              </div>
              <pre className="flex-1 p-4 overflow-auto text-xs font-mono text-slate-200 leading-relaxed">
                <code>{activeCodeFile?.content || ''}</code>
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
