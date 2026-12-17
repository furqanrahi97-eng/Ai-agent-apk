import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  FileCode2,
  Globe,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  streamChatCompletion,
  synthesizeSpeech,
  transcribeAudioClip,
} from '../services/apiClient';
import type {
  AttachmentItem,
  AvatarState,
  AvatarStyle,
  ChatMessage,
  ChatThread,
  ExecutionMode,
  LanguagePreference,
  MemoryItem,
  WorkspaceView,
} from '../types';
import { GEMINI_MODELS } from '../types';
import { HolographicAvatar } from './HolographicAvatar';
import { MarkdownRenderer } from './MarkdownRenderer';

interface HomeWorkspaceProps {
  isAuthenticated: boolean;
  threads: ChatThread[];
  activeThreadId: string | null;
  messages: ChatMessage[];
  mode: ExecutionMode;
  language: LanguagePreference;
  model: string;
  avatarStyle: AvatarStyle;
  avatarState: AvatarState;
  voiceAutoSpeak: boolean;
  voiceName: string;
  memoryItems: MemoryItem[];
  onChangeMode: (mode: ExecutionMode) => void;
  onChangeModel: (model: string) => void;
  onSetAvatarState: (state: AvatarState) => void;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onDeleteThread: (threadId: string) => void;
  onSendMessagePersisted: (params: {
    userText: string;
    assistantText: string;
    usedModel: string;
    sources?: Array<{ url: string; title?: string }>;
  }) => Promise<void>;
  onLaunchAgentGoal: (goal: string) => void;
  onOpenView: (view: WorkspaceView) => void;
  onLogActivity: (action: string, module: string, detail: string, status: 'success' | 'warning' | 'error' | 'blocked') => void;
  onRequestSignIn: () => void;
}

const STARTER_COMMANDS = [
  {
    label: 'Build a Business Website',
    prompt: 'FURQUAN AI, mere liye ek modern architectural agency ki responsive website banao.',
    target: 'agent' as const,
  },
  {
    label: 'Create Full-Stack Code',
    prompt: 'Write a clean TypeScript REST API validation utility with unit test examples.',
    target: 'chat' as const,
  },
  {
    label: 'Explain & Study in Hindi',
    prompt: 'Quantum computing ko simple Hindi aur Hinglish examples ke saath samjhao.',
    target: 'chat' as const,
  },
  {
    label: 'Grounded Web Research',
    prompt: 'Compare the latest Gemini web development capabilities and browser Web Speech API support.',
    target: 'chat' as const,
  },
];

