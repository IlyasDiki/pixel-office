import { useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { EventBus } from '../game/EventBus';

export function useRealtimePresence(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    // Gabungkan perubahan beruntun jadi satu refresh
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => EventBus.emit('presence:refresh'), 150);
    };

    let roomsTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRooms = () => {
      clearTimeout(roomsTimer);
      roomsTimer = setTimeout(() => EventBus.emit('rooms:changed'), 150);
    };

    let plansTimer: ReturnType<typeof setTimeout> | undefined;
    const schedulePlans = () => {
      clearTimeout(plansTimer);
      plansTimer = setTimeout(() => EventBus.emit('plans:changed'), 150);
    };

    const channel = supabase
      .channel('attendance-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'seats' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'decor' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_plan' }, schedulePlans)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, scheduleRooms)
      .subscribe((status) => {
        // Saat (re)connect, ambil data terbaru supaya perubahan yang terlewat ikut terambil
        if (status === 'SUBSCRIBED') schedule();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('Realtime status:', status);
        }
      });

    return () => {
      clearTimeout(timer);
      clearTimeout(roomsTimer);
      clearTimeout(plansTimer);
      supabase.removeChannel(channel);
    };
  }, [enabled]);
}
