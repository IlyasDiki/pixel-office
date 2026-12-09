import { useState } from 'react';
import SeatEditor from './SeatEditor';
import RoomEditor from './RoomEditor';
import DecorEditor from './DecorEditor';
import { isCompactScreen } from '../lib/screen';
import type { Room } from '../types';

interface Props {
  rooms: Room[];
  roomId: number | null;
  onRoomsChanged: (selectId?: number) => Promise<void>;
}

type Tab = 'seat' | 'room' | 'decor';

const TABS: { key: Tab; label: string }[] = [
  { key: 'seat', label: 'Kursi' },
  { key: 'room', label: 'Ruangan' },
  { key: 'decor', label: 'Dekor' },
];

export default function EditorPanel({ rooms, roomId, onRoomsChanged }: Props) {
  const [tab, setTab] = useState<Tab>('seat');
  // Di HP editor mulai tertutup supaya ruangan terlihat saat menyeret
  const [open, setOpen] = useState(() => !isCompactScreen());

  const tabStyle = (active: boolean) => ({
    flex: 1,
    padding: 6,
    fontSize: 13,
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
        {open &&
          TABS.map((t) => (
            <button key={t.key} style={tabStyle(tab === t.key)} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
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
      <div style={{ display: open && tab === 'decor' ? 'block' : 'none' }}>
        <DecorEditor roomId={roomId} />
      </div>
    </div>
  );
}
