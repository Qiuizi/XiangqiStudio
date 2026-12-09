const NAMES = new Set(['begin', 'check', 'eat', 'end', 'engine', 'move', 'pick', 'undo']);
const MUTE_KEY = 'xiangqistudio.sound.muted';

class SoundManager {
  private sounds = new Map<string, HTMLAudioElement>();
  private enabled = true;

  constructor() {
    try { this.enabled = globalThis.localStorage?.getItem(MUTE_KEY) !== '1'; } catch {}
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) for (const audio of this.sounds.values()) audio.pause();
    try { globalThis.localStorage?.setItem(MUTE_KEY, enabled ? '0' : '1'); } catch {}
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public play(name: string) {
    if (!this.enabled || !NAMES.has(name) || typeof Audio === 'undefined') return;
    try {
      let audio = this.sounds.get(name);
      if (!audio) {
        audio = new Audio(`${import.meta.env.BASE_URL}sound/${name}.mp3`);
        this.sounds.set(name, audio);
      }
      if (audio.currentTime > 0) audio.currentTime = 0;
      void audio.play().catch(() => {});
    } catch {
      // A missing audio device or denied autoplay must not interrupt a move.
    }
  }
}

export const sound = new SoundManager();
