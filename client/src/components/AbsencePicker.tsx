import { useEffect, useState } from 'react';

import { ABSENCES } from '../lib/marks';
import { cx } from '../lib/utils';

const WIDTH = 292;

/** Number pads have no letters, so on touch screens the choices appear above the tapped box. */
export function AbsencePicker({
  anchor,
  value,
  onPick,
}: {
  anchor: HTMLInputElement;
  value: string;
  onPick: (value: string) => void;
}) {
  const [box, setBox] = useState(() => anchor.getBoundingClientRect());
  useEffect(() => {
    const update = () => setBox(anchor.getBoundingClientRect());
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchor]);

  const rightmost = Math.max(8, document.documentElement.clientWidth - WIDTH - 8);
  const left = Math.min(Math.max(8, box.left + box.width / 2 - WIDTH / 2), rightmost);
  return (
    <div
      role="group"
      aria-label="No score because"
      className="fixed z-30 hidden rounded-lg bg-brand-900 p-1 shadow-lg shadow-brand-950/30 pointer-coarse:flex"
      style={{ left, top: box.top - 56, width: WIDTH }}
      // Keep the box focused, so the keyboard stays open for the next mark.
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
    >
      {ABSENCES.map((a) => (
        <button
          key={a.value}
          type="button"
          aria-pressed={value === a.value}
          className={cx(
            'min-h-10 flex-1 whitespace-nowrap rounded-md px-2 text-sm font-semibold',
            value === a.value ? 'bg-gold-300 text-brand-950' : 'text-white active:bg-white/10',
          )}
          onClick={() => onPick(value === a.value ? '' : a.value)}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}
