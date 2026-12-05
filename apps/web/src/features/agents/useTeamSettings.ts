import { useCallback, useEffect } from 'react';
import type { AgentSettings, ModelProfile } from '@app/shared';
import { useAsync } from '../../lib/useAsync';
import { fetchSettings, onSettingsSaved } from '../settings/api';
import { useModels } from '../models/useModels';

export interface TeamSettings {
  /** sub-agents on in Settings → Agent; null while unknown */
  isDelegating: boolean | null;
  /** how many may work at once */
  maxParallel: number | null;
  /** the model name each kind of specialist runs on ("the chat's model" when none is set) */
  modelName: (kind: 'subagent' | 'review') => string;
}

const modelLabel = (models: ModelProfile[] | null, id: string | null): string => {
  if (!id) return 'The chat’s model';
  return models?.find((model) => model.id === id)?.name ?? 'A saved model';
};

/** What the Agents page shows from the workspace's agent settings, kept fresh when they're saved. */
export function useTeamSettings(workspaceId: string): TeamSettings {
  const load = useCallback(() => fetchSettings(workspaceId), [workspaceId]);
  const settings = useAsync<AgentSettings>(load);
  const models = useModels();
  const { reload } = settings;
  useEffect(() => onSettingsSaved(reload), [reload]);

  const data = settings.data;
  return {
    isDelegating: data ? data.subagents : null,
    maxParallel: data ? data.maxParallelSubagents : null,
    modelName: (kind) =>
      modelLabel(
        models.data,
        data ? (kind === 'review' ? data.reviewModelId : data.subagentModelId) : null,
      ),
  };
}
