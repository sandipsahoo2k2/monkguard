import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The version of the code on disk, or null while it is being replaced. */
export function installedVersion(): string | null {
  try {
    const file = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json');
    const { version } = JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown };
    return typeof version === 'string' ? version : null;
  } catch {
    return null;                                 // half-written during an npm update: look again later
  }
}

/**
 * Several accounts on one Mac share a single copy of the code, so an update
 * made once, by the administrator, reaches every account the moment each one
 * restarts. Nobody has to run anything per account: the service notices that
 * the code on disk is newer than the code it is running and exits, and launchd
 * starts it again on the new code.
 */
export function watchForUpdate(
  running: string | null,
  read: () => string | null,
  restart: (from: string, to: string) => void,
  everyMs = 60_000,
): () => void {
  if (running === null) return () => undefined;
  const timer = setInterval(() => {
    const onDisk = read();
    if (onDisk !== null && onDisk !== running) restart(running, onDisk);
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
