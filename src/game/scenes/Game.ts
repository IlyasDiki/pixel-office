import { GameObjects, Scene } from "phaser";
import { EventBus } from "../EventBus";
import {
    getRoom,
    getSelectedSeatId,
    isEditMode,
    setSelectedSeatId,
} from "../roomState";
import {
    fetchPresence,
    fetchSeats,
    fetchWfh,
    updateSeatPosition,
} from "../../services/attendanceService";
import type { PresenceEntry, SeatRow, Status } from "../../types";
import {
  AVATAR_H, AVATAR_W, DESK_W, PIXEL,
  createAvatarGraphics, createDeskGraphics,
} from '../pixelArt';

const STATUS_COLOR: Record<Status, number> = {
    at_desk: 0x22c55e,
    meeting: 0xf59e0b,
    break: 0x3b82f6,
    focus: 0xa855f7,
    wfh: 0x9ca3af,
};

const GRID = 8;
const clamp = (v: number, min: number, max: number) =>
    Math.min(Math.max(v, min), max);
const snap = (v: number) => Math.round(v / GRID) * GRID;

type PointerLike = { worldX: number; worldY: number };

interface DragState {
    seat: SeatRow;
    box: GameObjects.Container;
    dx: number;
    dy: number;
    moved: boolean;
    active: boolean;
}

export class Game extends Scene {
    private seatBoxes: GameObjects.Container[] = [];
    private wfhBox?: GameObjects.Container;
    private titleText?: GameObjects.Text;
    private hintText?: GameObjects.Text;
    private alive = true;
    private reqId = 0;
    private dragging: DragState | null = null;

    constructor() {
        super("Game");
    }

    create() {
        this.alive = true;
        this.dragging = null;
        this.seatBoxes = [];
        this.wfhBox = undefined;
        this.drawRoom();

        this.input.on("pointermove", this.onPointerMove);
        this.input.on("pointerup", this.onPointerUp);
        this.input.on("pointerupoutside", this.onPointerUp);

        EventBus.on("presence:refresh", this.refresh);
        const cleanup = () => {
            this.alive = false;
            EventBus.off("presence:refresh", this.refresh);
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
      const [seats, list, wfh] = await Promise.all([
        fetchSeats(room.id),
        fetchPresence(room.id),
        fetchWfh(),
      ]);
      if (!this.alive || id !== this.reqId || this.dragging) return;
      this.titleText?.setText(room.name);
      this.hintText?.setText(isEditMode() ? 'MODE EDIT: seret meja untuk memindahkan' : '');
      this.redraw(seats, list);
      this.drawWfh(wfh);
      EventBus.emit('seats:updated', seats);
      EventBus.emit('presence:updated', [...list, ...wfh]);
    } catch (err) {
      console.error('Gagal ambil data ruangan:', err);
    }
  };

    private drawRoom() {
    const { width, height } = this.scale;

    // Lantai kotak-kotak halus
    const floor = this.add.graphics();
    for (let y = 0; y < height; y += 32) {
      for (let x = 0; x < width; x += 32) {
        floor.fillStyle(((x + y) / 32) % 2 === 0 ? 0x2f3349 : 0x2b2f44, 1);
        floor.fillRect(x, y, 32, 32);
      }
    }

    // Dinding atas dengan list di bawahnya
    this.add.rectangle(width / 2, 40, width, 80, 0x1f2233);
    this.add.rectangle(width / 2, 82, width, 4, 0x3b4262);

    this.titleText = this.add.text(24, 28, '', {
      fontFamily: 'monospace', fontSize: '24px', color: '#ffffff',
    });
    this.hintText = this.add
      .text(width - 24, 32, '', { fontFamily: 'monospace', fontSize: '16px', color: '#facc15' })
      .setOrigin(1, 0);
  }

    private redraw(seats: SeatRow[], presence: PresenceEntry[]) {
        this.seatBoxes.forEach((b) => b.destroy());
        this.seatBoxes = [];
        // label kursi unik di dalam satu ruangan, jadi aman dipakai sebagai kunci
        const byLabel = new Map(presence.map((p) => [p.seatLabel, p]));
        seats.forEach((s) => this.drawSeat(s, byLabel.get(s.label)));
    }

  // Jalur WFH di bagian bawah ruangan: kepala dan bahu orang yang bekerja dari rumah
  private drawWfh(list: PresenceEntry[]) {
    this.wfhBox?.destroy();
    this.wfhBox = undefined;
    if (list.length === 0) return;

    const { width, height } = this.scale;
    const box = this.add.container(0, height - 64);
    box.add(this.add.rectangle(width / 2, 32, width, 64, 0x1f2233));
    box.add(this.add.rectangle(width / 2, 2, width, 4, 0x3b4262));
    box.add(
      this.add
        .text(16, 32, 'WFH', { fontFamily: 'monospace', fontSize: '18px', color: '#9ca3af' })
        .setOrigin(0, 0.5)
    );

    const MAX = 8;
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
      hit.on('pointerdown', () => {
        if (!isEditMode()) EventBus.emit('avatar:clicked', p);
      });
      box.add([avatar, name, hit]);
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
    const box = this.add.container(seat.x, seat.y);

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
          this.dragging = {
            seat, box, moved: false, active: true,
            dx: box.x - pointer.worldX,
            dy: box.y - pointer.worldY,
          };
        } else if (p) {
          EventBus.emit('avatar:clicked', p);
        }
      });
    }

    this.seatBoxes.push(box);
  }

    private onPointerMove = (pointer: PointerLike) => {
        const d = this.dragging;
        if (!d || !d.active) return;
        const { width, height } = this.scale;
        const x = snap(clamp(pointer.worldX + d.dx, 80, width - 80));
        const y = snap(clamp(pointer.worldY + d.dy, 144, height - 120));
        if (x !== d.box.x || y !== d.box.y) {
            d.box.setPosition(x, y);
            d.moved = true;
        }
    };

    private onPointerUp = async () => {
        const d = this.dragging;
        if (!d || !d.active) return;
        d.active = false;

        // Pilih kursi ini (juga setelah digeser) supaya panel edit menampilkannya
        setSelectedSeatId(d.seat.id);
        EventBus.emit("seat:selected", { ...d.seat, x: d.box.x, y: d.box.y });

        if (d.moved) {
            try {
                await updateSeatPosition(d.seat.id, d.box.x, d.box.y);
                if (this.alive) this.flash("Posisi tersimpan");
            } catch (err) {
                console.error("Gagal menyimpan posisi kursi:", err);
                if (this.alive)
                    this.flash("Gagal menyimpan (hanya admin yang boleh)");
            }
        }
        this.dragging = null;
        if (this.alive) this.refresh();
    };

    private flash(message: string) {
        const t = this.add
            .text(this.scale.width / 2, this.scale.height - 24, message, {
                fontFamily: "monospace",
                fontSize: "16px",
                color: "#111111",
                backgroundColor: "#facc15",
                padding: { x: 10, y: 6 },
            })
            .setOrigin(0.5)
            .setDepth(100);
        this.time.delayedCall(1500, () => t.destroy());
    }
}
