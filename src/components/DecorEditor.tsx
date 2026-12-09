import { useEffect, useState } from 'react';
import { EventBus } from '../game/EventBus';
import { DECOR, DECOR_KINDS } from '../game/pixelArt';
import { setSelectedDecorId, setSelectedSeatId } from '../game/roomState';
import { addDecor, deleteDecor, setDecorFlip } from '../services/attendanceService';
import type { DecorRow } from '../types';

export default function DecorEditor({ roomId }: { roomId: number | null }) {
  const [decor, setDecor] = useState<DecorRow | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onSelected = (d: DecorRow | null) => {
      setDecor(d);
      setMsg('');
    };
    // Setelah data dari database diperbarui, sinkronkan benda yang terpilih
    const onUpdated = (list: DecorRow[]) =>
      setDecor((prev) => (prev ? list.find((x) => x.id === prev.id) ?? null : null));
    EventBus.on('decor:selected', onSelected);
    EventBus.on('decor:updated', onUpdated);
    return () => {
      EventBus.off('decor:selected', onSelected);
      EventBus.off('decor:updated', onUpdated);
    };
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try {
      await action();
      EventBus.emit('presence:refresh');
    } catch (e) {
      setMsg((e as { message?: string }).message ?? 'Terjadi kesalahan');
    }
    setBusy(false);
  };

  const add = (kind: string) =>
    run(async () => {
      if (roomId === null) throw new Error('Ruangan belum dipilih');
      const created = await addDecor(roomId, kind);
      setSelectedDecorId(created.id);
      setSelectedSeatId(null);
      EventBus.emit('seat:selected', null);
      EventBus.emit('decor:selected', created);
    });

  const flip = () =>
    run(async () => {
      if (decor) await setDecorFlip(decor.id, !decor.flip);
    });

  const remove = () =>
    run(async () => {
      if (!decor) return;
      await deleteDecor(decor.id);
      setSelectedDecorId(null);
      EventBus.emit('decor:selected', null);
    });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 13 }}>Tambah benda</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        {DECOR_KINDS.map((kind) => (
          <button key={kind} disabled={busy} onClick={() => add(kind)} style={{ padding: 6 }}>
            {DECOR[kind].label}
          </button>
        ))}
      </div>

      {decor ? (
        <>
          <div style={{ fontSize: 13, marginTop: 4 }}>
            Terpilih: <b>{DECOR[decor.kind]?.label ?? decor.kind}</b>
          </div>
          <button disabled={busy} onClick={flip}>Cerminkan</button>
          <button disabled={busy} onClick={remove}>Hapus benda</button>
        </>
      ) : (
        <div style={{ fontSize: 13, opacity: 0.7 }}>
          Klik sebuah benda untuk memilihnya. Seret untuk memindahkan.
        </div>
      )}

      {msg && <div style={{ color: '#f87171', fontSize: 13 }}>{msg}</div>}
    </div>
  );
}