export const HomeWorkspace: React.FC<HomeWorkspaceProps> = ({
  isAuthenticated,
  threads,
  activeThreadId,
  messages,
  mode,
  language,
  model,
  avatarStyle,
  avatarState,
  voiceAutoSpeak,
  voiceName,
  memoryItems,
  onChangeMode,
  onChangeModel,
  onSetAvatarState,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onSendMessagePersisted,
  onLaunchAgentGoal,
  onOpenView,
  onLogActivity,
  onRequestSignIn,
}) => {
  const [input, setInput] = useState('');
  const [streamingReply, setStreamingReply] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [enableSearch, setEnableSearch] = useState(true);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [pendingConsentFile, setPendingConsentFile] = useState<AttachmentItem | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<'ready' | 'listening' | 'processing' | 'speaking' | 'error'>('ready');
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [showThreadDrawer, setShowThreadDrawer] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingReply]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (audioRef.current) {
        audioRef.current.pause();
      }
      window.speechSynthesis?.cancel();
    };
  }, []);

  const stopAllAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    window.speechSynthesis?.cancel();
    setSpeakingMsgId(null);
    setVoiceStatus('ready');
  };

  const speakText = async (text: string, msgId = 'latest') => {
    stopAllAudio();
    const clean = text.replace(/```[\s\S]*?```/g, 'Code block omitted.').slice(0, 1400);
    if (!clean.trim()) return;

    setSpeakingMsgId(msgId);
    setVoiceStatus('speaking');

    try {
      const tts = await synthesizeSpeech(clean, voiceName);
      const audio = new Audio(`data:${tts.mimeType};base64,${tts.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => {
        setSpeakingMsgId(null);
        setVoiceStatus('ready');
      };
      audio.onerror = () => {
        setSpeakingMsgId(null);
        setVoiceStatus('ready');
      };
      await audio.play();
    } catch {
      // Honest fallback to browser Web Speech API if Gemini TTS is unavailable
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = /[\u0900-\u097F]/.test(clean) ? 'hi-IN' : 'en-US';
        utter.onend = () => {
          setSpeakingMsgId(null);
          setVoiceStatus('ready');
        };
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingMsgId(null);
        setVoiceStatus('error');
      }
    }
  };

  const toggleVoiceInput = async () => {
    if (voiceStatus === 'listening') {
      recognitionRef.current?.stop();
      mediaRecorderRef.current?.stop();
      setVoiceStatus('ready');
      onSetAvatarState('idle');
      return;
    }

    stopAllAudio();
    setErrorBanner(null);

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (SpeechRec) {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (e: { error: string }) => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      rec.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
      rec.interimResults = true;
      rec.continuous = false;

      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0]?.transcript || '';
        }
        setInput(transcript);
      };
      rec.onerror = (event) => {
        setErrorBanner(`Microphone error: ${event.error}. Check browser microphone permission.`);
        setVoiceStatus('error');
        onSetAvatarState('error');
      };
      rec.onend = () => {
        setVoiceStatus('ready');
        onSetAvatarState('idle');
      };

      recognitionRef.current = rec;
      setVoiceStatus('listening');
      onSetAvatarState('listening');
      onLogActivity('Voice Input Started', 'Voice Assistant', 'Microphone activated by user', 'success');
      rec.start();
      return;
    }

    // Fallback: record short audio clip & transcribe via Gemini 3.5 Transcribe
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setVoiceStatus('processing');
        onSetAvatarState('thinking');
        try {
          const blob = new Blob(chunks, { type: 'audio/webm' });
          const buffer = await blob.arrayBuffer();
          const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)));
          const res = await transcribeAudioClip(base64, 'audio/webm');
          if (res.text) setInput((prev) => (prev ? `${prev} ${res.text}` : res.text));
          setVoiceStatus('ready');
          onSetAvatarState('idle');
        } catch (err) {
          setErrorBanner(err instanceof Error ? err.message : 'Transcription failed.');
          setVoiceStatus('error');
          onSetAvatarState('error');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setVoiceStatus('listening');
      onSetAvatarState('listening');
      onLogActivity('Audio Recording Started', 'Voice Assistant', 'Recording for Gemini transcription', 'success');
    } catch {
      setErrorBanner('Microphone access was denied or is unavailable in this browser.');
      setVoiceStatus('error');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setErrorBanner('Selected file exceeds 8 MB browser upload limit.');
      return;
    }

    const isImage = file.type.startsWith('image/');
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isAudio = file.type.startsWith('audio/');

    if (isImage || isPdf || isAudio) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setPendingConsentFile({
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
      setPendingConsentFile({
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

  const handleSend = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? input).trim();
    if (!text || isSending) return;

    if (!isAuthenticated) {
      onRequestSignIn();
      return;
    }

    setErrorBanner(null);
    setInput('');
    setIsSending(true);
    setStreamingReply('');
    onSetAvatarState(enableSearch ? 'researching' : 'thinking');

    try {
      const historyPayload = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      let accumulated = '';
      const result = await streamChatCompletion({
        message: text,
        history: historyPayload,
        mode,
        language,
        model,
        memoryItems,
        attachments: attachments.filter((a) => a.consented),
        enableSearch,
        onDelta: (chunk) => {
          accumulated += chunk;
          setStreamingReply(accumulated);
        },
        onFallback: (info) => {
          onLogActivity(
            'Model Fallback Triggered',
            'AI Model Engine',
            `Switched from ${info.from} to ${info.to}: ${info.reason}`,
            'warning',
          );
        },
      });

      const finalText = result.text || accumulated || 'No response returned.';
      await onSendMessagePersisted({
        userText: text,
        assistantText: finalText,
        usedModel: result.model,
        sources: result.sources,
      });

      setAttachments([]);
      setStreamingReply('');
      onSetAvatarState('completed');
      onLogActivity('Chat Turn Completed', 'AI Chat', `Responded using ${result.model} (${mode} mode)`, 'success');

      if (voiceAutoSpeak) {
        await speakText(finalText, 'auto');
      }

      setTimeout(() => {
        onSetAvatarState('idle');
      }, 1500);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to process request.';
      setErrorBanner(message);
      onSetAvatarState('error');
      onLogActivity('Chat Request Failed', 'AI Chat', message, 'error');
    } finally {
      setIsSending(false);
    }
  };

  const selectableModels = GEMINI_MODELS.filter((m) => m.selectableForChat);

  return (
    <div className="flex flex-col h-full min-h-0 relative">
      {/* Top Sub-Toolbar inside Home Workspace */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-sky-500/15 bg-[#060a14]/75">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowThreadDrawer((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-800 hover:border-sky-500/40 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            History ({threads.length})
          </button>
          <button
            type="button"
            onClick={onNewThread}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-sky-400" />
            New Chat
          </button>
        </div>

        {/* Execution Mode Segmented Control */}
        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 rounded-lg bg-slate-900/90 border border-slate-800" role="group" aria-label="Execution Mode">
            {(['chat', 'assist', 'agent'] as ExecutionMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeMode(m)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  mode === m
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <select
            aria-label="Select AI Model"
            value={model}
            onChange={(e) => onChangeModel(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-500 max-w-[180px]"
          >
            {selectableModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Optional Slide-Down Thread History Panel */}
      {showThreadDrawer && (
        <div className="border-b border-sky-500/15 bg-[#070d1a] px-4 sm:px-6 py-3 max-h-52 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">Saved Conversations</span>
            <button
              type="button"
              onClick={() => setShowThreadDrawer(false)}
              className="text-slate-400 hover:text-white"
              aria-label="Close thread history"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {threads.length === 0 ? (
            <p className="text-xs text-slate-500">No cloud threads yet. Send a message to begin.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {threads.map((t) => (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                    t.id === activeThreadId
                      ? 'border-sky-500/50 bg-blue-950/35 text-white'
                      : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectThread(t.id);
                      setShowThreadDrawer(false);
                    }}
                    className="text-left truncate flex-1 font-medium"
                  >
                    {t.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteThread(t.id)}
                    className="text-slate-500 hover:text-rose-400 shrink-0"
                    aria-label={`Delete ${t.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Viewport: Centered Holographic Core on Empty State or Conversation Stream */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        {messages.length === 0 && !streamingReply ? (
          <div className="max-w-3xl mx-auto flex flex-col items-center justify-center min-h-[420px] gap-8 py-4">
            <HolographicAvatar
              state={avatarState}
              style={avatarStyle}
              label={
                voiceStatus === 'listening'
                  ? 'Listening for English, Hindi, or Hinglish...'
                  : mode === 'agent'
                    ? 'Agent Mode Active · Autonomous Planning Ready'
                    : mode === 'assist'
                      ? 'Assist Mode Active · Approval-Gated Execution'
                      : 'Chat Mode Ready · Ask Anything'
              }
            />

            <div className="text-center space-y-2 max-w-xl">
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                YOUR AI. YOUR TOOLS. YOUR DIGITAL WORKSPACE.
              </h1>
              <p className="text-sm text-slate-400 leading-relaxed">
                Speak or type naturally in English, Hindi, or Hinglish. Switch seamlessly between conversation, step-by-step agent builds, Coding Studio, and live Website Builder.
              </p>
            </div>

            {/* Action Launchers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
              {STARTER_COMMANDS.map((cmd) => (
                <button
                  key={cmd.label}
                  type="button"
                  onClick={() =>
                    cmd.target === 'agent' ? onLaunchAgentGoal(cmd.prompt) : handleSend(cmd.prompt)
                  }
                  className="text-left p-4 rounded-xl glass-panel hover:border-sky-400/40 transition-colors group"
                >
                  <div className="text-sm font-medium text-white group-hover:text-sky-300 transition-colors">
                    {cmd.label}
                  </div>
                  <div className="text-xs text-slate-400 mt-1 line-clamp-2">{cmd.prompt}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => onOpenView('agent')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 hover:border-sky-500/40 text-slate-300 hover:text-white transition-colors"
              >
                <Bot className="w-3.5 h-3.5 text-sky-400" />
                Open Agent Engine
              </button>
              <button
                type="button"
                onClick={() => onOpenView('coding')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 hover:border-sky-500/40 text-slate-300 hover:text-white transition-colors"
              >
                <FileCode2 className="w-3.5 h-3.5 text-sky-400" />
                Open Coding Studio
              </button>
              <button
                type="button"
                onClick={() => onOpenView('website')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 hover:border-sky-500/40 text-slate-300 hover:text-white transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                Open Website Builder
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-5">
            {/* Compact Status Bar when in active thread */}
            <div className="flex items-center justify-between py-2 border-b border-slate-800/80">
              <div className="flex items-center gap-3">
                <HolographicAvatar state={avatarState} style={avatarStyle} compact />
                <div>
                  <div className="text-xs font-medium text-white">FURQUAN AI Core</div>
                  <div className="text-[11px] text-slate-400">
                    {mode.toUpperCase()} · {model}
                  </div>
                </div>
              </div>
              {voiceStatus === 'speaking' && (
                <button
                  type="button"
                  onClick={stopAllAudio}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-950/60 border border-rose-500/30 text-xs text-rose-300 hover:text-white"
                >
                  <VolumeX className="w-3.5 h-3.5" />
                  Stop Speech
                </button>
              )}
            </div>

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-2 text-[11px] text-slate-500 px-1">
                  <span>{msg.role === 'user' ? 'You' : 'FURQUAN AI'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{msg.mode}</span>
                </div>
                <div
                  className={`max-w-[92%] sm:max-w-[85%] rounded-xl px-4 py-3 ${
                    msg.role === 'user'
                      ? 'bg-blue-600/20 border border-blue-500/30 text-slate-100'
                      : 'glass-panel text-slate-200'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  ) : (
                    <>
                      <MarkdownRenderer content={msg.content} sources={msg.sources} />
                      <div className="flex items-center gap-3 mt-3 pt-2 border-t border-slate-800/70 text-xs text-slate-400">
                        <button
                          type="button"
                          onClick={() =>
                            speakingMsgId === msg.id ? stopAllAudio() : speakText(msg.content, msg.id)
                          }
                          className="inline-flex items-center gap-1 hover:text-sky-300 transition-colors"
                        >
                          {speakingMsgId === msg.id ? (
                            <>
                              <Square className="w-3 h-3" /> Stop Audio
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5" /> Listen
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onLaunchAgentGoal(msg.content.slice(0, 400))}
                          className="inline-flex items-center gap-1 hover:text-sky-300 transition-colors"
                        >
                          <Bot className="w-3.5 h-3.5" /> Turn into Agent Task
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}

            {streamingReply && (
              <div className="flex flex-col items-start gap-1.5">
                <div className="text-[11px] text-sky-400 px-1">FURQUAN AI · Streaming</div>
                <div className="max-w-[92%] sm:max-w-[85%] rounded-xl px-4 py-3 glass-panel">
                  <MarkdownRenderer content={streamingReply} />
                </div>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Explicit File Consent Modal Banner */}
      {pendingConsentFile && (
        <div className="mx-4 sm:mx-6 mb-2 p-3.5 rounded-xl bg-slate-900/95 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
            <div className="text-xs text-slate-200 space-y-0.5">
              <div className="font-medium text-white">
                Authorize file access: {pendingConsentFile.name}
              </div>
              <div className="text-slate-400">
                Allow FURQUAN AI to send this selected file ({Math.max(1, Math.round(pendingConsentFile.sizeBytes / 1024))} KB) to Gemini for analysis?
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onLogActivity('File Upload Declined', 'Privacy Guard', `Declined external send for ${pendingConsentFile.name}`, 'blocked');
                setPendingConsentFile(null);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setAttachments((prev) => [...prev, { ...pendingConsentFile, consented: true }]);
                onLogActivity('File Access Authorized', 'Privacy Guard', `Authorized ${pendingConsentFile.name}`, 'success');
                setPendingConsentFile(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
            >
              Approve & Attach
            </button>
          </div>
        </div>
      )}

      {errorBanner && (
        <div className="mx-4 sm:mx-6 mb-2 px-3.5 py-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)} className="text-rose-300 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bottom Command Input Dock */}
      <div className="border-t border-sky-500/15 bg-[#050810]/95 px-4 sm:px-6 py-3">
        <div className="max-w-3xl mx-auto space-y-2">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-slate-900 border border-sky-500/30 text-xs text-slate-200"
                >
                  <span className="truncate max-w-[160px]">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                    className="text-slate-400 hover:text-rose-400"
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.json,.ts,.tsx,.js,.py,.html,.css,.csv,.pdf,image/*,audio/*"
              className="hidden"
              onChange={handleFileSelected}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach file with consent"
              aria-label="Attach file"
              className="p-2.5 rounded-xl border border-slate-800 bg-slate-900/90 text-slate-300 hover:text-sky-300 hover:border-sky-500/40 transition-colors shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleVoiceInput}
              title={voiceStatus === 'listening' ? 'Stop microphone' : 'Speak in English, Hindi, or Hinglish'}
              aria-label={voiceStatus === 'listening' ? 'Stop microphone' : 'Start voice input'}
              className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                voiceStatus === 'listening'
                  ? 'bg-cyan-600/25 border-cyan-400 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:text-sky-300 hover:border-sky-500/40'
              }`}
            >
              {voiceStatus === 'listening' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <div className="flex-1 relative">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (mode === 'agent' && /website|banao|app|project|build|create/i.test(input)) {
                      onLaunchAgentGoal(input.trim());
                      setInput('');
                    } else {
                      handleSend();
                    }
                  }
                }}
                placeholder="Ask FURQUAN AI in English, Hindi, or Hinglish..."
                className="w-full resize-none rounded-xl bg-slate-900/90 border border-slate-800 focus:border-sky-500 focus:outline-none px-4 py-2.5 text-sm text-white placeholder:text-slate-500 leading-relaxed"
              />
            </div>

            <button
              type="button"
              onClick={() => handleSend()}
              disabled={isSending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:hover:bg-blue-600 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{isSending ? 'Working' : 'Send'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setEnableSearch((v) => !v)}
                className={`inline-flex items-center gap-1 transition-colors ${
                  enableSearch ? 'text-sky-400' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <Globe className="w-3 h-3" />
                Web Search Grounding: {enableSearch ? 'On' : 'Off'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenView('settings')}
                className="inline-flex items-center gap-1 hover:text-slate-300 transition-colors"
              >
                <SlidersHorizontal className="w-3 h-3" />
                Language: {language.toUpperCase()}
              </button>
            </div>
            <button
              type="button"
              disabled={!input.trim()}
              onClick={() => {
                if (input.trim()) {
                  onLaunchAgentGoal(input.trim());
                  setInput('');
                }
              }}
              className="text-sky-400 hover:text-sky-300 disabled:opacity-40 transition-colors"
            >
              Run as Autonomous Agent Task →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
