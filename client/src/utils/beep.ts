// Web Audio API synthesizer for the warehouse barcode scanner beep (no audio files needed).
// One shared AudioContext is reused: browsers cap live contexts, and a new one per beep leaks.
let sharedContext: AudioContext | null = null;

function getContext(): AudioContext | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedContext || sharedContext.state === 'closed') sharedContext = new Ctor();
  return sharedContext;
}

export function playScannerBeep(): void {
  try {
    const ctx = getContext();
    if (!ctx) return;
    // Autoplay policy may leave the context suspended until a user gesture; a scan click is one.
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1760, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };

    osc.start(now);
    osc.stop(now + 0.08);
  } catch {
    // Audio can be blocked by the browser; the scan still succeeds without sound.
  }
}
