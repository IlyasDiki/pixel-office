import { useCallback, useEffect, useRef, useState } from 'react';
import { IRefPhaserGame, PhaserGame } from './PhaserGame';
import { EventBus } from './game/EventBus';
import { setEditMode, setRoom, setSelectedDecorId, setSelectedSeatId } from './game/roomState';
import StatusPanel from './components/StatusPanel';
import PresenceList from './components/PresenceList';
import LoginPage from './components/LoginPage';
import SetPasswordPage from './components/SetPasswordPage';
import OfficeControls from './components/OfficeControls';
import EditorPanel from './components/EditorPanel';
import AvatarEditor from './components/AvatarEditor';
import HistoryPanel from './components/HistoryPanel';
import PlanPanel from './components/PlanPanel';
import ZoomControls from './components/ZoomControls';
import Toast from './components/Toast';
import EmoteBar from './components/EmoteBar';
import { useAuth } from './hooks/useAuth';
import { useRealtimePresence } from './hooks/useRealtimePresence';
import { useEmotes } from './hooks/useEmotes';
import { fetchIsAdmin, fetchRooms } from './services/attendanceService';
import type { PresenceEntry, Room } from './types';

function App() {
    const phaserRef = useRef<IRefPhaserGame | null>(null);
    const [selected, setSelected] = useState<PresenceEntry | null>(null);
    const [changing, setChanging] = useState(false);
    const [rooms, setRooms] = useState<Room[]>([]);
    const [roomId, setRoomId] = useState<number | null>(null);
    const [isAdmin, setIsAdmin] = useState(false);
    const [editing, setEditing] = useState(false);
    const [avatarOpen, setAvatarOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [planOpen, setPlanOpen] = useState(false);
    const { session, loading, recovery, clearRecovery } = useAuth();
    const roomIdRef = useRef<number | null>(null);

    useRealtimePresence(!!session);
    useEmotes(!!session);

    useEffect(() => {
        roomIdRef.current = roomId;
    }, [roomId]);

    // Muat ulang daftar ruangan. Ruangan aktif dipertahankan kalau masih ada;
    // kalau sudah dihapus, pindah ke ruangan pertama.
    // Catatan: ref dibaca SETELAH await supaya tidak balapan dengan pembaruan lain.
    const reloadRooms = useCallback(async (selectId?: number) => {
        const list = await fetchRooms();
        setRooms(list);
        const wanted = selectId ?? roomIdRef.current;
        const target = list.find((r) => r.id === wanted) ?? list[0] ?? null;
        if (!target) return;
        const roomChanged = target.id !== roomIdRef.current;
        roomIdRef.current = target.id;
        setRoom(target);
        setRoomId(target.id);
        if (roomChanged) {
            setSelectedSeatId(null);
            setSelectedDecorId(null);
            EventBus.emit('seat:selected', null);
            EventBus.emit('decor:selected', null);
        }
        EventBus.emit('presence:refresh');
    }, []);

    const userId = session?.user.id;

    // Daftar ruangan: sekali per akun yang login
    useEffect(() => {
        if (!userId) return;
        reloadRooms().catch((err) => console.error('Gagal ambil ruangan:', err));
    }, [userId, reloadRooms]);

    // Ruangan diubah (oleh admin mana pun) -> muat ulang
    useEffect(() => {
        const onRoomsChanged = () => {
            reloadRooms().catch((err) => console.error('Gagal muat ulang ruangan:', err));
        };
        EventBus.on('rooms:changed', onRoomsChanged);
        return () => {
            EventBus.off('rooms:changed', onRoomsChanged);
        };
    }, [reloadRooms]);

    // Status admin: dicek tiap akun berganti; mode edit selalu mati saat ganti akun
    useEffect(() => {
        setEditMode(false);
        setEditing(false);
        setIsAdmin(false);
        setAvatarOpen(false);
        setHistoryOpen(false);
        setPlanOpen(false);
        if (!userId) return;
        let cancelled = false;
        fetchIsAdmin().then((value) => {
            if (!cancelled) setIsAdmin(value);
        });
        return () => { cancelled = true; };
    }, [userId]);

    useEffect(() => {
        const onClick = (p: PresenceEntry) => setSelected(p);
        const onUpdated = (list: PresenceEntry[]) =>
            setSelected((prev) =>
                prev ? list.find((x) => x.userId === prev.userId) ?? null : null
            );
        EventBus.on('avatar:clicked', onClick);
        EventBus.on('presence:updated', onUpdated);
        return () => {
            EventBus.off('avatar:clicked', onClick);
            EventBus.off('presence:updated', onUpdated);
        };
    }, []);

    const changeRoom = (id: number) => {
        const room = rooms.find((r) => r.id === id);
        if (!room) return;
        roomIdRef.current = id;
        setRoom(room);
        setRoomId(id);
        setSelected(null);
        setSelectedSeatId(null);
        setSelectedDecorId(null);
        EventBus.emit('seat:selected', null);
        EventBus.emit('decor:selected', null);
        EventBus.emit('presence:refresh');
    };

    const toggleEdit = () => {
        const next = !editing;
        setEditing(next);
        setEditMode(next);
        setSelected(null);
        setSelectedSeatId(null);
        setSelectedDecorId(null);
        EventBus.emit('seat:selected', null);
        EventBus.emit('decor:selected', null);
        EventBus.emit('presence:refresh');
    };

    if (loading) return <div style={{ color: '#fff', padding: 24 }}>Memuat...</div>;
    if (!session) return <LoginPage />;

    const mustSetPassword = recovery || !session.user.user_metadata?.password_set;
    if (mustSetPassword || changing) {
        return (
            <SetPasswordPage
                title={recovery ? 'Buat password baru' : mustSetPassword ? 'Buat password Anda' : 'Ganti password'}
                onDone={() => { clearRecovery(); setChanging(false); }}
                onCancel={mustSetPassword ? undefined : () => setChanging(false)}
            />
        );
    }

    return (
        <div id="app">
            <PhaserGame ref={phaserRef} />
            <ZoomControls />
            <EmoteBar userId={session.user.id} />
            <Toast />
            <OfficeControls
                email={session.user.email ?? ''}
                rooms={rooms}
                roomId={roomId}
                onRoomChange={changeRoom}
                onChangePassword={() => setChanging(true)}
                isAdmin={isAdmin}
                editing={editing}
                onToggleEdit={toggleEdit}
                onEditAvatar={() => setAvatarOpen(true)}
                onOpenHistory={() => setHistoryOpen(true)}
                onOpenPlan={() => setPlanOpen(true)}
            />
            <StatusPanel entry={selected} onClose={() => setSelected(null)} />
            <PresenceList />
            {editing && isAdmin && (
                <EditorPanel rooms={rooms} roomId={roomId} onRoomsChanged={reloadRooms} />
            )}
            {avatarOpen && <AvatarEditor onClose={() => setAvatarOpen(false)} />}
            {historyOpen && <HistoryPanel isAdmin={isAdmin} onClose={() => setHistoryOpen(false)} />}
            {planOpen && <PlanPanel userId={session.user.id} onClose={() => setPlanOpen(false)} />}
        </div>
    );
}

export default App;
