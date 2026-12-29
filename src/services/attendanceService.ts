import { supabase } from "../lib/supabase";
import { hexToInt } from "../game/pixelArt";
import type { AvatarLook, DecorRow, LogRow, PlanKind, PlanRow, PresenceEntry, Room, Status, SeatRow } from "../types";

export async function fetchRooms() {
    const { data, error } = await supabase
        .from("rooms")
        .select("id, name, width, height")
        .order("sort_order")
        .order("id");
    if (error) throw error;
    return (data ?? []) as Room[];
}

export async function fetchPresence(roomId: number): Promise<PresenceEntry[]> {
  const { data, error } = await supabase
    .from('attendance')
    .select(
      'user_id, status, checked_in_at, seats!inner(label, x, y, room_id), profiles(full_name, avatar_color, skin_color, hair_color, hair_style)'
    )
    .is('checked_out_at', null)
    .eq('seats.room_id', roomId);

  if (error) throw error;

  return (data ?? []).map((row: any) => ({
    userId: row.user_id,
    name: row.profiles.full_name,
    status: row.status as Status,
    seatLabel: row.seats.label,
    x: row.seats.x,
    y: row.seats.y,
    color: hexToInt(row.profiles.avatar_color, 0x4f46e5),
    skin: hexToInt(row.profiles.skin_color, 0xffd7b0),
    hair: hexToInt(row.profiles.hair_color, 0x3b2a20),
    hairStyle: row.profiles.hair_style ?? 0,
    checkedInAt: new Date(row.checked_in_at).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }));
}

async function currentUserId() {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
}

export async function fetchMyAttendance() {
    const uid = await currentUserId();
    if (!uid) return null;
    const { data, error } = await supabase
        .from("attendance")
        .select("status, seat_id")
        .eq("user_id", uid)
        .is("checked_out_at", null)
        .maybeSingle();
    if (error) throw error;
    return data as { status: Status; seat_id: number | null } | null;
}

export async function fetchFreeSeats(roomId: number) {
    const [seatsRes, takenRes] = await Promise.all([
        supabase
            .from("seats")
            .select("id, label")
            .eq("room_id", roomId)
            .order("id"),
        supabase
            .from("attendance")
            .select("seat_id")
            .is("checked_out_at", null),
    ]);
    if (seatsRes.error) throw seatsRes.error;
    if (takenRes.error) throw takenRes.error;
    const taken = new Set((takenRes.data ?? []).map((r) => r.seat_id));
    return (seatsRes.data ?? []).filter((s) => !taken.has(s.id));
}

export async function checkIn(seatId: number) {
    const uid = await currentUserId();
    if (!uid) throw new Error("Belum login");
    const { error } = await supabase
        .from("attendance")
        .insert({ user_id: uid, seat_id: seatId, status: "at_desk" });
    if (error) throw error;
}

export async function checkOut() {
  const uid = await currentUserId();
  if (!uid) throw new Error('Belum login');
  const { error } = await supabase.from('attendance').delete().eq('user_id', uid);
  if (error) throw error;
}

export async function setStatus(status: Status) {
    const uid = await currentUserId();
    if (!uid) throw new Error("Belum login");
    const { error } = await supabase
        .from("attendance")
        .update({ status })
        .eq("user_id", uid)
        .is("checked_out_at", null);
    if (error) throw error;
}

export async function moveSeat(seatId: number | "wfh", nextStatus?: Status) {
    const uid = await currentUserId();
    if (!uid) throw new Error("Belum login");
    const patch =
        seatId === "wfh"
            ? { seat_id: null, status: "wfh" as Status }
            : { seat_id: seatId, ...(nextStatus ? { status: nextStatus } : {}) };
    const { data, error } = await supabase
        .from("attendance")
        .update(patch)
        .eq("user_id", uid)
        .is("checked_out_at", null)
        .select("id");
    if (error) throw error;
    if (!data || data.length === 0)
        throw new Error("Sesi aktif tidak ditemukan");
}

export async function fetchSeats(roomId: number): Promise<SeatRow[]> {
    const { data, error } = await supabase
        .from("seats")
        .select("id, label, x, y")
        .eq("room_id", roomId)
        .order("id");
    if (error) throw error;
    return (data ?? []) as SeatRow[];
}

