/**
 * Is a video playing in this browser? A browser that is playing one asks macOS
 * to keep the screen awake, and the list of who asked is free to read. It is a
 * good sign rather than proof, which is why it only has to be right enough to
 * stop an abandoned, paused tab from earning anything.
 */
export function isPlayingVideo(browserName: string, keepingScreenAwake: Set<string>): boolean {
  const wanted = browserName.toLowerCase();
  const isSafari = wanted === 'safari';
  for (const holder of keepingScreenAwake) {
    const name = holder.toLowerCase();
    if (name.includes(wanted)) return true;
    // Safari plays video from a helper called WebKit, not under its own name.
    if (isSafari && name.includes('webkit')) return true;
  }
  return false;
}
