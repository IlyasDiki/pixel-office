import { useEffect, useState } from 'react';
import { EventBus } from '../game/EventBus';
import {
  AVATAR_H, AVATAR_W, HAIR_STYLE_NAMES, buildAvatarRects, hexToInt, intToHex,
} from '../game/pixelArt';
import { fetchMyLook, saveMyLook } from '../services/attendanceService';
import type { AvatarLook } from '../types';

const SKINS = ['#ffd7b0', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
const HAIRS = ['#3b2a20', '#1f1f1f', '#6b4423', '#a0522d', '#d6a84a', '#c0c0c0', '#c2410c', '#7c3aed'];
const SHIRTS = [
  '#4f46e5', '#ef4444', '#3b82f6', '#a855f7', '#f59e0b',
  '#22c55e', '#ec4899', '#14b8a6', '#64748b', '#f97316',
];

const DEFAULT_LOOK: AvatarLook = { shirt: '#4f46e5', skin: '#ffd7b0', hair: '#3b2a20', hairStyle: 0 };

function Preview({ look }: { look: AvatarLook }) {
  const rects = buildAvatarRects({
    shirt: hexToInt(look.shirt, 0x4f46e5),
    skin: hexToInt(look.skin, 0xffd7b0),
    hair: hexToInt(look.hair, 0x3b2a20),
    hairStyle: look.hairStyle,
  });
  const visibleRows = AVATAR_H - 3; // 3 baris bawah tertutup meja
  return (
    <svg
      width={AVATAR_W * 8}
      height={visibleRows * 8}
      viewBox={`0 0 ${AVATAR_W} ${visibleRows}`}
      shapeRendering="crispEdges"
      style={{ background: '#2f3349', borderRadius: 8, alignSelf: 'center' }}
    >
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={intToHex(r.color)} />
      ))}
    </svg>
  );
}

function Swatches({
  label, colors, value, onChange,
}: {
  label: string;
  colors: string[];
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <div>
      <div style={{ fontSize: 13, marginBottom: 4 }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {colors.map((c) => (
          <button
            key={c}
            aria-label={c}
            onClick={() => onChange(c)}
            style={{
              width: 28, height: 28, borderRadius: 6, background: c, cursor: 'pointer',
              border: value.toLowerCase() === c ? '3px solid #ffffff' : '1px solid #555',
            }}
          />
        ))}
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: 34, height: 28, padding: 0 }}
        />
      </div>
    </div>
  );
}

export default function AvatarEditor({ onClose }: { onClose: () => void }) {
  const [look, setLook] = useState<AvatarLook | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchMyLook()
      .then((l) => {
        if (!cancelled) setLook(l ?? DEFAULT_LOOK);
      })
      .catch((e) => {
        if (!cancelled) setMsg((e as { message?: string }).message ?? 'Gagal memuat avatar');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = (patch: Partial<AvatarLook>) => setLook((prev) => (prev ? { ...prev, ...patch } : prev));

  const save = async () => {
    if (!look) return;
    setBusy(true);
    setMsg('');
    try {
      await saveMyLook(look);
      EventBus.emit('presence:refresh');
      onClose();
    } catch (e) {
      setMsg((e as { message?: string }).message ?? 'Gagal menyimpan');
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 50, display: 'grid', placeItems: 'center',
        background: 'rgba(0,0,0,.6)', padding: 12,
      }}
    >
      <div
        style={{
          width: '100%', maxWidth: 340, maxHeight: '90vh', overflow: 'auto', boxSizing: 'border-box',
          padding: 16, borderRadius: 12, background: '#1f2233', color: '#fff', fontFamily: 'sans-serif',
          display: 'flex', flexDirection: 'column', gap: 12,
        }}
      >
        <strong style={{ fontSize: 18 }}>Ubah avatar</strong>

        {!look && !msg && <div>Memuat...</div>}

        {look && (
          <>
            <Preview look={look} />

            <div>
              <div style={{ fontSize: 13, marginBottom: 4 }}>Gaya rambut</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {HAIR_STYLE_NAMES.map((name, i) => (
                  <button
                    key={name}
                    onClick={() => update({ hairStyle: i })}
                    style={{
                      padding: '6px 10px', cursor: 'pointer',
                      fontWeight: look.hairStyle === i ? 700 : 400,
                      outline: look.hairStyle === i ? '2px solid #facc15' : 'none',
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>

            <Swatches label="Warna kulit" colors={SKINS} value={look.skin} onChange={(skin) => update({ skin })} />
            <Swatches label="Warna rambut" colors={HAIRS} value={look.hair} onChange={(hair) => update({ hair })} />
            <Swatches label="Warna baju" colors={SHIRTS} value={look.shirt} onChange={(shirt) => update({ shirt })} />
          </>
        )}

        {msg && <div style={{ color: '#f87171', fontSize: 13 }}>{msg}</div>}

        <div style={{ display: 'flex', gap: 8 }}>
          <button style={{ flex: 1, padding: 10 }} disabled={busy || !look} onClick={save}>
            {busy ? 'Menyimpan...' : 'Simpan'}
          </button>
          <button style={{ flex: 1, padding: 10 }} disabled={busy} onClick={onClose}>
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}
