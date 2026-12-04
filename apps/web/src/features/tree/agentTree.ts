import { parseArgs } from '../../lib/format';
import {
  STOPPED_NOTE,
  type AgentTurn,
  type ApprovalItem,
  type ConversationState,
  type SubagentItem,
  type TextItem,
  type ToolItem,
  type UserTurn,
} from '../chat/conversation';
import { PLAN_TOOL_NAMES, delegateInfo, describeActivity } from '../chat/tools';

/**
 * The agent tree: each request as its main agent plus the sub-agents it delegated to
 * (delegate_task), in waves of ones started together. Built from the chat's turns; no React.
 */

export type AgentStatus = 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
export type StepKind = 'tool' | 'text';

export interface TreeStep {
  key: string;
  kind: StepKind;
  /** tool name, e.g. 'read_file'; '' for text */
  tool: string;
  /** human line, e.g. "Reading src/app.ts" (describeActivity) or the text's first line */
  title: string;
  /** full args JSON (tool) or full text (text) */
  detail: string;
  /** result preview (tool), '' otherwise */
  result: string;
  state: 'running' | 'ok' | 'error';
  startedAt: number | null;
  finishedAt: number | null;
}

export interface AgentNode {
  /** 'main:<turnKey>' or the delegate_task ToolItem key */
  id: string;
  kind: 'main' | 'sub';
  /** 'Main agent' or the delegate_task label */
  name: string;
  /** specialist name ('backend', 'frontend', 'general', …); 'main' for the main agent */
  specialist: string;
  /** the delegate_task task text; the user prompt for the main agent */
  task: string;
  status: AgentStatus;
  /** live line, e.g. "Reading src/app.ts"; null when idle/finished */
  activity: string | null;
  steps: TreeStep[];
  toolCount: number;
  /** 0..1 */
  progress: number;
  /** sub-agent's final report (delegate_task result), '' while running / for main = answer text */
  report: string;
  startedAt: number | null;
  finishedAt: number | null;
  /** sub-agents only: index of the wave (parallel batch) it belongs to, 0-based; -1 for main */
  wave: number;
}

/** What the main agent did in order: its own tool runs, and waves of sub-agents started together. */
export type TimelineEntry =
  | { type: 'steps'; key: string; steps: TreeStep[] }
  | { type: 'wave'; key: string; index: number; agents: AgentNode[] };

export interface PlanView {
  goal: string;
  steps: { text: string; status: 'pending' | 'in_progress' | 'done' | 'skipped' | 'failed' }[];
}

export interface RequestNode {
  key: string;
  prompt: string;
  status: 'running' | 'done' | 'failed' | 'stopped';
  startedAt: number | null;
  finishedAt: number | null;
  durationMs: number | null;
  /** e.g. "12 steps · 1.5M tokens" (turn meta/liveMeta) */
  meta: string | null;
  main: AgentNode;
  /** every sub-agent, in start order */
  agents: AgentNode[];
  waves: AgentNode[][];
  timeline: TimelineEntry[];
  counts: { agents: number; running: number; done: number; failed: number; tools: number };
}

export interface AgentTree {
  requests: RequestNode[];
  plan: PlanView | null;
  isBusy: boolean;
}

const RESULT_PREVIEW_CHARS = 600;
const TITLE_CHARS = 120;

/** Builds the tree for every request in the chat, newest last. */
export function buildAgentTree(state: ConversationState, isBusy: boolean): AgentTree {
  let lastAgentIndex = -1;
  state.turns.forEach((turn, i) => {
    if (turn.role === 'agent') lastAgentIndex = i;
  });

  const requests: RequestNode[] = [];
  let user: UserTurn | null = null;
  state.turns.forEach((turn, i) => {
    if (turn.role === 'user') {
      // A steer belongs to the request already running, not to a new one.
      if (!turn.isSteer || user === null) user = turn;
      return;
    }
    const isLive = isBusy && i === lastAgentIndex && (turn.status !== null || !turn.finishedAt);
    requests.push(buildRequest(turn, user, isLive, isLive ? state.runStartedAt : null));
    user = null;
  });

  const plan = state.plan.plan;
  return {
    requests,
    plan: plan
      ? { goal: plan.goal, steps: plan.steps.map((s) => ({ text: s.text, status: s.status })) }
      : null,
    isBusy,
  };
}