export async function updateSeatPosition(id: number, x: number, y: number) {
    const { data, error } = await supabase
        .from("seats")
        .update({ x, y })
        .eq("id", id)
        .select("id");
    if (error) throw error;
    // Aturan RLS tidak melempar error, hanya mengubah 0 baris. Cek sendiri.
    if (!data || data.length === 0)
        throw new Error("Tidak diizinkan atau kursi tidak ditemukan");
}

export async function fetchIsAdmin(): Promise<boolean> {
    const uid = await currentUserId();
    if (!uid) return false;
    const { data, error } = await supabase
        .from("admins")
        .select("user_id")
        .eq("user_id", uid)
        .maybeSingle();
    if (error) {
        console.error("Gagal cek admin:", error);
        return false;
    }
    return !!data;
}

// Cari petak kosong pertama untuk kursi baru (kisi 176 piksel)
function findFreeSpot(seats: { x: number; y: number }[], w: number, h: number) {
  for (let y = 224; y <= h - 192; y += 176) {
    for (let x = 160; x <= w - 160; x += 176) {
      const clash = seats.some((s) => Math.abs(s.x - x) < 170 && Math.abs(s.y - y) < 160);
      if (!clash) return { x, y };
    }
  }
  return { x: Math.round(w / 2 / 8) * 8, y: 400 };
}

export async function addSeat(roomId: number): Promise<SeatRow> {
    const { data: room, error: e0 } = await supabase
        .from("rooms")
        .select("width, height")
        .eq("id", roomId)
        .single();
    if (e0) throw e0;

    const { data: existing, error: e1 } = await supabase
        .from("seats")
        .select("id, label, x, y")
        .eq("room_id", roomId);
    if (e1) throw e1;

    const seats = (existing ?? []) as SeatRow[];
    const used = new Set(seats.map((s) => s.label));
    let n = 1;
    while (used.has(`K${n}`)) n++;
    const spot = findFreeSpot(seats, room.width, room.height);

    const { data, error } = await supabase
        .from("seats")
        .insert({ room_id: roomId, label: `K${n}`, x: spot.x, y: spot.y })
        .select("id, label, x, y")
        .single();
    if (error) throw error;
    return data as SeatRow;
}

export async function renameSeat(id: number, label: string) {
    const clean = label.trim();
    if (!clean) throw new Error("Nama kursi tidak boleh kosong");
    if (clean.length > 12) throw new Error("Nama kursi maksimal 12 karakter");
    const { data, error } = await supabase
        .from("seats")
        .update({ label: clean })
        .eq("id", id)
        .select("id");
    if (error) throw error; // kode 23505 = nama sudah dipakai di ruangan ini
    if (!data || data.length === 0)
        throw new Error("Tidak diizinkan atau kursi tidak ditemukan");
}

export async function deleteSeat(id: number) {
    // Kursi yang sedang dipakai tidak boleh dihapus
    const { data: busy, error: e1 } = await supabase
        .from("attendance")
        .select("profiles(full_name)")
        .eq("seat_id", id)
        .is("checked_out_at", null);
    if (e1) throw e1;
    if (busy && busy.length > 0) {
        const name = (busy[0] as any).profiles?.full_name ?? "seseorang";
        throw new Error(
            `Kursi sedang dipakai ${name}. Minta mereka Pulang dulu.`,
        );
    }

    const { data, error } = await supabase
        .from("seats")
        .delete()
        .eq("id", id)
        .select("id");
    if (error) throw error;
    if (!data || data.length === 0)
        throw new Error("Tidak diizinkan atau kursi tidak ditemukan");
}

export async function addRoom(): Promise<Room> {
  const { data: existing, error: e1 } = await supabase
    .from('rooms')
    .select('id, name, sort_order');
  if (e1) throw e1;
  const rows = existing ?? [];
  const names = new Set(rows.map((r) => r.name));
  let n = rows.length + 1;
  while (names.has(`Ruangan ${n}`)) n++;
  const nextOrder = rows.reduce((m, r) => Math.max(m, r.sort_order), 0) + 1;

  const { data, error } = await supabase
    .from('rooms')
    .insert({ name: `Ruangan ${n}`, sort_order: nextOrder })
    .select('id, name, width, height')
    .single();
  if (error) throw error;
  return data as Room;
}

export async function renameRoom(id: number, name: string) {
  const clean = name.trim();
  if (!clean) throw new Error('Nama ruangan tidak boleh kosong');
  if (clean.length > 30) throw new Error('Nama ruangan maksimal 30 karakter');
  const { data, error } = await supabase
    .from('rooms')
    .update({ name: clean })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Tidak diizinkan atau ruangan tidak ditemukan');
}

