import { useState } from 'react';

import { apiUrl } from '../lib/api';
import { cx } from '../lib/utils';

/** The school's badge, or its initial when there is no badge or the image cannot load. */
export function SchoolBadge({
  name,
  hasBadge,
  className = 'h-11 w-11',
}: {
  name?: string;
  hasBadge?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (hasBadge && !failed) {
    return (
      <img
        src={apiUrl('/school/badge')}
        alt=""
        onError={() => setFailed(true)}
        className={cx('shrink-0 rounded-md bg-white object-contain p-1', className)}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cx(
        'flex shrink-0 items-center justify-center rounded-md bg-gold-300 font-display text-xl font-bold text-brand-950',
        className,
      )}
    >
      {(name ?? 'S')[0]}
    </div>
  );
}
