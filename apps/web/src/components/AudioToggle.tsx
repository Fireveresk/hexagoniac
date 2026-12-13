import { useState } from 'react';

import { isSoundMuted, playSound, setSoundMuted } from '../audio/sfx';
import { t } from '../i18n/translator';

export function AudioToggle() {
  const [muted, setMuted] = useState(isSoundMuted);

  return (
    <button
      type="button"
      aria-pressed={!muted}
      aria-label={t(muted ? 'world.soundOff' : 'world.soundOn')}
      onClick={() => {
        const next = !muted;
        setMuted(next);
        setSoundMuted(next);
        if (!next) playSound('click');
      }}
      className="pointer-events-auto rounded-lg border border-[var(--hr-border)] px-2 py-1 text-sm"
    >
      {muted ? '🔇' : '🔊'}
    </button>
  );
}