// Tukar posisi dengan tetangganya, lalu beri nomor urut ulang 0..n-1
export async function moveRoom(id: number, direction: -1 | 1) {
  const { data, error } = await supabase
    .from('rooms')
    .select('id')
    .order('sort_order')
    .order('id');
  if (error) throw error;
  const ids = (data ?? []).map((r) => r.id as number);
  const i = ids.indexOf(id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];

  const results = await Promise.all(
    ids.map((rid, index) =>
      supabase.from('rooms').update({ sort_order: index }).eq('id', rid).select('id')
    )
  );
  for (const r of results) {
    if (r.error) throw r.error;
    if (!r.data || r.data.length === 0) throw new Error('Tidak diizinkan');
  }
}

export async function deleteRoom(id: number) {
  const { data: all, error: e0 } = await supabase.from('rooms').select('id');
  if (e0) throw e0;
  if ((all ?? []).length <= 1) throw new Error('Tidak bisa menghapus ruangan terakhir.');

  // Ruangan tidak boleh dihapus kalau masih ada yang duduk di kursinya
  const { data: busy, error: e1 } = await supabase
    .from('attendance')
    .select('seats!inner(room_id), profiles(full_name)')
    .is('checked_out_at', null)
    .eq('seats.room_id', id);
  if (e1) throw e1;
  if (busy && busy.length > 0) {
    const name = (busy[0] as any).profiles?.full_name ?? 'seseorang';
    throw new Error(`Masih ada yang di ruangan ini (${name}). Minta mereka Pulang dulu.`);
  }

  const { data, error } = await supabase.from('rooms').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Tidak diizinkan atau ruangan tidak ditemukan');
}

export async function fetchMyLook(): Promise<AvatarLook | null> {
  const uid = await currentUserId();
  if (!uid) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('avatar_color, skin_color, hair_color, hair_style')
    .eq('id', uid)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    shirt: data.avatar_color ?? '#4f46e5',
    skin: data.skin_color ?? '#ffd7b0',
    hair: data.hair_color ?? '#3b2a20',
    hairStyle: data.hair_style ?? 0,
  };
}

export async function saveMyLook(look: AvatarLook) {
  const uid = await currentUserId();
  if (!uid) throw new Error('Belum login');
  const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);
  if (!isHex(look.shirt) || !isHex(look.skin) || !isHex(look.hair)) {
    throw new Error('Format warna tidak valid');
  }
  if (!Number.isInteger(look.hairStyle) || look.hairStyle < 0 || look.hairStyle > 3) {
    throw new Error('Gaya rambut tidak valid');
  }
  const { data, error } = await supabase
    .from('profiles')
    .update({
      avatar_color: look.shirt,
      skin_color: look.skin,
      hair_color: look.hair,
      hair_style: look.hairStyle,
    })
    .eq('id', uid)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Profil tidak ditemukan atau tidak diizinkan');
}

// Orang yang sedang WFH (sesi aktif tanpa kursi)
export async function fetchWfh(): Promise<PresenceEntry[]> {
  const { data, error } = await supabase
    .from('attendance')
    .select(
      'user_id, status, checked_in_at, profiles(full_name, avatar_color, skin_color, hair_color, hair_style)'
    )
    .is('checked_out_at', null)
    .is('seat_id', null)
    .eq('status', 'wfh');
  if (error) throw error;

  return (data ?? []).map((row: any) => ({
    userId: row.user_id,
    name: row.profiles.full_name,
    status: 'wfh' as Status,
    seatLabel: 'WFH',
    x: 0,
    y: 0,
    color: hexToInt(row.profiles.avatar_color, 0x4f46e5),
    skin: hexToInt(row.profiles.skin_color, 0xffd7b0),
    hair: hexToInt(row.profiles.hair_color, 0x3b2a20),
    hairStyle: row.profiles.hair_style ?? 0,
    checkedInAt: new Date(row.checked_in_at).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }));
}

export async function checkInWfh() {
  const uid = await currentUserId();
  if (!uid) throw new Error('Belum login');
  const { error } = await supabase
    .from('attendance')
    .insert({ user_id: uid, seat_id: null, status: 'wfh' });
  if (error) throw error;
}

