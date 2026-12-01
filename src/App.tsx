import { useEffect, useRef, useState } from "react";
import { IRefPhaserGame, PhaserGame } from "./PhaserGame";
import { EventBus } from "./game/EventBus";
import { setEditMode, setRoom, setSelectedSeatId } from "./game/roomState";
import StatusPanel from "./components/StatusPanel";
import PresenceList from "./components/PresenceList";
import LoginPage from "./components/LoginPage";
import SetPasswordPage from "./components/SetPasswordPage";
import OfficeControls from "./components/OfficeControls";
import { useAuth } from "./hooks/useAuth";
import { useRealtimePresence } from "./hooks/useRealtimePresence";
import { fetchIsAdmin, fetchRooms } from "./services/attendanceService";
import type { PresenceEntry, Room } from "./types";
import SeatEditor from "./components/SeatEditor";

function App() {
    const phaserRef = useRef<IRefPhaserGame | null>(null);
    const [selected, setSelected] = useState<PresenceEntry | null>(null);
    const [changing, setChanging] = useState(false);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [roomId, setRoomId] = useState<number | null>(null);
    const [isAdmin, setIsAdmin] = useState(false);
    const [editing, setEditing] = useState(false);
    const { session, loading, recovery, clearRecovery } = useAuth();

    useRealtimePresence(!!session);

    const userId = session?.user.id;

    // Daftar ruangan: sekali per akun yang login
    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        fetchRooms()
            .then((list) => {
                if (cancelled) return;
                setRooms(list);
                if (list[0]) {
                    setRoom(list[0]);
                    setRoomId(list[0].id);
                    EventBus.emit("presence:refresh");
                }
            })
            .catch((err) => console.error("Gagal ambil ruangan:", err));
        return () => {
            cancelled = true;
        };
    }, [userId]);

    // Status admin: dicek tiap akun berganti; mode edit selalu mati saat ganti akun
    useEffect(() => {
        setEditMode(false);
        setEditing(false);
        setIsAdmin(false);
        if (!userId) return;
        let cancelled = false;
        fetchIsAdmin().then((value) => {
            if (!cancelled) setIsAdmin(value);
        });
        return () => {
            cancelled = true;
        };
    }, [userId]);

    useEffect(() => {
        const onClick = (p: PresenceEntry) => setSelected(p);
        const onUpdated = (list: PresenceEntry[]) =>
            setSelected((prev) =>
                prev
                    ? (list.find((x) => x.userId === prev.userId) ?? null)
                    : null,
            );
        EventBus.on("avatar:clicked", onClick);
        EventBus.on("presence:updated", onUpdated);
        return () => {
            EventBus.off("avatar:clicked", onClick);
            EventBus.off("presence:updated", onUpdated);
        };
    }, []);

    const changeRoom = (id: number) => {
        const room = rooms.find((r) => r.id === id);
        if (!room) return;
        setRoom(room);
        setRoomId(id);
        setSelected(null);
        setSelectedSeatId(null);
        EventBus.emit("seat:selected", null);
        EventBus.emit("presence:refresh");
    };

    const toggleEdit = () => {
        const next = !editing;
        setEditing(next);
        setEditMode(next);
        setSelected(null);
        setSelectedSeatId(null);
        EventBus.emit("seat:selected", null);
        EventBus.emit("presence:refresh");
    };

    if (loading)
        return <div style={{ color: "#fff", padding: 24 }}>Memuat...</div>;
    if (!session) return <LoginPage />;

    const mustSetPassword =
        recovery || !session.user.user_metadata?.password_set;
    if (mustSetPassword || changing) {
        return (
            <SetPasswordPage
                title={
                    recovery
                        ? "Buat password baru"
                        : mustSetPassword
                          ? "Buat password Anda"
                          : "Ganti password"
                }
                onDone={() => {
                    clearRecovery();
                    setChanging(false);
                }}
                onCancel={
                    mustSetPassword ? undefined : () => setChanging(false)
                }
            />
        );
    }

    return (
        <div id="app">
            <PhaserGame ref={phaserRef} />
            <OfficeControls
                email={session.user.email ?? ""}
                rooms={rooms}
                roomId={roomId}
                onRoomChange={changeRoom}
                onChangePassword={() => setChanging(true)}
                isAdmin={isAdmin}
                editing={editing}
                onToggleEdit={toggleEdit}
            />
            <StatusPanel entry={selected} onClose={() => setSelected(null)} />
            {editing && isAdmin && <SeatEditor roomId={roomId} />}
            <PresenceList />
        </div>
    );
}

export default App;
