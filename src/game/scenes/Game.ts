import { GameObjects, Scene } from "phaser";
import { EventBus } from "../EventBus";
import {
    getRoom,
    getSelectedDecorId,
    getSelectedSeatId,
    isEditMode,
    setSelectedDecorId,
    setSelectedSeatId,
} from "../roomState";
import {
    fetchDecor,
    fetchPresence,
    fetchSeats,
    fetchWfh,
    updateDecorPosition,
    updateSeatPosition,
} from "../../services/attendanceService";
import type { DecorRow, PresenceEntry, SeatRow, Status } from "../../types";
import {
  AVATAR_H, AVATAR_W, DECOR, DESK_W, PIXEL,
  createAvatarGraphics, createDecorGraphics, createDeskGraphics,
} from '../pixelArt';
import { EMOTES } from '../emotes';

const STATUS_COLOR: Record<Status, number> = {
    at_desk: 0x22c55e,
    meeting: 0xf59e0b,
    break: 0x3b82f6,
    focus: 0xa855f7,
    wfh: 0x9ca3af,
};

const DEFAULT_W = 1024;
const DEFAULT_H = 768;
const MARGIN = 640; // lebar pola lantai di sekeliling ruangan
const MAX_FACTOR = 4; // zoom maksimum = 4x ukuran pas-layar

const DEPTH_FLOOR = -1000;
const DEPTH_WALL = -900; // benda dinding (jendela, papan tulis, pintu)
const DEPTH_RUG = -500; // karpet
const DEPTH_UI = 5000; // judul, petunjuk, jalur WFH, gelembung emote

const GRID = 8;
const clamp = (v: number, min: number, max: number) =>
    Math.min(Math.max(v, min), max);
const snap = (v: number) => Math.round(v / GRID) * GRID;

type PointerLike = { x: number; y: number };
type TapPointer = { x: number; y: number; downX: number; downY: number };

interface DragState {
    kind: 'seat' | 'decor';
    id: number;
    seat?: SeatRow;
    decor?: DecorRow;
    box: GameObjects.Container;
    dx: number;
    dy: number;
    moved: boolean;
    active: boolean;
}

export class Game extends Scene {
    private seatBoxes: GameObjects.Container[] = [];
    private decorBoxes: GameObjects.Container[] = [];
    private wfhBox?: GameObjects.Container;
    private titleText?: GameObjects.Text;
    private hintText?: GameObjects.Text;
    private alive = true;
    private reqId = 0;
    private dragging: DragState | null = null;
    private factor = 1; // 1 = pas layar
    private panLast: { x: number; y: number } | null = null;
    private pinchLast: number | null = null;
    private userPos = new Map<string, { x: number; y: number }>();
    private bubbles = new Map<string, GameObjects.Container>();
    private worldW = DEFAULT_W;
    private worldH = DEFAULT_H;
    private bgObjects: GameObjects.GameObject[] = [];
    private lastRoomId: number | null = null;

    constructor() {
        super("Game");
    }

    create() {
        this.alive = true;
        this.dragging = null;
        this.seatBoxes = [];
        this.decorBoxes = [];
        this.wfhBox = undefined;
        this.userPos = new Map();
        this.bubbles = new Map();
        this.createLabels();

        this.factor = 1;
        this.panLast = null;
        this.pinchLast = null;

        const cam = this.cameras.main;
        cam.setBackgroundColor('#000000');
        if (this.input.manager.pointersTotal < 3) this.input.addPointer(1); // dukung dua jari

        const r = getRoom();
        this.applyWorldSize(r?.width ?? DEFAULT_W, r?.height ?? DEFAULT_H);
        this.lastRoomId = r?.id ?? null;

        this.scale.on('resize', this.onResize);
        this.input.on('pointerdown', this.onPointerDownGlobal);
        this.input.on('wheel', this.onWheel);
        EventBus.on('view:zoom', this.onZoomEvent);
        EventBus.on('view:reset', this.onResetEvent);

        this.input.on("pointermove", this.onPointerMove);
        this.input.on("pointerup", this.onPointerUp);
        this.input.on("pointerupoutside", this.onPointerUp);

        EventBus.on("presence:refresh", this.refresh);
        EventBus.on("emote:received", this.onEmote);

        // Putar layar HP: browser sering terlambat melaporkan ukuran baru,
        // jadi pantau wadah canvas dan hitung ulang beberapa kali setelah rotasi
        const refreshScale = () => this.scale.refresh();
        const timers: number[] = [];
        const delayedRefresh = () => {
            [0, 150, 400, 900].forEach((ms) => timers.push(window.setTimeout(refreshScale, ms)));
        };
        const parentEl = this.scale.parent as HTMLElement | null;
        const observer =
            parentEl && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refreshScale) : undefined;
        if (parentEl) observer?.observe(parentEl);
        window.addEventListener('orientationchange', delayedRefresh);
        window.visualViewport?.addEventListener('resize', refreshScale);

