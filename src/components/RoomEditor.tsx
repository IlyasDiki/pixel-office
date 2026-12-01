import { useEffect, useState } from 'react';
import { addRoom, deleteRoom, moveRoom, renameRoom } from '../services/attendanceService';
import type { Room } from '../types';

interface Props {
  rooms: Room[];
  roomId: number | null;
  onChanged: (selectId?: number) => Promise<void>;
}

export default function RoomEditor({ rooms, roomId, onChanged }: Props) {
  const current = rooms.find((r) => r.id === roomId) ?? null;
  const index = current ? rooms.indexOf(current) : -1;
  const [name, setName] = useState(current?.name ?? '');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Isi kolom nama setiap kali ruangan aktif berganti atau namanya berubah
  useEffect(() => {
    setName(current?.name ?? '');
    setMsg('');
  }, [current?.id, current?.name]);

  const run = async (action: () => Promise<number | void>) => {
    setBusy(true);
    setMsg('');
    try {
      const selectId = await action();
      await onChanged(typeof selectId === 'number' ? selectId : undefined);
    } catch (e) {
      setMsg((e as { message?: string }).message ?? 'Terjadi kesalahan');
    }
    setBusy(false);
  };

  const add = () => run(async () => (await addRoom()).id);

  const rename = () =>
    run(async () => {
      if (current) await renameRoom(current.id, name);
    });

  const move = (dir: -1 | 1) =>
    run(async () => {
      if (current) await moveRoom(current.id, dir);
    });

  const remove = () =>
    run(async () => {
      if (!current) return;
      if (!window.confirm(`Hapus ruangan "${current.name}" beserta semua kursinya?`)) return;
      await deleteRoom(current.id);
    });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label style={{ fontSize: 13 }}>Nama ruangan aktif</label>
      <input
        value={name}
        maxLength={30}
        onChange={(e) => setName(e.target.value)}
        style={{ padding: 8, fontSize: 16 }}
      />
      <button
        disabled={busy || !current || !name.trim() || name.trim() === current.name}
        onClick={rename}
      >
        Simpan nama
      </button>

      <div style={{ display: 'flex', gap: 8 }}>
        <button style={{ flex: 1 }} disabled={busy || index <= 0} onClick={() => move(-1)}>
          ▲ Naik
        </button>
        <button
          style={{ flex: 1 }}
          disabled={busy || index < 0 || index >= rooms.length - 1}
          onClick={() => move(1)}
        >
          ▼ Turun
        </button>
      </div>

      <button disabled={busy || !current || rooms.length <= 1} onClick={remove}>
        Hapus ruangan
      </button>
      <button disabled={busy} onClick={add}>+ Tambah ruangan</button>

      {msg && <div style={{ color: '#f87171', fontSize: 13 }}>{msg}</div>}
    </div>
  );
}
