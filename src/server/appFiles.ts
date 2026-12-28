import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web');

export interface PublicFile {
  type: string;
  body: Buffer;
}

/** The name and icon the installed app takes. None of it is secret. */
const FILES: Record<string, string> = {
  '/manifest.webmanifest': 'application/manifest+json',
  '/icon-192.png': 'image/png',
  '/icon-512.png': 'image/png',
};

export function publicFile(path: string): PublicFile | null {
  const type = FILES[path];
  if (!type) return null;
  try {
    return { type, body: readFileSync(join(WEB_DIR, path.slice(1))) };
  } catch {
    return null;
  }
}
