import { useCallback, useEffect, useMemo, useState } from 'react';
import { EventBus } from '../game/EventBus';
import { fetchPeople, fetchPlans, setMyPlan } from '../services/attendanceService';
import type { PlanKind, PlanRow } from '../types';

const DAYS = 14;
const KINDS: PlanKind[] = ['office', 'wfh', 'off'];
const LABEL: Record<PlanKind, string> = { office: 'Kantor', wfh: 'WFH', off: 'Tidak masuk' };
const COLOR: Record<PlanKind, string> = { office: '#22c55e', wfh: '#9ca3af', off: '#f59e0b' };

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function shortLabel(d: Date, i: number) {
  if (i === 0) return 'Hari ini';
  if (i === 1) return 'Besok';
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' });
}

interface Props {
  userId: string;
  onClose: () => void;
}

export default function PlanPanel({ userId, onClose }: Props) {
  const days = useMemo(() => {
    const base = new Date();
    base.setHours(12, 0, 0, 0); // jam 12 siang menghindari geser tanggal karena zona waktu
    return Array.from({ length: DAYS }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return d;
    });
  }, []);

  const [selected, setSelected] = useState(() => ymd(days[0]));
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [rows, ppl] = await Promise.all([
        fetchPlans(ymd(days[0]), ymd(days[DAYS - 1])),
        fetchPeople(),
      ]);
      setPlans(rows);
      setPeople(ppl);
      setError('');
    } catch (e) {
      setError((e as { message?: string }).message ?? 'Gagal memuat rencana');
    }
    setLoading(false);
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  // Rencana rekan berubah: muat ulang
  useEffect(() => {
    EventBus.on('plans:changed', load);
    return () => {
      EventBus.off('plans:changed', load);
    };
  }, [load]);

  const ofDay = useMemo(() => plans.filter((p) => p.date === selected), [plans, selected]);
  const mine = ofDay.find((p) => p.userId === userId)?.kind ?? null;
  const notFilled = people.filter((p) => !ofDay.some((x) => x.userId === p.id));
  const officeCount = (date: string) =>
    plans.filter((p) => p.date === date && p.kind === 'office').length;
  const selectedDate = days.find((d) => ymd(d) === selected) ?? days[0];

  const choose = async (kind: PlanKind) => {
    setBusy(true);
    setError('');
    try {
      await setMyPlan(selected, mine === kind ? null : kind); // ketuk lagi = hapus
      await load();
    } catch (e) {
      setError((e as { message?: string }).message ?? 'Gagal menyimpan rencana');
    }
    setBusy(false);
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 50, display: 'grid', placeItems: 'center',
        background: 'rgba(0,0,0,.6)', padding: 12,
      }}
    >
      <div
        style={{
          width: '100%', maxWidth: 520, maxHeight: '90vh', overflow: 'auto', boxSizing: 'border-box',
          padding: 16, borderRadius: 12, background: '#1f2233', color: '#fff', fontFamily: 'sans-serif',
          display: 'flex', flexDirection: 'column', gap: 12,
        }}
      >
        <strong style={{ fontSize: 18 }}>Rencana kehadiran</strong>

        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
          {days.map((d, i) => {
            const key = ymd(d);
            const active = key === selected;
            const n = officeCount(key);
            return (
              <button
                key={key}
                onClick={() => setSelected(key)}
                style={{
                  flex: '0 0 auto', minWidth: 72, padding: '6px 8px', cursor: 'pointer',
                  fontWeight: active ? 700 : 400,
                  outline: active ? '2px solid #facc15' : 'none',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                }}
              >
                <span style={{ fontSize: 13 }}>{shortLabel(d, i)}</span>
                <span style={{ fontSize: 11, color: '#16a34a', minHeight: 14 }}>
                  {n > 0 ? `${n} masuk` : ''}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ fontSize: 15 }}>
          <b>
            {selectedDate.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}
          </b>
        </div>

        <div>
          <div style={{ fontSize: 13, marginBottom: 6 }}>Rencanaku</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {KINDS.map((k) => (
              <button
                key={k}
                disabled={busy}
                onClick={() => choose(k)}
                style={{
                  flex: 1, padding: 10, cursor: 'pointer',
                  fontWeight: mine === k ? 700 : 400,
                  outline: mine === k ? `3px solid ${COLOR[k]}` : 'none',
                }}
              >
                {LABEL[k]}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>
            Ketuk pilihan yang aktif sekali lagi untuk menghapusnya. Rencana terlihat oleh semua rekan.
          </div>
        </div>

        {loading && <div>Memuat...</div>}
        {error && <div style={{ color: '#f87171', fontSize: 13 }}>{error}</div>}

        {!loading &&
          KINDS.map((k) => {
            const list = ofDay.filter((p) => p.kind === k);
            return (
              <div key={k}>
                <div style={{ fontWeight: 700, color: COLOR[k] }}>
                  {LABEL[k]} ({list.length})
                </div>
                <div style={{ fontSize: 14, opacity: list.length ? 1 : 0.5 }}>
                  {list.length ? list.map((p) => p.name).join(', ') : '-'}
                </div>
              </div>
            );
          })}

        {!loading && (
          <div>
            <div style={{ fontWeight: 700, opacity: 0.8 }}>Belum mengisi ({notFilled.length})</div>
            <div style={{ fontSize: 14, opacity: notFilled.length ? 0.8 : 0.5 }}>
              {notFilled.length ? notFilled.map((p) => p.name).join(', ') : '-'}
            </div>
          </div>
        )}

        <button style={{ padding: 10 }} onClick={onClose}>Tutup</button>
      </div>
    </div>
  );
}
