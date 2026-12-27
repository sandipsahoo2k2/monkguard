import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../platform/macos/exec.js';

/** One copy of the program for every account, owned by root so no child can
 *  edit it. Running the push again replaces it, and every account's service
 *  notices the new version and restarts itself. */
export const SHARED_DIR = '/usr/local/lib/monkguard';

const SHIPPED = ['dist', 'web', 'package.json', 'LICENSE', 'NOTICE'];
const packageRoot = (): string => join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Copies this package to `target`, swapping it in at the end so a service
 *  reading the old copy never sees a half-written one. */
export async function publishShared(source = packageRoot(), target = SHARED_DIR): Promise<string> {
  const staging = `${target}.new`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  for (const name of SHIPPED) {
    if (existsSync(join(source, name))) cpSync(join(source, name), join(staging, name), { recursive: true });
  }
  await run('/bin/chmod', ['-R', 'a+rX,go-w', staging], 15_000);
  rmSync(target, { recursive: true, force: true });
  renameSync(staging, target);
  return join(target, 'dist', 'index.js');
}

export interface Account {
  name: string;
  uid: number;
  /** Whether the account has a desktop session open right now. */
  loggedIn: boolean;
}

export async function findAccount(name: string): Promise<Account> {
  const uid = Number((await run('/usr/bin/id', ['-u', name], 5000)).trim());
  if (!Number.isInteger(uid) || uid < 501) {
    throw new Error(`"${name}" is not a regular user account on this Mac`);
  }
  const session = await run('/bin/launchctl', ['print', `gui/${uid}`], 5000);
  return { name, uid, loggedIn: session.trim().length > 0 };
}

/**
 * The command that runs `monk install` as the child. A logged-in child's
 * service can only be started from inside their own desktop session, which is
 * what `launchctl asuser` gives. A child who is logged out has no session to
 * start it in, so it is set up to start at their next login instead.
 */
export function installCommand(
  account: Account, node: string, entry: string, passthrough: string[],
): { command: string; args: string[] } {
  const asChild = ['/usr/bin/sudo', '-u', account.name, '-H', node, entry, 'install'];
  return account.loggedIn
    ? { command: '/bin/launchctl', args: ['asuser', String(account.uid), ...asChild, ...passthrough] }
    : { command: asChild[0]!, args: [...asChild.slice(1), '--at-login', ...passthrough] };
}

/** Names come first, then options for `monk install`, e.g. `anya --pin 4821`. */
export function splitArguments(args: string[]): { names: string[]; passthrough: string[] } {
  const firstOption = args.findIndex((arg) => arg.startsWith('--'));
  const split = firstOption < 0 ? args.length : firstOption;
  return { names: args.slice(0, split), passthrough: args.slice(split) };
}

/** Runs in the foreground with the terminal attached, so the PIN is printed
 *  to the parent. Blocking is fine: this is a one-shot command, not the service. */
export function runInstall(account: Account, node: string, entry: string, passthrough: string[]): number {
  const { command, args } = installCommand(account, node, entry, passthrough);
  return spawnSync(command, args, { stdio: 'inherit' }).status ?? 1;
}
