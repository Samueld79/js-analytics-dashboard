import { useEffect, useMemo, useRef, useState } from 'react';
import { useAlerts } from '../hooks/useAlerts';
import { useClients } from '../hooks/useClients';
import { useTasks } from '../hooks/useData';
import { useAuth } from '../hooks/useAuth';
import { useDailySales } from '../hooks/useDailySales';
import { createTasks } from '../services/tasks';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  formatCOP,
  getCurrentMonthKey,
  getGoalPercent,
  getGoalStatus,
  getTodayStr,
  getWeekStart,
} from '../utils/goalHelpers';
import {
  AlertTriangle,
  BarChart2,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Info,
  Layers,
  Palette,
  Pencil,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  alertStateClass,
  alertStateLabel,
  formatDateTime,
  getAlertSnoozedUntil,
  isAlertSnoozed,
  withAlpha,
} from '../lib/utils';
import type { Alert, AlertSeverity, Client, Task } from '../lib/supabase';

// ── Allowed alert types ───────────────────────────────────────────────────────
const ALLOWED_TYPES = new Set(['optimize_creatives', 'optimize_adsets', 'weekly_report']);

function getISOWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function buildFutureIso(days: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function toCustomIso(dateKey: string): string | null {
  if (!dateKey) return null;
  const parsed = new Date(`${dateKey}T12:00:00`);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function severityColor(severity: AlertSeverity): string {
  if (severity === 'critical') return 'var(--danger)';
  if (severity === 'warning') return 'var(--warning)';
  return 'var(--color-accent-cyan)';
}

function AlertIcon({ type, severity }: { type: string; severity: AlertSeverity }) {
  const color = severityColor(severity);
  const size = 16;
  if (type === 'weekly_report') return <BarChart2 size={size} style={{ color }} />;
  if (type.includes('optimize_creativ')) return <Palette size={size} style={{ color }} />;
  if (type.includes('optimize_adset')) return <Layers size={size} style={{ color }} />;
  if (severity === 'critical' || severity === 'warning') return <AlertTriangle size={size} style={{ color }} />;
  return <Info size={size} style={{ color }} />;
}

// ── Task due-date helpers ─────────────────────────────────────────────────────
function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

type Dueness = 'overdue' | 'today' | 'upcoming' | 'none';

function taskDueness(task: Task): Dueness {
  if (!task.due_date || task.status === 'done') return 'none';
  const today = todayKey();
  if (task.due_date < today) return 'overdue';
  if (task.due_date === today) return 'today';
  return 'upcoming';
}

function taskBorderColor(d: Dueness): string {
  if (d === 'overdue') return 'var(--danger)';
  if (d === 'today') return 'var(--warning)';
  if (d === 'upcoming') return 'var(--color-accent-cyan)';
  return 'color-mix(in srgb, var(--fg) 7%, transparent)';
}

const COLUMN_STYLE: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  overflow: 'hidden',
};

const SCROLL_AREA: React.CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  overflowX: 'hidden',
  minHeight: 0,
};

