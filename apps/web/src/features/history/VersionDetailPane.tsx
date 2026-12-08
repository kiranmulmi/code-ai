import { useCallback, useState } from 'react';
import type { VersionRestoreResult, VersionSummary } from '@app/shared';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { Spinner } from '../../components/Spinner';
import { DetailBlock, DetailPane, IconTile, MetaDot, StatusPill } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { ClockIcon, RefreshIcon } from '../../lib/icons';
import { useAsync } from '../../lib/useAsync';
import { PanelMessage } from '../panel/PanelMessage';
import { getVersion, restoreVersion } from './api';
import { sectionLabel, sourceLabel } from './versionText';

/** A state as monospace, pre-wrapped text, or a quiet line when there is none. */
function StateText({ text, empty }: { text: string | null; empty: string }) {
  return text === null ? (
    <p className="text-[13px] italic text-ink-3">{empty}</p>
  ) : (
    <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-ink-2">
      {text || '(empty)'}
    </pre>
  );
}

/**
 * The picked version: what it kept ("Earlier version") beside the item as it is now ("Now"), and
 * Restore this version, which asks first.
 */
export function VersionDetailPane({
  workspaceId,
  version,
  onRestored,
}: {
  workspaceId: string;
  version: VersionSummary;
  onRestored: (result: VersionRestoreResult) => void;
}) {
  const load = useCallback(() => getVersion(workspaceId, version.id), [workspaceId, version.id]);
  const detail = useAsync(load);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const closeConfirm = useCallback(() => {
    if (!isRestoring) setIsConfirming(false);
  }, [isRestoring]);

  const restore = async () => {
    setIsRestoring(true);
    setRestoreError(null);
    try {
      const result = await restoreVersion(workspaceId, version.id);
      setIsConfirming(false);
      detail.reload();
      onRestored(result);
    } catch (cause) {
      setRestoreError(errorMessage(cause, "Couldn't restore this version."));
    } finally {
      setIsRestoring(false);
    }
  };

  const data = detail.data;
  return (
    <DetailPane
      title={version.label}
      avatar={
        <IconTile size="lg" tone="soft">
          <ClockIcon size={20} />
        </IconTile>
      }
      meta={
        <>
          <span>{sectionLabel(version.section)}</span>
          <MetaDot />
          <span title={new Date(version.createdAt).toLocaleString()}>
            {timeAgo(version.createdAt)}
          </span>
          {version.chatId && (
            <>
              <MetaDot />
              <span>from chat</span>
            </>
          )}
        </>
      }
      badges={
        <>
          <StatusPill size="sm" tone={version.source === 'restore' ? 'accent' : 'neutral'}>
            {sourceLabel(version.source)}
          </StatusPill>
          {!version.isRestorable && (
            <StatusPill size="sm" tone="warning">
              Can&apos;t be restored
            </StatusPill>
          )}
        </>
      }
      actions={
        <Button
          size="sm"
          variant="primary"
          disabled={!version.isRestorable || isRestoring}
          title={version.isRestorable ? 'Put this version back' : "This change can't be undone"}
          onClick={() => {
            setRestoreError(null);
            setIsConfirming(true);
          }}
        >
          <RefreshIcon size={12} /> Restore this version
        </Button>
      }
    >
      {!data ? (
        <div className="border-t border-line-2 px-5 py-4">
          <PanelMessage isLoading={detail.isLoading} error={detail.error} onRetry={detail.reload} />
        </div>
      ) : (
        <>
          <DetailBlock
            label="Earlier version"
            aside={version.isRestorable ? 'Restores to this' : undefined}
          >
            <StateText text={data.before} empty="Didn't exist — restoring removes it" />
          </DetailBlock>
          <DetailBlock label="Now">
            <StateText text={data.current} empty="Doesn't exist now" />
          </DetailBlock>
        </>
      )}

      {isConfirming && (
        <Modal
          title="Restore this version?"
          icon={<RefreshIcon size={14} />}
          onClose={closeConfirm}
          footer={
            <div className="flex w-full justify-end gap-2">
              <Button onClick={closeConfirm} disabled={isRestoring}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => void restore()} disabled={isRestoring}>
                {isRestoring && <Spinner size={13} />}
                {isRestoring ? 'Restoring…' : 'Restore'}
              </Button>
            </div>
          }
        >
          <div className="px-5 pb-5 pt-2 text-[14px] leading-relaxed text-ink-2">
            <p>
              {data?.before === null
                ? `“${version.label}” added this item; restoring removes it.`
                : `This puts back the earlier version from “${version.label}”.`}{' '}
              What&apos;s there now is kept in History first, so you can undo this too.
            </p>
            {restoreError && (
              <p role="alert" className="mt-3 text-[13px] text-danger">
                {restoreError}
              </p>
            )}
          </div>
        </Modal>
      )}
    </DetailPane>
  );
}
