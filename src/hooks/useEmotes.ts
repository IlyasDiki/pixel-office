import { useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { EventBus } from '../game/EventBus';

export function useEmotes(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      // Channel privat butuh token pengguna sebelum subscribe
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel('emotes', { config: { private: true } })
        .on('broadcast', { event: 'emote' }, ({ payload }) => {
          EventBus.emit('emote:received', payload);
        })
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.warn('Channel emote:', status);
          }
        });
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [enabled]);
}
