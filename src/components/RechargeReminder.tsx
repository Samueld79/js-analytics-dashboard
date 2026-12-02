import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

// Recordatorio de recarga de fondos de pauta.
// Ángeles Creando: días 29, 30, 31 (si el mes lo tiene), 1 y 2.
// Oral Estética: esos mismos días + 14, 15 y 16 (paga dos veces al mes).
const FIN_DE_MES = [29, 30, 31, 1, 2];
const REMINDERS = [
  { id: '37c7885c-e712-486a-8633-5f1cede2aff8', name: 'Ángeles Creando', days: FIN_DE_MES },
  { id: '801b736b-5cac-4409-a9d4-d2b151efb10f', name: 'Oral Estética', days: [...FIN_DE_MES, 14, 15, 16] },
];

function bogotaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [y, m, d] = parts.split('-').map(Number);
  return { key: parts, day: d, month: m, year: y };
}

function readDismissed(key: string) {
  try {
    return localStorage.getItem(`recharge-reminder-${key}`) === '1';
  } catch {
    return false;
  }
}

export function RechargeReminder() {
  const { isInternal } = useAuth();
  const today = useMemo(bogotaToday, []);
  const [dismissed, setDismissed] = useState(() => readDismissed(today.key));

  const due = REMINDERS.filter((r) => r.days.includes(today.day));
  if (!isInternal || dismissed || due.length === 0) return null;

  const close = () => {
    try {
      localStorage.setItem(`recharge-reminder-${today.key}`, '1');
    } catch {
      /* sin storage: solo se oculta en esta sesión */
    }
    setDismissed(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recordatorio de recarga de fondos"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'rgba(10,15,20,0.55)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          background: 'var(--surface, #FBF7F0)',
          color: 'var(--text, #0A0F14)',
          border: '1px solid var(--border, #E3DCCF)',
          borderRadius: 16,
          padding: 24,
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
          position: 'relative',
        }}
      >
        <button
          onClick={close}
          aria-label="Cerrar"
          style={{ position: 'absolute', top: 12, right: 12, background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
        >
          <X size={18} />
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <span style={{ width: 36, height: 36, borderRadius: 10, background: '#C6601F', color: '#fff', display: 'grid', placeItems: 'center' }}>
            <BellRing size={18} />
          </span>
          <h2 style={{ margin: 0, fontSize: 18 }}>Recargar fondos de pauta</h2>
        </div>
        <p style={{ margin: '0 0 12px', fontSize: 14, opacity: 0.8 }}>
          Para que la pauta no se detenga, revisa el saldo y avisa para recargar:
        </p>
        <ul style={{ margin: '0 0 18px', paddingLeft: 18, fontSize: 15, fontWeight: 600 }}>
          {due.map((r) => (
            <li key={r.id}>
              <Link to={`/clients/${r.id}`} onClick={close} style={{ color: 'inherit' }}>
                {r.name}
              </Link>
            </li>
          ))}
        </ul>
        <button
          onClick={close}
          style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: 'none', background: '#2E6F73', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
        >
          Entendido, ya lo gestiono
        </button>
        <p style={{ margin: '10px 0 0', fontSize: 12, opacity: 0.6, textAlign: 'center' }}>
          Vuelve a aparecer mañana mientras dure el período de recarga.
        </p>
      </div>
    </div>
  );
}
