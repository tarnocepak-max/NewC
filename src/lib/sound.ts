import type { NotificationSoundSettings, SoundPreset } from '../types/app';

const LOCAL_SOUND_KEY = 'morajaws_sound_pref_v1';

export const DEFAULT_SOUND_SETTINGS: NotificationSoundSettings = {
  enabled: true,
  preset: 'ringkas',
  volume: 60,
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

export function loadLocalSoundOverride(): Partial<NotificationSoundSettings> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_SOUND_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NotificationSoundSettings>;
    if (!parsed || typeof parsed !== 'object') return null;
    const out: Partial<NotificationSoundSettings> = {};
    if (typeof parsed.enabled === 'boolean') out.enabled = parsed.enabled;
    if (parsed.preset === 'ringkas' || parsed.preset === 'jelas' || parsed.preset === 'lembut') {
      out.preset = parsed.preset;
    }
    if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) {
      out.volume = Math.max(0, Math.min(100, Math.round(parsed.volume)));
    }
    return out;
  } catch {
    return null;
  }
}

export function saveLocalSoundOverride(pref: NotificationSoundSettings | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!pref) {
      window.localStorage.removeItem(LOCAL_SOUND_KEY);
      return;
    }
    window.localStorage.setItem(LOCAL_SOUND_KEY, JSON.stringify(pref));
  } catch {
    // Abaikan jika storage diblokir browser
  }
}

export function playNotificationChime(
  preset: SoundPreset = 'ringkas',
  volume = 60,
): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;

  const gainValue = Math.max(0.02, Math.min(0.4, (Math.max(0, Math.min(100, volume)) / 100) * 0.25));
  const now = ctx.currentTime;

  const notes: Array<{ freq: number; start: number; dur: number; type: OscillatorType }> =
    preset === 'jelas'
      ? [
          { freq: 660, start: 0, dur: 0.12, type: 'triangle' },
          { freq: 880, start: 0.13, dur: 0.18, type: 'triangle' },
        ]
      : preset === 'lembut'
        ? [
            { freq: 523.25, start: 0, dur: 0.22, type: 'sine' },
            { freq: 659.25, start: 0.12, dur: 0.28, type: 'sine' },
          ]
        : [{ freq: 784, start: 0, dur: 0.16, type: 'sine' }];

  try {
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(gainValue, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}
