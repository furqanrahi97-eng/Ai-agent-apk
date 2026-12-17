import React, { useRef, useState } from 'react';
import {
  FileText,
  FolderOpen,
  Globe,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { runWebResearch, streamChatCompletion } from '../services/apiClient';
import type {
  AttachmentItem,
  AvatarState,
  LanguagePreference,
  MemoryItem,
  SourceCitation,
} from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ResearchWorkspaceProps {
  language: LanguagePreference;
  memoryItems: MemoryItem[];
  onSetAvatarState: (state: AvatarState) => void;
  onLogActivity: (action: string, module: string, detail: string, status: 'success' | 'warning' | 'error' | 'blocked') => void;
}

export const ResearchWorkspace: React.FC<ResearchWorkspaceProps> = ({
  language,
  memoryItems,
  onSetAvatarState,
  onLogActivity,
}) => {
  const [query, setQuery] = useState('');
  const [urlsText, setUrlsText] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [result, setResult] = useState<{ answer: string; sources: SourceCitation[]; model: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || isSearching) return;

    setIsSearching(true);
    setErrorMsg(null);
    onSetAvatarState('researching');

    const urls = urlsText
      .split(/\s+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));

    try {
      const res = await runWebResearch({
        query: query.trim(),
        urls,
        language,
        memoryItems,
      });
      setResult(res);
      onSetAvatarState('completed');
      onLogActivity('Web Research Completed', 'Research Agent', query.trim().slice(0, 120), 'success');
      setTimeout(() => onSetAvatarState('idle'), 1400);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Research failed.';
      setErrorMsg(msg);
      onSetAvatarState('error');
      onLogActivity('Research Failed', 'Research Agent', msg, 'error');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-white">Internet Research Agent</h2>
          <p className="text-sm text-slate-400">
            Searches live web sources via Google Search grounding and optional URL context, always returning verifiable source links.
          </p>
        </div>

        <form onSubmit={handleResearch} className="glass-panel rounded-xl p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300" htmlFor="research-query">
              Research Question or Topic
            </label>
            <input
              id="research-query"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g., Compare React 19 compiler benefits and migration considerations"
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-800 focus:border-sky-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300" htmlFor="research-urls">
              Optional Reference URLs (space or newline separated)
            </label>
            <textarea
              id="research-urls"
              rows={2}
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              placeholder="https://react.dev/blog/..."
              className="w-full px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-800 focus:border-sky-500 focus:outline-none text-xs text-white placeholder:text-slate-500 font-mono"
            />
          </div>

          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-xs font-medium text-white"
          >
            {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            {isSearching ? 'Researching Live Sources...' : 'Run Grounded Research'}
          </button>
        </form>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {result ? (
          <div className="glass-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="text-xs font-medium text-sky-300">Verified Research Synthesis</div>
              <div className="text-xs text-slate-400">
                {result.model} · {result.sources.length} sources cited
              </div>
            </div>
            <MarkdownRenderer content={result.answer} sources={result.sources} />
          </div>
        ) : (
          <div className="glass-panel rounded-xl p-8 text-center space-y-2">
            <Globe className="w-8 h-8 text-sky-400 mx-auto" />
            <div className="text-sm font-medium text-white">Ready to Search & Compare</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Results never fabricate citations. Every external claim links back to discovered grounded URLs.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

interface FilesWorkspaceProps {
  language: LanguagePreference;
  memoryItems: MemoryItem[];
  onSetAvatarState: (state: AvatarState) => void;
  onLogActivity: (action: string, module: string, detail: string, status: 'success' | 'warning' | 'error' | 'blocked') => void;
}

export const FilesWorkspace: React.FC<FilesWorkspaceProps> = ({
  language,
  memoryItems,
  onSetAvatarState,
  onLogActivity,
}) => {
  const [authorizedFiles, setAuthorizedFiles] = useState<AttachmentItem[]>([]);
  const [pendingFile, setPendingFile] = useState<AttachmentItem | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [question, setQuestion] = useState('Summarize this document and extract key action items.');
  const [analysisOutput, setAnalysisOutput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedFile = authorizedFiles.find((f) => f.id === selectedId) || authorizedFiles[0] || null;

  const handleSelectLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('File exceeds 8 MB limit.');
      return;
    }

    const isImage = file.type.startsWith('image/');
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isAudio = file.type.startsWith('audio/');

    if (isImage || isPdf || isAudio) {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result || '');
        const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
        setPendingFile({
          id: `${Date.now()}`,
          name: file.name,
          mimeType: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
          sizeBytes: file.size,
          kind: isImage ? 'image' : isPdf ? 'pdf' : 'audio',
          data: base64,
          consented: false,
        });
      };
      reader.readAsDataURL(file);
    } else {
      const text = await file.text();
      setPendingFile({
        id: `${Date.now()}`,
        name: file.name,
        mimeType: file.type || 'text/plain',
        sizeBytes: file.size,
        kind: 'text',
        data: text,
        consented: false,
      });
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !question.trim() || isAnalyzing) return;

    setIsAnalyzing(true);
    setErrorMsg(null);
    setAnalysisOutput('');
    onSetAvatarState('thinking');

    try {
      let acc = '';
      const res = await streamChatCompletion({
        message: question.trim(),
        history: [],
        mode: 'assist',
        language,
        model: 'gemini-4-hydrogen',
        memoryItems,
        attachments: [selectedFile],
        enableSearch: false,
        onDelta: (chunk) => {
          acc += chunk;
          setAnalysisOutput(acc);
        },
      });
      setAnalysisOutput(res.text || acc);
      onSetAvatarState('completed');
      onLogActivity('Document Analyzed', 'File Manager AI', `Analyzed ${selectedFile.name}`, 'success');
      setTimeout(() => onSetAvatarState('idle'), 1400);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'File analysis failed.';
      setErrorMsg(msg);
      onSetAvatarState('error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">File Manager AI</h2>
            <p className="text-sm text-slate-400">
              Select PDF, TXT, CSV, JSON, code, image, or audio files locally. Files are never sent to AI without your explicit permission.
            </p>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.py,.html,.css,.pdf,image/*,audio/*"
            className="hidden"
            onChange={handleSelectLocalFile}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-4 h-4" />
            Select File
          </button>
        </div>

        {pendingFile && (
          <div className="p-4 rounded-xl bg-slate-900/95 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-semibold text-white">Permission Required: {pendingFile.name}</div>
                <div className="text-slate-400 mt-0.5">
                  Grant FURQUAN AI access to read and send this file ({Math.max(1, Math.round(pendingFile.sizeBytes / 1024))} KB) for summarization & Q&A?
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onLogActivity('File Permission Denied', 'File Manager AI', pendingFile.name, 'blocked');
                  setPendingFile(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300"
              >
                Deny
              </button>
              <button
                type="button"
                onClick={() => {
                  const approved = { ...pendingFile, consented: true };
                  setAuthorizedFiles((prev) => [approved, ...prev]);
                  setSelectedId(approved.id);
                  setPendingFile(null);
                  onLogActivity('File Permission Granted', 'File Manager AI', approved.name, 'success');
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
              >
                Grant Access
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {authorizedFiles.length === 0 ? (
          <div className="glass-panel rounded-xl p-10 text-center space-y-3">
            <FileText className="w-9 h-9 text-sky-400 mx-auto" />
            <h3 className="text-base font-semibold text-white">No Authorized Files Selected</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Use the Select File button above to authorize a document, code file, image, or audio clip for AI summarization and question answering.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="glass-panel rounded-xl p-4 space-y-2">
              <div className="text-xs font-medium text-slate-400">Authorized Files</div>
              {authorizedFiles.map((f) => (
                <div
                  key={f.id}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs ${
                    selectedFile?.id === f.id
                      ? 'border-sky-500/50 bg-blue-950/35 text-white'
                      : 'border-slate-800 bg-slate-900/40 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(f.id)}
                    className="truncate text-left flex-1"
                  >
                    <div className="font-medium truncate">{f.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {f.kind} · {Math.max(1, Math.round(f.sizeBytes / 1024))} KB
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthorizedFiles((prev) => prev.filter((x) => x.id !== f.id))}
                    className="text-slate-500 hover:text-rose-400"
                    aria-label={`Revoke ${f.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="lg:col-span-2 glass-panel rounded-xl p-5 space-y-4">
              {selectedFile && (
                <>
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div>
                      <div className="text-sm font-semibold text-white">{selectedFile.name}</div>
                      <div className="text-xs text-slate-400">{selectedFile.mimeType}</div>
                    </div>
                  </div>

                  {selectedFile.kind === 'text' && (
                    <pre className="max-h-44 overflow-auto p-3 rounded-lg bg-[#04070e] border border-slate-800 text-xs font-mono text-slate-300">
                      {selectedFile.data.slice(0, 3000)}
                    </pre>
                  )}

                  <form onSubmit={handleAnalyze} className="space-y-3">
                    <textarea
                      rows={2}
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-800 focus:border-sky-500 focus:outline-none p-3 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={isAnalyzing}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-xs font-medium text-white"
                    >
                      {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      Analyze Selected File
                    </button>
                  </form>

                  {analysisOutput && (
                    <div className="pt-3 border-t border-slate-800">
                      <MarkdownRenderer content={analysisOutput} />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
