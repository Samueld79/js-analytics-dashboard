import { useCallback, useEffect, useState } from 'react';
import { listDocuments, subscribeDocuments, type WorkspaceDocument } from '../services/workspaceDocuments';

export function useWorkspaceDocuments(clientId: string) {
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setDocuments(await listDocuments(clientId));
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    return subscribeDocuments(() => void reload());
  }, [reload]);

  return { documents, loading, reload };
}
