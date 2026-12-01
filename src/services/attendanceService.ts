import { supabase } from "../lib/supabase";
import type { PresenceEntry, Status, SeatRow } from "../types";

export async function fetchRooms() {
    const { data, error } = await supabase
        .from("rooms")
        .select("id, name")
        .order("sort_order")
        .order("id");
    if (error) throw error;
    return (data ?? []) as { id: number; name: string }[];
}

export async function fetchPresence(roomId: number): Promise<PresenceEntry[]> {
    const { data, error } = await supabase
        .from("attendance")
        .select(
            "user_id, status, checked_in_at, seats!inner(label, x, y, room_id), profiles(full_name, avatar_color)",
        )
        .is("checked_out_at", null)
        .eq("seats.room_id", roomId);

    if (error) throw error;

    return (data ?? []).map((row: any) => ({
        userId: row.user_id,
        name: row.profiles.full_name,
        status: row.status as Status,
        seatLabel: row.seats.label,
        x: row.seats.x,
        y: row.seats.y,
        color: parseInt(
            (row.profiles.avatar_color ?? "#4f46e5").replace("#", ""),
            16,
        ),
        checkedInAt: new Date(row.checked_in_at).toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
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
    if (!uid) throw new Error("Belum login");
    const { error } = await supabase
        .from("attendance")
        .update({ checked_out_at: new Date().toISOString() })
        .eq("user_id", uid)
        .is("checked_out_at", null);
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
function findFreeSpot(seats: { x: number; y: number }[]) {
    for (let y = 224; y <= 576; y += 176) {
        for (let x = 160; x <= 864; x += 176) {
            const clash = seats.some(
                (s) => Math.abs(s.x - x) < 170 && Math.abs(s.y - y) < 160,
            );
            if (!clash) return { x, y };
        }
    }
    return { x: 512, y: 400 };
}

export async function addSeat(roomId: number): Promise<SeatRow> {
    const { data: existing, error: e1 } = await supabase
        .from("seats")
        .select("id, label, x, y")
        .eq("room_id", roomId);
    if (e1) throw e1;

    const seats = (existing ?? []) as SeatRow[];
    const used = new Set(seats.map((s) => s.label));
    let n = 1;
    while (used.has(`K${n}`)) n++;
    const spot = findFreeSpot(seats);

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