// ── Task creation modal ───────────────────────────────────────────────────────
function TaskCreateModal({
  clients,
  onClose,
  onCreated,
}: {
  clients: Client[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [clientId, setClientId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit() {
    if (!title.trim()) { setError('El título es obligatorio.'); return; }
    setSaving(true);
    const result = await createTasks([{
      title: title.trim(),
      client_id: clientId || null,
      due_date: dueDate || null,
      priority,
      type: 'general',
      status: 'pending',
      description: notes.trim() || null,
    }]);
    setSaving(false);
    if (result.error) {
      setError(result.error);
    } else {
      onCreated();
      onClose();
    }
  }

  const PRIORITIES: Array<{ key: 'low' | 'medium' | 'high'; label: string; color: string }> = [
    { key: 'low',    label: 'LOW',    color: 'var(--color-accent-cyan)' },
    { key: 'medium', label: 'MEDIUM', color: 'var(--warning)' },
    { key: 'high',   label: 'HIGH',   color: 'var(--danger)' },
  ];

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{ zIndex: 900 }}
    >
      <div
        className="modal-box"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 440,
          background: 'var(--color-bg-secondary)',
          border: '1px solid var(--color-border-strong)',
          boxShadow: '0 0 40px rgba(0,0,0,0.15), 0 24px 80px rgba(0,0,0,0.7)',
        }}
      >
        {/* Header */}
        <div
          className="modal-header"
          style={{ borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-card)', paddingBottom: 14 }}
        >
          <div>
            <h2 className="modal-title" style={{ color: 'var(--color-accent-cyan)', fontSize: '1rem' }}>
              + Nueva tarea
            </h2>
            <p className="modal-subtitle" style={{ color: 'var(--fg-muted)', fontSize: '0.72rem' }}>
              Tarea operativa · se guarda en Supabase
            </p>
          </div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body" style={{ display: 'grid', gap: 14, padding: '18px 22px' }}>
          {/* Title */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: '0.68rem', color: 'var(--fg-muted)', fontWeight: 600, letterSpacing: '0.04em' }}>
              TÍTULO *
            </label>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleSubmit(); }}
              placeholder="Ej. Revisar anuncios activos de cliente X"
              style={{
                padding: '8px 10px', fontSize: '0.86rem',
                background: 'color-mix(in srgb, var(--fg) 5%, transparent)',
                border: '1px solid var(--color-border-strong)',
                borderRadius: 7, color: 'inherit', outline: 'none',
              }}
            />
          </div>

          {/* Client */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: '0.68rem', color: 'var(--fg-muted)', fontWeight: 600, letterSpacing: '0.04em' }}>
              CLIENTE
            </label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              style={{
                padding: '7px 10px', fontSize: '0.84rem',
                background: 'color-mix(in srgb, var(--fg) 5%, transparent)',
                border: '1px solid var(--color-border-strong)',
                borderRadius: 7, color: 'inherit',
              }}
            >
              <option value="">Sin cliente</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          {/* Due date */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: '0.68rem', color: 'var(--fg-muted)', fontWeight: 600, letterSpacing: '0.04em' }}>
              FECHA LÍMITE
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              style={{
                padding: '7px 10px', fontSize: '0.84rem',
                background: 'color-mix(in srgb, var(--fg) 5%, transparent)',
                border: '1px solid var(--color-border-strong)',
                borderRadius: 7, color: 'inherit',
              }}
            />
          </div>

          {/* Priority pills */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontSize: '0.68rem', color: 'var(--fg-muted)', fontWeight: 600, letterSpacing: '0.04em' }}>
              PRIORIDAD
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              {PRIORITIES.map(({ key, label, color }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPriority(key)}
                  style={{
                    flex: 1, padding: '6px 0', borderRadius: 7,
                    border: `1px solid ${priority === key ? color : 'color-mix(in srgb, var(--fg) 10%, transparent)'}`,
                    cursor: 'pointer', fontSize: '0.7rem', fontWeight: 700,
                    letterSpacing: '0.06em', fontFamily: 'JetBrains Mono, monospace',
                    background: priority === key ? `${withAlpha(color, '1a')}` : 'transparent',
                    color: priority === key ? color : 'var(--fg-muted)',
                    transition: 'all 0.15s',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: '0.68rem', color: 'var(--fg-muted)', fontWeight: 600, letterSpacing: '0.04em' }}>
              NOTAS <span style={{ color: 'var(--fg-muted)', fontWeight: 400 }}>(opcional)</span>
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contexto adicional, links, referencias..."
              style={{
                padding: '7px 10px', fontSize: '0.82rem',
                background: 'color-mix(in srgb, var(--fg) 4%, transparent)',
                border: '1px solid var(--color-border)',
                borderRadius: 7, color: 'inherit', resize: 'vertical',
                fontFamily: 'inherit', lineHeight: 1.5,
              }}
            />
          </div>

          {error && (
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--danger)' }}>{error}</p>
          )}
        </div>

        {/* Footer */}
        <div
          className="modal-footer"
          style={{ borderTop: '1px solid var(--color-border)', padding: '14px 22px' }}
        >
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button
            onClick={() => void handleSubmit()}
            disabled={saving}
            style={{
              padding: '8px 22px', borderRadius: 7, border: 'none',
              cursor: saving ? 'not-allowed' : 'pointer',
              background: 'var(--color-accent-cyan)', color: 'var(--color-accent-cyan-fg, #000)',
              fontWeight: 700, fontSize: '0.78rem', letterSpacing: '0.06em',
              fontFamily: 'JetBrains Mono, monospace',
              opacity: saving ? 0.55 : 1,
            }}
          >
            {saving ? 'GUARDANDO...' : 'CREAR TAREA'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export function AlertsPage() {
  const { alerts, dismiss, postpone, resolve, reload, loading } = useAlerts();
  const { clients } = useClients();
  const { isInternal } = useAuth();
  // Fetch 31 days of sales to cover the current month + current week
  const { sales: recentSales } = useDailySales({ days: 31 });

  // ── Goal tracking ──────────────────────────────────────────────────────────
  const currentMonthKey = getCurrentMonthKey();
  const weekStart = getWeekStart();
  const todayStr = getTodayStr();

  const goalAlerts = useMemo(() => {
    const monthMap = new Map<string, number>();
    const weekMap = new Map<string, number>();
    recentSales.forEach((s) => {
      if (s.date.startsWith(currentMonthKey)) {
        monthMap.set(s.client_id, (monthMap.get(s.client_id) ?? 0) + s.total_sales);
      }
      if (s.date >= weekStart && s.date <= todayStr) {
        weekMap.set(s.client_id, (weekMap.get(s.client_id) ?? 0) + s.total_sales);
      }
    });

    return clients
      .filter((c) => c.status === 'active' && (c.monthly_goal ?? 0) > 0)
      .map((c) => {
        const monthly = monthMap.get(c.id) ?? 0;
        const goal = c.monthly_goal ?? 0;
        const status = getGoalStatus(monthly, goal);
        const pct = getGoalPercent(monthly, goal);
        return { client: c, monthly, goal, status, pct };
      })
      .filter((r) => r.status === 'red' || r.status === 'yellow')
      .sort((a, b) => {
        const order = { red: 0, yellow: 1, green: 2 };
        return order[a.status] - order[b.status];
      });
  }, [clients, recentSales, currentMonthKey, weekStart, todayStr]);

  const [filter, setFilter] = useState<'open' | 'snoozed' | 'resolved' | 'dismissed'>('open');
  const [selectedClient, setSelectedClient] = useState('all');
  const [postponeTargetId, setPostponeTargetId] = useState<string | null>(null);
  const [customDates, setCustomDates] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [mobileTab, setMobileTab] = useState<'alerts' | 'tasks'>('alerts');
  const [fabTrigger, setFabTrigger] = useState(0);

  // Monday weekly-report alert (once per mount per week)
  const weeklyAlertRef = useRef(false);
  useEffect(() => {
    if (weeklyAlertRef.current || !isInternal || loading || !supabase || !isSupabaseConfigured) return;
    const now = new Date();
    if (now.getDay() !== 1) return;
    const weekKey = getISOWeekKey(now);
    const ruleKey = `weekly_report:${weekKey}`;
    const exists = alerts.some((a) => a.rule_key === ruleKey);
    if (exists) { weeklyAlertRef.current = true; return; }
    weeklyAlertRef.current = true;
    void supabase
      .from('alerts')
      .insert({
        client_id: null,
        type: 'weekly_report',
        rule_key: ruleKey,
        title: '📊 Montar métricas semanales en Supabase',
        body: 'Actualizar métricas de todos los clientes activos para esta semana.',
        severity: 'warning',
        triggered_by: 'system',
        metadata: { week: weekKey },
      })
      .then(({ error }) => { if (!error) void reload(); });
  }, [alerts, isInternal, loading, reload]);

  const allowedAlerts = useMemo(
    () => alerts.filter((a) => ALLOWED_TYPES.has(a.type)),
    [alerts],
  );

  const openAlerts = useMemo(
    () => allowedAlerts.filter((a) => ['unread', 'read'].includes(a.status) && !isAlertSnoozed(a)),
    [allowedAlerts],
  );
  const snoozedAlerts = useMemo(() => allowedAlerts.filter((a) => isAlertSnoozed(a)), [allowedAlerts]);
  const unread = openAlerts.filter((a) => a.status === 'unread').length;
  const warningCount = openAlerts.filter((a) => a.severity === 'warning').length;

  const filtered = useMemo(
    () =>
      allowedAlerts.filter((a) => {
        if (selectedClient !== 'all' && a.client_id !== selectedClient) return false;
        if (filter === 'resolved') return a.status === 'resolved';
        if (filter === 'dismissed') return a.status === 'dismissed';
        if (filter === 'snoozed') return isAlertSnoozed(a);
        return ['unread', 'read'].includes(a.status) && !isAlertSnoozed(a);
      }),
    [allowedAlerts, filter, selectedClient],
  );

  const alertsByClient = useMemo(() => {
    const map = new Map<string, Alert[]>();
    filtered.forEach((a) => {
      const key = a.client_id ?? '__global__';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    });
    return map;
  }, [filtered]);

  const getClient = (id?: string | null) => clients.find((c) => c.id === id);

  function toggleGroup(key: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleResolve(id: string) {
    const result = await resolve(id);
    setNotice(result.error ?? 'Alerta marcada como realizada.');
    setTimeout(() => setNotice(null), 3000);
  }

  async function handleDismiss(id: string) {
    const result = await dismiss(id);
    setNotice(result.error ?? 'Alerta descartada.');
    setTimeout(() => setNotice(null), 3000);
  }

  async function handlePostpone(id: string, until: string | null) {
    if (!until) { setNotice('Selecciona una fecha válida.'); return; }
    const result = await postpone(id, until);
    if (!result.error) {
      setPostponeTargetId(null);
      setCustomDates((c) => ({ ...c, [id]: '' }));
    }
    setNotice(result.error ?? `Pospuesta hasta ${formatDateTime(until)}.`);
    setTimeout(() => setNotice(null), 3000);
  }

  return (
    <div
      className="page-content"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - 56px)',
        overflow: 'hidden',
        paddingBottom: 0,
      }}
    >
      {/* Header */}
      <div className="page-header" style={{ flexShrink: 0 }}>
        <div>
          <h1 className="page-title">
            <Bell size={20} style={{ display: 'inline', marginRight: 8, verticalAlign: 'middle' }} />
            Alertas
          </h1>
          <p className="page-subtitle" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <span>{unread} nuevas · {openAlerts.length} abiertas · {snoozedAlerts.length} pospuestas</span>
            {warningCount > 0 && <span style={{ color: 'var(--warning)' }}>· {warningCount} pendientes</span>}
          </p>
        </div>
      </div>

      {notice && (
        <p style={{ flexShrink: 0, fontSize: '0.8rem', color: 'var(--color-text-primary)', marginBottom: 8, padding: '0 2px' }}>
          {notice}
        </p>
      )}

      {/* Mobile tab bar — hidden on desktop via CSS */}
      <div className="alerts-mobile-tabs" style={{ display: 'none', flexShrink: 0, gap: 0, borderBottom: '1px solid color-mix(in srgb, var(--fg) 6%, transparent)', marginBottom: 4 }}>
        <button
          className={`alerts-tab-btn${mobileTab === 'alerts' ? ' active' : ''}`}
          onClick={() => setMobileTab('alerts')}
        >
          Alertas {unread > 0 && <span className="alerts-tab-badge">{unread}</span>}
        </button>
        <button
          className={`alerts-tab-btn${mobileTab === 'tasks' ? ' active' : ''}`}
          onClick={() => setMobileTab('tasks')}
        >
          Tareas
        </button>
      </div>

      {/* Two-column layout: Alertas | Tareas */}
      <div
        className="alerts-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: '55% 1fr',
          gap: 16,
          flex: 1,
          minHeight: 0,
          paddingBottom: 20,
        }}
      >
        {/* ── Col 1: Alerts ── */}
        <div className={`alerts-col${mobileTab !== 'alerts' ? ' mobile-hidden' : ''}`} style={COLUMN_STYLE}>
          <div className="filter-row" style={{ marginBottom: 10, flexWrap: 'wrap', flexShrink: 0 }}>
            {(['open', 'snoozed', 'resolved', 'dismissed'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setFilter(v)}
                className={`filter-chip ${filter === v ? 'active' : ''}`}
              >
                {v === 'open' ? 'Activas' : v === 'snoozed' ? 'Pospuestas' : v === 'resolved' ? 'Realizadas' : 'Descartadas'}
                {v === 'open' && openAlerts.length > 0 && (
                  <span style={{ marginLeft: 5, background: 'var(--warning)', color: '#000', borderRadius: 999, fontSize: '0.6rem', padding: '1px 5px', fontWeight: 700 }}>
                    {openAlerts.length}
                  </span>
                )}
              </button>
            ))}
            <select
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
              style={{ fontSize: '0.76rem', padding: '4px 8px', background: 'color-mix(in srgb, var(--fg) 5%, transparent)', border: '1px solid color-mix(in srgb, var(--fg) 10%, transparent)', borderRadius: 6, color: 'inherit' }}
            >
              <option value="all">Todos</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          {/* ── Metas de Ventas ── */}
          {goalAlerts.length > 0 && (
            <div style={{ marginBottom: 10, flexShrink: 0 }}>
              <p
                className="number-label"
                style={{ fontSize: '0.58rem', letterSpacing: '0.1em', marginBottom: 6, color: 'var(--fg-muted)' }}
              >
                METAS DE VENTAS
              </p>
              <div style={{ display: 'grid', gap: 6 }}>
                {goalAlerts.map(({ client, monthly, goal, status, pct }) => {
                  const isRed = status === 'red';
                  const borderColor = isRed ? 'var(--danger)' : 'var(--warning)';
                  const borderAlpha = isRed ? 'color-mix(in srgb, var(--danger) 22%, transparent)' : 'color-mix(in srgb, var(--warning) 22%, transparent)';
                  return (
                    <div
                      key={client.id}
                      style={{
                        display: 'flex',
                        gap: 10,
                        padding: '10px 14px',
                        borderRadius: 8,
                        background: 'rgba(6,10,18,0.85)',
                        border: `1px solid ${borderAlpha}`,
                        borderLeft: `3px solid ${borderColor}`,
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: '0 0 3px', fontSize: '0.82rem', fontWeight: 600, lineHeight: 1.3 }}>
                          {isRed ? '⚠️' : '📊'} {client.name}
                        </p>
                        <p style={{ margin: '0 0 6px', fontSize: '0.74rem', color: 'var(--fg-muted)', lineHeight: 1.4 }}>
                          {isRed
                            ? `Lleva ${pct}% de su meta mensual (${formatCOP(monthly)} de ${formatCOP(goal)}). Requiere atención inmediata.`
                            : `Lleva ${pct}% de su meta mensual (${formatCOP(monthly)} de ${formatCOP(goal)}). Revisar estrategia.`}
                        </p>
                        {/* Mini progress bar */}
                        <div style={{ height: 3, borderRadius: 999, background: 'color-mix(in srgb, var(--fg) 8%, transparent)' }}>
                          <div
                            style={{
                              height: '100%',
                              width: `${pct}%`,
                              borderRadius: 999,
                              background: borderColor,
                              transition: 'width 0.6s ease',
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div style={SCROLL_AREA}>
            {loading ? (
              <div style={{ display: 'grid', gap: 8 }}>
                {[1, 2, 3].map((n) => (
                  <div key={n} className="skeleton-card" style={{ height: 80 }} />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--fg-muted)' }}>
                <CheckCircle2 size={28} style={{ color: 'var(--success)', marginBottom: 8 }} />
                <p style={{ fontSize: '0.84rem' }}>Sin alertas en este filtro</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8, paddingRight: 4 }}>
                {[...alertsByClient.entries()].map(([groupKey, groupAlerts]) => {
                  const groupClient = groupKey === '__global__' ? null : getClient(groupKey);
                  const isCollapsed = collapsedGroups.has(groupKey);
                  const groupCritical = groupAlerts.filter((a) => a.severity === 'critical').length;

                  return (
                    <div key={groupKey}>
                      {alertsByClient.size > 1 && (
                        <button
                          type="button"
                          onClick={() => toggleGroup(groupKey)}
                          style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            width: '100%', padding: '7px 12px', marginBottom: 6,
                            background: 'color-mix(in srgb, var(--fg) 4%, transparent)', border: '1px solid color-mix(in srgb, var(--fg) 7%, transparent)',
                            borderRadius: 8, cursor: 'pointer', color: 'inherit',
                          }}
                        >
                          <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.76rem', fontWeight: 600 }}>
                            {groupClient?.name ?? 'General'}
                            <span style={{ fontSize: '0.66rem', color: 'var(--fg-muted)', fontWeight: 400 }}>
                              ({groupAlerts.length}{groupCritical > 0 ? ` · ${groupCritical} 🔴` : ''})
                            </span>
                          </span>
                          {isCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                        </button>
                      )}

                      {!isCollapsed && (
                        <div style={{ display: 'grid', gap: 6 }}>
                          {groupAlerts.map((alert) => {
                            const alertClient = getClient(alert.client_id);
                            const snoozedUntil = getAlertSnoozedUntil(alert);
                            const canAct = !['resolved', 'dismissed'].includes(alert.status);
                            const sc = severityColor(alert.severity);

                            return (
                              <div
                                key={alert.id}
                                style={{
                                  display: 'flex', gap: 10, padding: '10px 14px', borderRadius: 8,
                                  background: 'rgba(6,10,18,0.85)',
                                  border: `1px solid ${withAlpha(sc, '20')}`,
                                  borderLeft: `3px solid ${sc}`,
                                  opacity: ['resolved', 'dismissed'].includes(alert.status) ? 0.55 : 1,
                                }}
                              >
                                <div style={{ flexShrink: 0, marginTop: 2 }}>
                                  <AlertIcon type={alert.type} severity={alert.severity} />
                                </div>

                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 3 }}>
                                    <span style={{ fontSize: '0.82rem', fontWeight: 600, lineHeight: 1.3, flex: 1 }}>
                                      {alert.title}
                                    </span>
                                    {alertClient && alertsByClient.size === 1 && (
                                      <span style={{ fontSize: '0.62rem', padding: '1px 6px', borderRadius: 8, background: 'color-mix(in srgb, var(--fg) 7%, transparent)', color: 'var(--color-text-secondary)', flexShrink: 0 }}>
                                        {alertClient.name}
                                      </span>
                                    )}
                                    <span className={`status-pill ${alertStateClass(alert)}`} style={{ fontSize: '0.6rem', flexShrink: 0 }}>
                                      {alertStateLabel(alert)}
                                    </span>
                                  </div>
                                  {alert.body && (
                                    <p style={{ margin: '0 0 4px', fontSize: '0.74rem', color: 'var(--fg-muted)', lineHeight: 1.4 }}>
                                      {alert.body}
                                    </p>
                                  )}
                                  <span style={{ fontSize: '0.66rem', color: 'var(--fg-muted)' }}>
                                    {new Date(alert.created_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                    {snoozedUntil ? ` · pospuesta ${formatDateTime(snoozedUntil)}` : ''}
                                  </span>

                                  {postponeTargetId === alert.id && canAct && (
                                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                                      {[{ label: 'Mañana', days: 1 }, { label: '3 días', days: 3 }, { label: '7 días', days: 7 }].map(({ label, days }) => (
                                        <button
                                          key={days}
                                          className="alert-quick-chip"
                                          onClick={() => void handlePostpone(alert.id, buildFutureIso(days))}
                                        >
                                          {label}
                                        </button>
                                      ))}
                                      <input
                                        type="date"
                                        className="form-input alert-date-input"
                                        style={{ fontSize: '0.74rem', padding: '3px 6px' }}
                                        value={customDates[alert.id] ?? ''}
                                        onChange={(e) => setCustomDates((c) => ({ ...c, [alert.id]: e.target.value }))}
                                      />
                                      <button
                                        className="alert-quick-chip primary"
                                        onClick={() => void handlePostpone(alert.id, toCustomIso(customDates[alert.id] ?? ''))}
                                      >
                                        Guardar
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {canAct && (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
                                    <button
                                      title="Resolver"
                                      onClick={() => void handleResolve(alert.id)}
                                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, border: 'none', cursor: 'pointer', background: 'color-mix(in srgb, var(--success) 12%, transparent)', color: 'var(--success)' }}
                                    >
                                      <CheckCircle2 size={13} />
                                    </button>
                                    <button
                                      title="Posponer"
                                      onClick={() => setPostponeTargetId((p) => p === alert.id ? null : alert.id)}
                                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, border: 'none', cursor: 'pointer', background: 'color-mix(in srgb, var(--fg) 7%, transparent)', color: 'var(--fg-2)' }}
                                    >
                                      <Clock3 size={13} />
                                    </button>
                                    <button
                                      title="Descartar"
                                      onClick={() => void handleDismiss(alert.id)}
                                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 6, border: 'none', cursor: 'pointer', background: 'color-mix(in srgb, var(--danger) 10%, transparent)', color: 'var(--danger)' }}
                                    >
                                      <XCircle size={13} />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Col 2: Tareas de Campañas ── */}
        <div
          className={`tasks-col${mobileTab !== 'tasks' ? ' mobile-hidden' : ''}`}
          style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflowY: 'auto', paddingBottom: 4 }}
        >
          <TasksPanel clients={clients} isInternal={isInternal} fabTrigger={fabTrigger} />
        </div>
      </div>

      {/* Mobile FAB — hidden on desktop via CSS */}
      <button
        className="alerts-mobile-fab"
        style={{ display: 'none' }}
        onClick={() => { setMobileTab('tasks'); setFabTrigger((n) => n + 1); }}
        aria-label="Nueva tarea"
      >
        <Plus size={20} />
        <span>NUEVA TAREA</span>
      </button>
    </div>
  );
}

// ── Tasks panel ───────────────────────────────────────────────────────────────
const PRIORITY_COLORS: Record<string, string> = {
  low:    'var(--color-accent-cyan)',
  medium: 'var(--warning)',
  high:   'var(--danger)',
  urgent: 'hsl(300,84%,60%)',
};

function TasksPanel({
  clients,
  isInternal,
  fabTrigger = 0,
}: {
  clients: Client[];
  isInternal: boolean;
  fabTrigger?: number;
}) {
  const { tasks, updateTask, deleteTask, reload } = useTasks();
  const [filterClient, setFilterClient] = useState('all');
  const [taskTab, setTaskTab] = useState<'pending' | 'done'>('pending');
  const [modalOpen, setModalOpen] = useState(false);
  const [taskNotice, setTaskNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFields, setEditFields] = useState<{
    title: string; due_date: string; description: string; priority: 'low' | 'medium' | 'high';
  }>({ title: '', due_date: '', description: '', priority: 'medium' });
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (fabTrigger > 0) setModalOpen(true);
  }, [fabTrigger]);

  const today = todayKey();

  const clientFiltered = useMemo(
    () => tasks.filter((t) => filterClient === 'all' || t.client_id === filterClient),
    [tasks, filterClient],
  );

  const pendingTasks = useMemo(
    () => clientFiltered.filter((t) => t.status !== 'done'),
    [clientFiltered],
  );

  const doneTasks = useMemo(
    () =>
      [...clientFiltered.filter((t) => t.status === 'done')].sort((a, b) =>
        (b.completed_at ?? '').localeCompare(a.completed_at ?? ''),
      ),
    [clientFiltered],
  );

  const sortedPending = useMemo(() => {
    const order: Record<Dueness, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 };
    return [...pendingTasks].sort((a, b) => {
      const dA = taskDueness(a);
      const dB = taskDueness(b);
      if (order[dA] !== order[dB]) return order[dA] - order[dB];
      if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date);
      if (a.due_date) return -1;
      if (b.due_date) return 1;
      return 0;
    });
  }, [pendingTasks]);

  const displayedTasks = taskTab === 'pending' ? sortedPending : doneTasks;

  const overdueCount = useMemo(
    () => pendingTasks.filter((t) => !!t.due_date && t.due_date < today).length,
    [pendingTasks, today],
  );
  const todayCount = useMemo(
    () => pendingTasks.filter((t) => t.due_date === today).length,
    [pendingTasks, today],
  );

  function startEdit(task: Task) {
    const p = task.priority;
    setEditingId(task.id);
    setEditFields({
      title: task.title,
      due_date: task.due_date ?? '',
      description: task.description ?? '',
      priority: (p === 'low' || p === 'medium' || p === 'high') ? p : 'medium',
    });
  }

  async function saveEdit(id: string) {
    if (!editFields.title.trim()) return;
    const result = await updateTask(id, {
      title: editFields.title.trim(),
      due_date: editFields.due_date || null,
      description: editFields.description.trim() || null,
      priority: editFields.priority,
    });
    if (result.error) setTaskNotice(result.error);
    setEditingId(null);
  }

  async function handleToggleDone(task: Task) {
    const isDone = task.status === 'done';
    await updateTask(task.id, {
      status: isDone ? 'pending' : 'done',
      completed_at: isDone ? null : new Date().toISOString(),
    });
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <>
      <div
        style={{
          background: 'var(--color-bg-secondary)',
          border: '1px solid color-mix(in srgb, var(--fg) 8%, transparent)',
          borderRadius: 10, padding: '14px 16px',
          display: 'flex', flexDirection: 'column', flexShrink: 0,
        }}
      >
        {/* Panel header */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexShrink: 0, flexWrap: 'wrap' }}>
          <span className="number-label" style={{ fontSize: '0.62rem', letterSpacing: '0.1em' }}>TAREAS DE CAMPAÑAS</span>
          {overdueCount > 0 && (
            <span style={{ fontSize: '0.64rem', fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: 'color-mix(in srgb, var(--danger) 15%, transparent)', color: 'var(--danger)', border: '1px solid color-mix(in srgb, var(--danger) 30%, transparent)' }}>
              ⚠ {overdueCount} vencida{overdueCount !== 1 ? 's' : ''}
            </span>
          )}
          {todayCount > 0 && (
            <span className="task-due-today-badge" style={{ fontSize: '0.64rem', fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: 'color-mix(in srgb, var(--warning) 15%, transparent)', color: 'var(--warning)', border: '1px solid color-mix(in srgb, var(--warning) 30%, transparent)' }}>
              ⏰ {todayCount} vence hoy
            </span>
          )}
          <button
            onClick={() => { setModalOpen(true); setTaskNotice(null); }}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 6, border: '1px solid color-mix(in srgb, var(--color-accent-cyan) 30%, transparent)', cursor: 'pointer', background: 'color-mix(in srgb, var(--color-accent-cyan) 8%, transparent)', color: 'var(--color-accent-cyan)', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.06em', fontFamily: 'JetBrains Mono, monospace', flexShrink: 0 }}
          >
            <Plus size={12} /> NUEVA TAREA
          </button>
        </div>

        {/* Tabs: Pendientes | Realizadas + client filter */}
        <div style={{ display: 'flex', alignItems: 'stretch', marginBottom: 10, flexShrink: 0, borderBottom: '1px solid color-mix(in srgb, var(--fg) 7%, transparent)', gap: 0 }}>
          {([
            { key: 'pending' as const, label: 'Pendientes', count: pendingTasks.length },
            { key: 'done'    as const, label: 'Realizadas', count: doneTasks.length },
          ]).map(({ key, label, count }) => (
            <button
              key={key}
              onClick={() => setTaskTab(key)}
              style={{
                padding: '7px 14px', border: 'none', cursor: 'pointer', background: 'transparent',
                borderBottom: taskTab === key ? '2px solid var(--color-accent-cyan)' : '2px solid transparent',
                color: taskTab === key ? 'var(--color-accent-cyan)' : 'var(--fg-muted)',
                fontSize: '0.76rem', fontWeight: taskTab === key ? 700 : 400,
                transition: 'all 0.15s', display: 'flex', alignItems: 'center', gap: 6,
              }}
            >
              {label}
              <span style={{ fontSize: '0.62rem', fontWeight: 700, padding: '1px 6px', borderRadius: 10, background: taskTab === key ? 'color-mix(in srgb, var(--color-accent-cyan) 15%, transparent)' : 'color-mix(in srgb, var(--fg) 6%, transparent)', color: taskTab === key ? 'var(--color-accent-cyan)' : 'var(--fg-muted)' }}>
                {count}
              </span>
            </button>
          ))}
          <select
            value={filterClient}
            onChange={(e) => setFilterClient(e.target.value)}
            style={{ marginLeft: 'auto', fontSize: '0.72rem', padding: '3px 7px', background: 'color-mix(in srgb, var(--fg) 4%, transparent)', border: '1px solid color-mix(in srgb, var(--fg) 9%, transparent)', borderRadius: 5, color: 'inherit', alignSelf: 'center' }}
          >
            <option value="all">Todos</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        {taskNotice && <p className="empty-note" style={{ marginBottom: 8, flexShrink: 0 }}>{taskNotice}</p>}

        {/* Task list */}
        <div style={{ maxHeight: 440, overflowY: 'auto', overflowX: 'hidden', paddingRight: 2 }}>
          {displayedTasks.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--fg-muted)', textAlign: 'center', padding: '24px 0' }}>
              {taskTab === 'pending' ? 'Sin tareas pendientes' : 'Sin tareas realizadas'}
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {displayedTasks.map((task) => {
                const dueness = taskDueness(task);
                const borderColor = taskBorderColor(dueness);
                const isDone = task.status === 'done';
                const client = clients.find((c) => c.id === task.client_id);
                const isEditing = editingId === task.id;
                const isExpanded = expandedIds.has(task.id);
                const prioColor = PRIORITY_COLORS[task.priority] ?? 'var(--fg-muted)';
                const doneBorder = 'var(--success)';

                return (
                  <div
                    key={task.id}
                    style={{
                      borderRadius: 8,
                      background: isDone ? 'color-mix(in srgb, var(--fg) 2%, transparent)' : 'rgba(6,10,18,0.7)',
                      border: `1px solid ${isDone ? 'color-mix(in srgb, var(--fg) 5%, transparent)' : `${withAlpha(borderColor, '25')}`}`,
                      borderLeft: `3px solid ${isDone ? doneBorder : borderColor}`,
                      transition: 'border-color 0.2s',
                      overflow: 'hidden',
                    }}
                  >
                    {isEditing ? (
                      /* ── Edit form ── */
                      <div style={{ padding: '10px 12px', display: 'grid', gap: 8 }}>
                        <input
                          autoFocus
                          value={editFields.title}
                          onChange={(e) => setEditFields((f) => ({ ...f, title: e.target.value }))}
                          placeholder="Título"
                          style={{ padding: '6px 9px', fontSize: '0.82rem', background: 'color-mix(in srgb, var(--fg) 6%, transparent)', border: '1px solid var(--color-border-strong)', borderRadius: 6, color: 'inherit', outline: 'none' }}
                        />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <input
                            type="date"
                            value={editFields.due_date}
                            onChange={(e) => setEditFields((f) => ({ ...f, due_date: e.target.value }))}
                            style={{ padding: '5px 8px', fontSize: '0.78rem', background: 'color-mix(in srgb, var(--fg) 5%, transparent)', border: '1px solid color-mix(in srgb, var(--fg) 12%, transparent)', borderRadius: 6, color: 'inherit' }}
                          />
                          <select
                            value={editFields.priority}
                            onChange={(e) => setEditFields((f) => ({ ...f, priority: e.target.value as 'low' | 'medium' | 'high' }))}
                            style={{ padding: '5px 8px', fontSize: '0.78rem', background: 'color-mix(in srgb, var(--fg) 5%, transparent)', border: '1px solid color-mix(in srgb, var(--fg) 12%, transparent)', borderRadius: 6, color: 'inherit' }}
                          >
                            <option value="low">LOW</option>
                            <option value="medium">MEDIUM</option>
                            <option value="high">HIGH</option>
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          value={editFields.description}
                          onChange={(e) => setEditFields((f) => ({ ...f, description: e.target.value }))}
                          placeholder="Notas (opcional)"
                          style={{ padding: '5px 8px', fontSize: '0.78rem', background: 'color-mix(in srgb, var(--fg) 4%, transparent)', border: '1px solid color-mix(in srgb, var(--fg) 10%, transparent)', borderRadius: 6, color: 'inherit', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.45 }}
                        />
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            onClick={() => void saveEdit(task.id)}
                            style={{ flex: 1, padding: '6px', borderRadius: 6, border: 'none', cursor: 'pointer', background: 'var(--color-accent-cyan)', color: 'var(--color-accent-cyan-fg, #000)', fontWeight: 700, fontSize: '0.72rem', fontFamily: 'JetBrains Mono, monospace' }}
                          >
                            ✓ GUARDAR
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            style={{ flex: 1, padding: '6px', borderRadius: 6, border: '1px solid color-mix(in srgb, var(--fg) 12%, transparent)', cursor: 'pointer', background: 'transparent', color: 'var(--color-text-secondary)', fontSize: '0.72rem', fontFamily: 'JetBrains Mono, monospace' }}
                          >
                            ✕ CANCELAR
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* ── View mode ── */
                      <div style={{ padding: '10px 12px', opacity: isDone ? 0.55 : 1, transition: 'opacity 0.25s' }}>
                        <div style={{ display: 'flex', gap: 10 }}>

                          {/* Checkbox */}
                          <button
                            type="button"
                            onClick={() => void handleToggleDone(task)}
                            title={isDone ? 'Deshacer' : 'Marcar como realizada'}
                            style={{
                              flexShrink: 0, width: 18, height: 18, marginTop: 3, borderRadius: 4,
                              border: `1.5px solid ${isDone ? doneBorder : borderColor}`,
                              background: isDone ? 'color-mix(in srgb, var(--success) 18%, transparent)' : 'transparent',
                              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                              color: 'var(--success)', fontSize: '0.7rem', fontWeight: 700, transition: 'all 0.15s',
                            }}
                          >
                            {isDone ? '✓' : ''}
                          </button>

                          {/* Body */}
                          <div style={{ flex: 1, minWidth: 0 }}>

                            {/* Title row — click to expand */}
                            <div
                              onClick={() => toggleExpand(task.id)}
                              style={{ cursor: 'pointer', display: 'flex', gap: 6, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 4 }}
                            >
                              <span style={{ fontSize: '0.82rem', fontWeight: 600, lineHeight: 1.4, textDecoration: isDone ? 'line-through' : 'none', color: isDone ? 'var(--fg-muted)' : 'var(--fg)', flex: 1, transition: 'color 0.2s' }}>
                                {task.title}
                              </span>
                              {isDone && (
                                <span style={{ fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--success)', fontFamily: 'JetBrains Mono, monospace', flexShrink: 0, marginTop: 2 }}>
                                  REALIZADA
                                </span>
                              )}
                              {!isDone && dueness === 'overdue' && (
                                <span style={{ fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--danger)', fontFamily: 'JetBrains Mono, monospace', flexShrink: 0, marginTop: 2 }}>
                                  VENCIDA
                                </span>
                              )}
                              {!isDone && dueness === 'today' && (
                                <span className="task-label-today" style={{ fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--warning)', fontFamily: 'JetBrains Mono, monospace', flexShrink: 0, marginTop: 2 }}>
                                  HOY
                                </span>
                              )}
                            </div>

                            {/* Meta: client + due date + priority */}
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: task.description ? 5 : 0 }}>
                              {client && (
                                <span style={{ fontSize: '0.65rem', padding: '1px 6px', borderRadius: 6, background: 'color-mix(in srgb, var(--fg) 6%, transparent)', color: 'var(--fg-2)' }}>
                                  {client.name}
                                </span>
                              )}
                              {task.due_date && (
                                <span style={{ fontSize: '0.65rem', fontWeight: 500, color: dueness === 'overdue' ? 'var(--danger)' : dueness === 'today' ? 'var(--warning)' : 'var(--fg-muted)' }}>
                                  Vence {new Date(`${task.due_date}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                                </span>
                              )}
                              <span style={{ fontSize: '0.6rem', fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: `${withAlpha(prioColor, '18')}`, color: prioColor, border: `1px solid ${withAlpha(prioColor, '30')}`, fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.04em' }}>
                                {task.priority.toUpperCase()}
                              </span>
                            </div>

                            {/* Notes — 2-line clamp when collapsed */}
                            {task.description && (
                              <p style={{
                                margin: 0, fontSize: '0.74rem', color: 'var(--fg-muted)', lineHeight: 1.45,
                                ...(isExpanded ? {} : { overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }),
                              }}>
                                {task.description}
                              </p>
                            )}

                            {/* Expanded: creation date */}
                            <div style={{ maxHeight: isExpanded ? '40px' : '0', overflow: 'hidden', transition: 'max-height 0.22s ease' }}>
                              <p style={{ margin: '5px 0 0', fontSize: '0.64rem', color: 'var(--fg-muted)' }}>
                                Creada {new Date(task.created_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}
                              </p>
                            </div>
                          </div>

                          {/* Right actions */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
                            {isDone ? (
                              <button
                                onClick={() => void handleToggleDone(task)}
                                style={{ fontSize: '0.62rem', padding: '3px 7px', borderRadius: 5, border: '1px solid color-mix(in srgb, var(--fg) 12%, transparent)', cursor: 'pointer', background: 'transparent', color: 'var(--color-text-secondary)', fontFamily: 'JetBrains Mono, monospace', whiteSpace: 'nowrap' }}
                              >
                                Deshacer
                              </button>
                            ) : (
                              <>
                                {isInternal && (
                                  <button
                                    className="task-delete-btn"
                                    title="Editar tarea"
                                    onClick={() => startEdit(task)}
                                    style={{ background: 'hsl(220 100% 60% / 0.1)', color: 'hsl(220,100%,70%)' }}
                                  >
                                    <Pencil size={12} />
                                  </button>
                                )}
                                {isInternal && (
                                  <button
                                    className="task-delete-btn"
                                    title="Eliminar tarea"
                                    onClick={async () => {
                                      if (!window.confirm(`¿Eliminar "${task.title}"?`)) return;
                                      const result = await deleteTask(task.id);
                                      if (result.error) setTaskNotice(result.error);
                                      else void reload();
                                    }}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Task creation modal */}
      {modalOpen && (
        <TaskCreateModal
          clients={clients}
          onClose={() => setModalOpen(false)}
          onCreated={() => {
            void reload();
            setTaskNotice('Tarea creada.');
            setTimeout(() => setTaskNotice(null), 3000);
          }}
        />
      )}
    </>
  );
}
