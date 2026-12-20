<script lang="ts" module>
  const paths = {
    install: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    power: 'M12 3v8M6.3 6.8a8 8 0 1 0 11.4 0',
    up: 'M6 15l6-6 6 6',
    down: 'M6 9l6 6 6-6',
    left: 'M15 6l-6 6 6 6',
    right: 'M9 6l6 6-6 6',
    back: 'M9 7l-5 5 5 5M4 12h10a5 5 0 0 1 0 10h-2',
    home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5',
    sound: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
    muted: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    play: 'M8 5v14l11-7z',
    pause: 'M8.5 5v14M15.5 5v14',
    rewind: 'M11 6v12l-8-6zM20 6v12l-8-6z',
    forward: 'M13 6v12l8-6zM4 6v12l8-6z',
    remote: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 7h.01M10 12h4M12 10v4M10 17h4',
    apps: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    queue: 'M4 6h.01M4 12h.01M4 18h.01M8 6h12M8 12h12M8 18h12',
    screen: 'M3 5h18v11H3zM9 20h6M12 16v4',
    keyboard: 'M2.5 6h19v12h-19zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8',
    message: 'M4 5h16v11H10l-4 4v-4H4z',
    page: 'M3 5h18v14H3zM3 9h18',
    next: 'M6 6v12l8-6zM18 6v12',
    previous: 'M18 6v12l-8-6zM6 6v12',
    stop: 'M7 7h10v10H7z',
    folder: 'M3 6h6l2 2.5h10V19H3z',
    music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
    close: 'M6 6l12 12M18 6L6 18',
    gear: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
    trash: 'M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7',
    film: 'M3 5h18v14H3zM10 9l5 3-5 3z',
    pointer: 'M4 3l15 10-7 1-3 6zM13 14l6 7',
    refresh: 'M4 4v6h6M4 10a8 8 0 1 1 2 8',
    wifi: 'M2 8Q12 -1 22 8M5 12q7-7 14 0M9 16q3-3 6 0M12 20h.01',
    check: 'M5 12.5l4.5 4.5L19 7.5'
  };
  export type IconName = keyof typeof paths;
</script>

<script lang="ts">
  let { name, size = 24 }: { name: IconName; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"><path d={paths[name]} /></svg>
