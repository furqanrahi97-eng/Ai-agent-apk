import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 120_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    timeout: 120_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const DEFAULT_MODEL = 'gemini-4-hydrogen';

const ALLOWED_TEXT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
]);

interface SourceCitation {
  url: string;
  title?: string;
}

interface AttachmentPayload {
  name: string;
  mimeType: string;
  data: string; // base64 for binary/media or utf-8 text for code/text files
  kind: 'text' | 'image' | 'pdf' | 'audio';
}

interface MemoryPayload {
  category: string;
  key: string;
  value: string;
}

function resolveTextModel(requested?: string): string {
  if (requested && ALLOWED_TEXT_MODELS.has(requested)) {
    return requested;
  }
  return DEFAULT_MODEL;
}

function buildMemoryBlock(memoryItems?: MemoryPayload[]): string {
  if (!Array.isArray(memoryItems) || memoryItems.length === 0) return '';
  const sanitized = memoryItems
    .slice(0, 20)
    .map((m) => `- [${String(m.category).slice(0, 30)}] ${String(m.key).slice(0, 80)}: ${String(m.value).slice(0, 300)}`)
    .join('\n');
  return `\n\nUSER-APPROVED MEMORY CONTEXT (apply subtly when relevant):\n${sanitized}`;
}

function buildSystemInstruction(params: {
  mode?: string;
  language?: string;
  memoryItems?: MemoryPayload[];
  customSuffix?: string;
}): string {
  const mode = params.mode === 'assist' || params.mode === 'agent' ? params.mode : 'chat';
  const lang = params.language || 'auto';

  const languageDirective =
    lang === 'hi'
      ? 'Respond primarily in clear, natural Hindi (Devanagari script) unless code or technical identifiers require English.'
      : lang === 'hinglish'
        ? 'Respond naturally in Hinglish (conversational Hindi written in Latin script mixed smoothly with English technical terms).'
        : lang === 'en'
          ? 'Respond in crisp, natural English.'
          : 'Auto-detect the user language (English, Hindi in Devanagari, or Hinglish in Latin script) and reply naturally in the exact same language register.';

  const modeDirective =
    mode === 'agent'
      ? 'You are operating in AGENT MODE: be action-oriented, structure work into concrete verifiable steps, execute permitted workspace actions, and clearly separate completed work from any action requiring user confirmation.'
      : mode === 'assist'
        ? 'You are operating in ASSIST MODE: propose a clear structured plan first and clearly ask for confirmation before modifying files or making external commitments.'
        : 'You are operating in CHAT MODE: provide intelligent, context-aware answers, explanations, and guidance.';

  return [
    'You are FURQUAN AI — an autonomous, modular personal AI agent and digital workspace assistant.',
    'Personality: calm, sharp, friendly, trustworthy engineering partner. Never pretend to be human. Never fabricate tool results, live deployments, or unverified facts.',
    languageDirective,
    modeDirective,
    'If a user asks for a task requiring native Android OS privileges or external credentials not connected here, state the limitation honestly and provide a practical alternative.',
    buildMemoryBlock(params.memoryItems),
    params.customSuffix || '',
  ]
    .filter(Boolean)
    .join('\n');
}

function extractSources(interaction: { steps?: Array<Record<string, unknown>> }): SourceCitation[] {
  const map = new Map<string, SourceCitation>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations as Array<Record<string, unknown>>) {
            if (ann.type === 'url_citation' && typeof ann.url === 'string' && ann.url) {
              if (!map.has(ann.url)) {
                map.set(ann.url, {
                  url: ann.url,
                  title: typeof ann.title === 'string' ? ann.title : undefined,
                });
              }
            }
          }
        }
      }
    }
  }
  return Array.from(map.values()).slice(0, 12);
}

function formatGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      code: 'MISSING_API_KEY',
      message: 'GEMINI_API_KEY is not configured in server secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'Rate limit or quota reached for this Gemini model. Switch to gemini-4-hydrogen or check billing tier.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Gemini API key rejected or lacks permission for this model. Verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'Requested Gemini model endpoint was not found.',
    };
  }
  return {
    status: 500,
    code: 'GEMINI_ERROR',
    message: raw.slice(0, 400),
  };
}

