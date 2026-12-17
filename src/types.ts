export type ExecutionMode = 'chat' | 'assist' | 'agent';
export type LanguagePreference = 'auto' | 'en' | 'hi' | 'hinglish';
export type AvatarStyle = 'orbital' | 'neural' | 'prisma';

export type AvatarState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'researching'
  | 'coding'
  | 'generating_video'
  | 'executing'
  | 'completed'
  | 'error';

export type WorkspaceView =
  | 'home'
  | 'agent'
  | 'coding'
  | 'website'
  | 'research'
  | 'files'
  | 'models'
  | 'memory'
  | 'tasks'
  | 'security'
  | 'ecosystem'
  | 'settings';

export interface SourceCitation {
  url: string;
  title?: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'text' | 'image' | 'pdf' | 'audio';
  data: string;
  consented: boolean;
}

export interface ChatThread {
  id: string;
  uid: string;
  title: string;
  language: LanguagePreference;
  model: string;
  mode: ExecutionMode;
  messageCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ChatMessage {
  id: string;
  uid: string;
  threadId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model: string;
  mode: ExecutionMode;
  sources?: SourceCitation[];
  createdAt: unknown;
}

export interface AgentStep {
  id: string;
  title: string;
  tool: string;
  description: string;
  status: 'pending' | 'in_progress' | 'awaiting_approval' | 'completed' | 'error';
  output?: string;
  error?: string;
}

export interface AgentTask {
  id: string;
  uid: string;
  goal: string;
  mode: ExecutionMode;
  status: 'planning' | 'awaiting_approval' | 'running' | 'completed' | 'error';
  currentStage: string;
  steps: AgentStep[];
  linkedProjectId?: string;
  reportSummary?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface WorkspaceProject {
  id: string;
  uid: string;
  name: string;
  kind: 'coding' | 'website';
  framework: 'html' | 'react' | 'typescript' | 'javascript' | 'python' | 'node' | 'multi';
  description?: string;
  entryFile: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProjectFile {
  id: string;
  uid: string;
  projectId: string;
  path: string;
  language: string;
  content: string;
  backupContent?: string;
  updatedAt: unknown;
}

export interface MemoryItem {
  id: string;
  uid: string;
  category: 'preference' | 'language' | 'project' | 'workflow' | 'context';
  key: string;
  value: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ReminderTask {
  id: string;
  uid: string;
  title: string;
  scheduleType: 'once' | 'daily' | 'weekly';
  dueAt: string;
  status: 'pending' | 'completed';
  notes?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ActivityLog {
  id: string;
  uid: string;
  action: string;
  module: string;
  detail: string;
  status: 'success' | 'warning' | 'error' | 'blocked';
  createdAt: unknown;
}

export interface UserSettings {
  uid: string;
  email?: string;
  preferredMode: ExecutionMode;
  preferredLanguage: LanguagePreference;
  defaultModel: string;
  voiceAutoSpeak: boolean;
  voiceName: string;
  memoryEnabled: boolean;
  avatarStyle: AvatarStyle;
  updatedAt?: unknown;
}

export interface ModelCatalogEntry {
  id: string;
  name: string;
  provider: 'Google Gemini';
  category: string;
  capabilities: string[];
  tier: 'Included (Standard Key)' | 'Paid Key Required';
  limits: string;
  selectableForChat: boolean;
}

export const GEMINI_MODELS: ModelCatalogEntry[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    provider: 'Google Gemini',
    category: 'General Purpose · Coding · Agent · Search Grounding',
    capabilities: ['Multilingual (EN/HI/Hinglish)', 'Streaming Chat', 'JSON Planning', 'Code & Web Builder', 'Google Search Grounding'],
    tier: 'Included (Standard Key)',
    limits: 'Default core engine · Low/Medium/High thinking',
    selectableForChat: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    provider: 'Google Gemini',
    category: 'Ultra-Fast Routing & Lightweight Text',
    capabilities: ['Low-latency Q&A', 'Translation', 'Quick Summaries'],
    tier: 'Included (Standard Key)',
    limits: 'Minimal thinking · Fast throughput',
    selectableForChat: true,
  },
  {
    id: 'gemini-3.8-flash-lite-tts',
    name: 'Gemini 3.8 Flash Lite TTS',
    provider: 'Google Gemini',
    category: 'Text-to-Speech (Voice Synthesis)',
    capabilities: ['24kHz WAV Speech Output', 'Multi-Voice Personas (Kore, Puck, Zephyr)'],
    tier: 'Included (Standard Key)',
    limits: 'v1beta audio endpoint · Up to 2,000 chars per turn',
    selectableForChat: false,
  },
  {
    id: 'gemini-3.5-transcribe',
    name: 'Gemini 3.5 Transcribe',
    provider: 'Google Gemini',
    category: 'Speech-to-Text Transcription',
    capabilities: ['Audio File & Mic Transcription', 'Hindi/English/Hinglish Speech'],
    tier: 'Included (Standard Key)',
    limits: 'v1beta audio endpoint',
    selectableForChat: false,
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon (Pro)',
    provider: 'Google Gemini',
    category: 'Advanced Reasoning · Complex Coding & STEM',
    capabilities: ['Deep Coding Architecture', 'Math Proofs', 'Complex Multi-File Refactor'],
    tier: 'Paid Key Required',
    limits: 'Auto-falls back to Gemini 4 Hydrogen if key is free-tier',
    selectableForChat: true,
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    provider: 'Google Gemini',
    category: 'Deep Root-Cause Reasoning & Security Audit',
    capabilities: ['Deep Debugging', 'Architectural Verification', 'Security Auditing'],
    tier: 'Paid Key Required',
    limits: 'Auto-falls back to Gemini 4 Hydrogen if key is free-tier',
    selectableForChat: true,
  },
  {
    id: 'gemini-3.1-flash-lite-image',
    name: 'Gemini 3.1 Flash Lite Image',
    provider: 'Google Gemini',
    category: 'Image Generation & Editing',
    capabilities: ['Text-to-Image', 'Image Editing'],
    tier: 'Paid Key Required',
    limits: 'Requires paid Gemini billing tier',
    selectableForChat: false,
  },
  {
    id: 'gemini-omni-1.2-flash',
    name: 'Gemini Omni 1.2 Flash',
    provider: 'Google Gemini',
    category: 'Video Generation & Editing',
    capabilities: ['Text-to-Video', 'Image-to-Video (16:9 / 9:16)'],
    tier: 'Paid Key Required',
    limits: 'Requires paid Gemini billing tier · 3s-15s clips',
    selectableForChat: false,
  },
];
