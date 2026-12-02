import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Search } from 'lucide-react';
import { ClientAvatar } from '../components/ClientAvatar';
import { useClients } from '../hooks/useClients';
import { useStrategies } from '../hooks/useStrategies';
import { useWorkspaceChecklist } from '../hooks/useWorkspaceChecklist';
import { currentWeekStart } from '../services/workspaceChecklist';
import { formatCop, statusLabel } from '../lib/utils';

export function WorkspacePage() {
  const { clients, loading } = useClients();
  const { strategies } = useStrategies();
  const { items } = useWorkspaceChecklist();
  const [search, setSearch] = useState('');
  const week = currentWeekStart();

  const cards = useMemo(() => {
    return clients
      .filter((c) => c.status === 'active')
      .filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()))
      .map((client) => {
        const own = strategies.filter((s) => s.client_id === client.id && s.status !== 'archived');
        const strategy = own[0] ?? null; // ya vienen ordenadas por mes y actualización
        const weekItems = items.filter((i) => i.client_id === client.id && i.week_start === week);
        return { client, strategy, done: weekItems.filter((i) => i.done).length, total: weekItems.length };
      })
      .sort((a, b) => a.client.name.localeCompare(b.client.name, 'es'));
  }, [clients, strategies, items, search, week]);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Espacio de trabajo</h1>
          <p className="page-subtitle">ESTRATEGIA · DOCUMENTOS · CHECKLIST DE LA SEMANA</p>
        </div>
        <label style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--fg-muted)' }} />
          <input
            className="form-input"
            placeholder="Buscar cliente"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: 30, minWidth: 220 }}
          />
        </label>
      </div>

      {loading ? (
        <p style={{ color: 'var(--fg-muted)' }}>Cargando clientes…</p>
      ) : (
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
          {cards.map(({ client, strategy, done, total }) => {
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            return (
              <Link
                key={client.id}
                to={`/espacio/${client.id}`}
                className="glass glass-hoverable"
                style={{ padding: 18, textDecoration: 'none', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <ClientAvatar clientId={client.id} name={client.name} logoUrl={client.logo_url} size={40} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: 'var(--fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {client.name}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--fg-muted)' }}>{client.niche ?? 'Sin nicho'}</div>
                  </div>
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--fg-2)', minHeight: 40 }}>
                  {strategy ? (
                    <>
                      <span style={{ padding: '1px 8px', borderRadius: 999, fontSize: '0.66rem', fontWeight: 700, background: 'var(--cyan-dim)', color: 'var(--cyan)', border: '1px solid var(--cyan-border)' }}>{statusLabel(strategy.status)}</span>{' '}
                      <strong style={{ color: 'var(--fg)' }}>{strategy.title}</strong>
                      {strategy.monthly_budget ? (
                        <div style={{ color: 'var(--fg-muted)', marginTop: 4 }}>Presupuesto {formatCop(strategy.monthly_budget)}</div>
                      ) : null}
                    </>
                  ) : (
                    <span style={{ color: 'var(--fg-muted)' }}>Sin estrategia todavía</span>
                  )}
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--fg-muted)', marginBottom: 6 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CheckCircle2 size={12} /> Checklist de la semana
                    </span>
                    <span>{total > 0 ? `${done}/${total}` : 'vacío'}</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: 'var(--cyan)', transition: 'width .3s' }} />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