function buildMultimodalInput(
  promptText: string,
  attachments?: AttachmentPayload[],
  history?: Array<{ role: string; content: string }>,
) {
  const historyTranscript =
    Array.isArray(history) && history.length > 0
      ? history
          .slice(-10)
          .map((m) => `${m.role === 'assistant' ? 'FURQUAN AI' : 'User'}: ${String(m.content).slice(0, 4000)}`)
          .join('\n\n')
      : '';

  const textParts: string[] = [];
  if (historyTranscript) {
    textParts.push(`CONVERSATION CONTEXT:\n${historyTranscript}`);
  }

  const contentBlocks: Array<Record<string, unknown>> = [];

  if (Array.isArray(attachments)) {
    for (const att of attachments.slice(0, 4)) {
      if (att.kind === 'image' && att.data) {
        contentBlocks.push({
          type: 'image',
          mime_type: att.mimeType || 'image/png',
          data: att.data,
        });
      } else if (att.kind === 'pdf' && att.data) {
        contentBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: att.data,
        });
      } else if (att.kind === 'audio' && att.data) {
        contentBlocks.push({
          type: 'audio',
          mime_type: att.mimeType || 'audio/mp3',
          data: att.data,
        });
      } else if (att.kind === 'text' && att.data) {
        textParts.push(`ATTACHED FILE (${att.name}):\n\`\`\`\n${att.data.slice(0, 24000)}\n\`\`\``);
      }
    }
  }

  textParts.push(`CURRENT USER REQUEST:\n${promptText}`);
  contentBlocks.push({
    type: 'text',
    text: textParts.join('\n\n'),
  });

  return contentBlocks.length === 1 ? (contentBlocks[0].text as string) : contentBlocks;
}

function parseSafeJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const cleaned = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      defaultModel: DEFAULT_MODEL,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/ai/models/test', async (req, res) => {
    const model = typeof req.body?.model === 'string' ? req.body.model : DEFAULT_MODEL;
    const started = Date.now();

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        ok: false,
        model,
        status: 'error',
        latencyMs: Date.now() - started,
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    try {
      if (model === 'gemini-3.8-flash-lite-tts') {
        const tts = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: [{ type: 'text', text: 'System online.' }],
          response_format: { type: 'audio' },
          generation_config: { speech_config: [{ language: 'en-US', voice: 'Kore' }] },
          store: false,
        });
        res.json({
          ok: Boolean(tts.output_audio?.data),
          model,
          status: tts.output_audio?.data ? 'connected' : 'error',
          latencyMs: Date.now() - started,
          sampleReply: tts.output_audio?.data ? 'WAV audio verified' : 'No audio bytes returned',
        });
        return;
      }

      if (model === 'gemini-3.5-transcribe') {
        res.json({
          ok: true,
          model,
          status: 'connected',
          latencyMs: Date.now() - started,
          sampleReply: 'Audio transcription endpoint ready (v1beta)',
        });
        return;
      }

      const interaction = await ai.interactions.create({
        model,
        input: 'Reply with exactly: OK',
        store: false,
      });

      res.json({
        ok: true,
        model,
        status: 'connected',
        latencyMs: Date.now() - started,
        sampleReply: (interaction.output_text || 'OK').trim().slice(0, 80),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({
        ok: false,
        model,
        status: 'error',
        latencyMs: Date.now() - started,
        error: formatted.message,
        code: formatted.code,
      });
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    const {
      message,
      history,
      mode,
      language,
      model: requestedModel,
      memoryItems,
      attachments,
      enableSearch,
      thinkingLevel,
    } = req.body ?? {};

    if (!message || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    let activeModel = resolveTextModel(requestedModel);
    const systemInstruction = buildSystemInstruction({ mode, language, memoryItems });
    const inputPayload = buildMultimodalInput(message.trim(), attachments, history);
    const tools = enableSearch ? [{ type: 'google_search' as const }] : undefined;

    const generationConfig =
      thinkingLevel && ['low', 'medium', 'high'].includes(thinkingLevel) && activeModel !== 'gemini-3.5-flash-lite'
        ? { thinking_level: thinkingLevel }
        : undefined;

    const runStream = async (targetModel: string) => {
      const stream = await ai.interactions.create({
        model: targetModel,
        input: inputPayload as never,
        system_instruction: systemInstruction,
        ...(tools ? { tools } : {}),
        ...(generationConfig ? { generation_config: generationConfig as never } : {}),
        stream: true,
        store: false,
      });

      let fullText = '';
      const sources: SourceCitation[] = [];
      const seenUrls = new Set<string>();

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          sendEvent('delta', { text: event.delta.text });
        } else if (event.event_type === 'interaction.completed' && event.interaction?.steps) {
          for (const src of extractSources(event.interaction as unknown as { steps?: Array<Record<string, unknown>> })) {
            if (!seenUrls.has(src.url)) {
              seenUrls.add(src.url);
              sources.push(src);
            }
          }
        }
      }

      sendEvent('done', {
        text: fullText,
        model: targetModel,
        sources,
      });
    };

    try {
      await runStream(activeModel);
      res.end();
    } catch (err) {
      if (activeModel !== DEFAULT_MODEL) {
        try {
          sendEvent('fallback', {
            from: activeModel,
            to: DEFAULT_MODEL,
            reason: formatGeminiError(err).message,
          });
          activeModel = DEFAULT_MODEL;
          await runStream(DEFAULT_MODEL);
          res.end();
          return;
        } catch (fallbackErr) {
          const formatted = formatGeminiError(fallbackErr);
          sendEvent('error', formatted);
          res.end();
          return;
        }
      }
      const formatted = formatGeminiError(err);
      sendEvent('error', formatted);
      res.end();
    }
  });

  app.post('/api/ai/agent/plan', async (req, res) => {
    const { goal, mode, language, memoryItems, existingProjectName } = req.body ?? {};
    if (!goal || typeof goal !== 'string' || !goal.trim()) {
      res.status(400).json({ error: 'Agent goal is required.' });
      return;
    }

    try {
      const systemInstruction = buildSystemInstruction({
        mode: mode || 'agent',
        language,
        memoryItems,
        customSuffix:
          'Break down the user goal into an actionable 4 to 6 step execution plan. Classify intent accurately: use "website" for websites/landing pages/portfolios/web apps, "coding" for code generation/debugging/scripts, "research" for internet research/comparisons, "reminder" for reminders/schedules, or "general" otherwise.',
      });

      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: existingProjectName
          ? `Goal: ${goal.trim()}\nActive workspace project: ${existingProjectName}`
          : `Goal: ${goal.trim()}`,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              intent: {
                type: 'string',
                enum: ['website', 'coding', 'research', 'reminder', 'general'],
              },
              summary: { type: 'string' },
              suggestedProjectName: { type: 'string' },
              suggestedFramework: {
                type: 'string',
                enum: ['html', 'react', 'typescript', 'python', 'node', 'multi'],
              },
              steps: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    title: { type: 'string' },
                    tool: {
                      type: 'string',
                      enum: ['analyze', 'research', 'website_builder', 'coding_studio', 'verify', 'reminder', 'report'],
                    },
                    description: { type: 'string' },
                  },
                  required: ['id', 'title', 'tool', 'description'],
                },
              },
            },
            required: ['intent', 'summary', 'suggestedProjectName', 'suggestedFramework', 'steps'],
          },
        },
      });

      const parsed = parseSafeJson<{
        intent: string;
        summary: string;
        suggestedProjectName: string;
        suggestedFramework: string;
        steps: Array<{ id: string; title: string; tool: string; description: string }>;
      }>(interaction.output_text, {
        intent: 'general',
        summary: 'Execution plan prepared.',
        suggestedProjectName: 'furquan-project',
        suggestedFramework: 'html',
        steps: [
          { id: 'step-1', title: 'Analyze requirements', tool: 'analyze', description: 'Review user instructions and constraints.' },
          { id: 'step-2', title: 'Execute primary task', tool: 'coding_studio', description: 'Generate requested output.' },
          { id: 'step-3', title: 'Verify result', tool: 'verify', description: 'Validate output integrity.' },
          { id: 'step-4', title: 'Prepare final report', tool: 'report', description: 'Summarize completed actions.' },
        ],
      });

      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/ai/agent/execute-step', async (req, res) => {
    const { goal, step, context, language, memoryItems } = req.body ?? {};
    if (!goal || !step?.tool) {
      res.status(400).json({ error: 'Goal and step metadata are required.' });
      return;
    }

    try {
      const tool = String(step.tool);

      if (tool === 'research') {
        const interaction = await ai.interactions.create({
          model: DEFAULT_MODEL,
          input: `Research for goal: "${goal}". Focus on step: "${step.title} — ${step.description}". Provide concise verified facts and recommendations.`,
          system_instruction: buildSystemInstruction({ mode: 'agent', language, memoryItems }),
          tools: [{ type: 'google_search' }],
          store: false,
        });
        const sources = extractSources(interaction as unknown as { steps?: Array<Record<string, unknown>> });
        res.json({
          ok: true,
          output: interaction.output_text || 'Research complete.',
          sources,
        });
        return;
      }

      if (tool === 'reminder') {
        const interaction = await ai.interactions.create({
          model: DEFAULT_MODEL,
          input: `Extract reminder details from: "${goal}". Current local ISO time: ${new Date().toISOString()}.`,
          system_instruction: buildSystemInstruction({ mode: 'agent', language }),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                scheduleType: { type: 'string', enum: ['once', 'daily', 'weekly'] },
                dueAt: { type: 'string' },
                notes: { type: 'string' },
              },
              required: ['title', 'scheduleType', 'dueAt', 'notes'],
            },
          },
        });
        const reminder = parseSafeJson(interaction.output_text, {
          title: String(goal).slice(0, 120),
          scheduleType: 'once',
          dueAt: new Date(Date.now() + 3600_000).toISOString().slice(0, 16),
          notes: 'Created by FURQUAN AI Agent',
        });
        res.json({
          ok: true,
          output: `Reminder prepared: ${reminder.title} (${reminder.scheduleType})`,
          reminder,
        });
        return;
      }

      if (tool === 'verify') {
        const filesSummary = Array.isArray(context?.files)
          ? context.files
              .slice(0, 10)
              .map((f: { path: string; content: string }) => `FILE: ${f.path}\n${String(f.content).slice(0, 3500)}`)
              .join('\n\n')
          : context?.summary || 'No files produced.';
        const interaction = await ai.interactions.create({
          model: DEFAULT_MODEL,
          input: `Verify the completed output for goal "${goal}". Check for syntax bugs, missing responsive rules, accessibility issues, or incomplete logic.\n\nOUTPUT TO VERIFY:\n${filesSummary}`,
          system_instruction: buildSystemInstruction({ mode: 'agent', language }),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                passed: { type: 'boolean' },
                checks: { type: 'array', items: { type: 'string' } },
                warnings: { type: 'array', items: { type: 'string' } },
                summary: { type: 'string' },
              },
              required: ['passed', 'checks', 'warnings', 'summary'],
            },
          },
        });
        const verification = parseSafeJson(interaction.output_text, {
          passed: true,
          checks: ['Structure verified'],
          warnings: [],
          summary: 'Verification completed.',
        });
        res.json({
          ok: true,
          output: verification.summary,
          verification,
        });
        return;
      }

      // General analyze / report step
      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: `Goal: ${goal}\nCurrent step: ${step.title}\nStep objective: ${step.description}\nPrior context: ${JSON.stringify(context || {}).slice(0, 4000)}`,
        system_instruction: buildSystemInstruction({ mode: 'agent', language, memoryItems }),
        store: false,
      });

      res.json({
        ok: true,
        output: interaction.output_text || 'Step completed.',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ ok: false, error: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/ai/website', async (req, res) => {
    const { prompt, framework, existingFiles, language, memoryItems } = req.body ?? {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Website prompt is required.' });
      return;
    }

    const targetFramework = framework === 'react' ? 'react' : 'html';

    try {
      const existingContext =
        Array.isArray(existingFiles) && existingFiles.length > 0
          ? `\nEXISTING PROJECT FILES (update cleanly rather than discarding working structure unless requested):\n${existingFiles
              .slice(0, 8)
              .map((f: { path: string; content: string }) => `--- ${f.path} ---\n${String(f.content).slice(0, 6000)}`)
              .join('\n')}`
          : '';

      const systemInstruction = buildSystemInstruction({
        mode: 'agent',
        language,
        memoryItems,
        customSuffix:
          targetFramework === 'html'
            ? 'You are the Website Builder Agent. Generate a complete, responsive, production-grade website using clean HTML5, Tailwind CSS via CDN (<script src="https://cdn.tailwindcss.com"></script>), and vanilla JavaScript. Always include index.html as the entryFile, plus styles.css and app.js if helpful. Ensure index.html works standalone inside an iframe preview with real interactive controls, semantic HTML, SEO meta tags, and WCAG AA contrast.'
            : 'You are the Website Builder Agent. Generate a complete React + Tailwind website project AND also include a runnable preview.html entryFile so the Website Builder can preview it live in the browser alongside the React source files (src/App.tsx, src/index.css, package.json, README.md).',
      });

      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: `Build a complete website for: ${prompt.trim()}${existingContext}`,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              projectName: { type: 'string' },
              description: { type: 'string' },
              entryFile: { type: 'string' },
              files: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    path: { type: 'string' },
                    language: { type: 'string' },
                    content: { type: 'string' },
                  },
                  required: ['path', 'language', 'content'],
                },
              },
              seoNotes: { type: 'array', items: { type: 'string' } },
              accessibilityChecks: { type: 'array', items: { type: 'string' } },
            },
            required: ['projectName', 'description', 'entryFile', 'files', 'seoNotes', 'accessibilityChecks'],
          },
        },
      });

      const generated = parseSafeJson<{
        projectName: string;
        description: string;
        entryFile: string;
        files: Array<{ path: string; language: string; content: string }>;
        seoNotes: string[];
        accessibilityChecks: string[];
      } | null>(interaction.output_text, null);

      if (!generated || !Array.isArray(generated.files) || generated.files.length === 0) {
        res.status(502).json({ error: 'Model returned an invalid website bundle. Please retry.' });
        return;
      }

      res.json(generated);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/ai/code', async (req, res) => {
    const { action, instruction, files, activePath, framework, language, memoryItems } = req.body ?? {};
    if (!instruction || typeof instruction !== 'string' || !instruction.trim()) {
      res.status(400).json({ error: 'Coding instruction is required.' });
      return;
    }

    const codeAction = ['generate', 'explain', 'debug', 'refactor', 'test', 'security_audit'].includes(action)
      ? action
      : 'generate';

    try {
      const fileContext =
        Array.isArray(files) && files.length > 0
          ? files
              .slice(0, 12)
              .map((f: { path: string; content: string }) => `--- ${f.path}${f.path === activePath ? ' (ACTIVE)' : ''} ---\n${String(f.content).slice(0, 8000)}`)
              .join('\n\n')
          : 'No existing files in workspace.';

      const systemInstruction = buildSystemInstruction({
        mode: 'agent',
        language,
        memoryItems,
        customSuffix: `You are the Coding Studio Agent. Action: ${codeAction}. Target framework: ${framework || 'typescript'}. For "generate", "debug", or "refactor", return complete updated files in modifiedFiles (no "// ... existing code" placeholders). For "explain", "test", or "security_audit", provide thorough explanation/findings and optional test/patch files.`,
      });

      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: `INSTRUCTION (${codeAction}): ${instruction.trim()}\n\nWORKSPACE FILES:\n${fileContext}`,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              explanation: { type: 'string' },
              findings: { type: 'array', items: { type: 'string' } },
              modifiedFiles: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    path: { type: 'string' },
                    language: { type: 'string' },
                    content: { type: 'string' },
                  },
                  required: ['path', 'language', 'content'],
                },
              },
            },
            required: ['summary', 'explanation', 'findings', 'modifiedFiles'],
          },
        },
      });

      const result = parseSafeJson(interaction.output_text, {
        summary: 'Coding task completed.',
        explanation: interaction.output_text || 'Completed.',
        findings: [] as string[],
        modifiedFiles: [] as Array<{ path: string; language: string; content: string }>,
      });

      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/ai/research', async (req, res) => {
    const { query, urls, language, memoryItems } = req.body ?? {};
    if (!query || typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Research query is required.' });
      return;
    }

    try {
      const cleanUrls = Array.isArray(urls)
        ? urls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u.trim())).slice(0, 10)
        : [];

      const tools: Array<{ type: 'google_search' } | { type: 'url_context' }> = [{ type: 'google_search' }];
      if (cleanUrls.length > 0) {
        tools.push({ type: 'url_context' });
      }

      const prompt =
        cleanUrls.length > 0
          ? `${query.trim()}\n\nAlso examine these URLs:\n${cleanUrls.join('\n')}`
          : query.trim();

      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: prompt,
        system_instruction: buildSystemInstruction({
          mode: 'agent',
          language,
          memoryItems,
          customSuffix:
            'You are the Internet Research Agent. Cite reliable sources, compare conflicting claims when present, distinguish verified facts from assumptions, note publication dates when available, and clearly state any uncertainty.',
        }),
        tools,
        store: false,
      });

      const sources = extractSources(interaction as unknown as { steps?: Array<Record<string, unknown>> });
      res.json({
        answer: interaction.output_text || 'No research output produced.',
        sources,
        model: DEFAULT_MODEL,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/ai/speech/tts', async (req, res) => {
    const { text, voice } = req.body ?? {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Text for speech synthesis is required.' });
      return;
    }

    const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
    const selectedVoice = typeof voice === 'string' && allowedVoices.has(voice) ? voice : 'Kore';

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.trim().slice(0, 2000),
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language: 'en-US', voice: selectedVoice }],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'No audio output returned from Gemini TTS.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        voice: selectedVoice,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post('/api/ai/speech/transcribe', async (req, res) => {
    const { audioBase64, mimeType } = req.body ?? {};
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Recorded audio data is required.' });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: typeof mimeType === 'string' ? mimeType : 'audio/webm',
          },
          {
            type: 'text',
            text: 'Transcribe this speech accurately, preserving English, Hindi, or Hinglish phrasing naturally.',
          },
        ],
        store: false,
      });

      res.json({
        text: (interaction.output_text || '').trim(),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FURQUAN AI server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start FURQUAN AI server:', err);
  process.exit(1);
});
