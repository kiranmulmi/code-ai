import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  WEB_APP,
  DEFAULT_DISABLED_TOOLS,
  LIMITS,
  TOOL_GROUPS,
  workspaceInputSchema,
  workspaceSlug,
  workspaceUpdateSchema,
  type ToolGroup,
  type Workspace,
} from '@app/shared';
import { Button } from '../../components/Button';
import { ERROR, INPUT, INPUT_ERROR, INPUT_OK } from '../../components/form';
import {
  Chip,
  EntityAvatar,
  Fieldset,
  HeroCard,
  StatusPill,
  entityColor,
} from '../../components/ui';
import { ConfirmDeleteDialog } from '../../components/ConfirmDeleteDialog';
import { PageLoader } from '../../components/PageLoader';
import { Spinner } from '../../components/Spinner';
import { FormActions, usePageHeader } from '../../layout/pageHeader';
import { errorMessage, isNotFound } from '../../lib/api';
import {
  ChatIcon,
  FolderIcon,
  FolderPlusIcon,
  GearIcon,
  GitDiffIcon,
  MicIcon,
  PanelIcon,
  TerminalIcon,
  TrashIcon,
  WrenchIcon,
} from '../../lib/icons';
import { fromPath, tabFromState } from '../../lib/routerState';
import { useToast } from '../../lib/toast';
import {
  checkWorkspaceFolder,
  createWorkspace,
  deleteWorkspace,
  fetchWorkspace,
  pickFolderWithSystemDialog,
  updateWorkspace,
} from './api';
import { FolderPicker } from './FolderPicker';
import { announceWorkspaceSaved, onWorkspaceSaved } from './workspaceEvents';
import { PanelTabSwitches, ToolGroupSwitches } from './AgentChoices';
import { APP_NAME } from '../../lib/brand';
import { EMPTY_VOICE_DRAFT, VoiceSettings, type VoiceDraft } from '../voice/VoiceSettings';
import { ModelOptions } from '../models/ModelOptions';
import { useModels } from '../models/useModels';

type FieldErrors = {
  name?: string;
  path?: string;
  modelId?: string;
  transcriptionModel?: string;
  language?: string;
  speechModel?: string;
  speechVoice?: string;
};
const VOICE_FIELDS = [
  'modelId',
  'transcriptionModel',
  'language',
  'speechModel',
  'speechVoice',
] as const;

/** Wait for a pause in typing before asking whether the folder is free. */
const FOLDER_CHECK_DELAY_MS = WEB_APP.folderCheckDelayMs;

const TABS = [
  { id: 'general', label: 'General', icon: <GearIcon size={14} /> },
  { id: 'agent', label: 'Tools', icon: <WrenchIcon size={14} /> },
  { id: 'voice', label: 'Voice', icon: <MicIcon size={14} /> },
] as const;
type FormTab = (typeof TABS)[number]['id'];

/** The tab holding the first field with an error, so a failed save shows it. */
function tabWithError(errors: FieldErrors): FormTab | null {
  if (errors.name || errors.path) return 'general';
  if (VOICE_FIELDS.some((field) => errors[field])) return 'voice';
  return null;
}

function toFieldErrors(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if ((field === 'name' || field === 'path') && !errors[field]) {
      errors[field] = issue.message;
    }
    // voice.modelId, voice.transcriptionModel, voice.language, voice.speechModel, …
    const voiceField = issue.path[1];
    if (
      field === 'voice' &&
      VOICE_FIELDS.some((name) => name === voiceField) &&
      !errors[voiceField as (typeof VOICE_FIELDS)[number]]
    ) {
      errors[voiceField as (typeof VOICE_FIELDS)[number]] = issue.message;
    }
  }
  return errors;
}

/**
 * One setting as a Fieldset row (the kit's FormField look): label and hint on the left, the
 * control on the right from sm, stacked on a narrow column. Local rather than FormField so the
 * control keeps its own fixed id (links and error wiring use it).
 */
function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: ReactNode;
  hint: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2 px-5 py-4 sm:grid-cols-[200px_1fr] sm:gap-6">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-[13px] font-semibold text-ink">
          {label}
        </label>
        <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{hint}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Inputs sit level with their label in a Field row: drop the form classes' top margin. */
