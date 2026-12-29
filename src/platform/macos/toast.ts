import { spawn } from 'node:child_process';
import { Toaster } from '../../domain/ports.js';

export const TOAST_SECONDS = 8;

/**
 * A small rounded box at the top right that fades from the screen by itself. It
 * is our own window rather than a macOS notification, because notifications can
 * be switched off for a script, and it shows over full-screen games too. It
 * ignores the mouse, so it is never in the way.
 */
export function toastScript(message: string, seconds = TOAST_SECONDS): string {
  return `
ObjC.import('Cocoa');
const app = $.NSApplication.sharedApplication;
app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
const width = 360, height = 104, margin = 14;
const screen = $.NSScreen.mainScreen.visibleFrame;
const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer(
  $.NSMakeRect(screen.origin.x + screen.size.width - width - margin,
    screen.origin.y + screen.size.height - height - margin, width, height),
  $.NSWindowStyleMaskBorderless | $.NSWindowStyleMaskNonactivatingPanel, $.NSBackingStoreBuffered, false);
panel.level = $.NSStatusWindowLevel;
panel.collectionBehavior = $.NSWindowCollectionBehaviorCanJoinAllSpaces | $.NSWindowCollectionBehaviorFullScreenAuxiliary;
panel.opaque = false;
panel.backgroundColor = $.NSColor.clearColor;
panel.ignoresMouseEvents = true;
panel.hasShadow = true;

const box = $.NSBox.alloc.initWithFrame($.NSMakeRect(0, 0, width, height));
box.boxType = $.NSBoxCustom;
box.titlePosition = $.NSNoTitle;
box.borderWidth = 0;
box.cornerRadius = 14;
box.contentViewMargins = $.NSMakeSize(0, 0);
box.fillColor = $.NSColor.colorWithSRGBRedGreenBlueAlpha(0.07, 0.09, 0.12, 0.96);

function line(text, size, colour, y, tall) {
  const label = $.NSTextField.wrappingLabelWithString(text);
  label.font = $.NSFont.systemFontOfSize(size);
  label.textColor = colour;
  label.selectable = false;
  label.frame = $.NSMakeRect(16, y, width - 32, tall);
  box.contentView.addSubview(label);
}
line('🧘 MonkGuard', 12, $.NSColor.colorWithSRGBRedGreenBlueAlpha(0.6, 0.65, 0.72, 1), height - 30, 18);
line(${JSON.stringify(message)}, 15, $.NSColor.whiteColor, 10, height - 44);

panel.contentView = box;
panel.orderFrontRegardless;
$.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(${Number(seconds)}, false, function () { app.terminate(null); });
app.run;
`;
}

export const macToaster: Toaster = {
  show(message, seconds) {
    const child = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-'], { stdio: ['pipe', 'ignore', 'ignore'] });
    child.on('error', () => undefined);
    child.stdin.end(toastScript(message, seconds));
    child.unref();
  },
};
