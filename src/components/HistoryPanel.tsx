import { useEffect, useMemo, useState } from 'react';
import { fetchHistory, fetchPeople } from '../services/attendanceService';
import type { LogRow } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');

const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

function monthRange(value: string) {
  const [y, m] = value.split('-').map(Number);
  return { from: new Date(y, m - 1, 1), to: new Date(y, m, 1) };
}

const minutesBetween = (a: string, b: string) =>
  Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000));
const fmtDur = (min: number) => `${Math.floor(min / 60)}j ${pad(min % 60)}m`;
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short' });
const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const place = (r: LogRow) => (r.isWfh ? 'WFH' : `${r.room ?? '-'} / ${r.seat ?? '-'}`);

function csvCell(value: string) {
  // Cegah rumus di Excel (=, +, -, @) lalu bungkus dengan tanda kutip
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(rows: LogRow[], month: string) {
  const header = ['Nama', 'Tanggal', 'Masuk', 'Pulang', 'Durasi (menit)', 'Lokasi'];
  const lines = rows.map((r) =>
    [
      csvCell(r.name),
      dayKey(r.checkedIn),
      fmtTime(r.checkedIn),
      fmtTime(r.checkedOut),
      String(minutesBetween(r.checkedIn, r.checkedOut)),
      csvCell(place(r)),
    ].join(',')
  );
  const blob = new Blob(['\uFEFF' + [header.join(','), ...lines].join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `riwayat-kehadiran-${month}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

interface Props {
  isAdmin: boolean;
  onClose: () => void;
}

export default function HistoryPanel({ isAdmin, onClose }: Props) {
  const [month, setMonth] = useState(currentMonth());
  const [person, setPerson] = useState(''); // kosong = semua (admin) / diri sendiri (karyawan)
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [rows, setRows] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    fetchPeople().then(setPeople).catch(() => undefined);
  }, [isAdmin]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const { from, to } = monthRange(month);
    fetchHistory({ from, to, userId: person || undefined })
      .then((r) => {
        if (!cancelled) setRows(r);
      })
      .catch((e) => {
        if (!cancelled) setError((e as { message?: string }).message ?? 'Gagal memuat riwayat');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [month, person]);

  const summary = useMemo(() => {
    const totalMin = rows.reduce((s, r) => s + minutesBetween(r.checkedIn, r.checkedOut), 0);
    const days = new Set(rows.map((r) => `${r.userId}|${dayKey(r.checkedIn)}`)).size;
    const wfhDays = new Set(
      rows.filter((r) => r.isWfh).map((r) => `${r.userId}|${dayKey(r.checkedIn)}`)
    ).size;
    return { totalMin, days, wfhDays, avg: days ? Math.round(totalMin / days) : 0 };
  }, [rows]);

  const allPeople = isAdmin && !person;
  const cell = { padding: '6px 8px', borderBottom: '1px solid #333', whiteSpace: 'nowrap' as const };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 50, display: 'grid', placeItems: 'center',
        background: 'rgba(0,0,0,.6)', padding: 12,
      }}
    >
      <div
        style={{
          width: '100%', maxWidth: 720, maxHeight: '90vh', overflow: 'auto', boxSizing: 'border-box',
          padding: 16, borderRadius: 12, background: '#1f2233', color: '#fff', fontFamily: 'sans-serif',
          display: 'flex', flexDirection: 'column', gap: 12,
        }}
      >
        <strong style={{ fontSize: 18 }}>
          {isAdmin ? 'Riwayat kehadiran' : 'Riwayat kehadiran saya'}
        </strong>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <input
            type="month"
            value={month}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            style={{ padding: 8, fontSize: 16 }}
          />
          {isAdmin && (
            <select value={person} onChange={(e) => setPerson(e.target.value)} style={{ padding: 8, fontSize: 16 }}>
              <option value="">Semua karyawan</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
          {isAdmin && (
            <button disabled={rows.length === 0} onClick={() => downloadCsv(rows, month)} style={{ padding: 8 }}>
              Ekspor CSV
            </button>
          )}
        </div>

        <div style={{ fontSize: 14, lineHeight: 1.6 }}>
          {allPeople ? 'Total hari hadir (semua orang)' : 'Hari hadir'}: <b>{summary.days}</b>
          {' · '}Total jam: <b>{fmtDur(summary.totalMin)}</b>
          {' · '}Rata-rata per hari: <b>{fmtDur(summary.avg)}</b>
          {' · '}WFH: <b>{summary.wfhDays}</b> hari
        </div>

        {loading && <div>Memuat...</div>}
        {error && <div style={{ color: '#f87171', fontSize: 13 }}>{error}</div>}
        {!loading && !error && rows.length === 0 && (
          <div style={{ opacity: 0.7 }}>Belum ada data pada bulan ini.</div>
        )}
        {rows.length >= 1000 && (
          <div style={{ color: '#facc15', fontSize: 13 }}>
            Menampilkan 1000 data terbaru. Persempit dengan memilih satu karyawan.
          </div>
        )}

        {rows.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: 'left', opacity: 0.7 }}>
                  {isAdmin && <th style={cell}>Nama</th>}
                  <th style={cell}>Tanggal</th>
                  <th style={cell}>Masuk</th>
                  <th style={cell}>Pulang</th>
                  <th style={cell}>Durasi</th>
                  <th style={cell}>Lokasi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    {isAdmin && <td style={cell}>{r.name}</td>}
                    <td style={cell}>{fmtDate(r.checkedIn)}</td>
                    <td style={cell}>{fmtTime(r.checkedIn)}</td>
                    <td style={cell}>{fmtTime(r.checkedOut)}</td>
                    <td style={cell}>{fmtDur(minutesBetween(r.checkedIn, r.checkedOut))}</td>
                    <td style={cell}>{place(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ fontSize: 12, opacity: 0.6 }}>
          Sesi yang sedang berjalan baru tercatat setelah Pulang. Durasi dihitung dari jam masuk sampai jam pulang.
        </div>

        <button style={{ padding: 10 }} onClick={onClose}>Tutup</button>
      </div>
    </div>
  );
}
