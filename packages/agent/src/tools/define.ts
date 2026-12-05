import type { QuestionAnswer, UserQuestion } from '@app/shared';
import type { SkillStore } from '../skills.js';
import type { Planner } from '../planner.js';
import type { AttachmentStore } from '../attachments.js';
import type { MemoryStore } from '../memory/long-term.js';
import type { WorkspaceTasks } from '../background-tasks.js';
import type { Board } from '../team/board.js';
import type { PluginWorkshop } from './plugins.js';
import type { AppControl } from './app-settings.js';

/** Asks the user a question mid-run and resolves with their answer (or that they skipped it). */
export type AskUserFn = (question: UserQuestion) => Promise<QuestionAnswer>;

/** What load_mcp_tools did with the names it was given. */
export interface McpToolsLoaded {
  loaded: string[];
  already: string[];
  unknown: string[];
}

/** A part of the task for a sub-agent (delegate_task). */
export interface DelegatedTask {
  task: string;
  /** a short name, shown to the user and in the sub-agent's approval requests */
  label: string;
  /** which specialist does it (team/specialists.ts) */
  agent: string;
}

/** Runs a sub-agent on the task and resolves with what to tell the model. */
export type DelegateFn = (task: DelegatedTask) => Promise<string>;

/** What a tool can reach while it runs. */
export interface ToolContext {
  planner: Planner;
  longTermMemory: MemoryStore;
  /** the workspace folder: the only place the file tools may use */
  workspace: string;
  searxngUrl: string;
  /** the files the user attached in this workspace's chats; null when the app keeps none */
  attachments: AttachmentStore | null;
  /** the workspace's skills (use_skill); null when the app keeps none */
  skills: SkillStore | null;
  /**
   * load_mcp_tools: make these deferred MCP tools callable for the rest of the request
   * (names, or a prefix ending in *). Null when the workspace has no MCP tools.
   */
  loadTools: ((names: readonly string[]) => McpToolsLoaded) | null;
  /** the workspace's background tasks (run_command background, task_output, stop_task); null when the app keeps none */
  tasks: WorkspaceTasks | null;
  /** ask_user: asks the user and waits for the answer; null where nobody can answer */
  askUser: AskUserFn | null;
  /** view_image: show this attached image to the model with the next message */
  showImage: (attachmentId: string) => void;
  /** view_image: false when the run's model can't read images; undefined = it can */
  seesImages?: boolean;
  /**
   * view_image for a model that can't read images: the image model (Settings → Agent) looks at
   * the image and answers the question in text. Null when no image model is set.
   */
  describeImage?: ((attachmentId: string, question: string) => Promise<string>) | null;
  /** tool plugins (list/test/save_tool_plugin); null when the app keeps none */
  plugins?: PluginWorkshop | null;
  /** the app's settings (read_app_settings / change_app_settings); null when the app passes none */
  appControl?: AppControl | null;
  /** aborted when the user stops the run: long tools (run_command) stop early */
  signal?: AbortSignal;
  /** delegate_task: runs a sub-agent; null when sub-agents are off (and inside a sub-agent) */
  delegate?: DelegateFn | null;
  /** post_note / read_notes: the request's team notes, and who posts as; null when sub-agents are off */
  notes?: { board: Board; author: string } | null;
}

/**
 * Tools that ask the user first take one more argument: why the step is needed, in a short
 * sentence the user reads when deciding. The tool itself never sees it.
 */
export const APPROVAL_REASON = 'reason';

export const APPROVAL_REASON_PROPERTY: PropertySchema = {
  type: 'string',
  description:
    'One short sentence for the user, who reads it when approving: what this step achieves.',
};

/** The input without the approval reason (only the agent loop and the user see it). */
export function withoutReason(input: unknown): unknown {
  if (!isObject(input) || !(APPROVAL_REASON in input)) return input;
  const { [APPROVAL_REASON]: _reason, ...rest } = input;
  return rest;
}

/** JSON Schema for one input field (the subset the tools use). */
export type PropertySchema = {
  type?: 'string' | 'integer' | 'number' | 'boolean' | 'array' | 'object';
  description?: string;
  enum?: readonly string[];
  /** Object items' own fields are only described to the model; the tool checks them. */
  items?: {
    type?: PropertySchema['type'];
    properties?: Record<string, PropertySchema>;
    required?: string[];
  };
};

export type ToolParameters = {
  type: 'object';
  properties: Record<string, PropertySchema>;
  required: string[];
  additionalProperties: false;
};

/** A JSON Schema for an object, as an MCP server describes its tool's input. */
export type JsonObjectSchema = { type: 'object'; [key: string]: unknown };

