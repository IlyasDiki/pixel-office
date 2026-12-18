import type { GameObjects, Scene } from 'phaser';

// Satu "piksel" seni = PIXEL x PIXEL piksel layar
export const PIXEL = 3;
export const AVATAR_W = 12;
export const DESK_W = 50;
export const DESK_H = 23;

export const HAIR_STYLE_NAMES = ['Pendek', 'Panjang', 'Jambul', 'Botak'];

export interface PixelLook {
  shirt: number;
  skin: number;
  hair: number;
  hairStyle: number;
}

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
}

export function hexToInt(hex: string | null | undefined, fallback: number): number {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return parseInt(hex.slice(1), 16);
}

export function intToHex(value: number): string {
  return '#' + value.toString(16).padStart(6, '0');
}

// Karakter: H rambut, S kulit, D kulit gelap (mulut), E mata, T baju, t baju gelap, . transparan
const NECK_ROWS = ['....SSSS....', '.....SS.....'];

// Setiap gaya terdiri dari 9 baris kepala, lebar 12
const HEAD_STYLES: string[][] = [
  // 0 Pendek
  ['...HHHHHH...', '..HHHHHHHH..', '..HHHHHHHH..', '..HSSSSSSH..', '..HSESSESH..',
   '..HSSSSSSH..', '...SSDDSS...', ...NECK_ROWS],
  // 1 Panjang
  ['...HHHHHH...', '..HHHHHHHH..', '..HHHHHHHH..', '..HHSSSSHH..', '..HSESSESH..',
   '..HSSSSSSH..', '..HSSDDSSH..', '..HHSSSSHH..', '..HH.SS.HH..'],
  // 2 Jambul
  ['..H..HH..H..', '..HHHHHHHH..', '..HHHHHHHH..', '..HSSSSSSH..', '..HSESSESH..',
   '..HSSSSSSH..', '...SSDDSS...', ...NECK_ROWS],
  // 3 Botak
  ['...SSSSSS...', '..SSSSSSSS..', '..SSSSSSSS..', '..SSSSSSSS..', '..SSESSESS..',
   '..SSSSSSSS..', '...SSDDSS...', ...NECK_ROWS],
];

// 13 baris badan (bagian bawah tertutup meja)
const BODY_ROWS: string[] = ['..TTTTTTTT..', ...Array<string>(12).fill('.tTTTTTTTTt.')];

export const AVATAR_H = HEAD_STYLES[0].length + BODY_ROWS.length; // 22

function shade(color: number, factor: number) {
  const r = Math.round(((color >> 16) & 255) * factor);
  const g = Math.round(((color >> 8) & 255) * factor);
  const b = Math.round((color & 255) * factor);
  return (r << 16) | (g << 8) | b;
}

// Daftar kotak berwarna (satuan piksel seni). Dipakai oleh canvas Phaser dan pratinjau React.
export function buildAvatarRects(look: PixelLook): PixelRect[] {
  const head = HEAD_STYLES[look.hairStyle] ?? HEAD_STYLES[0];
  const rows = [...head, ...BODY_ROWS];
  const palette: Record<string, number> = {
    H: look.hair,
    S: look.skin,
    D: shade(look.skin, 0.8),
    E: 0x1f2937,
    T: look.shirt,
    t: shade(look.shirt, 0.75),
  };

  const rects: PixelRect[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === '.') {
        x++;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      rects.push({ x, y, w: end - x, h: 1, color: palette[ch] });
      x = end;
    }
  });
  return rects;
}

export function createAvatarGraphics(
  scene: Scene,
  look: PixelLook,
  maxRows?: number
): GameObjects.Graphics {
  const g = scene.add.graphics();
  for (const r of buildAvatarRects(look)) {
    if (maxRows !== undefined && r.y >= maxRows) continue;
    g.fillStyle(r.color, 1);
    g.fillRect(r.x * PIXEL, r.y * PIXEL, r.w * PIXEL, r.h * PIXEL);
  }
  return g;
}

