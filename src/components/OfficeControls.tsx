import { useCallback, useEffect, useState } from 'react';
import { EventBus } from '../game/EventBus';
import { supabase } from '../lib/supabase';
import { isCompactScreen } from '../lib/screen';
import {
  checkIn, checkInWfh, checkOut, fetchFreeSeats, fetchMyAttendance, moveSeat, setStatus,
} from '../services/attendanceService';
import type { Room, Status } from '../types';

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: 'at_desk', label: 'Di meja' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'focus', label: 'Fokus' },
  { value: 'break', label: 'Istirahat' },
];

interface Props {
  email: string;
  rooms: Room[];
  roomId: number | null;
  onRoomChange: (id: number) => void;
  onChangePassword: () => void;
  onEditAvatar: () => void;
  onOpenHistory: () => void;
  onOpenPlan: () => void;
  isAdmin: boolean;
  editing: boolean;
  onToggleEdit: () => void;
}

export default function OfficeControls({
  email, rooms, roomId, onRoomChange, onChangePassword, onEditAvatar, onOpenHistory, onOpenPlan,
  isAdmin, editing, onToggleEdit,
}: Props) {
  // Di HP menu mulai tertutup supaya ruangan terlihat penuh
  const [open, setOpen] = useState(() => !isCompactScreen());
  const [me, setMe] = useState<{ status: Status; seat_id: number | null } | null>(null);
  const [freeSeats, setFreeSeats] = useState<{ id: number; label: string }[]>([]);
  const [seatId, setSeatId] = useState<number | 'wfh' | ''>('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const mine = await fetchMyAttendance();
      setMe(mine);
      if (roomId !== null) {
        const seats = await fetchFreeSeats(roomId);
        setFreeSeats(seats);
        setSeatId((prev) => {
          if (mine) {
            const validWfh = mine.status !== 'wfh' && prev === 'wfh';
            if (validWfh || seats.some((s) => s.id === prev)) return prev;
            return seats[0]?.id ?? (mine.status !== 'wfh' ? 'wfh' : '');
          }
          return prev === 'wfh' || seats.some((s) => s.id === prev) ? prev : seats[0]?.id ?? 'wfh';
        });
      } else {
        setFreeSeats([]);
        setSeatId('');
      }
    } catch (e) {
      setMsg((e as { message?: string }).message ?? 'Gagal memuat data');
    }
  }, [roomId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    EventBus.on('presence:updated', load);
    return () => {
      EventBus.off('presence:updated', load);
    };
  }, [load]);

  // closeAfter: di layar ringkas, tutup menu setelah aksi berhasil
  const run = async (action: () => Promise<void>, closeAfter = false) => {
    setBusy(true);
    setMsg('');
    let ok = true;
    try {
      await action();
      EventBus.emit('presence:refresh');
    } catch (e) {
      ok = false;
      const err = e as { code?: string; message?: string };
      setMsg(
        err.code === '23505'
          ? 'Kursi itu baru saja diambil orang lain, atau kamu sudah tercatat masuk.'
          : err.message ?? 'Terjadi kesalahan'
      );
    }
    await load();
    setBusy(false);
    if (ok && closeAfter && isCompactScreen()) setOpen(false);
  };

  if (!open) {
    return (
      <div className="panel panel-controls collapsed">
        <button onClick={() => setOpen(true)}>☰ Menu</button>
      </div>
    );
  }

  return (
    <div className="panel panel-controls">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 13, opacity: 0.7, overflow: 'hidden', textOverflow: 'ellipsis' }}>{email}</div>
        <button aria-label="Tutup menu" onClick={() => setOpen(false)}>✕</button>
      </div>

      {rooms.length > 1 && (
        <>
          <label style={{ fontSize: 13 }}>Ruangan</label>
          <select value={roomId ?? ''} onChange={(e) => onRoomChange(Number(e.target.value))}>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </>
      )}

      {me ? (
        <>
          {me.status === 'wfh' ? (
            <div style={{ fontSize: 14 }}>Status saya: WFH</div>
          ) : (
            <>
              <label style={{ fontSize: 13 }}>Status saya</label>
              <select
                value={me.status}
                disabled={busy}
                onChange={(e) => run(() => setStatus(e.target.value as Status), true)}
              >
                {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </>
          )}
          <label style={{ fontSize: 13 }}>Pindah kursi</label>
          <select
            value={seatId}
            disabled={busy || (freeSeats.length === 0 && me.status === 'wfh')}
            onChange={(e) => setSeatId(e.target.value === 'wfh' ? 'wfh' : Number(e.target.value))}
          >
            {freeSeats.length === 0 && me.status === 'wfh' && (
              <option value="">Semua kursi penuh</option>
            )}
            {freeSeats.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            {me.status !== 'wfh' && <option value="wfh">WFH (tanpa kursi)</option>}
          </select>
          <button
            disabled={busy || seatId === ''}
            onClick={() =>
              run(
                () =>
                  moveSeat(
                    seatId as number | 'wfh',
                    me.status === 'wfh' && seatId !== 'wfh' ? 'at_desk' : undefined
                  ),
                true
              )
            }
          >
            Pindah kursi
          </button>
          <button disabled={busy} onClick={() => run(checkOut, true)}>
            {me.status === 'wfh' ? 'Selesai WFH' : 'Pulang'}
          </button>
        </>
      ) : (
        <>
          <label style={{ fontSize: 13 }}>Pilih kursi atau WFH</label>
          <select
            value={seatId}
            disabled={busy}
            onChange={(e) => setSeatId(e.target.value === 'wfh' ? 'wfh' : Number(e.target.value))}
          >
            {freeSeats.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            <option value="wfh">WFH (tanpa kursi)</option>
          </select>
          <button
            disabled={busy || seatId === ''}
            onClick={() =>
              run(() => (seatId === 'wfh' ? checkInWfh() : checkIn(Number(seatId))), true)
            }
          >
            {seatId === 'wfh' ? 'Mulai WFH' : 'Masuk Kantor'}
          </button>
        </>
      )}

      <button disabled={busy} onClick={onOpenPlan}>Rencana kehadiran</button>
      <button disabled={busy} onClick={onOpenHistory}>Riwayat kehadiran</button>
      <button disabled={busy} onClick={onEditAvatar}>Ubah avatar</button>
      {isAdmin && (
        <button disabled={busy} onClick={onToggleEdit}>
          {editing ? 'Selesai edit ruangan' : 'Mode edit ruangan'}
        </button>
      )}
      <button disabled={busy} onClick={onChangePassword}>Ganti password</button>
      <button disabled={busy} onClick={() => supabase.auth.signOut()}>Keluar akun</button>
      {msg && <div style={{ color: '#f87171', fontSize: 13 }}>{msg}</div>}
    </div>
  );
}
