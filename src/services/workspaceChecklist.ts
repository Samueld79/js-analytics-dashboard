import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type ChecklistOwner = 'samuel' | 'juanca' | 'ambos' | 'cliente';

export type WorkspaceChecklistItem = {
  id: string;
  client_id: string;
  title: string;
  owner: ChecklistOwner;
  week_start: string;
  done: boolean;
  done_by_name: string | null;
  done_at: string | null;
  created_at: string;
};

export const OWNER_LABEL: Record<ChecklistOwner, string> = {
  samuel: 'Samuel',
  juanca: 'Juanca',
  ambos: 'Ambos',
  cliente: 'Cliente',
};

export function currentWeekStart(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const d = new Date(`${parts}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // lunes = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export async function listChecklist(clientId?: string): Promise<WorkspaceChecklistItem[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  let q = supabase.from('workspace_checklist').select('*').order('created_at', { ascending: true });
  if (clientId) q = q.eq('client_id', clientId);
  const { data, error } = await q;
  if (error) {
    console.error('[workspaceChecklist] list', error);
    return [];
  }
  return (data ?? []) as WorkspaceChecklistItem[];
}

export async function addChecklistItem(clientId: string, title: string, owner: ChecklistOwner, weekStart: string) {
  if (!supabase) return { error: 'Supabase no configurado' };
  const { error } = await supabase
    .from('workspace_checklist')
    .insert({ client_id: clientId, title: title.trim(), owner, week_start: weekStart });
  return { error: error?.message ?? null };
}

export async function toggleChecklistItem(id: string, done: boolean, userName: string) {
  if (!supabase) return { error: 'Supabase no configurado' };
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('workspace_checklist')
    .update(
      done
        ? { done: true, done_by: auth.user?.id ?? null, done_by_name: userName, done_at: new Date().toISOString() }
        : { done: false, done_by: null, done_by_name: null, done_at: null },
    )
    .eq('id', id);
  return { error: error?.message ?? null };
}

export async function deleteChecklistItem(id: string) {
  if (!supabase) return { error: 'Supabase no configurado' };
  const { error } = await supabase.from('workspace_checklist').delete().eq('id', id);
  return { error: error?.message ?? null };
}

/** Escucha cambios en vivo; devuelve la función para cancelar la suscripción. */
export function subscribeChecklist(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const channel = supabase
    .channel(`workspace_checklist_${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'workspace_checklist' }, onChange)
    .subscribe();
  return () => {
    void supabase?.removeChannel(channel);
  };
}
