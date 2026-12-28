import { lookAt, nextNudge } from '../domain/nudges.js';
import { Clock, ConfigStore, StateStore, Toaster } from '../domain/ports.js';
import { Snapshot } from '../domain/snapshot.js';

/**
 * The gentle word. It blocks nothing, so unlike the rules it also looks during
 * free time, which is when most of the games are played.
 */
export class Nudger {
  constructor(
    private readonly config: ConfigStore,
    private readonly state: StateStore,
    private readonly toaster: Toaster,
    private readonly clock: Clock,
  ) {}

  look(snapshot: Snapshot): void {
    const moment = lookAt(snapshot);
    if (!moment.fun) return;
    const result = nextNudge(
      this.state.get().nudge, moment, this.clock.now(), snapshot.tickSeconds, this.config.get().messages,
    );
    this.state.update((state) => { state.nudge = result.progress; });
    if (result.message) this.toaster.show(result.message);
  }
}
