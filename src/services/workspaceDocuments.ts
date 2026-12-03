import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type DocType = 'acta' | 'historias' | 'cotizacion' | 'plan' | 'guia' | 'archivo';
export type DocStatus = 'draft' | 'ready' | 'sent';

export type ActaItem = { task: string; owner?: string; due?: string };
export type ActaContent = { summary?: string; notes?: string; next_meeting?: string; agency: ActaItem[]; client: ActaItem[] };
export type StoryItem = { time?: string; format?: string; idea: string; copy?: string; cta?: string };
export type HistoriasContent = { notes?: string; days: { date: string; theme?: string; stories: StoryItem[] }[] };
export type CotizacionItem = { concept: string; qty: number; unit_price: number; note?: string };
export type CotizacionContent = {
  service: string; items: CotizacionItem[]; intro?: string; valid_until?: string; conditions?: string[]; notes?: string;
};

export type PlanProblem = {
  title: string;
  context?: string;
  priority?: string;
  solution: string[];
  deliverables: { item: string; owner?: string }[];
  owner?: string;
  decides?: string;
  needs_from_client?: string;
  note?: string;
};
export type PlanContent = { intro?: string; problems: PlanProblem[]; needs_from_client?: string[]; notes?: string };

export type GuiaSection = {
  heading: string;
  text?: string;
  bullets?: string[];
  quotes?: { label?: string; text: string }[];
  table?: { headers: string[]; rows: string[][] };
  note?: string;
};
export type GuiaContent = { intro?: string; sections: GuiaSection[]; notes?: string };

export type ArchivoContent = { path: string; filename: string; size: number };

export type WorkspaceDocument = {
  id: string;
  client_id: string;
  doc_type: DocType;
  title: string;
  week_start: string | null;
  status: DocStatus;
  content: ActaContent | HistoriasContent | CotizacionContent | PlanContent | GuiaContent | ArchivoContent;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  acta: 'Acta semanal',
  historias: 'Planeación de historias',
  cotizacion: 'Cotización',
  plan: 'Plan de soluciones',
  guia: 'Guía',
  archivo: 'PDF',
};
export const DOC_STATUS_LABEL: Record<DocStatus, string> = { draft: 'Borrador', ready: 'Listo para enviar', sent: 'Enviado' };

export async function listDocuments(clientId: string): Promise<WorkspaceDocument[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('workspace_documents').select('*').eq('client_id', clientId).order('created_at', { ascending: false });
  if (error) {
    console.error('[workspaceDocuments] list', error);
    return [];
  }
  return (data ?? []) as WorkspaceDocument[];
}

export async function setDocumentStatus(id: string, status: DocStatus) {
  if (!supabase) return { error: 'Supabase no configurado' };
  const { error } = await supabase.from('workspace_documents').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  return { error: error?.message ?? null };
}

export async function deleteDocument(id: string, filePath?: string) {
  if (!supabase) return { error: 'Supabase no configurado' };
  if (filePath) await supabase.storage.from(BUCKET).remove([filePath]);
  const { error } = await supabase.from('workspace_documents').delete().eq('id', id);
  return { error: error?.message ?? null };
}

export function subscribeDocuments(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const channel = supabase
    .channel(`workspace_documents_${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'workspace_documents' }, onChange)
    .subscribe();
  return () => {
    void supabase?.removeChannel(channel);
  };
}

const BUCKET = 'workspace-files';

export async function uploadPdfDocument(clientId: string, file: File) {
  if (!supabase) return { error: 'Supabase no configurado' };
  if (file.type !== 'application/pdf') return { error: 'Solo se permiten archivos PDF.' };
  if (file.size > 15 * 1024 * 1024) return { error: 'El PDF pesa más de 15 MB.' };
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${clientId}/${Date.now()}_${safe}`;
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: 'application/pdf' });
  if (up.error) return { error: up.error.message };
  const { error } = await supabase.from('workspace_documents').insert({
    client_id: clientId,
    doc_type: 'archivo',
    title: file.name.replace(/\.pdf$/i, ''),
    status: 'draft',
    content: { path, filename: file.name, size: file.size },
    created_by: 'muel',
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { error: error.message };
  }
  return { error: null };
}

export async function getPdfUrl(path: string, download?: string) {
  if (!supabase) return null;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600, download ? { download } : undefined);
  return data?.signedUrl ?? null;
}

export async function removePdfFile(path: string) {
  if (!supabase) return;
  await supabase.storage.from(BUCKET).remove([path]);
}
