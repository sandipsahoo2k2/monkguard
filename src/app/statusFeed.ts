import { MenuStatus, StatusDisplay } from '../domain/ports.js';

/** Keeps a status display up to date. It knows what to show only through
 *  `read`, and where to show it only through `display`. */
export class StatusFeed {
  constructor(
    private readonly display: StatusDisplay,
    private readonly read: () => MenuStatus | null,
    private readonly everyMs = 3000,
  ) {}

  start(): void {
    this.push();
    setInterval(() => this.push(), this.everyMs).unref?.();
  }

  /** One refresh. A failure to read or show must never stop the guard. */
  push(): void {
    try {
      this.display.show(this.read());
    } catch {
      // The next refresh tries again.
    }
  }
}
