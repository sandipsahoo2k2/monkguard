import { Clock, StateStore, Toaster } from '../domain/ports.js';
import { Snapshot } from '../domain/snapshot.js';

/** Somebody who has not touched the Mac for this long would miss a toast. */
const AWAY_AFTER_SECONDS = 60;
const SECONDS_ON_SCREEN = 20;

/**
 * Carries the admin's message, and news of a certificate, to the screen: once,
 * and only when somebody is there to read it. One thing at a time.
 */
export class Courier {
  constructor(
    private readonly state: StateStore,
    private readonly toaster: Toaster,
    private readonly clock: Clock,
  ) {}

  look(snapshot: Snapshot): void {
    if (snapshot.idleSeconds > AWAY_AFTER_SECONDS) return;
    const { note, savings } = this.state.get();
    if (note && !note.shownAt) {
      this.toaster.show(`From your admin: ${note.text}`, SECONDS_ON_SCREEN);
      this.state.update((state) => { if (state.note) state.note.shownAt = this.clock.now().toISOString(); });
    } else if (savings.news) {
      this.toaster.show(savings.news, SECONDS_ON_SCREEN);
      this.state.update((state) => { state.savings.news = ''; });
    }
  }
}
