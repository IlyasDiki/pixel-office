import { useState } from 'react';
import SeatEditor from './SeatEditor';
import RoomEditor from './RoomEditor';
import { isCompactScreen } from '../lib/screen';
import type { Room } from '../types';

interface Props {
  rooms: Room[];
  roomId: number | null;
  onRoomsChanged: (selectId?: number) => Promise<void>;
}

export default function EditorPanel({ rooms, roomId, onRoomsChanged }: Props) {
  const [tab, setTab] = useState<'seat' | 'room'>('seat');
  // Di HP editor mulai tertutup supaya ruangan terlihat saat menyeret meja
  const [open, setOpen] = useState(() => !isCompactScreen());

  const tabStyle = (active: boolean) => ({
    flex: 1,
    padding: 8,
    cursor: 'pointer',
    fontWeight: active ? 700 : 400,
    background: active ? '#facc15' : '#2f3349',
    color: active ? '#111111' : '#ffffff',
    border: '1px solid #444',
    borderRadius: 6,
  });

  return (
    <div
      className={`panel panel-status${open ? '' : ' collapsed'}`}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <div style={{ display: 'flex', gap: 4 }}>
        {open && (
          <>
            <button style={tabStyle(tab === 'seat')} onClick={() => setTab('seat')}>Kursi</button>
            <button style={tabStyle(tab === 'room')} onClick={() => setTab('room')}>Ruangan</button>
          </>
        )}
        <button
          style={{ padding: 8 }}
          aria-label={open ? 'Ciutkan editor' : 'Buka editor'}
          onClick={() => setOpen(!open)}
        >
          {open ? '▾' : '✎ Editor'}
        </button>
      </div>
      <div style={{ display: open && tab === 'seat' ? 'block' : 'none' }}>
        <SeatEditor roomId={roomId} />
      </div>
      <div style={{ display: open && tab === 'room' ? 'block' : 'none' }}>
        <RoomEditor rooms={rooms} roomId={roomId} onChanged={onRoomsChanged} />
      </div>
    </div>
  );
}
