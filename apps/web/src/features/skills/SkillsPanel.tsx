import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { SKILL_LIMITS, SKILL_MAIN_FILE, formatBytes, type Skill } from '@app/shared';
import { Button } from '../../components/Button';
import { ConfirmDeleteDialog } from '../../components/ConfirmDeleteDialog';
import { IconButton } from '../../components/IconButton';
import { Markdown } from '../../components/Markdown';
import { Spinner } from '../../components/Spinner';
import {
  Chip,
  ChipList,
  DetailBlock,
  DetailPane,
  DetailRow,
  DetailRows,
  EmptyState,
  EntityList,
  EntityRow,
  HeroCard,
  IconTile,
  MetaDot,
  PageHeader,
  SectionLabel,
  SplitView,
  StatusPill,
  Surface,
} from '../../components/ui';
import { ApiError, errorMessage } from '../../lib/api';
import { plural, timeAgo } from '../../lib/format';
import {
  EditIcon,
  FileIcon,
  FolderIcon,
  InfoIcon,
  PlusIcon,
  SkillIcon,
  TrashIcon,
} from '../../lib/icons';
import { useToast } from '../../lib/toast';
import type { AsyncResource } from '../../lib/useAsync';
import { PanelMessage } from '../panel/PanelMessage';
import { useElementWidth } from '../agents/useElementWidth';
import { SearchBox, SectionNote, SectionPage, matches } from '../customize/SectionLayout';
import { deleteSkill, uploadSkill, type PickedSkillFile } from './api';
import { useSkillDialog } from './SkillDialogProvider';

/** From this width of the page the list and the picked skill sit side by side. */
const SPLIT_WIDTH = 760;

/** Ideas for a first skill, shown when the workspace has none. */
const IDEAS = [
  'Fix a Jira ticket end to end',
  'Review a pull request',
  'Write release notes',
  'Add a database migration',
];

/** Hidden files and folders (.DS_Store, .git) never belong to a skill: left out before sending. */
const isHiddenPath = (path: string) => path.split('/').some((part) => part.startsWith('.'));

/** The picked folder's files, each with its path inside the folder; or what's wrong with them. */
function pickedFiles(list: FileList): PickedSkillFile[] | string {
  const files = Array.from(list)
    .map((file) => ({ path: file.webkitRelativePath || file.name, file }))
    .filter(({ path }) => !isHiddenPath(path));
  if (!files.length) return 'That folder is empty.';
  const hasMain = files.some(({ path }) => {
    const parts = path.split('/');
    return parts[parts.length - 1] === SKILL_MAIN_FILE && parts.length <= 2;
  });
  if (!hasMain) {
    return `Pick a skill folder: one with a ${SKILL_MAIN_FILE} at its top.`;
  }
  if (files.length > SKILL_LIMITS.fileCount) {
    return `A skill can have at most ${SKILL_LIMITS.fileCount} files; that folder has ${files.length}.`;
  }
  const total = files.reduce((sum, { file }) => sum + file.size, 0);
  if (total > SKILL_LIMITS.totalBytes) {
    return `That folder is ${formatBytes(total)}; a skill can be at most ${formatBytes(SKILL_LIMITS.totalBytes)}.`;
  }
  return files;
}

/**
 * The Skills page (Customize tab): the workspace's skills, each a name and when to use it. The agent picks
 * the ones a task needs; the composer's Skills button adds them to a message by hand.
 * Created and edited in a popup (SkillDialog).
 */
