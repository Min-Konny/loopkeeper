// Background timer throttling must not lose elapsed time or double-count RAF ticks.
export function createBackgroundClock() {
  let debt = 0, wasHidden = false, live = false, catchingUp = false;
  return {
    get live() { return live; },
    get catchingUp() { return catchingUp; },
    // The game stopped by itself, or another game was loaded: the rest is not owed to it.
    forget() { debt = 0; },
    take(seconds, {hidden, blocked, pauseWhenHidden}) {
      const elapsed = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
      catchingUp = hidden || wasHidden || debt > 0 || elapsed > .25;
      live = !hidden && !wasHidden && debt === 0 && elapsed <= .25 && !blocked;
      const held = blocked || (hidden && pauseWhenHidden);
      // An open window or a manual pause adds no time, but keeps what was already owed.
      if (!held) debt += hidden || wasHidden ? elapsed : Math.min(.25, elapsed);
      wasHidden = hidden;
      if (held) return 0;
      // Hidden pages may get one timer a minute; the engine accepts 60 seconds at once.
      const chunk = Math.min(hidden ? 60 : 10, debt);
      debt -= chunk;
      return chunk;
    },
  };
}
