import { useCallback, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  DEFAULT_CONTEXT_WINDOW,
  MODEL_CATEGORIES,
  type ModelCategory,
  type ModelProfile,
} from '@app/shared';
import { Button } from '../../components/Button';
import { ConfirmDeleteDialog } from '../../components/ConfirmDeleteDialog';
import { PageLoader } from '../../components/PageLoader';
import { Spinner } from '../../components/Spinner';
import {
  Chip,
  DetailPane,
  DetailRow,
  DetailRows,
  EmptyState,
  EntityAvatar,
  EntityList,
  EntityRow,
  HeroCard,
  MetaDot,
  SectionLabel,
  SplitView,
  StatusPill,
  Surface,
} from '../../components/ui';
import { TopbarActions, usePageHeader } from '../../layout/pageHeader';
import { errorMessage } from '../../lib/api';
import {
  BrainIcon,
  CheckIcon,
  ClockIcon,
  EditIcon,
  GlobeIcon,
  ImageIcon,
  PlusIcon,
  ShieldIcon,
  SparkIcon,
  TrashIcon,
} from '../../lib/icons';
import { fromPath } from '../../lib/routerState';
import { useToast } from '../../lib/toast';
import { SettingsTabs } from '../settings/SettingsTabs';
import { deleteModel, makeDefaultModel } from './api';
import { CATEGORY_INFO } from './categories';
import { providerName, serverLabel, tokenLabel } from './servers';
import { useElementWidth } from '../agents/useElementWidth';
import { useModels } from './useModels';
import { APP_NAME } from '../../lib/brand';

const LIST_PATH = '/settings/models';
/** From this width of the page the list and the picked model sit side by side. */
const SPLIT_WIDTH = 760;

/**
 * `/settings/models`: every model the agent can run on, for all workspaces. The chat's
 * composer picks one per message; the default is used when none is picked (and by the CLI).
 */
