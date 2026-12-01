import type { GameObjects, Scene } from 'phaser';

// Satu "piksel" seni = PIXEL x PIXEL piksel layar
export const PIXEL = 3;

// Avatar 12 x 22 piksel seni. Karakter: H rambut, S kulit, D kulit gelap (mulut),
// E mata, T baju, t baju gelap (bayangan), . transparan
const AVATAR_ROWS: string[] = [
  '...HHHHHH...',
  '..HHHHHHHH..',
  '..HHHHHHHH..',
  '..HSSSSSSH..',
  '..HSESSESH..',
  '..HSSSSSSH..',
  '...SSDDSS...',
  '....SSSS....',
  '.....SS.....',
  '..TTTTTTTT..',
  ...Array<string>(12).fill('.tTTTTTTTTt.'),
];

export const AVATAR_W = 12;
export const AVATAR_H = AVATAR_ROWS.length; // 22
export const DESK_W = 50;
export const DESK_H = 23;

function shade(color: number, factor: number) {
  const r = Math.round(((color >> 16) & 255) * factor);
  const g = Math.round(((color >> 8) & 255) * factor);
  const b = Math.round((color & 255) * factor);
  return (r << 16) | (g << 8) | b;
}

export function createAvatarGraphics(
  scene: Scene,
  shirt: number,
  hair = 0x3b2a20,
  skin = 0xffd7b0
): GameObjects.Graphics {
  const g = scene.add.graphics();
  const palette: Record<string, number> = {
    H: hair,
    S: skin,
    D: shade(skin, 0.8),
    E: 0x1f2937,
    T: shirt,
    t: shade(shirt, 0.75),
  };

  AVATAR_ROWS.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === '.') {
        x++;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      g.fillStyle(palette[ch], 1);
      g.fillRect(x * PIXEL, y * PIXEL, (end - x) * PIXEL, PIXEL);
      x = end;
    }
  });
  return g;
}

export function createDeskGraphics(scene: Scene): GameObjects.Graphics {
  const g = scene.add.graphics();
  const px = (x: number, y: number, w: number, h: number, color: number) => {
    g.fillStyle(color, 1);
    g.fillRect(x * PIXEL, y * PIXEL, w * PIXEL, h * PIXEL);
  };

  // Monitor di sisi kanan
  px(33, 0, 14, 10, 0x374151); // bingkai
  px(34, 1, 12, 7, 0x38bdf8); // layar
  px(35, 2, 6, 1, 0x7dd3fc); // pantulan
  px(39, 10, 4, 2, 0x4b5563); // tiang
  px(37, 11, 8, 1, 0x4b5563); // alas

  // Permukaan meja
  px(0, 12, 50, 3, 0xb98255);
  px(0, 12, 50, 1, 0xd6a273);

  // Panel depan meja (tempat label kursi)
  px(0, 15, 50, 8, 0x8b5e3c);
  px(0, 15, 1, 8, 0x5b3a22);
  px(49, 15, 1, 8, 0x5b3a22);
  px(0, 22, 50, 1, 0x5b3a22);
  px(2, 17, 46, 4, 0x7a5232);

  // Keyboard dan mug di atas meja
  px(19, 13, 12, 1, 0xd1d5db);
  px(8, 10, 3, 3, 0xf3f4f6);
  px(11, 11, 1, 1, 0xf3f4f6);

  return g;
}
