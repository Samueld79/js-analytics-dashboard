import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, ExternalLink, Trash2, Upload, X } from 'lucide-react';
import { ClientAvatar } from '../components/ClientAvatar';
import { useAuth } from '../hooks/useAuth';
import { useClients } from '../hooks/useClients';
import { useStrategies } from '../hooks/useStrategies';
import { useWorkspaceChecklist } from '../hooks/useWorkspaceChecklist';
import { DocumentSheet } from '../components/workspace/DocumentSheet';
import { useWorkspaceDocuments } from '../hooks/useWorkspaceDocuments';
import {
  currentWeekStart,
  deleteChecklistItem,
  OWNER_LABEL,
  toggleChecklistItem,
} from '../services/workspaceChecklist';
import {
  deleteDocument,
  getPdfUrl,
  uploadPdfDocument,
  type ArchivoContent,
  DOC_STATUS_LABEL,
  DOC_TYPE_LABEL,
  setDocumentStatus,
  type DocStatus,
  type WorkspaceDocument,
} from '../services/workspaceDocuments';
import { formatCop, statusLabel } from '../lib/utils';

type Tab = 'estrategia' | 'checklist' | 'documentos';

const card = { padding: 18 } as const;

export function WorkspaceClientPage() {
  const { clientId = '' } = useParams();
  const { clients } = useClients();
  const { profile } = useAuth();
  const { strategies } = useStrategies(clientId);
  const { items, reload } = useWorkspaceChecklist(clientId);
  const [tab, setTab] = useState<Tab>('estrategia');
  const { documents, reload: reloadDocs } = useWorkspaceDocuments(clientId);
  const [error, setError] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<WorkspaceDocument | null>(null);
  const [downloading, setDownloading] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    setPdfUrl(null);
    if (openDoc?.doc_type !== 'archivo') return;
    let alive = true;
    void getPdfUrl((openDoc.content as ArchivoContent).path).then((u) => { if (alive) setPdfUrl(u); });
    return () => { alive = false; };
  }, [openDoc]);

  async function handleUpload(files: FileList | null) {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    setUploading(true);
    setError(null);
    for (const f of list) {
      const res = await uploadPdfDocument(clientId, f);
      if (res.error) { setError(res.error); break; }
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    await reloadDocs();
  }

  async function handlePdfDownload(doc: WorkspaceDocument) {
    const c = doc.content as ArchivoContent;
    const url = await getPdfUrl(c.path, c.filename);
    if (url) window.open(url, '_blank');
    else setError('No se pudo generar el enlace de descarga.');
  }

  const client = clients.find((c) => c.id === clientId);
  const week = currentWeekStart();
  const strategy = useMemo(() => strategies.find((s) => s.status !== 'archived') ?? null, [strategies]);
  const weekItems = items.filter((i) => i.week_start === week);
  const doneCount = weekItems.filter((i) => i.done).length;
  const userName = (profile?.full_name ?? profile?.email ?? 'Equipo').split('@')[0];

  async function handleToggle(id: string, done: boolean) {
    const res = await toggleChecklistItem(id, done, userName);
    setError(res.error);
    await reload();
  }

  async function handleDelete(id: string) {
    const res = await deleteChecklistItem(id);
    setError(res.error);
    await reload();
  }

  async function handleDocStatus(doc: WorkspaceDocument, status: DocStatus) {
    const res = await setDocumentStatus(doc.id, status);
    setError(res.error);
    if (!res.error) setOpenDoc((cur) => (cur && cur.id === doc.id ? { ...cur, status } : cur));
    await reloadDocs();
  }

  async function handleDocDelete(doc: WorkspaceDocument) {
    if (!window.confirm(`¿Eliminar "${doc.title}"? No se puede deshacer.`)) return;
    const res = await deleteDocument(doc.id, doc.doc_type === 'archivo' ? (doc.content as ArchivoContent).path : undefined);
    setError(res.error);
    setOpenDoc(null);
    await reloadDocs();
  }

  async function handleDownload(doc: WorkspaceDocument) {
    const el = sheetRef.current;
    if (!el || !client) return;
    setDownloading(true);
    try {
      for (const img of Array.from(el.querySelectorAll('img'))) {
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          });
        }
      }
      const html2pdf = (await import('html2pdf.js')).default;
      const safe = (v: string) => v.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ0-9]/g, '_');
      const worker = html2pdf();
      type SetOptions = Parameters<typeof worker.set>[0] & { pagebreak?: { mode?: string[] } };
      const opts: SetOptions = {
        margin: 0,
        filename: `${safe(DOC_TYPE_LABEL[doc.doc_type])}_${safe(client.name)}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] },
      };
      await worker.set(opts).from(el).save();
    } finally {
      setDownloading(false);
    }
  }

  if (!client) {
    return (
      <div className="page-content">
        <Link to="/espacio" style={{ color: 'var(--cyan)' }}>← Volver</Link>
        <p style={{ color: 'var(--fg-muted)', marginTop: 12 }}>Cargando cliente…</p>
      </div>
    );
  }

  const tabBtn = (id: Tab, label: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setTab(id)}
      style={{
        padding: '8px 16px', borderRadius: 10, cursor: 'pointer', fontWeight: 600, fontSize: '0.82rem',
        border: `1px solid ${tab === id ? 'var(--cyan-border)' : 'var(--border)'}`,
        background: tab === id ? 'var(--cyan-dim)' : 'var(--surface)',
        color: tab === id ? 'var(--cyan)' : 'var(--fg-2)',
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="page-content">
      <Link to="/espacio" style={{ color: 'var(--fg-muted)', fontSize: '0.8rem', display: 'inline-flex', gap: 6, alignItems: 'center', marginBottom: 14, textDecoration: 'none' }}>
        <ArrowLeft size={14} /> Todos los clientes
      </Link>

      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <ClientAvatar clientId={client.id} name={client.name} logoUrl={client.logo_url} size={48} />
          <div>
            <h1 className="page-title">{client.name}</h1>
            <p className="page-subtitle">{client.niche ?? 'ESPACIO DE TRABAJO'}</p>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
        {tabBtn('estrategia', 'Estrategia')}
        {tabBtn('checklist', `Checklist (${doneCount}/${weekItems.length})`)}
        {tabBtn('documentos', 'Documentos')}
      </div>

      {tab === 'estrategia' && (
        <div className="glass" style={card}>
          {strategy ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--fg)' }}>{strategy.title}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--fg-muted)', marginTop: 4 }}>
                    {statusLabel(strategy.status)}
                    {strategy.month ? ` · ${strategy.month.slice(0, 7)}` : ''}
                    {strategy.monthly_budget ? ` · Presupuesto ${formatCop(strategy.monthly_budget)}` : ''}
                  </div>
                </div>
                <Link to="/strategies" style={{ color: 'var(--cyan)', fontSize: '0.8rem', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                  Abrir en Estrategias <ExternalLink size={13} />
                </Link>
              </div>
              {strategy.ai_summary && (
                <p style={{ color: 'var(--fg-2)', fontSize: '0.86rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{strategy.ai_summary}</p>
              )}
              {(strategy.campaigns ?? []).length > 0 && (
                <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
                  {(strategy.campaigns ?? []).map((c, i) => (
                    <div key={`${c.name}-${i}`} style={{ padding: '10px 12px', background: 'var(--surface-2)', borderRadius: 10, border: '1px solid var(--border)' }}>
                      <strong style={{ color: 'var(--fg)', fontSize: '0.84rem' }}>{c.name}</strong>
                      <div style={{ color: 'var(--fg-muted)', fontSize: '0.74rem', marginTop: 3 }}>
                        {[c.objective, c.budgetType, c.budget ? formatCop(c.budget) : null].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p style={{ color: 'var(--fg-muted)' }}>Este cliente aún no tiene estrategia. Cuando Juanca la guarde desde su skill, aparece aquí como pendiente.</p>
          )}
        </div>
      )}

      {tab === 'checklist' && (
        <div className="glass" style={card}>
          <div style={{ fontSize: '0.74rem', color: 'var(--fg-muted)', marginBottom: 12 }}>
            Semana del {week}. Las tareas las carga Claude; aquí solo se chulean. Se actualiza en vivo para Samuel y Juanca y cada punto guarda quién lo marcó y cuándo.
          </div>
          {error && <p style={{ color: 'var(--danger)', fontSize: '0.78rem' }}>{error}</p>}
          {weekItems.length === 0 ? (
            <p style={{ color: 'var(--fg-muted)' }}>No hay tareas para esta semana. Pídele a Claude que las cargue.</p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {weekItems.map((item) => (
                <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', background: 'var(--surface-2)', borderRadius: 10, border: '1px solid var(--border)' }}>
                  <input type="checkbox" checked={item.done} onChange={(e) => void handleToggle(item.id, e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--cyan)' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: item.done ? 'var(--fg-muted)' : 'var(--fg)', textDecoration: item.done ? 'line-through' : 'none', fontSize: '0.86rem' }}>{item.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--fg-muted)', marginTop: 2 }}>
                      {OWNER_LABEL[item.owner]}
                      {item.done && item.done_by_name ? ` · ✓ ${item.done_by_name}${item.done_at ? ` · ${new Date(item.done_at).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}` : ''}
                    </div>
                  </div>
                  <button type="button" onClick={() => void handleDelete(item.id)} aria-label="Eliminar" style={{ background: 'none', border: 'none', color: 'var(--fg-muted)', cursor: 'pointer' }}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'documentos' && (
        <div className="glass" style={card}>
          <div style={{ fontSize: '0.74rem', color: 'var(--fg-muted)', marginBottom: 12 }}>
            Claude carga acta semanal, historias, cotizaciones, planes y guías. Aquí los revisas, los descargas en PDF y los marcas como enviados. También puedes subir PDFs.
          </div>
          <div style={{ marginBottom: 12 }}>
            <input ref={fileInputRef} type="file" accept="application/pdf" multiple hidden onChange={(e) => void handleUpload(e.target.files)} />
            <button type="button" className="btn-primary" disabled={uploading} onClick={() => fileInputRef.current?.click()} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <Upload size={14} /> {uploading ? 'Subiendo…' : 'Subir PDF'}
            </button>
            <span style={{ marginLeft: 10, fontSize: '0.72rem', color: 'var(--fg-muted)' }}>Briefs y otros PDF que te manda Juanca: se guardan tal cual y los descargas cuando quieras.</span>
          </div>
          {error && <p style={{ color: 'var(--danger)', fontSize: '0.78rem' }}>{error}</p>}
          {documents.length === 0 ? (
            <p style={{ color: 'var(--fg-muted)' }}>Todavía no hay documentos para este cliente.</p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {documents.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setOpenDoc(doc)}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: 'var(--surface-2)', borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer', textAlign: 'left', color: 'inherit' }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ color: 'var(--fg)', fontWeight: 600, fontSize: '0.88rem' }}>{doc.title}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--fg-muted)', marginTop: 2 }}>
                      {DOC_TYPE_LABEL[doc.doc_type]} · {new Date(doc.created_at).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short' })}
                      {doc.created_by ? ` · cargado por ${doc.created_by}` : ''}
                    </div>
                  </div>
                  <span style={{ padding: '2px 10px', borderRadius: 999, fontSize: '0.66rem', fontWeight: 700, background: doc.status === 'sent' ? 'var(--success-dim)' : doc.status === 'ready' ? 'var(--cyan-dim)' : 'var(--warning-dim)', color: doc.status === 'sent' ? 'var(--success)' : doc.status === 'ready' ? 'var(--cyan)' : 'var(--warning)' }}>
                    {DOC_STATUS_LABEL[doc.status]}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {openDoc && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(10,15,20,0.62)', overflow: 'auto', padding: '24px 16px' }}
        >
          <div style={{ maxWidth: 794, margin: '0 auto 12px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn-primary" disabled={downloading} onClick={() => void (openDoc.doc_type === 'archivo' ? handlePdfDownload(openDoc) : handleDownload(openDoc))} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <Download size={14} /> {downloading ? 'Generando…' : 'Descargar PDF'}
            </button>
            {openDoc.status !== 'ready' && openDoc.status !== 'sent' && (
              <button type="button" onClick={() => void handleDocStatus(openDoc, 'ready')} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--fg)', cursor: 'pointer', fontWeight: 600, fontSize: '0.8rem' }}>
                Marcar listo para enviar
              </button>
            )}
            {openDoc.status !== 'sent' && (
              <button type="button" onClick={() => void handleDocStatus(openDoc, 'sent')} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--fg)', cursor: 'pointer', fontWeight: 600, fontSize: '0.8rem' }}>
                Marcar enviado
              </button>
            )}
            <button type="button" onClick={() => void handleDocDelete(openDoc)} aria-label="Eliminar documento" style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--danger)', cursor: 'pointer' }}>
              <Trash2 size={14} />
            </button>
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => setOpenDoc(null)} aria-label="Cerrar" style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--fg)', cursor: 'pointer' }}>
              <X size={14} />
            </button>
          </div>
          <div style={{ maxWidth: 794, margin: '0 auto', boxShadow: '0 20px 50px rgba(0,0,0,0.35)' }}>
            {openDoc.doc_type === 'archivo' ? (
              pdfUrl ? <iframe title={openDoc.title} src={pdfUrl} style={{ width: '100%', height: '80vh', border: 'none', background: '#fff' }} /> : <p style={{ color: '#fff' }}>Cargando PDF…</p>
            ) : (
              <DocumentSheet ref={sheetRef} doc={openDoc} clientName={client.name} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
