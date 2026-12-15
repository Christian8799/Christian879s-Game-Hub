// Lädt das Stylesheet eines Spiels (style.css im Ordner des Spiels) genau einmal in die Seite.
// Aufruf in der Ansicht des Spiels:  useStyle(import.meta.url);
// So braucht ein neues Spiel keine Änderung an css/app.css.

export function useStyle(moduleUrl, file = 'style.css') {
  const href = new URL(file, moduleUrl).href;
  if (!document.head) return;
  for (const l of document.head.querySelectorAll('link[data-game-style]')) {
    if (l.getAttribute('data-game-style') === href) return;
  }
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.setAttribute('data-game-style', href);
  document.head.append(link);
}
