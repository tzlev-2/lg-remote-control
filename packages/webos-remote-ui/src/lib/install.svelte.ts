import type { t } from './texts';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

class Install {
  state = $state<keyof typeof t.installHint>('menu');
  #prompt: InstallPrompt | null = null;

  start() {
    const nav = navigator as Navigator & { standalone?: boolean; getInstalledRelatedApps?: () => Promise<unknown[]> };
    if (matchMedia('(display-mode: standalone)').matches || nav.standalone) this.state = 'installed';
    else if (!isSecureContext) this.state = 'insecure';
    else if (isIos()) this.state = 'ios';

    addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.#prompt = event as InstallPrompt;
      this.state = 'button';
    });
    addEventListener('appinstalled', () => (this.state = 'installed'));

    // בדפדפן רגיל, כשהאפליקציה כבר מותקנת במכשיר.
    void nav.getInstalledRelatedApps?.().then(
      (apps) => {
        if (apps.length) this.state = 'installed';
      },
      () => {}
    );
  }

  async run() {
    const prompt = this.#prompt;
    if (!prompt) return;
    // הדפדפן מרשה להציג את החלון פעם אחת, ושולח אירוע חדש אם אפשר שוב.
    this.#prompt = null;
    this.state = 'menu';
    await prompt.prompt();
  }
}

export const install = new Install();

// מוקדם ככל האפשר, כדי לא לפספס את האירוע.
if (typeof window !== 'undefined') install.start();
