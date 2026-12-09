import { EventBus } from '../game/EventBus';

export default function ZoomControls() {
  return (
    <div className="zoom-controls">
      <button aria-label="Perbesar" onClick={() => EventBus.emit('view:zoom', 1.25)}>＋</button>
      <button aria-label="Perkecil" onClick={() => EventBus.emit('view:zoom', 0.8)}>－</button>
      <button aria-label="Atur ulang tampilan" onClick={() => EventBus.emit('view:reset')}>⟲</button>
    </div>
  );
}