/** OpenAI-compatible function tool definition. */
export type ToolDefinition = {
  type: 'function';
  function: { name: string; description: string; parameters: ToolParameters | JsonObjectSchema };
};

export interface ToolSpec<I> {
  name: string;
  description: string;
  /** JSON Schema per input field; all are required unless named in `optional` */
  properties?: Record<string, PropertySchema>;
  /** fields the model may leave out (their type in `I` must allow undefined) */
  optional?: readonly (keyof I & string)[];
  /** ask the human before running (side effects) */
  needsApproval?: boolean;
  /**
   * only reads (files, the web, memory): changes nothing and doesn't depend on the order of
   * calls, so the loop may run it at the same time as the model's other read-only calls
   */
  isReadOnly?: boolean;
  run: (input: I, ctx: ToolContext) => Promise<unknown>;
}

/** A tool as the agent loop sees it, whatever its input type. */
export interface AnyTool {
  readonly name: string;
  readonly needsApproval: boolean;
  /** may run alongside other read-only calls (see ToolSpec.isReadOnly) */
  readonly isReadOnly: boolean;
  readonly definition: ToolDefinition;
  /** An error message for the model, or null when the input is fine. */
  validate(input: unknown): string | null;
  /** Run with input that validate() accepted. */
  runValidated(input: unknown, ctx: ToolContext): Promise<unknown>;
}

export interface Tool<I> extends AnyTool {
  run(input: I, ctx: ToolContext): Promise<unknown>;
}

/**
 * Build a tool in the shape the agent loop expects.
 *
 * `description` is what the model reads to decide *when* to use the tool, so say
 * when to call it, not only what it does.
 *
 * `I` is the input type the schema in `properties` describes; validate() checks
 * model input against that schema before the tool runs.
 */
export function defineTool<I>({
  name,
  description,
  properties = {},
  optional = [],
  needsApproval = false,
  isReadOnly = false,
  run,
}: ToolSpec<I>): Tool<I> {
  if (isReadOnly && needsApproval) {
    throw new Error(`${name}: a tool that asks first changes something, so it isn't read-only.`);
  }
  const isOptional = new Set<string>(optional);
  const parameters: ToolParameters = {
    type: 'object',
    properties: needsApproval
      ? { ...properties, [APPROVAL_REASON]: APPROVAL_REASON_PROPERTY }
      : properties,
    required: Object.keys(properties).filter((key) => !isOptional.has(key)),
    additionalProperties: false,
  };
  return {
    name,
    needsApproval,
    isReadOnly,
    run,
    validate: (input) => validateInput(parameters, input),
    // validate() has checked the input against the schema `I` describes.
    runValidated: (input, ctx) => run(withoutReason(withoutNulls(input)) as I, ctx),
    definition: { type: 'function', function: { name, description, parameters } },
  };
}

const TYPE_CHECKS: Record<NonNullable<PropertySchema['type']>, (v: unknown) => boolean> = {
  string: (v) => typeof v === 'string',
  integer: Number.isInteger,
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  boolean: (v) => typeof v === 'boolean',
  array: Array.isArray,
  object: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
};

const isObject = (v: unknown): v is Record<string, unknown> => TYPE_CHECKS.object(v);

/**
 * Light check of model-supplied arguments against the tool's schema. Not every
 * OpenAI-compatible server enforces schemas, and smaller models get them wrong,
 * so check here and send a clear error back that the model can fix.
 * @returns an error message, or null when the input is fine
 */
function validateInput(schema: ToolParameters, input: unknown): string | null {
  if (!isObject(input)) return 'Arguments must be a JSON object.';
  for (const key of schema.required) {
    if (!(key in input)) return `Missing required argument "${key}".`;
  }
  for (const [key, value] of Object.entries(input)) {
    const prop = Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined;
    if (!prop) return `Unknown argument "${key}".`;
    if (value === null && !schema.required.includes(key)) continue; // some models send null for "left out"
    if (prop.type && !TYPE_CHECKS[prop.type](value)) {
      return `Argument "${key}" must be of type ${prop.type}.`;
    }
    if (prop.enum && !prop.enum.some((option) => option === value)) {
      return `Argument "${key}" must be one of: ${prop.enum.join(', ')}.`;
    }
    const itemType = prop.items?.type;
    if (
      prop.type === 'array' &&
      itemType &&
      Array.isArray(value) &&
      !value.every((item) => TYPE_CHECKS[itemType](item))
    ) {
      return `Every item in "${key}" must be of type ${itemType}.`;
    }
  }
  return null;
}

/** Optional arguments sent as null mean "left out". */
function withoutNulls(input: unknown): unknown {
  if (!isObject(input)) return input;
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== null));
}
