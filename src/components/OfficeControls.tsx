import { useCallback, useEffect, useState } from "react";
import { EventBus } from "../game/EventBus";
import { supabase } from "../lib/supabase";
import {
    checkIn,
    checkOut,
    fetchFreeSeats,
    fetchMyAttendance,
    setStatus,
} from "../services/attendanceService";
import type { Room, Status } from "../types";

const STATUS_OPTIONS: { value: Status; label: string }[] = [
    { value: "at_desk", label: "Di meja" },
    { value: "meeting", label: "Meeting" },
    { value: "focus", label: "Fokus" },
    { value: "break", label: "Istirahat" },
];

interface Props {
    email: string;
    rooms: Room[];
    roomId: number | null;
    onRoomChange: (id: number) => void;
    onChangePassword: () => void;
    isAdmin: boolean;
    editing: boolean;
    onToggleEdit: () => void;
    onEditAvatar: () => void;
}

export default function OfficeControls({
    email,
    rooms,
    roomId,
    onRoomChange,
    onChangePassword,
    isAdmin,
    editing,
    onToggleEdit,
    onEditAvatar,
}: Props) {
    const [me, setMe] = useState<{ status: Status } | null>(null);
    const [freeSeats, setFreeSeats] = useState<{ id: number; label: string }[]>(
        [],
    );
    const [seatId, setSeatId] = useState<number | "">("");
    const [msg, setMsg] = useState("");
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            const mine = await fetchMyAttendance();
            setMe(mine);
            if (!mine && roomId !== null) {
                const seats = await fetchFreeSeats(roomId);
                setFreeSeats(seats);
                setSeatId((prev) =>
                    seats.some((s) => s.id === prev)
                        ? prev
                        : (seats[0]?.id ?? ""),
                );
            } else if (!mine) {
                setFreeSeats([]);
                setSeatId("");
            }
        } catch (e) {
            setMsg((e as { message?: string }).message ?? "Gagal memuat data");
        }
    }, [roomId]);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        EventBus.on("presence:updated", load);
        return () => {
            EventBus.off("presence:updated", load);
        };
    }, [load]);

    const run = async (action: () => Promise<void>) => {
        setBusy(true);
        setMsg("");
        try {
            await action();
            EventBus.emit("presence:refresh");
        } catch (e) {
            const err = e as { code?: string; message?: string };
            setMsg(
                err.code === "23505"
                    ? "Kursi itu baru saja diambil orang lain."
                    : (err.message ?? "Terjadi kesalahan"),
            );
        }
        await load();
        setBusy(false);
    };

    return (
        <div className="panel panel-controls">
            <div style={{ fontSize: 13, opacity: 0.7 }}>{email}</div>

            {rooms.length > 1 && (
                <>
                    <label style={{ fontSize: 13 }}>Ruangan</label>
                    <select
                        value={roomId ?? ""}
                        onChange={(e) => onRoomChange(Number(e.target.value))}
                    >
                        {rooms.map((r) => (
                            <option key={r.id} value={r.id}>
                                {r.name}
                            </option>
                        ))}
                    </select>
                </>
            )}

            {me ? (
                <>
                    <label style={{ fontSize: 13 }}>Status saya</label>
                    <select
                        value={me.status}
                        disabled={busy}
                        onChange={(e) =>
                            run(() => setStatus(e.target.value as Status))
                        }
                    >
                        {STATUS_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                                {o.label}
                            </option>
                        ))}
                    </select>
                    <button disabled={busy} onClick={() => run(checkOut)}>
                        Pulang
                    </button>
                </>
            ) : (
                <>
                    <label style={{ fontSize: 13 }}>Pilih kursi</label>
                    <select
                        value={seatId}
                        disabled={busy || freeSeats.length === 0}
                        onChange={(e) => setSeatId(Number(e.target.value))}
                    >
                        {freeSeats.length === 0 && (
                            <option value="">Semua kursi penuh</option>
                        )}
                        {freeSeats.map((s) => (
                            <option key={s.id} value={s.id}>
                                {s.label}
                            </option>
                        ))}
                    </select>
                    <button
                        disabled={busy || seatId === ""}
                        onClick={() => run(() => checkIn(Number(seatId)))}
                    >
                        Masuk Kantor
                    </button>
                </>
            )}
            {isAdmin && (
                <button disabled={busy} onClick={onToggleEdit}>
                    {editing ? "Selesai edit ruangan" : "Mode edit ruangan"}
                </button>
            )}
            <button disabled={busy} onClick={onEditAvatar}>Ubah avatar</button>
            <button disabled={busy} onClick={onChangePassword}>
                Ganti password
            </button>
            <button disabled={busy} onClick={() => supabase.auth.signOut()}>
                Keluar akun
            </button>
            {msg && <div style={{ color: "#f87171", fontSize: 13 }}>{msg}</div>}
        </div>
    );
}