        const cleanup = () => {
            this.alive = false;
            EventBus.off("presence:refresh", this.refresh);
            EventBus.off("emote:received", this.onEmote);
            this.scale.off('resize', this.onResize);
            observer?.disconnect();
            timers.forEach((t) => window.clearTimeout(t));
            window.removeEventListener('orientationchange', delayedRefresh);
            window.visualViewport?.removeEventListener('resize', refreshScale);
            EventBus.off('view:zoom', this.onZoomEvent);
            EventBus.off('view:reset', this.onResetEvent);
        };
        this.events.once("shutdown", cleanup);
        this.events.once("destroy", cleanup);

        this.refresh();
        EventBus.emit("current-scene-ready", this);
    }

    private refresh = async () => {
    const room = getRoom();
    if (!room) return;
    if (this.dragging) return; // jangan gambar ulang saat sedang menyeret/menyimpan
    const id = ++this.reqId;
    try {
      const [seats, list, wfh, decor] = await Promise.all([
        fetchSeats(room.id),
        fetchPresence(room.id),
        fetchWfh(),
        fetchDecor(room.id),
      ]);
      if (!this.alive || id !== this.reqId || this.dragging) return;
      if (room.width !== this.worldW || room.height !== this.worldH) {
        this.applyWorldSize(room.width, room.height);
      } else if (room.id !== this.lastRoomId) {
        this.factor = 1;
        this.applyZoom();
      }
      this.lastRoomId = room.id;
      this.titleText?.setText(room.name);
      this.hintText?.setText(isEditMode() ? 'MODE EDIT: seret meja untuk memindahkan' : '');
      this.redraw(seats, list);
      this.drawDecor(decor);
      this.drawWfh(wfh);
      EventBus.emit('seats:updated', seats);
      EventBus.emit('decor:updated', decor);
      EventBus.emit('presence:updated', [...list, ...wfh]);
    } catch (err) {
      console.error('Gagal ambil data ruangan:', err);
    }
  };

    private fitZoom() {
        return Math.min(this.scale.width / this.worldW, this.scale.height / this.worldH);
    }

    // Koordinat layar (piksel canvas) -> koordinat dunia
    private toWorld(sx: number, sy: number) {
        const cam = this.cameras.main;
        const halfW = this.scale.width / 2;
        const halfH = this.scale.height / 2;
        return {
            x: cam.scrollX + halfW + (sx - halfW) / cam.zoom,
            y: cam.scrollY + halfH + (sy - halfH) / cam.zoom,
        };
    }

    // Atur zoom. (fx, fy) = titik layar yang dipertahankan (pusat cubitan atau kursor).
    // Kosong = pusatkan ruangan.
    private applyZoom(fx?: number, fy?: number) {
        const cam = this.cameras.main;
        const fit = this.fitZoom();
        const next = clamp(fit * this.factor, fit, fit * MAX_FACTOR);

        if (fx === undefined || fy === undefined) {
            cam.setZoom(next);
            cam.centerOn(this.worldW / 2, this.worldH / 2);
            return;
        }
        const halfW = this.scale.width / 2;
        const halfH = this.scale.height / 2;
        const old = cam.zoom;
        const wx = cam.scrollX + halfW + (fx - halfW) / old;
        const wy = cam.scrollY + halfH + (fy - halfH) / old;
        cam.setZoom(next);
        cam.scrollX = wx - halfW - (fx - halfW) / next;
        cam.scrollY = wy - halfH - (fy - halfH) / next;
    }

    private zoomBy(multiplier: number, fx?: number, fy?: number) {
        this.factor = clamp(this.factor * multiplier, 1, MAX_FACTOR);
        if (this.factor === 1) {
            this.applyZoom(); // kembali pas layar: pusatkan
            return;
        }
        this.applyZoom(fx ?? this.scale.width / 2, fy ?? this.scale.height / 2);
    }

    private onResize = () => {
        if (this.factor === 1) this.applyZoom();
        else this.applyZoom(this.scale.width / 2, this.scale.height / 2);
    };

    private onWheel = (pointer: PointerLike, _over: unknown, _dx: number, dy: number) => {
        this.zoomBy(dy > 0 ? 0.9 : 1.1, pointer.x, pointer.y);
    };

    private onZoomEvent = (multiplier: number) => this.zoomBy(multiplier);

    private onResetEvent = () => {
        this.factor = 1;
        this.applyZoom();
    };

    private onPointerDownGlobal = (pointer: PointerLike) => {
        this.panLast = { x: pointer.x, y: pointer.y };
    };

  // Dibuat sekali di create(): judul dan petunjuk
  private createLabels() {
    this.titleText = this.add
      .text(24, 28, '', { fontFamily: 'monospace', fontSize: '24px', color: '#ffffff' })
      .setDepth(DEPTH_UI);
    this.hintText = this.add
      .text(this.worldW - 24, 32, '', { fontFamily: 'monospace', fontSize: '16px', color: '#facc15' })
      .setOrigin(1, 0)
      .setDepth(DEPTH_UI);
  }

  // Latar lantai dan dinding; digambar ulang setiap ukuran dunia berubah
  private drawBackground() {
    this.bgObjects.forEach((o) => o.destroy());
    this.bgObjects = [];
    const BIG = 4000;
    const w = this.worldW;
    const h = this.worldH;
    const wallT = 16;

    // Latar gelap di luar ruangan agar batas ruangan terlihat jelas
    this.bgObjects.push(
      this.add.rectangle(w / 2, h / 2, BIG * 2, BIG * 2, 0x12141f).setDepth(DEPTH_FLOOR)
    );

    // Lantai hanya di dalam area ruangan (0..w, 80..h)
    this.bgObjects.push(
      this.add.rectangle(w / 2, (80 + h) / 2, w, h - 80, 0x2f3349).setDepth(DEPTH_FLOOR + 1)
    );

    const pattern = this.add.graphics().setDepth(DEPTH_FLOOR + 2);
    pattern.fillStyle(0x2b2f44, 1);
    for (let y = 80; y < h; y += 32) {
      for (let x = 0; x < w; x += 32) {
        if (Math.abs(((x + y) / 32) % 2) === 1) {
          pattern.fillRect(x, y, Math.min(32, w - x), Math.min(32, h - y));
        }
      }
    }
    this.bgObjects.push(pattern);

    // Dinding atas, kiri, kanan, dan pembatas bawah ruangan
    this.bgObjects.push(
      this.add.rectangle(w / 2, 40, w + wallT * 2, 80, 0x1f2233).setDepth(DEPTH_FLOOR + 50),
      this.add.rectangle(w / 2, 82, w, 4, 0x3b4262).setDepth(DEPTH_FLOOR + 51),
      this.add.rectangle(-wallT / 2, h / 2, wallT, h + wallT, 0x1f2233).setDepth(DEPTH_FLOOR + 50),
      this.add.rectangle(-2, h / 2, 4, h, 0x3b4262).setDepth(DEPTH_FLOOR + 51),
      this.add.rectangle(w + wallT / 2, h / 2, wallT, h + wallT, 0x1f2233).setDepth(DEPTH_FLOOR + 50),
      this.add.rectangle(w + 2, h / 2, 4, h, 0x3b4262).setDepth(DEPTH_FLOOR + 51),
      this.add.rectangle(w / 2, h + wallT / 2, w + wallT * 2, wallT, 0x1f2233).setDepth(DEPTH_FLOOR + 50),
      this.add.rectangle(w / 2, h + 2, w + 8, 4, 0x3b4262).setDepth(DEPTH_FLOOR + 51)
    );
  }

  // Terapkan ukuran ruangan: latar, batas kamera, zoom pas-layar
  private applyWorldSize(w: number, h: number) {
    this.worldW = w;
    this.worldH = h;
    this.drawBackground();
    this.hintText?.setPosition(w - 24, 32);
    this.cameras.main.setBounds(-MARGIN, -MARGIN, w + MARGIN * 2, h + MARGIN * 2);
    this.factor = 1;
    this.applyZoom();
  }

    private redraw(seats: SeatRow[], presence: PresenceEntry[]) {
        this.userPos.clear();
        this.seatBoxes.forEach((b) => b.destroy());
        this.seatBoxes = [];
        // label kursi unik di dalam satu ruangan, jadi aman dipakai sebagai kunci
        const byLabel = new Map(presence.map((p) => [p.seatLabel, p]));
        seats.forEach((s) => this.drawSeat(s, byLabel.get(s.label)));
    }

  private drawDecor(list: DecorRow[]) {
    this.decorBoxes.forEach((b) => b.destroy());
    this.decorBoxes = [];
    const editing = isEditMode();
    const selectedId = getSelectedDecorId();

    list.forEach((d) => {
      const def = DECOR[d.kind];
      if (!def) return;
      const w = def.w * PIXEL;
      const h = def.h * PIXEL;

      const box = this.add.container(d.x, d.y);
      const g = createDecorGraphics(this, d.kind, d.flip);
      g.setPosition(-w / 2, -h);
      box.add(g);
      box.setDepth(def.flat ? DEPTH_RUG : def.wall ? DEPTH_WALL : d.y);

      if (editing) {
        const sel = selectedId === d.id;
        box.add(
          this.add.rectangle(0, -h / 2, w + 8, h + 8).setStrokeStyle(sel ? 4 : 2, sel ? 0x38bdf8 : 0xfacc15)
        );
        const hit = this.add.rectangle(0, -h / 2, w + 8, h + 8, 0xffffff, 0.001);
        box.add(hit);
        hit.setInteractive({ useHandCursor: true });
        hit.on('pointerdown', (pointer: PointerLike) => {
          if (this.dragging) return;
          const wp = this.toWorld(pointer.x, pointer.y);
          this.dragging = {
            kind: 'decor', id: d.id, decor: d, box, moved: false, active: true,
            dx: box.x - wp.x,
            dy: box.y - wp.y,
          };
        });
      }
      this.decorBoxes.push(box);
    });
  }

  // Jalur WFH di bagian bawah ruangan: kepala dan bahu orang yang bekerja dari rumah
  private drawWfh(list: PresenceEntry[]) {
    this.wfhBox?.destroy();
    this.wfhBox = undefined;
    if (list.length === 0) return;

    const width = this.worldW;
    const height = this.worldH;
    const box = this.add.container(0, height - 64).setDepth(DEPTH_UI - 100);
    box.add(this.add.rectangle(width / 2, 32, width, 64, 0x1f2233));
    box.add(this.add.rectangle(width / 2, 2, width, 4, 0x3b4262));
    box.add(
      this.add
        .text(16, 32, 'WFH', { fontFamily: 'monospace', fontSize: '18px', color: '#9ca3af' })
        .setOrigin(0, 0.5)
    );

    const MAX = Math.max(1, Math.floor((this.worldW - 200) / 110));
    list.slice(0, MAX).forEach((p, i) => {
      const cx = 140 + i * 110;
      const avatar = createAvatarGraphics(
        this,
        {
          shirt: p.color,
          skin: p.skin ?? 0xffd7b0,
          hair: p.hair ?? 0x3b2a20,
          hairStyle: p.hairStyle ?? 0,
        },
        11
      );
      avatar.setPosition(cx - (AVATAR_W * PIXEL) / 2, 4);
      const label = p.name.length > 10 ? `${p.name.slice(0, 9)}…` : p.name;
      const name = this.add
        .text(cx, 50, label, { fontFamily: 'monospace', fontSize: '12px', color: '#ffffff' })
        .setOrigin(0.5);
      const hit = this.add.rectangle(cx, 32, 100, 58, 0xffffff, 0.001);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerup', (pointer: TapPointer) => {
        if (isEditMode()) return;
        if (Math.hypot(pointer.x - pointer.downX, pointer.y - pointer.downY) < 10) {
          EventBus.emit('avatar:clicked', p);
        }
      });
      box.add([avatar, name, hit]);
      this.userPos.set(p.userId, { x: cx, y: this.worldH - 64 + 4 });
    });

    if (list.length > MAX) {
      box.add(
        this.add
          .text(width - 16, 32, `+${list.length - MAX}`, {
            fontFamily: 'monospace', fontSize: '18px', color: '#9ca3af',
          })
          .setOrigin(1, 0.5)
      );
    }
    this.wfhBox = box;
  }

    private drawSeat(seat: SeatRow, p?: PresenceEntry) {
    const editing = isEditMode();
    const style = { fontFamily: 'monospace', fontSize: '16px', color: '#ffffff' };
    const box = this.add.container(seat.x, seat.y).setDepth(seat.y + 55);

    // Avatar digambar lebih dulu; meja menutupi bagian bawahnya (kesan duduk)
    let avatar: GameObjects.Graphics | undefined;
    if (p) {
      avatar = createAvatarGraphics(this, {
        shirt: p.color,
        skin: p.skin ?? 0xffd7b0,
        hair: p.hair ?? 0x3b2a20,
        hairStyle: p.hairStyle ?? 0,
      });
      avatar.setPosition(-(AVATAR_W * PIXEL) / 2, 33 - AVATAR_H * PIXEL);
      box.add(avatar);
      this.userPos.set(p.userId, { x: seat.x, y: seat.y });
    }

    const desk = createDeskGraphics(this);
    desk.setPosition(-(DESK_W * PIXEL) / 2, -14);
    box.add(desk);
    box.add(this.add.text(0, 43, seat.label, style).setOrigin(0.5));

    if (p) {
      const dot = this.add.circle(26, -30, 6, STATUS_COLOR[p.status]).setStrokeStyle(2, 0x000000);
      const name = this.add.text(0, -52, p.name, style).setOrigin(0.5);
      box.add([dot, name]);
    }

    // Bingkai hanya di mode edit: kuning = biasa, biru = terpilih
    if (editing) {
      const selected = getSelectedSeatId() === seat.id;
      box.add(
        this.add
          .rectangle(0, 20, 156, 76)
          .setStrokeStyle(selected ? 4 : 2, selected ? 0x38bdf8 : 0xfacc15)
      );
    }

    // Area sentuh transparan:
    // - kursi berisi: avatar + meja
    // - kursi kosong: hanya meja, dan hanya di mode edit
    if (editing || p) {
      const hit = p
        ? this.add.rectangle(0, -9, 160, 130, 0xffffff, 0.001)
        : this.add.rectangle(0, 20, 150, 70, 0xffffff, 0.001);
      box.add(hit);
      hit.setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => { if (!isEditMode()) avatar?.setAlpha(0.8); });
      hit.on('pointerout', () => avatar?.setAlpha(1));
      hit.on('pointerdown', (pointer: PointerLike) => {
        if (isEditMode()) {
          if (this.dragging) return;
          const w = this.toWorld(pointer.x, pointer.y);
          this.dragging = {
            kind: 'seat', id: seat.id, seat, box, moved: false, active: true,
            dx: box.x - w.x,
            dy: box.y - w.y,
          };
        }
      });
      hit.on('pointerup', (pointer: TapPointer) => {
        if (isEditMode() || !p) return;
        if (Math.hypot(pointer.x - pointer.downX, pointer.y - pointer.downY) < 10) {
          EventBus.emit('avatar:clicked', p);
        }
      });
    }

    this.seatBoxes.push(box);
  }

    private onPointerMove = (pointer: PointerLike & { isDown: boolean }) => {
        // 1) Cubit dua jari: zoom
        const p1 = this.input.pointer1;
        const p2 = this.input.pointer2;
        if (p1 && p2 && p1.isDown && p2.isDown) {
            const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
            if (this.pinchLast !== null && this.pinchLast > 0) {
                this.zoomBy(dist / this.pinchLast, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
            }
            this.pinchLast = dist;
            this.panLast = null;
            return;
        }
        this.pinchLast = null;

        // 2) Menyeret meja atau dekorasi (mode edit)
        const d = this.dragging;
        if (d && d.active) {
            const w = this.toWorld(pointer.x, pointer.y);
            let minX = 80;
            let maxX = this.worldW - 80;
            let minY = 144;
            let maxY = this.worldH - 120;
            if (d.kind === 'decor') {
                const def = d.decor ? DECOR[d.decor.kind] : undefined;
                const halfW = Math.ceil(def ? (def.w * PIXEL) / 2 : 24);
                const itemH = def ? def.h * PIXEL : 48;
                minX = halfW;
                maxX = this.worldW - halfW;
                minY = def?.wall ? Math.max(64, itemH) : Math.max(88, itemH);
                maxY = this.worldH - 70;
            }
            const x = snap(clamp(w.x + d.dx, minX, maxX));
            const y = snap(clamp(w.y + d.dy, minY, maxY));
            if (x !== d.box.x || y !== d.box.y) {
                d.box.setPosition(x, y);
                d.moved = true;
            }
            return;
        }

        // 3) Geser tampilan dengan satu jari (berguna saat diperbesar)
        if (pointer.isDown && this.panLast) {
            const cam = this.cameras.main;
            cam.scrollX -= (pointer.x - this.panLast.x) / cam.zoom;
            cam.scrollY -= (pointer.y - this.panLast.y) / cam.zoom;
            this.panLast = { x: pointer.x, y: pointer.y };
        }
    };

    private onPointerUp = async () => {
        this.panLast = null;
        this.pinchLast = null;
        const d = this.dragging;
        if (!d || !d.active) return;
        d.active = false;

        if (d.kind === 'seat' && d.seat) {
            setSelectedSeatId(d.seat.id);
            setSelectedDecorId(null);
            EventBus.emit('seat:selected', { ...d.seat, x: d.box.x, y: d.box.y });
            EventBus.emit('decor:selected', null);
        } else if (d.decor) {
            setSelectedDecorId(d.decor.id);
            setSelectedSeatId(null);
            EventBus.emit('decor:selected', { ...d.decor, x: d.box.x, y: d.box.y });
            EventBus.emit('seat:selected', null);
        }

        if (d.moved) {
            try {
                if (d.kind === 'seat') await updateSeatPosition(d.id, d.box.x, d.box.y);
                else await updateDecorPosition(d.id, d.box.x, d.box.y);
                if (this.alive) this.flash('Posisi tersimpan');
            } catch (err) {
                console.error('Gagal menyimpan posisi:', err);
                if (this.alive) this.flash('Gagal menyimpan (hanya admin yang boleh)');
            }
        }
        this.dragging = null;
        if (this.alive) this.refresh();
    };

    private flash(message: string) {
        EventBus.emit('toast', message);
    }

    private onEmote = (payload: { userId?: string; emote?: string }) => {
        const uid = payload?.userId;
        const icon = payload?.emote ? EMOTES[payload.emote] : undefined;
        const pos = uid ? this.userPos.get(uid) : undefined;
        if (!uid || !icon || !pos) return; // pengirim tidak ada di ruangan yang sedang dilihat

        this.bubbles.get(uid)?.destroy();

        const bubble = this.add.container(pos.x + 10, pos.y - 96).setDepth(DEPTH_UI - 200);
        bubble.add([
            this.add.rectangle(0, 0, 52, 42, 0xffffff).setStrokeStyle(3, 0x1f2233),
            this.add.rectangle(-8, 23, 10, 8, 0xffffff), // ekor gelembung
            this.add.text(0, 0, icon, { fontFamily: 'sans-serif', fontSize: '24px' }).setOrigin(0.5),
        ]);
        this.bubbles.set(uid, bubble);

        this.tweens.add({ targets: bubble, y: bubble.y - 16, duration: 2800, ease: 'Sine.easeOut' });
        this.time.delayedCall(3000, () => {
            bubble.destroy();
            if (this.bubbles.get(uid) === bubble) this.bubbles.delete(uid);
        });
    };
}
