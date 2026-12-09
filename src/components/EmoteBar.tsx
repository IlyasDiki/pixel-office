import { useEffect, useState } from 'react';
import { EventBus } from '../game/EventBus';
import { EMOTES } from '../game/emotes';
import { isCompactScreen } from '../lib/screen';
import { sendEmote } from '../services/attendanceService';
import type { PresenceEntry } from '../types';

export default function EmoteBar({ userId }: { userId: string }) {
  const [here, setHere] = useState(false);
  const [open, setOpen] = useState(false);
  const [cooling, setCooling] = useState(false);

  useEffect(() => {
    const onUpdated = (list: PresenceEntry[]) => setHere(list.some((p) => p.userId === userId));
    EventBus.on('presence:updated', onUpdated);
    return () => {
      EventBus.off('presence:updated', onUpdated);
    };
  }, [userId]);

  if (!here) return null;

  const send = async (key: string) => {
    if (cooling) return;
    setCooling(true);
    try {
      await sendEmote(key);
    } catch (e) {
      console.error('Gagal kirim emote:', e);
    }
    setTimeout(() => setCooling(false), 2000);
    if (isCompactScreen()) setOpen(false);
  };

  return (
    <div className="emote-bar">
      <button aria-label="Emote" onClick={() => setOpen(!open)}>{open ? '✕' : '🙂'}</button>
      {open &&
        Object.entries(EMOTES).map(([key, icon]) => (
          <button key={key} disabled={cooling} aria-label={key} onClick={() => send(key)}>
            {icon}
          </button>
        ))}
    </div>
  );
}
