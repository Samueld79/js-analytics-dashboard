import { Link } from 'react-router-dom';
import { EyeOff } from 'lucide-react';
import type { Client } from '../../lib/supabase';
import { formatCop, formatNumber } from '../../lib/utils';
import { ClientAvatar } from '../ClientAvatar';
import { StatBadge, type BadgeStatus } from './StatBadge';
import { SparklineChart } from './SparklineChart';
import { ProgressBar } from './ProgressBar';
import { PeriodToggle } from './PeriodToggle';
import { MiniDonut, type DonutSegment } from './MiniDonut';

// ── Public data shape ─────────────────────────────────────────────────────────

export interface ClientCardData {
  client:           Client;
  badge:            BadgeStatus;
  /** Meta del periodo que se está mirando (mes elegido o suma del año); null si no hay. */
  periodGoal:       number | null;
  /** true si el periodo es el mes en curso (muestra día/semana); false = mes pasado o año. */
  isCurrentPeriod:  boolean;
  isAllYear:        boolean;
  // Sales
  monthlySales:     number;
  daySales:         number;
  weekSales:        number;
  weekDelta:        number | null;
  salesSparkline:   number[];
  // Ads
  monthSpend:       number;
  weekSpend:        number;
  adsImpressions:   number;
  ctr:              number | null;
  cpm:              number | null;
  campaignCount:    number;
  campaignCountPrev: number;
  adSparkline:      number[];
  campaignMix:      DonutSegment[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = { active: 'Activo', paused: 'Pausado', churned: 'Inactivo' };

const SEP = <div className="client-card-divider" />;

// 52 semanas/año ÷ 12 meses ≈ 4.33 semanas/mes en promedio. Se usa este
// promedio fijo (en vez de contar las semanas exactas del mes en curso) para
// que la meta semanal se mantenga simple y estable mes a mes, sin "saltar"
// solo porque un mes calza con un fin de semana más o menos.
const AVG_WEEKS_PER_MONTH = 4.33;

// ── Skeleton card ─────────────────────────────────────────────────────────────

export function ClientCardSkeleton() {
  const block = (w: string, h: number, mt = 0) => (
    <div className="sk-pulse" style={{ width: w, height: h, marginTop: mt }} />
  );
  return (
    <div className="client-card" style={{ padding: 20, gap: 14 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div className="sk-pulse-slow" style={{ width: 44, height: 44, borderRadius: 10, flexShrink: 0 }} />
        <div style={{ flex: 1 }}>
          {block('70%', 12)}
          {block('45%', 8, 6)}
        </div>
      </div>
      <div style={{ height: 1, background: 'var(--cc-divider)' }} />
      {block('100%', 48)}
      <div style={{ height: 1, background: 'var(--cc-divider)' }} />
      {block('100%', 36)}
      <div style={{ height: 1, background: 'var(--cc-divider)' }} />
      {block('100%', 54)}
    </div>
  );
}

// ── Main card ─────────────────────────────────────────────────────────────────

export function ClientCard({ data: d, onHide }: { data: ClientCardData; onHide?: (clientId: string) => void }) {
  const { client: c } = d;

  const campaignDelta  = d.campaignCountPrev > 0 ? d.campaignCount - d.campaignCountPrev : null;
  const goal           = d.periodGoal;
  const hasGoal        = goal != null && goal > 0;
  const goalPct        = hasGoal ? Math.round((d.monthlySales / goal!) * 100) : 0;
  const goalMet        = hasGoal && d.monthlySales >= goal!;
  const hasAds         = d.monthSpend > 0 || d.campaignCount > 0;
  // Puramente derivado de monthly_goal — nada que guardar, se recalcula cada
  // vez que se renderiza la tarjeta.
  const weeklyGoal      = hasGoal && d.isCurrentPeriod ? goal! / AVG_WEEKS_PER_MONTH : null;

  return (
    <Link
      to={`/dashboard/cliente/${c.id}`}
      style={{ textDecoration: 'none', display: 'block', height: '100%' }}
      aria-label={`Ver perfil de ${c.name}`}
    >
      <div className="client-card" style={{ position: 'relative' }}>

        {onHide && (
          <button
            type="button"
            className="client-card-hide-btn"
            title="Ocultar del dashboard"
            aria-label={`Ocultar ${c.name} del dashboard`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onHide(c.id);
            }}
          >
            <EyeOff size={13} />
          </button>
        )}

        {/* ── Header ── */}
        <div style={{ padding: '16px 18px 14px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <ClientAvatar
            clientId={c.id}
            name={c.name}
            logoUrl={c.logo_url}
            size={48}
            borderRadius={12}
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--color-text-primary)', fontFamily: 'Outfit, sans-serif', lineHeight: 1.2 }}>
                {c.name}
              </span>
              <StatBadge status={d.badge} />
            </div>
            <div style={{ fontSize: '0.62rem', color: 'var(--color-text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
              {c.niche ?? '—'} · {STATUS_LABEL[c.status] ?? c.status}
            </div>
          </div>
        </div>

        {SEP}

        {/* ── Campañas activas + sparkline ── */}
        <div style={{ padding: '12px 18px' }}>
          <p style={{ margin: '0 0 6px', fontSize: '0.52rem', fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.12em', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
            Campañas activas
          </p>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <span style={{ fontSize: '2.1rem', fontWeight: 800, fontFamily: 'JetBrains Mono, monospace', color: 'var(--color-text-primary)', lineHeight: 1, letterSpacing: '-0.04em', fontVariantNumeric: 'tabular-nums' }}>
                {d.campaignCount > 0 ? d.campaignCount : '—'}
              </span>
              {campaignDelta !== null && (
                <p style={{ margin: '3px 0 0', fontSize: '0.58rem', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, color: campaignDelta >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {campaignDelta >= 0 ? '↑' : '↓'} {Math.abs(campaignDelta)} {Math.abs(campaignDelta) === 1 ? 'campaña' : 'campañas'} vs mes ant.
                </p>
              )}
            </div>
            {d.adSparkline.some((v) => v > 0) && (
              <div style={{ flex: 1, maxWidth: 120 }}>
                <SparklineChart data={d.adSparkline} color="var(--cc-accent)" width={120} height={48} filled />
              </div>
            )}
          </div>
        </div>

        {SEP}

        {/* ── Mes en curso: DÍA / SEMANA. Mes pasado o año: ventas del periodo ── */}
        <div style={{ padding: '12px 18px' }}>
          {d.isCurrentPeriod ? (
            <PeriodToggle
              dayValue={d.daySales}
              weekValue={d.weekSales}
              weekDelta={d.weekDelta}
            />
          ) : (
            <div style={{ fontFamily: 'JetBrains Mono, monospace', fontVariantNumeric: 'tabular-nums' }}>
              <p style={{ margin: '0 0 6px', fontSize: '0.52rem', letterSpacing: '0.12em', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                {d.isAllYear ? 'Ventas del año' : 'Ventas del mes'}
              </p>
              <p style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: 'var(--color-text-primary)', lineHeight: 1, letterSpacing: '-0.03em' }}>
                {d.monthlySales > 0 ? formatCop(d.monthlySales) : '—'}
              </p>
            </div>
          )}
        </div>

        {SEP}

        {/* ── Meta mensual ── */}
        <div style={{ padding: '12px 18px' }}>
          {hasGoal ? (
            <>
              <ProgressBar current={d.monthlySales} target={goal!} label={d.isAllYear ? 'Meta del año' : 'Meta mensual'} />
              {d.isCurrentPeriod ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                  <span style={{ fontSize: '0.56rem', color: 'var(--color-text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
                    Meta semanal
                  </span>
                  <span style={{ fontSize: '0.6rem', fontWeight: 600, color: 'var(--color-text-secondary)', fontFamily: 'JetBrains Mono, monospace', fontVariantNumeric: 'tabular-nums' }}>
                    {formatCop(weeklyGoal!)}
                  </span>
                </div>
              ) : (
                <div style={{ marginTop: 8, fontSize: '0.64rem', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: goalMet ? 'var(--success)' : 'var(--danger)' }}>
                  {goalMet ? '✓ Cumplió la meta' : '✗ No cumplió la meta'} ({goalPct}%)
                </div>
              )}
            </>
          ) : (
            <span style={{ fontSize: '0.6rem', color: 'var(--color-text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
              Sin meta definida
            </span>
          )}
        </div>

        {SEP}

        {/* ── Mix inversión + stats de ads ── */}
        <div style={{ padding: '12px 18px' }}>
          <p style={{ margin: '0 0 10px', fontSize: '0.52rem', fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.12em', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
            {d.isAllYear ? 'Ads del año' : 'Ads del mes'}
          </p>
          {hasAds ? (
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              {/* Donut */}
              <div style={{ flexShrink: 0 }}>
                <MiniDonut data={d.campaignMix} />
              </div>

              {/* Stats column */}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                {[
                  { icon: '💰', label: 'Inversión', value: formatCop(d.monthSpend) },
                  { icon: '📊', label: 'CTR',        value: d.ctr   != null ? `${d.ctr.toFixed(2)}%` : null },
                  { icon: '📈', label: 'CPM',        value: d.cpm   != null ? formatCop(d.cpm)        : null },
                  { icon: '👁',  label: 'Impr.',      value: d.adsImpressions > 0 ? formatNumber(d.adsImpressions) : null },
                ].filter((row) => row.value !== null).map((row) => (
                  <div key={row.label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.7rem', lineHeight: 1, flexShrink: 0 }}>{row.icon}</span>
                    <span style={{ fontSize: '0.6rem', color: 'var(--color-text-muted)', fontFamily: 'JetBrains Mono, monospace', flexShrink: 0 }}>
                      {row.label}:
                    </span>
                    <span style={{ fontSize: '0.64rem', fontWeight: 600, color: 'var(--color-text-secondary)', fontFamily: 'JetBrains Mono, monospace', fontVariantNumeric: 'tabular-nums', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <span style={{ fontSize: '0.6rem', color: 'var(--color-text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
              Sin actividad en ads
            </span>
          )}
        </div>

        {SEP}

        {/* ── CTA ── */}
        <div style={{
          marginTop: 'auto',
          padding: '11px 18px',
          textAlign: 'center',
          fontSize: '0.7rem', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace',
          color: 'var(--color-text-muted)', letterSpacing: '0.05em',
        }}>
          Ver perfil completo →
        </div>

      </div>
    </Link>
  );
}
