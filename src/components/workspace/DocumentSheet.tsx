import { forwardRef, type CSSProperties, type ReactNode } from 'react';
import brandLogo from '../../assets/brand-logo.png';
import type {
  ActaContent, CotizacionContent, GuiaContent, HistoriasContent, PlanContent, WorkspaceDocument,
} from '../../services/workspaceDocuments';

// Hoja A4 para PDF. Solo colores hexadecimales y estilos en línea: html2canvas
// no entiende variables CSS ni color-mix. Paleta de growthst.lat.
const INK = '#0A0F14';
const TEAL = '#2E6F73';
const ORANGE = '#C6601F';
const TEXT2 = '#44575A';
const CREAM = '#FBF7F0';
const CREAM2 = '#F3ECDF';
const LINE = '#E3D9C6';

const cop = (n: number) => '$' + Math.round(n).toLocaleString('es-CO');

function fmtDate(iso?: string | null, withDow = false): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('es-CO', {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: withDow ? undefined : 'numeric', weekday: withDow ? 'long' : undefined,
  });
}

function weekRange(weekStart?: string | null): string {
  if (!weekStart) return '';
  const [y, m, d] = weekStart.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + 6)).toISOString().slice(0, 10);
  return `Semana del ${fmtDate(weekStart).replace(/ de \d{4}$/, '')} al ${fmtDate(end)}`;
}

const h2: CSSProperties = { fontSize: 15, fontWeight: 700, color: TEAL, margin: '22px 0 8px', letterSpacing: 0.2 };
const p: CSSProperties = { fontSize: 12.5, lineHeight: 1.55, color: TEXT2, margin: '4px 0' };

function Row({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', gap: 10, padding: '7px 0', borderBottom: `1px solid ${LINE}`, fontSize: 12.5, color: INK, lineHeight: 1.45 }}>{children}</div>;
}

function Tasks({ items }: { items: { task: string; owner?: string; due?: string }[] }) {
  if (items.length === 0) return <p style={p}>Sin tareas esta semana.</p>;
  return (
    <div>
      {items.map((t, i) => (
        <Row key={i}>
          <span style={{ color: ORANGE, fontWeight: 700 }}>☐</span>
          <span style={{ flex: 1 }}>{t.task}</span>
          {(t.owner || t.due) && (
            <span style={{ color: TEXT2, fontSize: 11, whiteSpace: 'nowrap' }}>
              {[t.owner, t.due ? `para el ${fmtDate(t.due).replace(/ de \d{4}$/, '')}` : null].filter(Boolean).join(' · ')}
            </span>
          )}
        </Row>
      ))}
    </div>
  );
}

function Acta({ c, doc }: { c: ActaContent; doc: WorkspaceDocument }) {
  return (
    <>
      <p style={{ ...p, color: ORANGE, fontWeight: 700 }}>{weekRange(doc.week_start)}</p>
      {c.summary && <p style={{ ...p, fontSize: 13, color: INK }}>{c.summary}</p>}
      <h2 style={h2}>Lo que hacemos en Growth Strategy</h2>
      <Tasks items={c.agency} />
      <h2 style={h2}>Lo que necesitamos de ti esta semana</h2>
      <Tasks items={c.client} />
      {c.next_meeting && <p style={{ ...p, marginTop: 18 }}><strong style={{ color: INK }}>Próxima revisión:</strong> {c.next_meeting}</p>}
      {c.notes && <p style={p}>{c.notes}</p>}
    </>
  );
}

function Historias({ c }: { c: HistoriasContent }) {
  return (
    <>
      {c.notes && <p style={{ ...p, fontSize: 13, color: INK }}>{c.notes}</p>}
      {c.days.map((day) => (
        <div key={day.date} style={{ marginTop: 18, pageBreakInside: 'avoid' }}>
          <div style={{ background: CREAM2, borderLeft: `4px solid ${ORANGE}`, padding: '8px 12px' }}>
            <strong style={{ fontSize: 13.5, color: INK }}>{fmtDate(day.date, true).replace(/^./, (ch) => ch.toUpperCase())}</strong>
            {day.theme && <span style={{ color: TEAL, fontSize: 12, marginLeft: 10 }}>{day.theme}</span>}
          </div>
          {day.stories.map((s, i) => (
            <Row key={i}>
              <span style={{ width: 54, color: TEAL, fontWeight: 700, fontSize: 11.5 }}>{s.time ?? `#${i + 1}`}</span>
              <div style={{ flex: 1 }}>
                {s.format && <div style={{ fontSize: 10.5, color: ORANGE, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6 }}>{s.format}</div>}
                <div>{s.idea}</div>
                {s.copy && <div style={{ color: TEXT2, fontSize: 11.5, marginTop: 3 }}>Texto: {s.copy}</div>}
                {s.cta && <div style={{ color: TEAL, fontSize: 11.5, marginTop: 2 }}>Llamado a la acción: {s.cta}</div>}
              </div>
            </Row>
          ))}
        </div>
      ))}
    </>
  );
}

function Cotizacion({ c }: { c: CotizacionContent }) {
  const rows = c.items.map((i) => ({ ...i, sub: Number(i.qty) * Number(i.unit_price) }));
  const total = rows.reduce((s, r) => s + r.sub, 0);
  const th: CSSProperties = { textAlign: 'left', padding: '8px 10px', fontSize: 11, color: CREAM, background: INK, fontWeight: 700 };
  const td: CSSProperties = { padding: '8px 10px', fontSize: 12, color: INK, borderBottom: `1px solid ${LINE}`, verticalAlign: 'top' };
  return (
    <>
      <p style={{ ...p, fontSize: 14, color: INK, fontWeight: 700 }}>{c.service}</p>
      {c.intro && <p style={p}>{c.intro}</p>}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 14 }}>
        <thead>
          <tr>
            <th style={th}>Concepto</th>
            <th style={{ ...th, textAlign: 'center', width: 50 }}>Cant.</th>
            <th style={{ ...th, textAlign: 'right', width: 100 }}>Valor unitario</th>
            <th style={{ ...th, textAlign: 'right', width: 100 }}>Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td style={td}>{r.concept}{r.note && <div style={{ color: TEXT2, fontSize: 11, marginTop: 2 }}>{r.note}</div>}</td>
              <td style={{ ...td, textAlign: 'center' }}>{r.qty}</td>
              <td style={{ ...td, textAlign: 'right' }}>{cop(r.unit_price)}</td>
              <td style={{ ...td, textAlign: 'right' }}>{cop(r.sub)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <div style={{ background: CREAM2, borderLeft: `4px solid ${ORANGE}`, padding: '10px 16px', fontSize: 15, fontWeight: 700, color: INK }}>
          Total: {cop(total)} COP
        </div>
      </div>
      {c.valid_until && <p style={{ ...p, marginTop: 14 }}><strong style={{ color: INK }}>Vigencia:</strong> hasta el {fmtDate(c.valid_until)}</p>}
      {c.conditions && c.conditions.length > 0 && (
        <>
          <h2 style={h2}>Condiciones</h2>
          {c.conditions.map((x, i) => <p key={i} style={p}>• {x}</p>)}
        </>
      )}
      {c.notes && <p style={p}>{c.notes}</p>}
    </>
  );
}