export function ModelsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const models = useModels();
  const [pendingDefault, setPendingDefault] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const isSplit = useElementWidth(page) >= SPLIT_WIDTH;
  const [toDelete, setToDelete] = useState<ModelProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const backTo = fromPath(location.state) ?? '/';

  usePageHeader({
    title: 'Settings',
    subtitle:
      'The models the app uses, in every workspace: chat models run the agent, voice models handle speech, image models look at images.',
    breadcrumbs: [{ label: APP_NAME, to: backTo }, { label: 'Settings' }],
  });

  const addModel = (category: ModelCategory = 'chat') =>
    navigate(`${LIST_PATH}/new${category === 'chat' ? '' : `?category=${category}`}`, {
      state: { from: LIST_PATH },
    });

  const makeDefault = async (model: ModelProfile) => {
    setPendingDefault(model.id);
    try {
      await makeDefaultModel(model.id);
      toast(`${model.name} is now the default`);
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't change the default model."), 'error');
    } finally {
      setPendingDefault(null);
    }
  };

  const cancelDelete = useCallback(() => setToDelete(null), []);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setIsDeleting(true);
    try {
      await deleteModel(toDelete.id);
      toast('Model deleted');
      setToDelete(null);
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete the model."), 'error');
      setToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const editModel = (model: ModelProfile) =>
    navigate(`${LIST_PATH}/${model.id}/edit`, { state: { from: LIST_PATH } });

  const list = models.data;
  const defaultModel = list?.find((model) => model.isDefault && model.category === 'chat');
  const ordered = list
    ? MODEL_CATEGORIES.flatMap((category) => list.filter((model) => model.category === category))
    : [];
  // The picked model while it's still listed; otherwise the first one (side by side only: on a
  // narrow column nothing is open until a row is tapped).
  const current =
    ordered.find((model) => model.id === picked) ??
    (isSplit && picked === null ? ordered[0] : undefined);
  const select = (id: string) => setPicked((now) => (!isSplit && now === id ? '' : id));

  const detail = (model: ModelProfile) => (
    <ModelDetail
      key={model.id}
      model={model}
      isPending={pendingDefault === model.id}
      canMakeDefault={model.category === 'chat' && !model.isDefault && pendingDefault === null}
      onEdit={() => editModel(model)}
      onMakeDefault={() => void makeDefault(model)}
      onDelete={() => setToDelete(model)}
    />
  );

  return (
    <div ref={page} className="w-full">
      <SettingsTabs />
      <TopbarActions>
        <Button variant="primary" onClick={() => addModel()}>
          <PlusIcon /> Add model
        </Button>
      </TopbarActions>

      {!list && models.error ? (
        <Surface role="alert" accentEdge="danger" padding="sm" className="text-[13px]">
          <p className="text-danger">{errorMessage(models.error, "Couldn't load the models.")}</p>
        </Surface>
      ) : !list ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<SparkIcon size={20} />}
          title="No models yet"
          text={`Add the model the agent should run on: OpenAI, OpenRouter, Groq, or a local server like Ollama or LM Studio. Any server that speaks the OpenAI API works, as long as the model supports tool calling.`}
          actions={
            <Button variant="primary" onClick={() => addModel()}>
              <PlusIcon /> Add your first model
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          <HeroCard
            icon={<SparkIcon size={22} />}
            eyebrow="Default model"
            title={defaultModel ? defaultModel.name : 'No default chat model'}
            description={
              defaultModel
                ? `Runs every chat where no model is picked, and the terminal chat (${APP_NAME} CLI).`
                : 'Add a chat model to run the agent. The first one becomes the default.'
            }
            status={
              defaultModel ? (
                <StatusPill tone="accent">Default</StatusPill>
              ) : (
                <StatusPill tone="warning">None set</StatusPill>
              )
            }
            actions={
              defaultModel ? (
                <Button size="sm" variant="soft" onClick={() => editModel(defaultModel)}>
                  <EditIcon size={12} /> Edit
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={() => addModel()}>
                  <PlusIcon size={12} /> Add chat model
                </Button>
              )
            }
            footer={
              defaultModel && (
                <p className="flex flex-wrap items-center gap-x-2 text-ink-3">
                  <EntityAvatar name={providerName(defaultModel)} size="xs" />
                  <span>{providerName(defaultModel)}</span>
                  <MetaDot />
                  <span className="font-mono">{defaultModel.model}</span>
                  <MetaDot />
                  <span>
                    {tokenLabel(defaultModel.contextWindow ?? DEFAULT_CONTEXT_WINDOW)} context
                  </span>
                </p>
              )
            }
          />

          <SplitView
            isSplit={isSplit}
            list={
              <div className="flex min-w-0 flex-col gap-6">
                {MODEL_CATEGORIES.map((category) => {
                  const inCategory = list.filter((model) => model.category === category);
                  const info = CATEGORY_INFO[category];
                  return (
                    <section key={category} aria-labelledby={`models-${category}`}>
                      <SectionLabel
                        id={`models-${category}`}
                        count={inCategory.length}
                        className="mb-1"
                        aside={
                          <Button
                            size="sm"
                            variant="plain"
                            onClick={() => addModel(category)}
                            aria-label={`Add a ${info.label.toLowerCase()} model`}
                          >
                            <PlusIcon size={12} /> Add
                          </Button>
                        }
                      >
                        {info.title}
                      </SectionLabel>
                      <p className="mb-3 max-w-[60ch] text-[12px] leading-snug text-ink-3">
                        {info.detail}
                      </p>
                      {inCategory.length === 0 ? (
                        <EmptyState compact align="start" text={info.empty} />
                      ) : (
                        <EntityList label={info.title}>
                          {inCategory.map((model, index) => {
                            const isSelected = model.id === current?.id;
                            return (
                              <EntityRow
                                key={model.id}
                                index={index}
                                name={providerName(model)}
                                title={model.name}
                                description={
                                  <span className="font-mono text-[11.5px]">{model.model}</span>
                                }
                                chips={<ModelChips model={model} />}
                                trailing={
                                  pendingDefault === model.id ? (
                                    <Spinner size={13} label="Making it the default" />
                                  ) : model.isDefault ? (
                                    <StatusPill size="sm" tone="accent">
                                      Default
                                    </StatusPill>
                                  ) : undefined
                                }
                                selected={isSelected}
                                expanded={isSplit ? undefined : isSelected}
                                onSelect={() => select(model.id)}
                              >
                                {!isSplit && isSelected ? detail(model) : null}
                              </EntityRow>
                            );
                          })}
                        </EntityList>
                      )}
                    </section>
                  );
                })}
              </div>
            }
            detail={
              current ? (
                detail(current)
              ) : (
                <EmptyState compact align="center" text="Pick a model to see its details." />
              )
            }
          />
        </div>
      )}

      <ConfirmDeleteDialog
        open={toDelete !== null}
        title="Delete this model?"
        message={
          <>
            <strong className="text-ink">{toDelete?.name}</strong> and its saved API key are
            removed. Chats keep their history.
            {toDelete?.isDefault && ' The oldest remaining chat model becomes the default.'}
          </>
        }
        busy={isDeleting}
        onCancel={cancelDelete}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

/** What a model can do, as small chips under its row. */
function ModelChips({ model }: { model: ModelProfile }) {
  const needsKey = !model.hasApiKey && model.baseUrl === null;
  return (
    <>
      {model.category === 'chat' && model.supportsReasoning && (
        <Chip size="sm" icon={<BrainIcon size={11} />}>
          Reasoning
        </Chip>
      )}
      {model.category === 'chat' &&
        (model.supportsImages ? (
          <Chip size="sm" icon={<ImageIcon size={11} />}>
            Images
          </Chip>
        ) : (
          <Chip size="sm" variant="muted">
            Text only
          </Chip>
        ))}
      {model.category !== 'voice' && (
        <Chip size="sm" variant="muted" className="tabular-nums">
          {tokenLabel(model.contextWindow ?? DEFAULT_CONTEXT_WINDOW)}
        </Chip>
      )}
      {model.hasApiKey ? (
        <Chip size="sm" variant="muted" icon={<ShieldIcon size={11} />}>
          Key set
        </Chip>
      ) : (
        needsKey && (
          <Chip size="sm" variant="warning">
            No API key
          </Chip>
        )
      )}
    </>
  );
}

/** One model's profile: who serves it, its limits and what it can do, with Edit and Delete. */
function ModelDetail({
  model,
  isPending,
  canMakeDefault,
  onEdit,
  onMakeDefault,
  onDelete,
}: {
  model: ModelProfile;
  isPending: boolean;
  canMakeDefault: boolean;
  onEdit: () => void;
  onMakeDefault: () => void;
  onDelete: () => void;
}) {
  const provider = providerName(model);
  const isVoice = model.category === 'voice';
  const capabilities = [
    model.category === 'chat' && model.supportsReasoning ? 'Reasoning effort' : null,
    model.category === 'image' || model.supportsImages ? 'Reads images' : 'Text only',
  ].filter((item): item is string => item !== null);
  return (
    <DetailPane
      name={provider}
      title={model.name}
      meta={
        <>
          <span className="font-mono">{model.model}</span>
          <MetaDot />
          <span>{CATEGORY_INFO[model.category].label}</span>
        </>
      }
      badges={
        model.isDefault ? (
          <StatusPill size="sm" tone="accent">
            Default
          </StatusPill>
        ) : undefined
      }
      actions={
        <>
          <Button size="sm" variant="primary" onClick={onEdit} aria-label={`Edit ${model.name}`}>
            <EditIcon size={12} /> Edit
          </Button>
          {canMakeDefault && (
            <Button size="sm" variant="soft" onClick={onMakeDefault}>
              <CheckIcon size={12} /> Make default
            </Button>
          )}
          {isPending && <Spinner size={13} label="Making it the default" />}
          <Button
            size="sm"
            variant="danger-ghost"
            onClick={onDelete}
            aria-label={`Delete ${model.name}`}
            title="Delete"
          >
            <TrashIcon size={12} />
          </Button>
        </>
      }
    >
      <DetailRows>
        <DetailRow icon={<GlobeIcon size={12} />} label="Server">
          <span className="font-mono text-[12.5px] text-ink [overflow-wrap:anywhere]">
            {serverLabel(model)}
          </span>
          <span className="ml-2 text-[12px] text-ink-3">{provider}</span>
        </DetailRow>
        <DetailRow icon={<ShieldIcon size={12} />} label="API key">
          <span className="text-[13px] text-ink">
            {model.hasApiKey ? 'Saved (never shown)' : 'None'}
          </span>
        </DetailRow>
        {!isVoice && (
          <>
            <DetailRow icon={<ClockIcon size={12} />} label="Max tokens">
              <span className="text-[13px] tabular-nums text-ink">
                {model.maxTokens === null ? 'Server default' : model.maxTokens.toLocaleString('en')}
              </span>
            </DetailRow>
            <DetailRow icon={<SparkIcon size={12} />} label="Context">
              <span className="text-[13px] tabular-nums text-ink">
                {(model.contextWindow ?? DEFAULT_CONTEXT_WINDOW).toLocaleString('en')} tokens
                {model.contextWindow === null && <span className="text-ink-3"> (default)</span>}
              </span>
            </DetailRow>
            <DetailRow icon={<BrainIcon size={12} />} label="Capabilities">
              <span className="flex flex-wrap gap-1.5">
                {capabilities.map((item) => (
                  <Chip key={item} size="sm" variant={item === 'Text only' ? 'muted' : 'tinted'}>
                    {item}
                  </Chip>
                ))}
              </span>
            </DetailRow>
          </>
        )}
      </DetailRows>
    </DetailPane>
  );
}