/** One request: the agent turn and the prompt that started it. */
function buildRequest(
  turn: AgentTurn,
  user: UserTurn | null,
  isLive: boolean,
  runStartedAt: number | null,
): RequestNode {
  const isStopped = turn.flow.some((item) => item.kind === 'note' && item.text === STOPPED_NOTE);
  const live = isLive && !isStopped;
  const pending = new Set<string>();
  let mainWaiting = false;
  for (const item of turn.flow) {
    if (item.kind !== 'approval' || !isPending(item)) continue;
    if (item.subagent === null) mainWaiting = true;
    else pending.add(item.subagent);
  }

  const agents: AgentNode[] = [];
  const waves: AgentNode[][] = [];
  const timeline: TimelineEntry[] = [];
  const mainSteps: TreeStep[] = [];
  let steps: TreeStep[] = [];
  let wave: AgentNode[] | null = null;
  let mainTools = 0;
  let mainFinished = 0;
  let report = '';

  const closeWave = () => {
    wave = null;
  };
  const addStep = (step: TreeStep) => {
    closeWave();
    steps.push(step);
    mainSteps.push(step);
  };
  const flushSteps = () => {
    const first = steps[0];
    if (first) timeline.push({ type: 'steps', key: `steps:${first.key}`, steps });
    steps = [];
  };

  for (const item of turn.flow) {
    if (item.kind === 'text') {
      if (!item.text.trim()) continue;
      if (item.isInterim) addStep(textStep(item, live));
      else {
        closeWave();
        if (!item.isError) report = item.text;
      }
    } else if (item.kind === 'tool') {
      if (item.name === 'delegate_task') {
        const node = subAgent(item, live, isStopped, pending, waves.length - (wave ? 1 : 0));
        if (!wave) {
          flushSteps();
          wave = [];
          node.wave = waves.length;
          waves.push(wave);
          timeline.push({ type: 'wave', key: `wave:${node.id}`, index: node.wave, agents: wave });
        }
        wave.push(node);
        agents.push(node);
        mainTools += 1;
        if (item.state !== 'running') mainFinished += 1;
      } else {
        closeWave();
        if (PLAN_TOOL_NAMES.has(item.name)) continue;
        addStep(toolStep(item, live));
        mainTools += 1;
        if (item.state !== 'running') mainFinished += 1;
      }
    }
  }
  flushSteps();

  const lastItem = [...turn.flow].reverse().find((item) => item.kind !== 'note');
  const status: AgentStatus = isStopped
    ? 'stopped'
    : live
      ? mainWaiting
        ? 'waiting'
        : 'running'
      : lastItem?.kind === 'text' && lastItem.isError
        ? 'failed'
        : 'done';

  const sentAt = user?.sentAt ? Date.parse(user.sentAt) : NaN;
  const firstTool = turn.flow.find((item): item is ToolItem => item.kind === 'tool');
  const startedAt = Number.isNaN(sentAt) ? (runStartedAt ?? firstTool?.startedAt ?? null) : sentAt;
  const endedAt = turn.finishedAt ? Date.parse(turn.finishedAt) : NaN;
  const finishedAt = Number.isNaN(endedAt) ? null : endedAt;
  const subTools = agents.reduce((sum, a) => sum + a.toolCount, 0);
  const prompt = user?.text ?? '';

  const main: AgentNode = {
    id: `main:${turn.key}`,
    kind: 'main',
    name: 'Main agent',
    specialist: 'main',
    task: prompt,
    status,
    activity: isActive(status) ? turn.status : null,
    steps: mainSteps,
    toolCount: mainSteps.filter((s) => s.kind === 'tool').length,
    progress: progressOf(status, mainFinished, mainTools),
    report,
    startedAt,
    finishedAt,
    wave: -1,
  };

  return {
    key: turn.key,
    prompt,
    status: status === 'waiting' ? 'running' : status,
    startedAt,
    finishedAt,
    durationMs:
      turn.durationMs ??
      (startedAt !== null && finishedAt !== null ? finishedAt - startedAt : null),
    meta: turn.meta ?? turn.liveMeta,
    main,
    agents,
    waves,
    timeline,
    counts: {
      agents: agents.length,
      running: agents.filter((a) => isActive(a.status)).length,
      done: agents.filter((a) => a.status === 'done').length,
      failed: agents.filter((a) => a.status === 'failed').length,
      tools: main.toolCount + subTools,
    },
  };
}