function Plan({ c }: { c: PlanContent }) {
  const meta: CSSProperties = { fontSize: 11, color: TEXT2, marginTop: 6 };
  return (
    <>
      {c.intro && <p style={{ ...p, fontSize: 13, color: INK }}>{c.intro}</p>}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 14 }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', padding: '6px 8px', fontSize: 10.5, color: TEXT2, width: 24 }}>#</th>
            <th style={{ textAlign: 'left', padding: '6px 8px', fontSize: 10.5, color: TEXT2 }}>Problema</th>
            <th style={{ textAlign: 'left', padding: '6px 8px', fontSize: 10.5, color: TEXT2, width: 110 }}>Prioridad</th>
          </tr>
        </thead>
        <tbody>
          {c.problems.map((pr, i) => (
            <tr key={i}>
              <td style={{ padding: '6px 8px', fontSize: 12, fontWeight: 700, color: ORANGE, borderTop: `1px solid ${LINE}` }}>{i + 1}</td>
              <td style={{ padding: '6px 8px', fontSize: 12, color: INK, borderTop: `1px solid ${LINE}` }}>{pr.title}</td>
              <td style={{ padding: '6px 8px', fontSize: 11, color: TEAL, fontWeight: 700, borderTop: `1px solid ${LINE}` }}>{pr.priority ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {c.problems.map((pr, i) => (
        <div key={i} style={{ marginTop: 26, pageBreakInside: 'avoid' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, borderBottom: `2px solid ${INK}`, paddingBottom: 6 }}>
            <span style={{ fontSize: 26, fontWeight: 800, color: ORANGE }}>{i + 1}</span>
            <span style={{ fontSize: 16, fontWeight: 700, color: INK }}>{pr.title}</span>
          </div>
          {pr.context && <p style={p}>{pr.context}</p>}
          <h2 style={{ ...h2, margin: '12px 0 6px' }}>Solución</h2>
          {pr.solution.map((x, k) => <p key={k} style={p}>• {x}</p>)}
          <h2 style={{ ...h2, margin: '12px 0 6px' }}>Entregables</h2>
          {pr.deliverables.map((d, k) => (
            <Row key={k}>
              <span style={{ color: ORANGE, fontWeight: 700 }}>☐</span>
              <span style={{ flex: 1 }}>{d.item}</span>
              {d.owner && <span style={{ color: TEXT2, fontSize: 11, whiteSpace: 'nowrap' }}>{d.owner}</span>}
            </Row>
          ))}
          {(pr.owner || pr.decides) && (
            <p style={meta}>
              {pr.owner && <><strong style={{ color: INK }}>Responsable:</strong> {pr.owner}</>}
              {pr.owner && pr.decides && '   ·   '}
              {pr.decides && <><strong style={{ color: INK }}>Decide:</strong> {pr.decides}</>}
            </p>
          )}
          {pr.needs_from_client && <p style={meta}><strong style={{ color: INK }}>Necesitamos de ustedes:</strong> {pr.needs_from_client}</p>}
          {pr.note && <p style={meta}>{pr.note}</p>}
        </div>
      ))}
      {c.needs_from_client && c.needs_from_client.length > 0 && (
        <>
          <h2 style={{ ...h2, borderTop: `2px solid ${INK}`, paddingTop: 14, marginTop: 28, color: INK }}>Resumen de lo que necesitamos</h2>
          {c.needs_from_client.map((x, i) => <p key={i} style={p}>• {x}</p>)}
        </>
      )}
      {c.notes && <p style={p}>{c.notes}</p>}
    </>
  );
}

function Guia({ c }: { c: GuiaContent }) {
  const th: CSSProperties = { textAlign: 'left', padding: '7px 9px', fontSize: 10.5, color: CREAM, background: INK, fontWeight: 700 };
  const td: CSSProperties = { padding: '7px 9px', fontSize: 11.5, color: INK, borderBottom: `1px solid ${LINE}`, verticalAlign: 'top' };
  return (
    <>
      {c.intro && <p style={{ ...p, fontSize: 13, color: INK }}>{c.intro}</p>}
      {c.sections.map((sec, i) => (
        <div key={i} style={{ pageBreakInside: 'avoid' }}>
          <h2 style={h2}>{sec.heading}</h2>
          {sec.text && <p style={p}>{sec.text}</p>}
          {sec.bullets?.map((b, k) => <p key={k} style={p}>• {b}</p>)}
          {sec.quotes?.map((q, k) => (
            <div key={k} style={{ background: CREAM2, borderLeft: `4px solid ${TEAL}`, padding: '8px 12px', margin: '8px 0' }}>
              {q.label && <div style={{ fontSize: 10.5, fontWeight: 700, color: TEAL, marginBottom: 3 }}>{q.label}</div>}
              <div style={{ fontSize: 12, color: INK, lineHeight: 1.5 }}>{q.text}</div>
            </div>
          ))}
          {sec.table && (
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
              <thead><tr>{sec.table.headers.map((h, k) => <th key={k} style={th}>{h}</th>)}</tr></thead>
              <tbody>{sec.table.rows.map((r, k) => <tr key={k}>{r.map((cell, j) => <td key={j} style={td}>{cell}</td>)}</tr>)}</tbody>
            </table>
          )}
          {sec.note && <p style={{ ...p, fontSize: 11, fontStyle: 'italic' }}>{sec.note}</p>}
        </div>
      ))}
      {c.notes && <p style={p}>{c.notes}</p>}
    </>
  );
}

type Props = { doc: WorkspaceDocument; clientName: string };

export const DocumentSheet = forwardRef<HTMLDivElement, Props>(function DocumentSheet({ doc, clientName }, ref) {
  const label = doc.doc_type === 'acta' ? 'ACTA SEMANAL' : doc.doc_type === 'historias' ? 'PLANEACIÓN DE HISTORIAS' : doc.doc_type === 'plan' ? 'PLAN DE SOLUCIONES' : doc.doc_type === 'guia' ? 'GUÍA' : 'COTIZACIÓN';
  return (
    <div
      ref={ref}
      style={{
        width: 794, minHeight: 1050, background: '#FFFFFF', color: INK, boxSizing: 'border-box',
        fontFamily: 'Helvetica, Arial, sans-serif', padding: '36px 44px 28px', position: 'relative',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `3px solid ${INK}`, paddingBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src={brandLogo} alt="" style={{ width: 46, height: 46, display: 'block' }} />
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: 1.2, color: INK }}>GROWTH STRATEGY</div>
            <div style={{ fontSize: 9.5, letterSpacing: 2.4, color: TEXT2 }}>PARTNER DIGITAL</div>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: ORANGE, letterSpacing: 1.4 }}>{label}</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: INK, marginTop: 2 }}>{clientName}</div>
        </div>
      </div>

      <h1 style={{ fontSize: 22, color: INK, margin: '22px 0 4px', letterSpacing: -0.3 }}>{doc.title.replace(/^PRUEBA – /, 'PRUEBA · ')}</h1>

      {doc.doc_type === 'acta' && <Acta c={doc.content as ActaContent} doc={doc} />}
      {doc.doc_type === 'historias' && <Historias c={doc.content as HistoriasContent} />}
      {doc.doc_type === 'cotizacion' && <Cotizacion c={doc.content as CotizacionContent} />}
      {doc.doc_type === 'plan' && <Plan c={doc.content as PlanContent} />}
      {doc.doc_type === 'guia' && <Guia c={doc.content as GuiaContent} />}

      <div style={{ marginTop: 34, paddingTop: 10, borderTop: `1px solid ${LINE}`, fontSize: 10, color: TEXT2, background: CREAM, display: 'flex', justifyContent: 'space-between' }}>
        <span>Growth Strategy · Medellín, Colombia</span>
        <span>growthst.lat</span>
      </div>
    </div>
  );
});