export function SkillsPanel({
  workspaceId,
  skills,
}: {
  workspaceId: string;
  skills: AsyncResource<Skill[]>;
}) {
  const toast = useToast();
  const { openSkill } = useSkillDialog();
  const [pending, setPending] = useState<Skill | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const list = skills.data ?? [];
  const page = useRef<HTMLDivElement>(null);
  const isSplit = useElementWidth(page) >= SPLIT_WIDTH;
  const [selected, setSelected] = useState<string | null>(null);

  const confirm = async () => {
    if (!pending) return;
    setIsDeleting(true);
    try {
      await deleteSkill(workspaceId, pending.name);
      skills.setData((current) => current?.filter((skill) => skill.name !== pending.name) ?? null);
      toast('Skill deleted');
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete the skill."), 'error');
    } finally {
      setIsDeleting(false);
      setPending(null);
    }
  };
  const cancel = useCallback(() => setPending(null), []);

  // Upload a skill folder. `clash`: the files waiting for "Replace?" when the name is taken.
  const folderInput = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [clash, setClash] = useState<{ files: PickedSkillFile[]; message: string } | null>(null);
  useEffect(() => {
    // Not in React's attribute types: lets the file picker choose a folder.
    folderInput.current?.setAttribute('webkitdirectory', '');
  }, []);

  const upload = async (files: PickedSkillFile[], replace: boolean) => {
    setIsUploading(true);
    try {
      const skill = await uploadSkill(workspaceId, files, { replace });
      skills.setData((current) =>
        [...(current ?? []).filter((s) => s.name !== skill.name), skill].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      setClash(null);
      toast(replace ? `Skill "${skill.name}" replaced` : `Skill "${skill.name}" uploaded`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409 && !replace) {
        setClash({ files, message: cause.message });
      } else {
        setClash(null);
        toast(errorMessage(cause, "Couldn't upload the skill."), 'error');
      }
    } finally {
      setIsUploading(false);
    }
  };

  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const checked = input.files ? pickedFiles(input.files) : 'Pick a skill folder.';
    input.value = ''; // so picking the same folder again still fires
    if (typeof checked === 'string') toast(checked, 'warning');
    else void upload(checked, false);
  };
  const cancelClash = useCallback(() => setClash(null), []);

  const shown = list.filter((skill) => matches(query, skill.name, skill.description));
  const openFolder = () => folderInput.current?.click();
  const uploadButton = (
    <Button
      onClick={openFolder}
      disabled={isUploading}
      title={`Upload a skill folder: ${SKILL_MAIN_FILE} plus the files it uses`}
    >
      {isUploading ? <Spinner size={12} /> : <FolderIcon size={13} />} Upload folder
    </Button>
  );
  const newButton = (
    <Button variant="primary" onClick={() => openSkill(null)}>
      <PlusIcon size={12} /> New skill
    </Button>
  );

  // The picked skill while it's still shown; otherwise the first (side by side only: on a
  // narrow column nothing is open until a row is tapped).
  const current =
    shown.find((skill) => skill.name === selected) ??
    (isSplit && selected === null ? shown[0] : undefined);
  const select = (name: string) => setSelected((now) => (!isSplit && now === name ? '' : name));
  const missing = list.filter((skill) => !skill.description).length;
  const fileCount = list.reduce((sum, skill) => sum + (skill.files?.length ?? 0), 0);

  const detail = (skill: Skill) => (
    <SkillDetail
      key={skill.name}
      skill={skill}
      onEdit={() => openSkill(skill.name)}
      onDelete={() => setPending(skill)}
    />
  );

  return (
    <SectionPage>
      <div ref={page}>
        <PageHeader
          eyebrowIcon={<SkillIcon size={12} />}
          eyebrow="Know-how"
          title="Skills"
          description="Reusable know-how for tasks you repeat. The agent sees each skill's name and description and loads the ones a task needs; you can also add one to a message from the composer."
          actions={
            <>
              {uploadButton}
              {newButton}
            </>
          }
        />
        <input
          ref={folderInput}
          type="file"
          multiple
          hidden
          aria-hidden="true"
          tabIndex={-1}
          onChange={picked}
        />

        {!skills.data ? (
          <PanelMessage isLoading={skills.isLoading} error={skills.error} onRetry={skills.reload} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={<SkillIcon size={20} />}
            title="No skills yet"
            text={
              <>
                Write one for a task you repeat, or upload a skill folder ({SKILL_MAIN_FILE} plus
                the references or templates it uses). The skill editor can draft the instructions
                with AI.
              </>
            }
            actions={
              <>
                <Button size="sm" variant="primary" onClick={() => openSkill(null)}>
                  <PlusIcon size={11} /> Write a skill
                </Button>
                <Button size="sm" onClick={openFolder} disabled={isUploading}>
                  <FolderIcon size={11} /> Upload a folder
                </Button>
              </>
            }
          >
            <p className="mb-2 text-[11.5px] font-bold uppercase tracking-[0.1em] text-ink-3">
              Ideas to start with
            </p>
            <div className="flex flex-wrap gap-2">
              {IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => openSkill(null)}
                  title="Open a new skill"
                  className="rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] font-medium text-ink-2 transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {idea}
                </button>
              ))}
            </div>
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-5">
            <HeroCard
              icon={<SkillIcon size={22} />}
              eyebrow="This workspace"
              title={`${plural(list.length, 'skill')} the agent can load`}
              description={
                missing > 0
                  ? 'Skills without a description are never picked: the agent decides by the description.'
                  : 'The agent reads every description and loads a skill when a task fits it.'
              }
              status={
                missing > 0 ? (
                  <StatusPill tone="warning">{missing} need a description</StatusPill>
                ) : (
                  <StatusPill tone="success">Ready</StatusPill>
                )
              }
              footer={
                <dl className="flex flex-wrap gap-x-5 gap-y-1 text-ink-3">
                  <Stat label="Skills" value={list.length} />
                  <Stat label="Folder skills" value={list.filter((s) => s.files?.length).length} />
                  <Stat label="Extra files" value={fileCount} />
                </dl>
              }
            />

            <section aria-labelledby="skills-list">
              <SectionLabel id="skills-list" count={list.length}>
                Skills
              </SectionLabel>
              {list.length > 6 && (
                <SearchBox
                  value={query}
                  onChange={setQuery}
                  placeholder="Search skills"
                  count={shown.length}
                />
              )}
              {shown.length === 0 ? (
                <EmptyState compact align="center" text="No skills match that search." />
              ) : (
                <SplitView
                  isSplit={isSplit}
                  list={
                    <EntityList label="Skills">
                      {shown.map((skill, index) => {
                        const isSelected = skill.name === current?.name;
                        return (
                          <EntityRow
                            key={skill.name}
                            index={index}
                            name={skill.name}
                            title={<span className="font-mono">{skill.name}</span>}
                            description={
                              <span className="line-clamp-2">
                                {skill.description ||
                                  'No description: the agent won’t know when to use it.'}
                              </span>
                            }
                            avatar={
                              <IconTile size="md" tone={skill.description ? 'soft' : 'warning'}>
                                <SkillIcon size={15} />
                              </IconTile>
                            }
                            chips={<SkillChips skill={skill} />}
                            selected={isSelected}
                            expanded={isSplit ? undefined : isSelected}
                            onSelect={() => select(skill.name)}
                          >
                            {!isSplit && isSelected ? detail(skill) : null}
                          </EntityRow>
                        );
                      })}
                    </EntityList>
                  }
                  detail={
                    current ? (
                      detail(current)
                    ) : (
                      <EmptyState compact align="center" text="Pick a skill to read it." />
                    )
                  }
                />
              )}
            </section>
          </div>
        )}

        <SectionNote>
          Skills belong to this workspace. Upload a skill folder to give the agent its extra files
          too; uploading one with a name that&apos;s taken asks before replacing it.
        </SectionNote>
      </div>

      <ConfirmDeleteDialog
        open={clash !== null}
        title="Replace this skill?"
        message={
          <>
            {clash?.message.replace(/ Pick another name\.$/, '')} Replacing it deletes its
            instructions and files and keeps the uploaded ones.
          </>
        }
        confirmLabel="Replace"
        busyLabel="Replacing…"
        busy={isUploading}
        onCancel={cancelClash}
        onConfirm={() => clash && void upload(clash.files, true)}
      />

      <ConfirmDeleteDialog
        open={pending !== null}
        title="Delete this skill?"
        message={
          <>
            <strong className="font-mono text-ink">{pending?.name}</strong> is deleted from this
            workspace. The agent won&apos;t see it from your next message.
          </>
        }
        busy={isDeleting}
        onCancel={cancel}
        onConfirm={() => void confirm()}
      />
    </SectionPage>
  );
}

