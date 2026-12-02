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
