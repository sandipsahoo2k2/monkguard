import { spawn } from 'node:child_process';
import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MenuStatus, StatusDisplay } from '../../domain/ports.js';

export const STATUS_FILE = 'menubar.json';

/**
 * The menu bar item, drawn by a tiny script that macOS runs for us (JavaScript
 * for Automation), so there is no app to build or sign. It shows whatever is in
 * the status file and re-reads it every second. It has no Quit entry, and it
 * leaves on its own when the service that started it is gone.
 */
export function helperScript(statusFile: string): string {
  return `
ObjC.import('Cocoa');
ObjC.import('unistd');
const file = ${JSON.stringify(statusFile)};
const app = $.NSApplication.sharedApplication;
app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
const item = $.NSStatusBar.systemStatusBar.statusItemWithLength($.NSVariableStatusItemLength);
const menu = $.NSMenu.alloc.init;
item.menu = menu;
let last = null;
let linkUrl = '';
ObjC.registerSubclass({
  name: 'MonkMenu',
  methods: {
    'openLink:': {
      types: ['void', ['id']],
      implementation: function () { $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(linkUrl)); },
    },
  },
});
const target = $.MonkMenu.alloc.init;
function refresh() {
  if ($.getppid() === 1) { app.terminate(null); return; }
  const text = $.NSString.stringWithContentsOfFileEncodingError(file, $.NSUTF8StringEncoding, null);
  const raw = text ? ObjC.unwrap(text) : '';
  if (raw === last) return;
  last = raw;
  let data = null;
  try { data = JSON.parse(raw); } catch (error) { return; }
  item.setVisible(Boolean(data.title));
  if (!data.title) return;
  item.button.title = data.title;
  menu.removeAllItems;
  for (const line of data.lines || []) {
    const row = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(line, null, '');
    row.enabled = false;
    menu.addItem(row);
  }
  if (!data.link) return;
  linkUrl = data.link.url;
  const open = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(data.link.label, 'openLink:', '');
  open.target = target;
  menu.addItem(open);
}
refresh();
$.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(1, true, function () { refresh(); });
app.run;
`;
}

/** What `MenuBar` needs from a running helper; a test supplies its own. */
export interface Helper {
  exitCode: number | null;
  kill(): void;
}

export type StartHelper = (script: string) => Helper;

const startWithOsascript: StartHelper = (script) => {
  const child = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-'], { stdio: ['pipe', 'ignore', 'ignore'] });
  child.stdin.end(script);
  child.on('error', () => undefined);
  return child;
};

const RESTART_AFTER_MS = 5000;

/**
 * Shows a status in the menu bar. It writes the words to a file and makes sure
 * a helper is running to draw them, starting a new one within seconds if the
 * old one was stopped.
 */
export class MenuBar implements StatusDisplay {
  private helper: Helper | null = null;
  private lastStart = 0;
  private lastWritten = '';
  private readonly file: string;

  constructor(
    directory: string,
    private readonly start: StartHelper = startWithOsascript,
    private readonly now: () => number = Date.now,
  ) {
    this.file = join(directory, STATUS_FILE);
    process.once('exit', () => this.helper?.kill());
  }

  show(status: MenuStatus | null): void {
    this.write(status ?? { title: '', lines: [] });
    if (status) this.keepRunning();
  }

  private write(status: MenuStatus): void {
    const text = JSON.stringify(status);
    if (text === this.lastWritten && existsSync(this.file)) return;
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, text);
    renameSync(temporary, this.file);
    this.lastWritten = text;
  }

  private keepRunning(): void {
    if (this.helper && this.helper.exitCode === null) return;
    if (this.now() - this.lastStart < RESTART_AFTER_MS) return;
    this.lastStart = this.now();
    this.helper = this.start(helperScript(this.file));
  }
}