/** A skill's chips in the roster: a missing description, and its files. */
function SkillChips({ skill }: { skill: Skill }) {
  const count = skill.files?.length ?? 0;
  return (
    <>
      {!skill.description && (
        <Chip size="sm" variant="warning">
          needs a description
        </Chip>
      )}
      <Chip size="sm" variant={count ? 'tinted' : 'muted'} icon={<FileIcon size={10} />}>
        {count ? `${SKILL_MAIN_FILE} + ${plural(count, 'file')}` : SKILL_MAIN_FILE}
      </Chip>
    </>
  );
}

/** The picked skill: when it's used, its instructions (Markdown) and its files. */
function SkillDetail({
  skill,
  onEdit,
  onDelete,
}: {
  skill: Skill;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const files = skill.files ?? [];
  const body = skill.body.trim();
  return (
    <DetailPane
      title={skill.name}
      avatar={
        <IconTile size="lg" tone={skill.description ? 'solid' : 'warning'}>
          <SkillIcon size={20} />
        </IconTile>
      }
      meta={
        <>
          <span className="font-mono">{SKILL_MAIN_FILE}</span>
          {skill.updatedAt && (
            <>
              <MetaDot />
              <span>edited {timeAgo(skill.updatedAt)}</span>
            </>
          )}
        </>
      }
      badges={<SkillChips skill={skill} />}
      actions={
        <>
          <Button size="sm" variant="primary" onClick={onEdit}>
            <EditIcon size={12} /> Edit
          </Button>
          <IconButton
            onClick={onDelete}
            aria-label={`Delete the skill ${skill.name}`}
            title="Delete this skill"
            className="h-7 w-7 text-danger hover:bg-danger-bg"
          >
            <TrashIcon size={13} />
          </IconButton>
        </>
      }
    >
      <DetailRows>
        <DetailRow icon={<InfoIcon size={12} />} label="When to use">
          {skill.description ? (
            <p className="text-[13px] leading-relaxed text-ink-2">{skill.description}</p>
          ) : (
            <Surface tone="flat" accentEdge="warn" padding="sm" className="text-[12.5px]">
              No description yet, so the agent won&apos;t know when to load this skill. Edit it to
              add one.
            </Surface>
          )}
        </DetailRow>
      </DetailRows>
      <DetailBlock
        icon={<SkillIcon size={12} />}
        label="Instructions"
        aside={`${skill.body.length.toLocaleString('en')} chars`}
      >
        {body ? (
          <Markdown text={body} className="max-h-[420px] overflow-y-auto text-[13px]" />
        ) : (
          <p className="text-[13px] text-ink-3">No instructions yet.</p>
        )}
      </DetailBlock>
      {files.length > 0 && (
        <DetailBlock
          icon={<FolderIcon size={12} />}
          label="Files"
          aside={`${files.length} besides ${SKILL_MAIN_FILE}`}
          contained={false}
        >
          <ChipList label={`Files of ${skill.name}`}>
            {files.map((file) => (
              <Chip
                key={file.path}
                as="li"
                variant="muted"
                icon={<FileIcon size={11} />}
                title={`${file.path} · ${formatBytes(file.size)}`}
              >
                <span className="font-mono">{file.path}</span>
                <span className="ml-1 tabular-nums text-ink-3">{formatBytes(file.size)}</span>
              </Chip>
            ))}
          </ChipList>
        </DetailBlock>
      )}
    </DetailPane>
  );
}

/** One number in the hero's summary line. */
function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <dt>{label}</dt>
      <dd className="font-bold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