export function createDeskGraphics(scene: Scene): GameObjects.Graphics {
  const g = scene.add.graphics();
  const px = (x: number, y: number, w: number, h: number, color: number) => {
    g.fillStyle(color, 1);
    g.fillRect(x * PIXEL, y * PIXEL, w * PIXEL, h * PIXEL);
  };

  // Monitor di sisi kanan
  px(33, 0, 14, 10, 0x374151);
  px(34, 1, 12, 7, 0x38bdf8);
  px(35, 2, 6, 1, 0x7dd3fc);
  px(39, 10, 4, 2, 0x4b5563);
  px(37, 11, 8, 1, 0x4b5563);

  // Permukaan meja
  px(0, 12, 50, 3, 0xb98255);
  px(0, 12, 50, 1, 0xd6a273);

  // Panel depan meja (tempat label kursi)
  px(0, 15, 50, 8, 0x8b5e3c);
  px(0, 15, 1, 8, 0x5b3a22);
  px(49, 15, 1, 8, 0x5b3a22);
  px(0, 22, 50, 1, 0x5b3a22);
  px(2, 17, 46, 4, 0x7a5232);

  // Keyboard dan mug
  px(19, 13, 12, 1, 0xd1d5db);
  px(8, 10, 3, 3, 0xf3f4f6);
  px(11, 11, 1, 1, 0xf3f4f6);

  return g;
}

type PxFn = (x: number, y: number, w: number, h: number, color: number) => void;

export interface DecorDef {
  label: string;
  w: number; // lebar dalam piksel seni
  h: number; // tinggi dalam piksel seni
  wall?: boolean; // benda dinding: digambar di belakang semuanya
  flat?: boolean; // benda lantai datar (karpet): digambar di bawah semuanya
  draw: (px: PxFn) => void;
}