// Karyawan hanya mendapat barisnya sendiri; admin mendapat semua (diatur oleh RLS di database)
export async function fetchHistory(opts: {
  from: Date;
  to: Date;
  userId?: string;
}): Promise<LogRow[]> {
  let query = supabase
    .from('attendance_log')
    .select('id, user_id, room_name, seat_label, is_wfh, checked_in_at, checked_out_at, profiles(full_name)')
    .gte('checked_in_at', opts.from.toISOString())
    .lt('checked_in_at', opts.to.toISOString())
    .order('checked_in_at', { ascending: false })
    .limit(1000);
  if (opts.userId) query = query.eq('user_id', opts.userId);

  const { data, error } = await query;
  if (error) throw error;

  return (data ?? []).map((row: any) => ({
    id: row.id,
    userId: row.user_id,
    name: row.profiles?.full_name ?? 'Tanpa nama',
    room: row.room_name,
    seat: row.seat_label,
    isWfh: row.is_wfh,
    checkedIn: row.checked_in_at,
    checkedOut: row.checked_out_at,
  }));
}

export async function fetchPeople(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name')
    .order('full_name');
  if (error) throw error;
  return (data ?? []).map((p: any) => ({ id: p.id, name: p.full_name }));
}

export async function sendEmote(emote: string) {
  const { error } = await supabase.rpc('send_emote', { p_emote: emote });
  if (error) throw error;
}

export async function fetchDecor(roomId: number): Promise<DecorRow[]> {
  const { data, error } = await supabase
    .from('decor')
    .select('id, kind, x, y, flip')
    .eq('room_id', roomId)
    .order('id');
  if (error) throw error;
  return (data ?? []) as DecorRow[];
}

const WALL_KINDS = ['window', 'whiteboard', 'door'];

export async function addDecor(roomId: number, kind: string): Promise<DecorRow> {
  const { data: room, error: e0 } = await supabase
    .from('rooms')
    .select('width, height')
    .eq('id', roomId)
    .single();
  if (e0) throw e0;

  const { count, error: e1 } = await supabase
    .from('decor')
    .select('id', { count: 'exact', head: true })
    .eq('room_id', roomId);
  if (e1) throw e1;
  const n = count ?? 0;
  if (n >= 80) throw new Error('Batas dekorasi per ruangan: 80');

  const wall = WALL_KINDS.includes(kind);
  const x = Math.min(192 + (n % 6) * 128, room.width - 40);
  const y = wall ? 80 : Math.round(room.height / 2 / 8) * 8;

  const { data, error } = await supabase
    .from('decor')
    .insert({ room_id: roomId, kind, x, y })
    .select('id, kind, x, y, flip')
    .single();
  if (error) throw error;
  return data as DecorRow;
}

export async function updateDecorPosition(id: number, x: number, y: number) {
  const { data, error } = await supabase.from('decor').update({ x, y }).eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Tidak diizinkan atau benda tidak ditemukan');
}

export async function setDecorFlip(id: number, flip: boolean) {
  const { data, error } = await supabase.from('decor').update({ flip }).eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Tidak diizinkan atau benda tidak ditemukan');
}

export async function deleteDecor(id: number) {
  const { data, error } = await supabase.from('decor').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Tidak diizinkan atau benda tidak ditemukan');
}

export async function resizeRoom(roomId: number, width: number, height: number) {
  const { error } = await supabase.rpc('resize_room', {
    p_room_id: roomId,
    p_width: width,
    p_height: height,
  });
  if (error) throw error;
}

export async function fetchPlans(fromYmd: string, toYmd: string): Promise<PlanRow[]> {
  const { data, error } = await supabase
    .from('attendance_plan')
    .select('user_id, plan_date, kind, profiles(full_name)')
    .gte('plan_date', fromYmd)
    .lte('plan_date', toYmd)
    .order('plan_date');
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    userId: r.user_id,
    name: r.profiles?.full_name ?? 'Tanpa nama',
    date: r.plan_date,
    kind: r.kind as PlanKind,
  }));
}

// kind = null berarti menghapus rencana hari itu
export async function setMyPlan(dateYmd: string, kind: PlanKind | null) {
  const uid = await currentUserId();
  if (!uid) throw new Error('Belum login');
  if (kind === null) {
    const { error } = await supabase
      .from('attendance_plan')
      .delete()
      .eq('user_id', uid)
      .eq('plan_date', dateYmd);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from('attendance_plan')
    .upsert({ user_id: uid, plan_date: dateYmd, kind }, { onConflict: 'user_id,plan_date' });
  if (error) throw error;
}
