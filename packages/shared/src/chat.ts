import { z } from 'zod';
import { TOOL_RESULT_PREVIEW_CHARS } from './constants.js';
import type { Attachment } from './attachment.js';
import { REASONING_EFFORTS } from './model.js';
import type { Plan } from './plan.js';
import type { ModelCallUsage, RunStatus } from './run.js';

export interface ChatSummary {
  id: string;
  workspaceId: string;
  title: string;
  createdAt: string | null;
  updatedAt: string | null;
  isRunning: boolean;
}

/**
 * A tool result as the chat shows it. The chat format has no error flag on tool results,
 * so the agent marks errors with an "Error: " prefix.
 */
export function toolResultPreview(result: string): { ok: boolean; preview: string } {
  return { ok: !result.startsWith('Error: '), preview: result.slice(0, TOOL_RESULT_PREVIEW_CHARS) };
}

/** One thing a sub-agent did, as saved with its run. Times are ISO strings. */
export type SavedSubagentItem =
  | {
      kind: 'tool';
      name: string;
      args: string;
      ok: boolean;
      result: string;
      startedAt: string;
      finishedAt: string | null;
    }
  | { kind: 'text'; text: string; at: string };

/** A delegate_task call's sub-agent, as saved with its run. */
export interface SavedSubagent {
  startedAt: string;
  finishedAt: string | null;
  /** plan tools (create_plan, update_plan, add_plan_steps) left out */
  flow: SavedSubagentItem[];
}

/** One bubble of a saved chat, as the UI shows it. */
export type HistoryItem =
  | {
      role: 'user';
      text: string;
      attachments: Attachment[];
      skills: string[];
      /** when the user sent it (ISO), null if unknown */
      sentAt: string | null;
      /** sent while the agent worked on the message before it, and read by that same run */
      steer?: boolean;
    }
  | { role: 'assistant'; text: string }
  /** `result` is the start of the saved result (see `toolResultPreview`), null if none was saved. */
  | {
      role: 'tool';
      name: string;
      args: string;
      ok: boolean;
      result: string | null;
      /** when the call started and ended (ISO), left out for runs saved before times were kept */
      startedAt?: string;
      /** null: it never finished (the run stopped first) */
      finishedAt?: string | null;
      /** what the sub-agent did, on delegate_task calls only */
      subagent?: SavedSubagent;
    }
  /** Here the messages before were summarized for the model (the chat keeps them all). */
  | { role: 'compaction'; summarizedMessages: number }
  | {
      role: 'meta';
      status: RunStatus;
      steps: number;
      inputTokens: number;
      outputTokens: number;
      /** of inputTokens, read from the prompt cache */
      cachedInputTokens: number;
      /** of inputTokens, written to the prompt cache */
      cacheWriteTokens: number;
      /** of outputTokens, hidden reasoning ("thinking") tokens; absent when none were reported */
      reasoningTokens?: number;
      /** each model call, in order; empty for replies saved before calls were recorded */
      calls: ModelCallUsage[];
      /** when the reply finished (ISO) */
      finishedAt: string | null;
      /** how long the reply took, from send to finish (null when unknown) */
      durationMs: number | null;
    };

export interface ChatDetail {
  chat: ChatSummary;
  history: HistoryItem[];
  plan: Plan | null;
  /** The chat's earlier plans, oldest first: each new plan moves the current one here. */
  earlierPlans: Plan[];
  /** The composer settings this chat last used; null for a chat that never saved any. */
  settings: ChatSettings | null;
}

/**
 * A chat's own composer settings (model, reasoning effort, Auto-approve), saved with the chat
 * so opening it again brings them back. `PUT /v1/chats/:id/settings`; each message sent
 * saves them too.
 */
export const chatSettingsSchema = z.object({
  /** Null: the default model. */
  modelId: z.string().uuid('Pick a model.').nullable(),
  /** Null: the server's default. */
  reasoningEffort: z.enum(REASONING_EFFORTS).nullable(),
  autoApprove: z.boolean(),
});

export type ChatSettings = z.infer<typeof chatSettingsSchema>;

export const chatRenameSchema = z.object({
  title: z.string().trim().min(1, 'Give the chat a title.'),
});

export type ChatRename = z.infer<typeof chatRenameSchema>;
