// What a run's tool calls and sub-agents did, as it happened, so a reopened chat can show it:
// the messages keep only the main agent's calls, and sub-agents keep no messages at all.
// The recorder watches the run's events (agentOptions.onEvent) and is saved with the run.
import {
  TOOL_RESULT_PREVIEW_CHARS,
  type AgentEvent,
  type SavedSubagent,
  type SavedSubagentItem,
} from '@app/shared';

/** One main-agent tool call's times, and on a delegate_task call what its sub-agent did. */
export interface CallActivity {
  startedAt: string;
  /** null: the run ended before its result came */
  finishedAt: string | null;
  subagent?: SavedSubagent;
}

/** A run's tool calls, by call id. */
export type RunActivity = Record<string, CallActivity>;

/** The most of one sub-agent text kept; the rest of a long answer is in its report. */
const SAVED_TEXT_CHARS = 2000;

// They change only the plan, which the sub-agent's report covers.
const PLAN_TOOLS = new Set(['create_plan', 'update_plan', 'add_plan_steps']);

type SavedTool = Extract<SavedSubagentItem, { kind: 'tool' }>;

interface SubagentState {
  saved: SavedSubagent;
  /** its own tool calls still waiting for a result, by its call id */
  open: Map<string, SavedTool>;
  /** the text it is streaming, saved once a tool call or model call starts (or it ends) */
  text: { text: string; at: string } | null;
}

export interface RunActivityRecorder {
  observe(event: AgentEvent): void;
  /** What was recorded so far, sub-agent text still streaming included. */
  activity(): RunActivity;
}

export function recordRunActivity(now: () => Date = () => new Date()): RunActivityRecorder {
  const calls: RunActivity = {};
  const subagents = new Map<string, SubagentState>();

  const keepText = (state: SubagentState) => {
    if (state.text && state.text.text.trim() !== '') {
      state.saved.flow.push({ kind: 'text', text: state.text.text, at: state.text.at });
    }
    state.text = null;
  };

  const observeSubagent = (callId: string, event: AgentEvent, at: string) => {
    let state = subagents.get(callId);
    if (!state) {
      state = { saved: { startedAt: at, finishedAt: null, flow: [] }, open: new Map(), text: null };
      subagents.set(callId, state);
      const call = calls[callId];
      if (call) call.subagent = state.saved;
    }
    if (event.type === 'model_call') {
      keepText(state); // each model call's text is its own item
    } else if (event.type === 'text_delta') {
      state.text ??= { text: '', at };
      const room = SAVED_TEXT_CHARS - state.text.text.length;
      if (room > 0) state.text.text += event.text.slice(0, room);
    } else if (event.type === 'tool_call') {
      keepText(state);
      if (PLAN_TOOLS.has(event.name)) return;
      const tool: SavedTool = {
        kind: 'tool',
        name: event.name,
        args: event.args,
        ok: true,
        result: '',
        startedAt: at,
        finishedAt: null,
      };
      state.saved.flow.push(tool);
      state.open.set(event.id, tool);
    } else if (event.type === 'tool_result') {
      const tool = state.open.get(event.id);
      if (!tool) return;
      state.open.delete(event.id);
      tool.ok = event.ok;
      tool.result = event.preview.slice(0, TOOL_RESULT_PREVIEW_CHARS);
      tool.finishedAt = at;
    }
  };

  return {
    observe(event) {
      const at = now().toISOString();
      if (event.type === 'tool_call') {
        calls[event.id] = { startedAt: at, finishedAt: null };
      } else if (event.type === 'tool_result') {
        const call = calls[event.id];
        if (call) call.finishedAt = at;
        const state = subagents.get(event.id);
        if (state) {
          keepText(state);
          state.saved.finishedAt = at;
        }
      } else if (event.type === 'subagent') {
        observeSubagent(event.callId, event.event, at);
      }
    },
    activity() {
      for (const state of subagents.values()) keepText(state);
      return calls;
    },
  };
}
