import { useEffect, useState } from 'react';
import { addRoom, deleteRoom, moveRoom, renameRoom, resizeRoom } from '../services/attendanceService';
import type { Room } from '../types';

const PRESETS = [
  { label: 'Lebar', w: 1024, h: 768 },
  { label: 'Persegi', w: 896, h: 896 },
  { label: 'Tegak', w: 768, h: 1024 },
  { label: 'Tegak tinggi (HP)', w: 720, h: 1280 },
  { label: 'Besar', w: 1536, h: 1024 },
];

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

  const resize = (w: number, h: number) =>
    run(async () => {
      if (!current) return;
      if (w < current.width || h < current.height) {
        if (!window.confirm('Ruangan diperkecil. Benda yang berada di luar batas baru akan digeser masuk. Lanjutkan?')) {
          return;
        }
      }
      await resizeRoom(current.id, w, h);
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

      <div style={{ fontSize: 13, marginTop: 4 }}>
        Bentuk ruangan{current ? ` (${current.width}×${current.height})` : ''}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {PRESETS.map((p) => {
          const active = current?.width === p.w && current?.height === p.h;
          return (
            <button
              key={p.label}
              disabled={busy || !current}
              onClick={() => resize(p.w, p.h)}
              style={{
                padding: '6px 8px',
                fontWeight: active ? 700 : 400,
                outline: active ? '2px solid #facc15' : 'none',
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <button disabled={busy || !current || rooms.length <= 1} onClick={remove}>
        Hapus ruangan
      </button>
      <button disabled={busy} onClick={add}>+ Tambah ruangan</button>

      {msg && <div style={{ color: '#f87171', fontSize: 13 }}>{msg}</div>}
    </div>
  );
}
