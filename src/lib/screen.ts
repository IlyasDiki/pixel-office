// Layar "ringkas": HP posisi tegak, atau HP posisi mendatar (tinggi layar kecil).
// Aturan ini harus sama dengan media query di file CSS.
export const COMPACT_QUERY = '(max-width: 700px), (max-height: 520px)';

export const isCompactScreen = () =>
  typeof window !== 'undefined' && window.matchMedia(COMPACT_QUERY).matches;
