import type {
  AttachmentItem,
  ExecutionMode,
  LanguagePreference,
  MemoryItem,
  SourceCitation,
} from '../types';

export async function checkApiHealth(): Promise<{ ok: boolean; geminiConfigured: boolean; defaultModel: string }> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error(`Server health check failed (${res.status})`);
  return res.json();
}

export async function testGeminiModel(model: string): Promise<{
  ok: boolean;
  model: string;
  status: string;
  latencyMs: number;
  sampleReply?: string;
  error?: string;
}> {
  const res = await fetch('/api/ai/models/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  });
  return res.json();
}

export async function streamChatCompletion(params: {
  message: string;
  history: Array<{ role: string; content: string }>;
  mode: ExecutionMode;
  language: LanguagePreference;
  model: string;
  memoryItems: MemoryItem[];
  attachments: AttachmentItem[];
  enableSearch: boolean;
  thinkingLevel?: 'low' | 'medium' | 'high';
  onDelta: (chunk: string) => void;
  onFallback?: (info: { from: string; to: string; reason: string }) => void;
}): Promise<{ text: string; model: string; sources: SourceCitation[] }> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: params.message,
      history: params.history,
      mode: params.mode,
      language: params.language,
      model: params.model,
      memoryItems: params.memoryItems.map((m) => ({
        category: m.category,
        key: m.key,
        value: m.value,
      })),
      attachments: params.attachments
        .filter((a) => a.consented)
        .map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          data: a.data,
          kind: a.kind,
        })),
      enableSearch: params.enableSearch,
      thinkingLevel: params.thinkingLevel,
    }),
  });

  if (!res.ok || !res.body) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Chat request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalPayload: { text: string; model: string; sources: SourceCitation[] } = {
    text: '',
    model: params.model,
    sources: [],
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      const lines = block.split('\n');
      let eventName = 'message';
      let dataRaw = '';
      for (const line of lines) {
        if (line.startsWith('event: ')) eventName = line.slice(7).trim();
        else if (line.startsWith('data: ')) dataRaw += line.slice(6);
      }
      if (!dataRaw) continue;
      try {
        const parsed = JSON.parse(dataRaw);
        if (eventName === 'delta' && typeof parsed.text === 'string') {
          params.onDelta(parsed.text);
        } else if (eventName === 'fallback' && params.onFallback) {
          params.onFallback(parsed);
        } else if (eventName === 'done') {
          finalPayload = {
            text: parsed.text || '',
            model: parsed.model || params.model,
            sources: Array.isArray(parsed.sources) ? parsed.sources : [],
          };
        } else if (eventName === 'error') {
          throw new Error(parsed.message || 'Streaming error');
        }
      } catch (e) {
        if (e instanceof Error && eventName === 'error') throw e;
      }
    }
  }

  return finalPayload;
}

export async function generateAgentPlan(params: {
  goal: string;
  mode: ExecutionMode;
  language: LanguagePreference;
  memoryItems: MemoryItem[];
  existingProjectName?: string;
}): Promise<{
  intent: string;
  summary: string;
  suggestedProjectName: string;
  suggestedFramework: 'html' | 'react' | 'typescript' | 'python' | 'node' | 'multi';
  steps: Array<{ id: string; title: string; tool: string; description: string }>;
}> {
  const res = await fetch('/api/ai/agent/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal: params.goal,
      mode: params.mode,
      language: params.language,
      memoryItems: params.memoryItems.map((m) => ({
        category: m.category,
        key: m.key,
        value: m.value,
      })),
      existingProjectName: params.existingProjectName,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to generate agent plan');
  return data;
}

export async function executeAgentStep(params: {
  goal: string;
  step: { id: string; title: string; tool: string; description: string };
  context?: Record<string, unknown>;
  language: LanguagePreference;
  memoryItems: MemoryItem[];
}): Promise<{
  ok: boolean;
  output: string;
  sources?: SourceCitation[];
  reminder?: { title: string; scheduleType: 'once' | 'daily' | 'weekly'; dueAt: string; notes: string };
  verification?: { passed: boolean; checks: string[]; warnings: string[]; summary: string };
}> {
  const res = await fetch('/api/ai/agent/execute-step', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal: params.goal,
      step: params.step,
      context: params.context,
      language: params.language,
      memoryItems: params.memoryItems.map((m) => ({
        category: m.category,
        key: m.key,
        value: m.value,
      })),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Agent step execution failed');
  return data;
}

export async function generateWebsiteBundle(params: {
  prompt: string;
  framework: 'html' | 'react';
  existingFiles?: Array<{ path: string; content: string }>;
  language: LanguagePreference;
  memoryItems: MemoryItem[];
}): Promise<{
  projectName: string;
  description: string;
  entryFile: string;
  files: Array<{ path: string; language: string; content: string }>;
  seoNotes: string[];
  accessibilityChecks: string[];
}> {
  const res = await fetch('/api/ai/website', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: params.prompt,
      framework: params.framework,
      existingFiles: params.existingFiles,
      language: params.language,
      memoryItems: params.memoryItems.map((m) => ({
        category: m.category,
        key: m.key,
        value: m.value,
      })),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Website generation failed');
  return data;
}

export async function runCodingStudioAction(params: {
  action: 'generate' | 'explain' | 'debug' | 'refactor' | 'test' | 'security_audit';
  instruction: string;
  files: Array<{ path: string; content: string }>;
  activePath?: string;
  framework: string;
  language: LanguagePreference;
  memoryItems: MemoryItem[];
}): Promise<{
  summary: string;
  explanation: string;
  findings: string[];
  modifiedFiles: Array<{ path: string; language: string; content: string }>;
}> {
  const res = await fetch('/api/ai/code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: params.action,
      instruction: params.instruction,
      files: params.files,
      activePath: params.activePath,
      framework: params.framework,
      language: params.language,
      memoryItems: params.memoryItems.map((m) => ({
        category: m.category,
        key: m.key,
        value: m.value,
      })),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Coding action failed');
  return data;
}

export async function runWebResearch(params: {
  query: string;
  urls: string[];
  language: LanguagePreference;
  memoryItems: MemoryItem[];
}): Promise<{ answer: string; sources: SourceCitation[]; model: string }> {
  const res = await fetch('/api/ai/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: params.query,
      urls: params.urls,
      language: params.language,
      memoryItems: params.memoryItems.map((m) => ({
        category: m.category,
        key: m.key,
        value: m.value,
      })),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Research query failed');
  return data;
}

export async function synthesizeSpeech(
  text: string,
  voice = 'Kore',
): Promise<{ audioBase64: string; mimeType: string; voice: string }> {
  const res = await fetch('/api/ai/speech/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'TTS synthesis failed');
  return data;
}

export async function transcribeAudioClip(
  audioBase64: string,
  mimeType: string,
): Promise<{ text: string }> {
  const res = await fetch('/api/ai/speech/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioBase64, mimeType }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Audio transcription failed');
  return data;
}
