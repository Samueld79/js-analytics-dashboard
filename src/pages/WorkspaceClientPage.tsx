import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { ClientAvatar } from '../components/ClientAvatar';
import { useAuth } from '../hooks/useAuth';
import { useClients } from '../hooks/useClients';
import { useStrategies } from '../hooks/useStrategies';
import { useWorkspaceChecklist } from '../hooks/useWorkspaceChecklist';
import {
  addChecklistItem,
  currentWeekStart,
  deleteChecklistItem,
  OWNER_LABEL,
  toggleChecklistItem,
  type ChecklistOwner,
} from '../services/workspaceChecklist';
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
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState<ChecklistOwner>('ambos');
  const [error, setError] = useState<string | null>(null);

  const client = clients.find((c) => c.id === clientId);
  const week = currentWeekStart();
  const strategy = useMemo(() => strategies.find((s) => s.status !== 'archived') ?? null, [strategies]);
  const weekItems = items.filter((i) => i.week_start === week);
  const doneCount = weekItems.filter((i) => i.done).length;
  const userName = (profile?.full_name ?? profile?.email ?? 'Equipo').split('@')[0];

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const res = await addChecklistItem(clientId, title, owner, week);
    setError(res.error);
    if (!res.error) {
      setTitle('');
      await reload();
    }
  }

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
            Semana del {week}. Se actualiza en vivo para Samuel y Juanca; cada punto queda con quién lo marcó y cuándo.
          </div>
          <form onSubmit={handleAdd} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
            <input className="form-input" style={{ flex: 1, minWidth: 220 }} placeholder="Nueva tarea de esta semana" value={title} onChange={(e) => setTitle(e.target.value)} />
            <select className="form-input" style={{ width: 130 }} value={owner} onChange={(e) => setOwner(e.target.value as ChecklistOwner)}>
              {(Object.keys(OWNER_LABEL) as ChecklistOwner[]).map((o) => (
                <option key={o} value={o}>{OWNER_LABEL[o]}</option>
              ))}
            </select>
            <button type="submit" className="btn-primary" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <Plus size={14} /> Agregar
            </button>
          </form>
          {error && <p style={{ color: 'var(--danger)', fontSize: '0.78rem' }}>{error}</p>}
          {weekItems.length === 0 ? (
            <p style={{ color: 'var(--fg-muted)' }}>No hay tareas para esta semana.</p>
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
          <p style={{ color: 'var(--fg-2)', marginTop: 0 }}>Aquí van los PDFs para entregar al cliente. Próximas entregas:</p>
          <ul style={{ color: 'var(--fg-muted)', lineHeight: 1.8, paddingLeft: 18, margin: 0 }}>
            <li>Acta semanal (lo de Growth Strategy y lo que debe hacer el cliente)</li>
            <li>Planeación diaria de historias</li>
            <li>Cotizaciones (Shopify y otros servicios)</li>
          </ul>
        </div>
      )}
    </div>
  );
}
