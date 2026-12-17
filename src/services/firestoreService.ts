import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ActivityLog,
  AgentStep,
  AgentTask,
  ChatMessage,
  ChatThread,
  ExecutionMode,
  LanguagePreference,
  MemoryItem,
  ProjectFile,
  ReminderTask,
  SourceCitation,
  UserSettings,
  WorkspaceProject,
} from '../types';

export function makeSafeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 120);
}

export async function ensureUserWorkspace(user: User): Promise<UserSettings> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const settingsPath = `users/${uid}/private/settings`;

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (user.displayName || 'FURQUAN Operator').slice(0, 120),
        photoURL: (user.photoURL || '').slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const settingsRef = doc(db, 'users', uid, 'private', 'settings');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      const defaults: Omit<UserSettings, 'updatedAt'> = {
        uid,
        email: (user.email || '').slice(0, 200),
        preferredMode: 'assist',
        preferredLanguage: 'auto',
        defaultModel: 'gemini-4-hydrogen',
        voiceAutoSpeak: false,
        voiceName: 'Kore',
        memoryEnabled: true,
        avatarStyle: 'orbital',
      };
      await setDoc(settingsRef, {
        ...defaults,
        updatedAt: serverTimestamp(),
      });
      return defaults;
    }

    return settingsSnap.data() as UserSettings;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${userPath} / ${settingsPath}`);
  }
}

export async function saveUserSettings(
  uid: string,
  patch: Partial<Omit<UserSettings, 'uid' | 'updatedAt'>>,
): Promise<void> {
  const path = `users/${uid}/private/settings`;
  try {
    const ref = doc(db, 'users', uid, 'private', 'settings');
    await updateDoc(ref, {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listThreads(uid: string): Promise<ChatThread[]> {
  const path = `users/${uid}/threads`;
  try {
    const q = query(
      collection(db, 'users', uid, 'threads'),
      where('uid', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatThread, 'id'>) }))
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createThread(
  uid: string,
  params: { title: string; language: LanguagePreference; model: string; mode: ExecutionMode },
): Promise<ChatThread> {
  const id = makeSafeId('thr');
  const path = `users/${uid}/threads/${id}`;
  try {
    const payload = {
      uid,
      title: params.title.trim().slice(0, 160) || 'New Conversation',
      language: params.language,
      model: params.model.slice(0, 80),
      mode: params.mode,
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'threads', id), payload);
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateThreadMeta(
  uid: string,
  threadId: string,
  patch: Partial<Pick<ChatThread, 'title' | 'language' | 'model' | 'mode' | 'messageCount'>>,
): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'threads', threadId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteThread(uid: string, threadId: string): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'threads', threadId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listMessages(uid: string, threadId: string): Promise<ChatMessage[]> {
  const path = `users/${uid}/threads/${threadId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'threads', threadId, 'messages'),
      where('uid', '==', uid),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
      .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addChatMessage(
  uid: string,
  threadId: string,
  msg: {
    role: 'user' | 'assistant' | 'system';
    content: string;
    model: string;
    mode: ExecutionMode;
    sources?: SourceCitation[];
  },
): Promise<ChatMessage> {
  const id = makeSafeId('msg');
  const path = `users/${uid}/threads/${threadId}/messages/${id}`;
  try {
    const payload: Record<string, unknown> = {
      uid,
      threadId,
      role: msg.role,
      content: msg.content.slice(0, 32000) || '...',
      model: msg.model.slice(0, 80),
      mode: msg.mode,
      createdAt: serverTimestamp(),
    };
    if (msg.sources && msg.sources.length > 0) {
      payload.sources = msg.sources.slice(0, 15).map((s) => ({
        url: String(s.url).slice(0, 500),
        title: String(s.title || s.url).slice(0, 200),
      }));
    }
    await setDoc(doc(db, 'users', uid, 'threads', threadId, 'messages', id), payload);
    return {
      id,
      uid,
      threadId,
      role: msg.role,
      content: String(payload.content),
      model: String(payload.model),
      mode: msg.mode,
      sources: msg.sources,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listAgentTasks(uid: string): Promise<AgentTask[]> {
  const path = `users/${uid}/agentTasks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'agentTasks'),
      where('uid', '==', uid),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AgentTask, 'id'>) }))
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createAgentTask(
  uid: string,
  task: {
    goal: string;
    mode: ExecutionMode;
    status: AgentTask['status'];
    currentStage: string;
    steps: AgentStep[];
    linkedProjectId?: string;
    reportSummary?: string;
  },
): Promise<AgentTask> {
  const id = makeSafeId('agt');
  const path = `users/${uid}/agentTasks/${id}`;
  try {
    const payload: Record<string, unknown> = {
      uid,
      goal: task.goal.slice(0, 1000),
      mode: task.mode,
      status: task.status,
      currentStage: task.currentStage.slice(0, 200),
      steps: task.steps.slice(0, 15),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (task.linkedProjectId) payload.linkedProjectId = task.linkedProjectId.slice(0, 128);
    if (task.reportSummary) payload.reportSummary = task.reportSummary.slice(0, 8000);

    await setDoc(doc(db, 'users', uid, 'agentTasks', id), payload);
    return {
      id,
      uid,
      goal: task.goal,
      mode: task.mode,
      status: task.status,
      currentStage: task.currentStage,
      steps: task.steps,
      linkedProjectId: task.linkedProjectId,
      reportSummary: task.reportSummary,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAgentTask(
  uid: string,
  taskId: string,
  patch: Partial<Pick<AgentTask, 'status' | 'currentStage' | 'steps' | 'linkedProjectId' | 'reportSummary'>>,
): Promise<void> {
  const path = `users/${uid}/agentTasks/${taskId}`;
  try {
    const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.status) cleanPatch.status = patch.status;
    if (patch.currentStage) cleanPatch.currentStage = patch.currentStage.slice(0, 200);
    if (patch.steps) cleanPatch.steps = patch.steps.slice(0, 15);
    if (patch.linkedProjectId !== undefined) cleanPatch.linkedProjectId = patch.linkedProjectId.slice(0, 128);
    if (patch.reportSummary !== undefined) cleanPatch.reportSummary = patch.reportSummary.slice(0, 8000);

    await updateDoc(doc(db, 'users', uid, 'agentTasks', taskId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listProjects(uid: string): Promise<WorkspaceProject[]> {
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('uid', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<WorkspaceProject, 'id'>) }))
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createWorkspaceProject(
  uid: string,
  project: {
    name: string;
    kind: 'coding' | 'website';
    framework: WorkspaceProject['framework'];
    description?: string;
    entryFile: string;
    files: Array<{ path: string; language: string; content: string }>;
  },
): Promise<{ project: WorkspaceProject; files: ProjectFile[] }> {
  const projectId = makeSafeId('prj');
  const projectPath = `users/${uid}/projects/${projectId}`;

  try {
    const projectPayload = {
      uid,
      name: project.name.slice(0, 120) || 'Untitled Project',
      kind: project.kind,
      framework: project.framework,
      description: (project.description || '').slice(0, 600),
      entryFile: project.entryFile.slice(0, 120) || 'index.html',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'projects', projectId), projectPayload);

    const batch = writeBatch(db);
    const createdFiles: ProjectFile[] = [];

    for (const file of project.files.slice(0, 25)) {
      const fileId = makeSafeId('fil');
      const filePayload = {
        uid,
        projectId,
        path: file.path.slice(0, 180),
        language: file.language.slice(0, 40) || 'plaintext',
        content: file.content.slice(0, 150000),
        backupContent: '',
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'users', uid, 'projects', projectId, 'files', fileId), filePayload);
      createdFiles.push({ id: fileId, ...filePayload });
    }

    await batch.commit();
    return {
      project: { id: projectId, ...projectPayload },
      files: createdFiles,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, projectPath);
  }
}

export async function listProjectFiles(uid: string, projectId: string): Promise<ProjectFile[]> {
  const path = `users/${uid}/projects/${projectId}/files`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects', projectId, 'files'),
      where('uid', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectFile, 'id'>) }))
      .sort((a, b) => a.path.localeCompare(b.path));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertProjectFile(
  uid: string,
  projectId: string,
  file: {
    id?: string;
    path: string;
    language: string;
    content: string;
    backupContent?: string;
  },
): Promise<ProjectFile> {
  const fileId = file.id || makeSafeId('fil');
  const docPath = `users/${uid}/projects/${projectId}/files/${fileId}`;

  try {
    const ref = doc(db, 'users', uid, 'projects', projectId, 'files', fileId);
    if (file.id) {
      const updatePayload: Record<string, unknown> = {
        path: file.path.slice(0, 180),
        language: file.language.slice(0, 40),
        content: file.content.slice(0, 150000),
        updatedAt: serverTimestamp(),
      };
      if (file.backupContent !== undefined) {
        updatePayload.backupContent = file.backupContent.slice(0, 150000);
      }
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, {
        uid,
        projectId,
        path: file.path.slice(0, 180),
        language: file.language.slice(0, 40),
        content: file.content.slice(0, 150000),
        backupContent: (file.backupContent || '').slice(0, 150000),
        updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'users', uid, 'projects', projectId), {
      updatedAt: serverTimestamp(),
    });

    return {
      id: fileId,
      uid,
      projectId,
      path: file.path,
      language: file.language,
      content: file.content,
      backupContent: file.backupContent,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export async function deleteProjectFile(uid: string, projectId: string, fileId: string): Promise<void> {
  const path = `users/${uid}/projects/${projectId}/files/${fileId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', projectId, 'files', fileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteWorkspaceProject(uid: string, projectId: string): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listMemoryItems(uid: string): Promise<MemoryItem[]> {
  const path = `users/${uid}/memory`;
  try {
    const q = query(
      collection(db, 'users', uid, 'memory'),
      where('uid', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MemoryItem, 'id'>) }))
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveMemoryItem(
  uid: string,
  item: { id?: string; category: MemoryItem['category']; key: string; value: string },
): Promise<MemoryItem> {
  const id = item.id || makeSafeId('mem');
  const path = `users/${uid}/memory/${id}`;
  try {
    const ref = doc(db, 'users', uid, 'memory', id);
    if (item.id) {
      await updateDoc(ref, {
        category: item.category,
        key: item.key.slice(0, 100),
        value: item.value.slice(0, 1200),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        category: item.category,
        key: item.key.slice(0, 100),
        value: item.value.slice(0, 1200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id,
      uid,
      category: item.category,
      key: item.key,
      value: item.value,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteMemoryItem(uid: string, memoryId: string): Promise<void> {
  const path = `users/${uid}/memory/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memory', memoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listReminders(uid: string): Promise<ReminderTask[]> {
  const path = `users/${uid}/reminders`;
  try {
    const q = query(
      collection(db, 'users', uid, 'reminders'),
      where('uid', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ReminderTask, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createReminder(
  uid: string,
  rem: { title: string; scheduleType: ReminderTask['scheduleType']; dueAt: string; notes?: string },
): Promise<ReminderTask> {
  const id = makeSafeId('rem');
  const path = `users/${uid}/reminders/${id}`;
  try {
    const payload = {
      uid,
      title: rem.title.slice(0, 200),
      scheduleType: rem.scheduleType,
      dueAt: rem.dueAt.slice(0, 64),
      status: 'pending' as const,
      notes: (rem.notes || '').slice(0, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'reminders', id), payload);
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateReminderStatus(
  uid: string,
  reminderId: string,
  status: 'pending' | 'completed',
): Promise<void> {
  const path = `users/${uid}/reminders/${reminderId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'reminders', reminderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteReminder(uid: string, reminderId: string): Promise<void> {
  const path = `users/${uid}/reminders/${reminderId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'reminders', reminderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listActivityLogs(uid: string): Promise<ActivityLog[]> {
  const path = `users/${uid}/activityLogs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'activityLogs'),
      where('uid', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function appendActivityLog(
  uid: string,
  entry: { action: string; module: string; detail: string; status: ActivityLog['status'] },
): Promise<ActivityLog> {
  const id = makeSafeId('log');
  const path = `users/${uid}/activityLogs/${id}`;
  try {
    const payload = {
      uid,
      action: entry.action.slice(0, 120),
      module: entry.module.slice(0, 60),
      detail: entry.detail.slice(0, 500),
      status: entry.status,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid, 'activityLogs', id), payload);
    return {
      id,
      ...payload,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