const FIELD_INPUT = `${INPUT} !mt-0`;

/**
 * Shared create and edit form for a workspace: `/workspaces/new` and
 * `/workspaces/:workspaceId/settings`. Deleting lives here too, behind a confirm modal.
 */

type EmbedOptions = { workspaceId: string; onDirtyChange?: (isDirty: boolean) => void };

/** The form's buttons in a sticky bar under it, for when it's embedded (no header slot). */
function InlineActions({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-1 mt-6 flex items-center justify-end gap-2 rounded-t-2xl border border-b-0 border-line bg-surface/95 px-4 py-3 shadow-[0_-8px_24px_-16px_rgb(0_0_0/0.25)] backdrop-blur">
      {children}
    </div>
  );
}

export function WorkspaceFormPage({ embed }: { embed?: EmbedOptions } = {}) {
  const params = useParams();
  const workspaceId = embed?.workspaceId ?? params.workspaceId;
  const isEdit = workspaceId !== undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [name, setName] = useState('');
  const [folderPath, setFolderPath] = useState('');
  // A new workspace starts with the shared defaults; editing replaces them with the saved choice.
  const [disabledTools, setDisabledTools] = useState<ToolGroup[]>([...DEFAULT_DISABLED_TOOLS]);
  const [hasTerminalTab, setHasTerminalTab] = useState(true);
  const [hasGitTab, setHasGitTab] = useState(true);
  const [voice, setVoice] = useState<VoiceDraft>(EMPTY_VOICE_DRAFT);
  // '' : quick chat uses the default model.
  const [quickChatModelId, setQuickChatModelId] = useState('');
  const models = useModels();
  const changeVoice = (next: Partial<VoiceDraft>) => {
    setVoice((current) => ({ ...current, ...next }));
    setErrors((current) => ({
      ...current,
      modelId: undefined,
      transcriptionModel: undefined,
      language: undefined,
    }));
  };
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  // A link can open the form on a given tab (e.g. the voice buttons open Voice).
  const [tab, setTab] = useState<FormTab>(() => {
    const wanted = tabFromState(location.state);
    return TABS.find((entry) => entry.id === wanted)?.id ?? 'general';
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [loaded, setLoaded] = useState<Workspace | null>(null);
  const [isLoading, setIsLoading] = useState(isEdit);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const from = fromPath(location.state);
  // Editing: back to the chat it was opened from (in this workspace), else its newest chat.
  const backTo = isEdit
    ? from?.startsWith(`/workspaces/${workspaceId}`)
      ? from
      : `/workspaces/${workspaceId}`
    : (from ?? '/');

  usePageHeader({
    // The saved name, so the popup's header names the workspace being edited.
    title: isEdit
      ? loaded
        ? `Workspace settings · ${loaded.name}`
        : 'Workspace settings'
      : 'New workspace',
    subtitle: isEdit
      ? 'Changes apply to the next message in every chat of this workspace.'
      : 'A workspace keeps its own folder, chats, memories and instructions.',
    breadcrumbs: isEdit
      ? [
          { label: APP_NAME, to: '/' },
          { label: loaded?.name ?? 'Workspace', to: backTo },
          { label: 'Settings' },
        ]
      : [{ label: APP_NAME, to: '/' }, { label: 'New workspace' }],
  });

  useEffect(() => {
    if (!workspaceId) return;
    let isCurrent = true;
    setIsLoading(true);
    fetchWorkspace(workspaceId)
      .then((workspace) => {
        if (!isCurrent) return;
        setLoaded(workspace);
        setName(workspace.name);
        setFolderPath(workspace.path);
        setDisabledTools(workspace.disabledTools);
        setHasTerminalTab(workspace.hasTerminalTab);
        setHasGitTab(workspace.hasGitTab);
        setVoice(workspace.voice ? { isOn: true, ...workspace.voice } : EMPTY_VOICE_DRAFT);
        setQuickChatModelId(workspace.quickChatModelId ?? '');
      })
      .catch((cause: unknown) => {
        if (!isCurrent) return;
        if (isNotFound(cause)) {
          toast('That workspace no longer exists.', 'warning');
          navigate('/', { replace: true });
        } else {
          toast(errorMessage(cause, "Couldn't load the workspace."), 'error');
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [workspaceId, navigate, toast]);

  // Checked as the folder or name is typed or picked (e.g. another workspace there has a too
  // similar name; several can share a folder), so it shows under the field before Save. A
  // failed check stays quiet: saving checks again.
  const [folderProblem, setFolderProblem] = useState<string | null>(null);
  const savedPath = loaded?.path;
  const savedName = loaded?.name;
  useEffect(() => {
    const wanted = folderPath.trim();
    const wantedName = name.trim();
    setFolderProblem(null);
    if (!wanted || !wantedName || (wanted === savedPath && wantedName === savedName)) return;
    let isCurrent = true;
    const timer = setTimeout(() => {
      checkWorkspaceFolder(wanted, workspaceId, wantedName)
        .then((problem) => {
          if (isCurrent) setFolderProblem(problem);
        })
        .catch(() => {});
    }, FOLDER_CHECK_DELAY_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [folderPath, name, savedPath, savedName, workspaceId]);
  const pathError = errors.path ?? folderProblem;

  const Actions = embed ? InlineActions : FormActions;
  const applyLoaded = (workspace: Workspace) => {
    setName(workspace.name);
    setFolderPath(workspace.path);
    setDisabledTools(workspace.disabledTools);
    setHasTerminalTab(workspace.hasTerminalTab);
    setHasGitTab(workspace.hasGitTab);
    setVoice(workspace.voice ? { isOn: true, ...workspace.voice } : EMPTY_VOICE_DRAFT);
    setQuickChatModelId(workspace.quickChatModelId ?? '');
  };
  // Embedded, Cancel puts the saved values back instead of leaving the page.
  const cancel = () => {
    if (!embed) return navigate(backTo);
    if (loaded) applyLoaded(loaded);
    setErrors({});
  };

  // Embedded: tell the host when the form differs from the saved workspace.
  const onDirtyChange = useRef(embed?.onDirtyChange);
  onDirtyChange.current = embed?.onDirtyChange;
  const isDirty =
    loaded !== null &&
    JSON.stringify([
      name,
      folderPath,
      disabledTools,
      hasTerminalTab,
      hasGitTab,
      voice,
      quickChatModelId,
    ]) !==
      JSON.stringify([
        loaded.name,
        loaded.path,
        loaded.disabledTools,
        loaded.hasTerminalTab,
        loaded.hasGitTab,
        loaded.voice ? { isOn: true, ...loaded.voice } : EMPTY_VOICE_DRAFT,
        loaded.quickChatModelId ?? '',
      ]);
  useEffect(() => {
    onDirtyChange.current?.(isDirty);
  }, [isDirty]);
  // Saved elsewhere (e.g. by the agent from a chat): show the new values, unless the form has
  // unsaved changes of its own.
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  useEffect(() => {
    if (!workspaceId) return;
    let isCurrent = true;
    const unsubscribe = onWorkspaceSaved(() => {
      if (isDirtyRef.current) return;
      fetchWorkspace(workspaceId)
        .then((workspace) => {
          if (!isCurrent || isDirtyRef.current) return;
          setLoaded(workspace);
          setName(workspace.name);
          setFolderPath(workspace.path);
          setDisabledTools(workspace.disabledTools);
          setHasTerminalTab(workspace.hasTerminalTab);
          setHasGitTab(workspace.hasGitTab);
          setVoice(workspace.voice ? { isOn: true, ...workspace.voice } : EMPTY_VOICE_DRAFT);
          setQuickChatModelId(workspace.quickChatModelId ?? '');
        })
        .catch(() => {});
    });
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [workspaceId]);

  const save = async (write: () => Promise<Workspace>, message: string) => {
    setErrors({});
    setIsSaving(true);
    try {
      const workspace = await write();
      toast(message);
      announceWorkspaceSaved();
      if (embed) {
        setLoaded(workspace);
        setIsSaving(false);
      } else navigate(isEdit ? backTo : `/workspaces/${workspace.id}`);
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't save the workspace."), 'error');
      setIsSaving(false);
    }
  };

  const showErrors = (next: FieldErrors) => {
    setErrors(next);
    const errorTab = tabWithError(next);
    if (errorTab) setTab(errorTab);
  };

  /** Arrow keys move between the tabs (up/down in the side column, left/right on phones). */
  const moveTab = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const index = TABS.findIndex((item) => item.id === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length];
    if (!next) return;
    setTab(next.id);
    document.getElementById(`workspace-tab-${next.id}`)?.focus();
  };
  const panelProps = (id: FormTab) => ({
    id: `workspace-panel-${id}`,
    role: 'tabpanel',
    'aria-labelledby': `workspace-tab-${id}`,
    hidden: tab !== id,
    // `hidden` alone loses to the `flex` class, so the class hides it too. Hidden tabs stay
    // mounted, so what's typed in them is kept.
    className: tab === id ? 'flex flex-col gap-4' : 'hidden',
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (folderProblem) return showErrors({ path: folderProblem });
    // Off saves null; on needs a server and a transcription model (checked by the schema).
    const voicePayload = voice.isOn
      ? {
          modelId: voice.modelId,
          transcriptionModel: voice.transcriptionModel,
          language: voice.language,
          speechModel: voice.speechModel,
          speechVoice: voice.speechVoice,
        }
      : null;
    if (voice.isOn && !voice.modelId) {
      return showErrors({ modelId: 'Pick the server that turns speech into text.' });
    }
    if (workspaceId) {
      const parsed = workspaceUpdateSchema.safeParse({
        name,
        path: folderPath,
        // Planning is chosen in Agent settings; clear any older per-workspace override.
        planning: 'default',
        disabledTools,
        hasTerminalTab,
        hasGitTab,
        voice: voicePayload,
        quickChatModelId: quickChatModelId || null,
      });
      if (!parsed.success) return showErrors(toFieldErrors(parsed.error.issues));
      void save(() => updateWorkspace(workspaceId, parsed.data), 'Workspace saved');
    } else {
      const parsed = workspaceInputSchema.safeParse({
        name,
        path: folderPath,
        disabledTools,
        hasTerminalTab,
        hasGitTab,
        voice: voicePayload,
        quickChatModelId: quickChatModelId || null,
      });
      if (!parsed.success) return showErrors(toFieldErrors(parsed.error.issues));
      void save(() => createWorkspace(parsed.data), 'Workspace created');
    }
  };

  const confirmDelete = async () => {
    if (!workspaceId) return;
    setIsDeleting(true);
    try {
      const { filesKeptAt } = await deleteWorkspace(workspaceId);
      toast(`Workspace deleted. Its files are still in ${filesKeptAt}.`);
      navigate('/', { replace: true });
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete the workspace."), 'error');
      setIsDeleting(false);
      setIsDeleteOpen(false);
    }
  };

  const cancelDelete = useCallback(() => setIsDeleteOpen(false), []);
  const closePicker = useCallback(() => setIsPickerOpen(false), []);
  // Browse: the system's own folder window; the in-app browser only where there is none.
  const [isChoosing, setIsChoosing] = useState(false);
  const browse = () => {
    setIsChoosing(true);
    pickFolderWithSystemDialog(folderPath.trim() || undefined)
      .then(({ path: picked, isSupported }) => {
        if (!isSupported) setIsPickerOpen(true);
        else if (picked) pickFolder(picked);
      })
      .catch((cause: unknown) => {
        toast(errorMessage(cause, "Couldn't open the folder window."), 'error');
        setIsPickerOpen(true);
      })
      .finally(() => setIsChoosing(false));
  };
  const pickFolder = useCallback((picked: string) => {
    setFolderPath(picked);
    setErrors((current) => ({ ...current, path: undefined }));
    setIsPickerOpen(false);
  }, []);
  const isFolderChanged = loaded !== null && folderPath.trim() !== loaded.path;
  const defaultModel = models.data?.find((model) => model.isDefault) ?? null;
  const isQuickChatModelMissing =
    quickChatModelId !== '' &&
    models.data !== undefined &&
    models.data !== null &&
    !models.data.some((model) => model.id === quickChatModelId);

  const heroName = name.trim() || (isEdit ? (loaded?.name ?? 'Workspace') : 'New workspace');
  const toolsOn = TOOL_GROUPS.length - disabledTools.length;
  const tabsOn = Number(hasTerminalTab) + Number(hasGitTab);

  return (
    <div className="w-full">
      {isLoading ? (
        <PageLoader />
      ) : (
        <>
          {/* Who this is: the workspace's face, name and folder, with what it has turned on. */}
          <HeroCard
            className="mb-5 animate-rise"
            icon={
              <EntityAvatar
                name={heroName}
                color={entityColor(workspaceId ?? (name.trim() || 'workspace'))}
                size="lg"
                className="!h-12 !w-12"
              />
            }
            eyebrow={isEdit ? 'Workspace' : 'New workspace'}
            title={<span className="break-words">{heroName}</span>}
            description={
              folderPath.trim() ? (
                <span
                  className="block truncate font-mono text-[12px] text-ink-2"
                  title={folderPath.trim()}
                >
                  {folderPath.trim()}
                </span>
              ) : (
                'Pick a folder for the agent to work in.'
              )
            }
            status={
              !isEdit ? (
                <StatusPill tone="accent">Not created yet</StatusPill>
              ) : isDirty ? (
                <StatusPill tone="warning">Unsaved changes</StatusPill>
              ) : (
                <StatusPill tone="success">Saved</StatusPill>
              )
            }
            footer={
              <ul aria-label="Turned on" className="flex flex-wrap gap-1.5">
                <Chip as="li" size="sm" variant="muted" icon={<WrenchIcon size={11} />}>
                  {toolsOn} of {TOOL_GROUPS.length} tool groups
                </Chip>
                <Chip
                  as="li"
                  size="sm"
                  variant={voice.isOn ? 'tinted' : 'struck'}
                  icon={<MicIcon size={11} />}
                  srLabel={voice.isOn ? undefined : '(off)'}
                >
                  Voice
                </Chip>
                <Chip as="li" size="sm" variant="muted" icon={<PanelIcon size={11} />}>
                  {tabsOn === 0 ? 'No extra tabs' : `${tabsOn} extra tab${tabsOn === 1 ? '' : 's'}`}
                </Chip>
                {isFolderChanged && (
                  <Chip as="li" size="sm" variant="warning" icon={<FolderIcon size={11} />}>
                    Folder moves on save
                  </Chip>
                )}
              </ul>
            }
          />

          <form
            id="workspace-form"
            noValidate
            onSubmit={submit}
            className="flex flex-col gap-4 md:flex-row md:gap-6"
          >
            {/* Vertical tabs beside the form; a row above it on phones. */}
            <div
              role="tablist"
              aria-label="Workspace settings"
              aria-orientation="vertical"
              onKeyDown={moveTab}
              className="-mx-1 flex shrink-0 gap-1 overflow-x-auto pb-1 md:sticky md:top-0 md:mx-0 md:w-44 md:flex-col md:self-start md:overflow-visible md:pb-0"
            >
              {TABS.map((item) => {
                const isActive = tab === item.id;
                const hasError = tabWithError(errors) === item.id;
                return (
                  <button
                    key={item.id}
                    id={`workspace-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={`workspace-panel-${item.id}`}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => setTab(item.id)}
                    className={`flex h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 text-left text-[13px] transition-colors ${
                      isActive
                        ? 'bg-accent-soft font-semibold text-ink'
                        : 'font-medium text-ink-2 hover:bg-subtle hover:text-ink'
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`grid h-6 w-6 place-items-center rounded-lg transition-colors ${
                        isActive ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink-3'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="flex-1">{item.label}</span>
                    {hasError && (
                      <span
                        aria-label="has an error"
                        className="h-1.5 w-1.5 rounded-full bg-danger"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="min-w-0 flex-1">
              <div {...panelProps('general')}>
                <Fieldset
                  legend="Identity"
                  icon={<FolderIcon size={12} />}
                  description="Its name, and the folder the agent works in."
                >
                  <Field
                    id="workspace-name"
                    label="Name"
                    hint="Shown in the sidebar and the switcher."
                  >
                    <input
                      id="workspace-name"
                      value={name}
                      autoFocus
                      autoComplete="off"
                      maxLength={LIMITS.workspaceName}
                      placeholder="e.g. English tutor"
                      aria-invalid={errors.name ? true : undefined}
                      aria-describedby={errors.name ? 'workspace-name-error' : undefined}
                      onChange={(event) => setName(event.target.value)}
                      className={`${FIELD_INPUT} ${errors.name ? INPUT_ERROR : INPUT_OK}`}
                    />
                    {errors.name && (
                      <p id="workspace-name-error" role="alert" className={ERROR}>
                        {errors.name}
                      </p>
                    )}
                  </Field>

                  <Field
                    id="workspace-path"
                    label="Folder"
                    hint="Where the agent's file tools work."
                  >
                    <div className="flex items-start gap-2">
                      <input
                        id="workspace-path"
                        value={folderPath}
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={LIMITS.folderPath}
                        placeholder="/Users/you/projects/my-app"
                        aria-invalid={pathError ? true : undefined}
                        aria-describedby={
                          pathError
                            ? 'workspace-path-error workspace-path-hint'
                            : 'workspace-path-hint'
                        }
                        onChange={(event) => {
                          setFolderPath(event.target.value);
                          setErrors((current) => ({ ...current, path: undefined }));
                        }}
                        className={`${FIELD_INPUT} min-w-0 flex-1 font-mono text-[13px] ${
                          pathError ? INPUT_ERROR : INPUT_OK
                        }`}
                      />
                      <Button
                        className="h-[38px] shrink-0"
                        onClick={browse}
                        disabled={isChoosing}
                        title={isChoosing ? 'Choose a folder in the window that opened' : undefined}
                      >
                        {isChoosing ? <Spinner size={13} /> : <FolderPlusIcon />}
                        {isChoosing ? 'Choosing…' : 'Browse…'}
                      </Button>
                    </div>
                    {pathError && (
                      <p id="workspace-path-error" role="alert" className={ERROR}>
                        {pathError}
                      </p>
                    )}
                    <p
                      id="workspace-path-hint"
                      className={`mt-2 text-[12px] leading-relaxed ${
                        isFolderChanged
                          ? 'rounded-lg border border-warn-line bg-warn-bg px-2.5 py-1.5 text-warn'
                          : 'text-ink-3'
                      }`}
                    >
                      {isFolderChanged ? (
                        'Chats, memories and instructions move to the new folder with it, and the agent works there from now on.'
                      ) : (
                        <>
                          An existing project, or a new folder created for you; other workspaces can
                          use it too. The agent can read and change anything inside it, asking
                          before each change. Its chats and memories are kept in{' '}
                          <span className="font-mono text-[12px]">
                            .code-ai/{workspaceSlug(name.trim() || 'workspace')}/
                          </span>{' '}
                          there, named after the workspace.
                        </>
                      )}
                    </p>
                  </Field>
                </Fieldset>

                <Fieldset legend="Quick chat" icon={<ChatIcon size={12} />}>
                  <Field
                    id="workspace-quick-chat-model"
                    label="Model"
                    hint="The model the quick chat button (bottom right) talks to while this workspace is open."
                  >
                    <select
                      id="workspace-quick-chat-model"
                      value={quickChatModelId}
                      onChange={(event) => setQuickChatModelId(event.target.value)}
                      className={`${FIELD_INPUT} ${INPUT_OK} pr-8`}
                    >
                      <option value="">
                        {models.isLoading
                          ? 'Loading models…'
                          : `Default model${defaultModel ? ` (${defaultModel.name})` : ''}`}
                      </option>
                      <ModelOptions
                        models={models.data}
                        category="chat"
                        selectedId={quickChatModelId}
                      />
                      {isQuickChatModelMissing && (
                        <option value={quickChatModelId}>Deleted model (uses the default)</option>
                      )}
                    </select>
                  </Field>
                </Fieldset>

                {isEdit && (
                  <Fieldset legend="Danger zone" icon={<TrashIcon size={12} />}>
                    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h2 className="text-[13px] font-semibold text-ink">
                          Delete this workspace
                        </h2>
                        <p className="mt-0.5 text-[12px] leading-snug text-ink-3">
                          Removes its chats, memories and instructions. The other files in its
                          folder stay where they are.
                        </p>
                      </div>
                      <Button
                        variant="danger-outline"
                        className="shrink-0 self-start sm:self-auto"
                        onClick={() => setIsDeleteOpen(true)}
                        disabled={!loaded || isSaving}
                      >
                        <TrashIcon /> Delete workspace
                      </Button>
                    </div>
                  </Fieldset>
                )}
              </div>

              <div {...panelProps('agent')}>
                <Fieldset
                  legend="Tools"
                  icon={<WrenchIcon size={12} />}
                  description="Turn off what this workspace doesn't need: every message gets smaller. Asking you a question is always on; attachment, skill and MCP tools come when needed."
                  aside={
                    <StatusPill
                      tone={toolsOn === TOOL_GROUPS.length ? 'success' : 'neutral'}
                      size="sm"
                    >
                      {toolsOn} of {TOOL_GROUPS.length} on
                    </StatusPill>
                  }
                >
                  <div id="workspace-tools" role="group" aria-label="Tools">
                    <ToolGroupSwitches disabled={disabledTools} onChange={setDisabledTools} />
                  </div>
                </Fieldset>

                <Fieldset
                  legend="Tabs beside the chat"
                  icon={<PanelIcon size={12} />}
                  description="Extra tabs next to the chat. Chat and Notes always show."
                >
                  <div id="workspace-panel-tabs" role="group" aria-label="Tabs beside the chat">
                    <PanelTabSwitches
                      tabs={[
                        {
                          label: 'Terminal',
                          detail: 'A shell in the workspace folder',
                          icon: <TerminalIcon size={15} />,
                          isOn: hasTerminalTab,
                          onChange: setHasTerminalTab,
                        },
                        {
                          label: 'Git diff',
                          detail: 'What changed since the last commit',
                          icon: <GitDiffIcon size={15} />,
                          isOn: hasGitTab,
                          onChange: setHasGitTab,
                        },
                      ]}
                    />
                  </div>
                </Fieldset>
              </div>

              <div {...panelProps('voice')}>
                <Fieldset
                  legend="Voice"
                  icon={<MicIcon size={12} />}
                  aside={
                    <StatusPill tone={voice.isOn ? 'success' : 'neutral'} size="sm">
                      {voice.isOn ? 'On' : 'Off'}
                    </StatusPill>
                  }
                >
                  <div className="px-5 py-4">
                    <VoiceSettings
                      value={voice}
                      onChange={changeVoice}
                      errors={{
                        modelId: errors.modelId,
                        transcriptionModel: errors.transcriptionModel,
                        language: errors.language,
                        speechModel: errors.speechModel,
                        speechVoice: errors.speechVoice,
                      }}
                    />
                  </div>
                </Fieldset>
              </div>
            </div>
          </form>
        </>
      )}

      <Actions>
        <Button onClick={cancel}>{embed ? 'Revert' : 'Cancel'}</Button>
        <Button
          variant="primary"
          type="submit"
          form="workspace-form"
          disabled={isSaving || isLoading}
        >
          {isSaving && <Spinner size={13} />}
          {isSaving ? 'Saving…' : isEdit ? 'Save' : 'Create'}
        </Button>
      </Actions>

      {isPickerOpen && (
        <FolderPicker startAt={folderPath.trim()} onPick={pickFolder} onClose={closePicker} />
      )}

      {isEdit && (
        <ConfirmDeleteDialog
          open={isDeleteOpen}
          title="Delete this workspace?"
          message={
            <>
              All chats, memories and instructions of{' '}
              <strong className="text-ink">{loaded?.name}</strong> are deleted (its{' '}
              <code className="font-mono text-[12px]">
                .code-ai/{workspaceSlug(loaded?.name ?? '')}
              </code>{' '}
              folder). Its other files, and other workspaces using the folder, stay in{' '}
              <code className="font-mono text-[12px]">{loaded?.path}</code>.
            </>
          }
          busy={isDeleting}
          onCancel={cancelDelete}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}