// Urutan kunci = urutan di palet editor. Kunci harus sama dengan constraint di tabel decor.
export const DECOR: Record<string, DecorDef> = {
  plant: {
    label: 'Tanaman', w: 10, h: 16,
    draw: (px) => {
      px(3, 0, 4, 2, 0x22c55e);
      px(1, 2, 8, 3, 0x16a34a);
      px(0, 4, 10, 3, 0x22c55e);
      px(2, 7, 6, 2, 0x15803d);
      px(4, 9, 2, 3, 0x166534);
      px(2, 11, 6, 1, 0xb45309);
      px(3, 12, 4, 4, 0x92400e);
      px(3, 12, 1, 4, 0xb45309);
    },
  },
  sofa: {
    label: 'Sofa', w: 30, h: 14,
    draw: (px) => {
      px(2, 0, 26, 7, 0x7c3aed);
      px(2, 0, 26, 1, 0x8b5cf6);
      px(0, 4, 5, 8, 0x6d28d9);
      px(25, 4, 5, 8, 0x6d28d9);
      px(5, 7, 20, 4, 0x8b5cf6);
      px(5, 7, 20, 1, 0xa78bfa);
      px(1, 12, 2, 2, 0x4c1d95);
      px(27, 12, 2, 2, 0x4c1d95);
    },
  },
  rug: {
    label: 'Karpet', w: 36, h: 16, flat: true,
    draw: (px) => {
      px(0, 2, 36, 12, 0xb91c1c);
      px(1, 3, 34, 1, 0xfde68a);
      px(1, 12, 34, 1, 0xfde68a);
      px(1, 3, 1, 10, 0xfde68a);
      px(34, 3, 1, 10, 0xfde68a);
      px(3, 5, 30, 6, 0x991b1b);
      px(16, 7, 4, 2, 0xfde68a);
    },
  },
  bookshelf: {
    label: 'Rak buku', w: 16, h: 24,
    draw: (px) => {
      px(0, 0, 16, 24, 0x5b3a22);
      px(1, 1, 14, 22, 0x7a5232);
      const colors = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7];
      for (let r = 0; r < 3; r++) {
        let x = 2;
        colors.forEach((c, i) => {
          const w = 2 + ((i + r) % 2);
          px(x, 1 + r * 7 + (i % 2), w, 6 - (i % 2), c);
          x += w;
        });
        px(1, 7 + r * 7, 14, 1, 0x5b3a22);
      }
    },
  },
  coffee: {
    label: 'Mesin kopi', w: 10, h: 18,
    draw: (px) => {
      px(0, 8, 10, 10, 0x6b7280);
      px(0, 8, 10, 1, 0x9ca3af);
      px(1, 0, 8, 8, 0x374151);
      px(2, 1, 6, 3, 0x111827);
      px(3, 2, 2, 1, 0x22c55e);
      px(3, 5, 4, 3, 0xf3f4f6);
      px(4, 11, 2, 5, 0x4b5563);
    },
  },
  whiteboard: {
    label: 'Papan tulis', w: 24, h: 16, wall: true,
    draw: (px) => {
      px(0, 0, 24, 14, 0x9ca3af);
      px(1, 1, 22, 12, 0xf9fafb);
      px(3, 3, 9, 1, 0x3b82f6);
      px(3, 5, 14, 1, 0xef4444);
      px(3, 7, 7, 1, 0x22c55e);
      px(14, 8, 6, 3, 0xfde68a);
      px(2, 14, 20, 2, 0x6b7280);
      px(5, 14, 3, 1, 0xef4444);
      px(9, 14, 3, 1, 0x3b82f6);
    },
  },
  window: {
    label: 'Jendela', w: 18, h: 14, wall: true,
    draw: (px) => {
      px(0, 0, 18, 14, 0x5b3a22);
      px(1, 1, 16, 12, 0x7dd3fc);
      px(1, 1, 16, 4, 0x38bdf8);
      px(8, 1, 2, 12, 0x5b3a22);
      px(1, 6, 16, 2, 0x5b3a22);
      px(3, 3, 3, 1, 0xffffff);
    },
  },
  door: {
    label: 'Pintu', w: 12, h: 22, wall: true,
    draw: (px) => {
      px(0, 0, 12, 22, 0x5b3a22);
      px(1, 1, 10, 21, 0x92400e);
      px(2, 2, 8, 8, 0xa16207);
      px(2, 12, 8, 8, 0xa16207);
      px(8, 11, 2, 2, 0xfacc15);
    },
  },
  wall_h: {
    label: 'Tembok —', w: 32, h: 16,
    draw: (px) => {
      px(0, 0, 32, 4, 0x4b537a); // bagian atas tembok
      px(0, 0, 32, 1, 0x646e9c); // highlight atas
      px(0, 4, 32, 10, 0x1f2233); // badan tembok (senada dinding utama)
      px(0, 14, 32, 2, 0x3b4262); // list bawah
    },
  },
  wall_v: {
    label: 'Tembok |', w: 8, h: 32,
    draw: (px) => {
      px(0, 0, 8, 32, 0x3b4262); // bingkai tepi
      px(1, 0, 6, 4, 0x4b537a); // bagian atas
      px(1, 0, 6, 1, 0x646e9c); // highlight atas
      px(1, 4, 6, 26, 0x1f2233); // badan tembok
      px(1, 30, 6, 2, 0x3b4262); // list bawah
    },
  },
};

export const DECOR_KINDS = Object.keys(DECOR);

export function createDecorGraphics(scene: Scene, kind: string, flip = false): GameObjects.Graphics {
  const def = DECOR[kind];
  const g = scene.add.graphics();
  if (!def) return g;
  def.draw((x, y, w, h, color) => {
    const fx = flip ? def.w - x - w : x; // cermin horizontal
    g.fillStyle(color, 1);
    g.fillRect(fx * PIXEL, y * PIXEL, w * PIXEL, h * PIXEL);
  });
  return g;
}
