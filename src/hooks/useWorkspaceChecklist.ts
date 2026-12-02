import { useCallback, useEffect, useState } from 'react';
import { listChecklist, subscribeChecklist, type WorkspaceChecklistItem } from '../services/workspaceChecklist';

/** Checklist en vivo: se recarga solo cuando Samuel o Juanca marcan algo. */
export function useWorkspaceChecklist(clientId?: string) {
  const [items, setItems] = useState<WorkspaceChecklistItem[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setItems(await listChecklist(clientId));
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    return subscribeChecklist(() => void reload());
  }, [reload]);

  return { items, loading, reload };
}