/** A sub-agent from its delegate_task step. */
function subAgent(
  item: ToolItem,
  live: boolean,
  isStopped: boolean,
  pending: Set<string>,
  wave: number,
): AgentNode {
  const { specialist, label } = delegateInfo(item.args);
  const task = parseArgs(item.args).task;
  const activity = item.subagent;
  const status: AgentStatus =
    item.state === 'ok' || item.state === 'saved'
      ? 'done'
      : item.state === 'error'
        ? 'failed'
        : isStopped || !live
          ? 'stopped'
          : pending.has(label)
            ? 'waiting'
            : activity
              ? 'running'
              : 'queued';
  const stepLive = live && isActive(status);
  const steps = (activity?.flow ?? []).flatMap((sub: SubagentItem): TreeStep[] => {
    if (sub.kind === 'text') return sub.text.trim() ? [textStep(sub, stepLive)] : [];
    return PLAN_TOOL_NAMES.has(sub.name) ? [] : [toolStep(sub, stepLive)];
  });
  const tools = steps.filter((s) => s.kind === 'tool');
  const finished = tools.filter((s) => s.state !== 'running').length;
  return {
    id: item.key,
    kind: 'sub',
    name: label,
    specialist,
    task: typeof task === 'string' ? task : '',
    status,
    activity:
      status === 'queued' ? 'Starting…' : isActive(status) ? (activity?.status ?? null) : null,
    steps,
    toolCount: tools.length,
    progress: status === 'queued' ? 0 : progressOf(status, finished, tools.length),
    report: item.state === 'running' ? '' : item.result,
    startedAt: activity?.startedAt ?? item.startedAt ?? null,
    finishedAt: activity?.finishedAt ?? item.finishedAt ?? null,
    wave,
  };
}

/** A tool call as a step; one still running in a request that ended counts as an error. */
function toolStep(item: ToolItem, live: boolean): TreeStep {
  return {
    key: item.key,
    kind: 'tool',
    tool: item.name,
    title: describeActivity(item.name, item.args),
    detail: item.args,
    result: item.result.slice(0, RESULT_PREVIEW_CHARS),
    state:
      item.state === 'running'
        ? live
          ? 'running'
          : 'error'
        : item.state === 'error'
          ? 'error'
          : 'ok',
    startedAt: item.startedAt ?? null,
    finishedAt: item.finishedAt ?? null,
  };
}

/** A text block as a step, titled by its first line. */
function textStep(item: TextItem, live: boolean): TreeStep {
  const line = item.text.trim().split('\n')[0]?.trim() ?? '';
  return {
    key: item.key,
    kind: 'text',
    tool: '',
    title: line.length > TITLE_CHARS ? `${line.slice(0, TITLE_CHARS - 1)}…` : line,
    detail: item.text,
    result: '',
    state: item.isError ? 'error' : item.isOpen && live ? 'running' : 'ok',
    startedAt: null,
    finishedAt: null,
  };
}

function isPending(item: ApprovalItem): boolean {
  return item.state === 'pending' || item.state === 'sending';
}

function isActive(status: AgentStatus): boolean {
  return status === 'running' || status === 'waiting' || status === 'queued';
}

/** Ended → 1; otherwise finished tools out of (tools + 2), kept within 0.05..0.95. */
function progressOf(status: AgentStatus, finished: number, tools: number): number {
  if (!isActive(status)) return 1;
  return Math.min(0.95, Math.max(0.05, finished / (tools + 2)));
}
