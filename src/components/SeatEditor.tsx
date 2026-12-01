import { useEffect, useState } from "react";
import { EventBus } from "../game/EventBus";
import { setSelectedSeatId } from "../game/roomState";
import { addSeat, deleteSeat, renameSeat } from "../services/attendanceService";
import type { SeatRow } from "../types";

export default function SeatEditor({ roomId }: { roomId: number | null }) {
    const [seat, setSeat] = useState<SeatRow | null>(null);
    const [label, setLabel] = useState("");
    const [msg, setMsg] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const onSelected = (s: SeatRow | null) => {
            setSeat(s);
            setLabel(s?.label ?? "");
            setMsg("");
        };
        // Setelah data kursi diperbarui dari database, sinkronkan kursi yang terpilih
        const onSeats = (list: SeatRow[]) =>
            setSeat((prev) =>
                prev ? (list.find((x) => x.id === prev.id) ?? null) : null,
            );
        EventBus.on("seat:selected", onSelected);
        EventBus.on("seats:updated", onSeats);
        return () => {
            EventBus.off("seat:selected", onSelected);
            EventBus.off("seats:updated", onSeats);
        };
    }, []);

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
                    ? "Nama kursi itu sudah dipakai di ruangan ini."
                    : (err.message ?? "Terjadi kesalahan"),
            );
        }
        setBusy(false);
    };

    const add = () =>
        run(async () => {
            if (roomId === null) throw new Error("Ruangan belum dipilih");
            const created = await addSeat(roomId);
            setSelectedSeatId(created.id);
            EventBus.emit("seat:selected", created);
        });

    const rename = () =>
        run(async () => {
            if (!seat) return;
            await renameSeat(seat.id, label);
        });

    const remove = () =>
        run(async () => {
            if (!seat) return;
            if (!window.confirm(`Hapus kursi ${seat.label}?`)) return;
            await deleteSeat(seat.id);
            setSelectedSeatId(null);
            EventBus.emit("seat:selected", null);
        });

    return (
        <div
            className="panel panel-status"
            style={{ display: "flex", flexDirection: "column", gap: 8 }}
        >
            <strong>Edit kursi</strong>
            <button disabled={busy} onClick={add}>
                + Tambah kursi
            </button>

            {seat ? (
                <>
                    <label style={{ fontSize: 13 }}>Nama kursi terpilih</label>
                    <input
                        value={label}
                        maxLength={12}
                        onChange={(e) => setLabel(e.target.value)}
                        style={{ padding: 8, fontSize: 16 }}
                    />
                    <button
                        disabled={
                            busy || !label.trim() || label.trim() === seat.label
                        }
                        onClick={rename}
                    >
                        Simpan nama
                    </button>
                    <button disabled={busy} onClick={remove}>
                        Hapus kursi
                    </button>
                </>
            ) : (
                <div style={{ fontSize: 13, opacity: 0.7 }}>
                    Klik sebuah meja untuk mengganti nama atau menghapusnya.
                    Seret meja untuk memindahkan.
                </div>
            )}

            {msg && <div style={{ color: "#f87171", fontSize: 13 }}>{msg}</div>}
        </div>
    );
}
