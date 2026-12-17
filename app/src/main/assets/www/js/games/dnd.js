// Gemeinsame Hilfen für Ziehen-und-Ablegen und kleine Animationen (Schach, Mühle, Schiffe versenken).
//
// Ziehen funktioniert mit Maus, Finger und Stift (Zeiger-Ereignisse). Ein einfaches Antippen bleibt ein
// normaler Klick: erst nach einer kleinen Bewegung (Schwelle) beginnt das Ziehen. Beim Ziehen folgt eine
// „Geisterfigur“ dem Zeiger; auf Touch-Geräten schwebt sie etwas über dem Finger, damit man sie sieht.
// Die Spiele rechnen selbst aus, welches Feld unter dem Zeiger liegt (siehe onMove/onDrop).

/** Wollen Nutzer weniger Bewegung (Systemeinstellung)? Dann gibt es keine Animationen. */
export const reducedMotion = () => !!(typeof window !== 'undefined' && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/** Web-Animation, falls verfügbar und erlaubt. Gibt die Animation zurück oder null. */
export function animate(el, keyframes, options = {}) {
  if (!el || typeof el.animate !== 'function' || reducedMotion()) return null;
  try {
    return el.animate(keyframes, { duration: 240, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)', ...options });
  } catch (e) {
    return null;
  }
}

/**
 * Geisterfigur: ein frei schwebendes Element, das dem Zeiger folgt. (x, y) ist die Mitte in Bildschirmkoordinaten.
 * moveTo, slideTo (gleitet animiert und ruft dann done), setContent (neuer Inhalt/neue Größe) und remove.
 */
export function createGhost(content, w, h, x, y) {
  const el = document.createElement('div');
  el.className = 'dnd-ghost';
  const s = el.style;
  s.position = 'fixed';
  s.left = '0';
  s.top = '0';
  s.margin = '0';
  s.zIndex = '1000';
  s.pointerEvents = 'none';
  s.touchAction = 'none';
  s.willChange = 'transform';
  s.filter = 'drop-shadow(0 6px 5px rgba(0, 0, 0, 0.35))';
  el.append(content);
  document.body.append(el);

  const ctl = {
    el, w, h, x, y,
    moveTo(nx, ny) {
      ctl.x = nx;
      ctl.y = ny;
      s.transform = 'translate(' + (nx - ctl.w / 2) + 'px, ' + (ny - ctl.h / 2) + 'px)';
    },
    setContent(node, nw, nh) {
      el.replaceChildren(node);
      if (nw) { ctl.w = nw; ctl.h = nh ?? nw; }
      s.width = ctl.w + 'px';
      s.height = ctl.h + 'px';
      ctl.moveTo(ctl.x, ctl.y);
    },
    slideTo(nx, ny, done, ms = 170) {
      const from = s.transform;
      ctl.moveTo(nx, ny);
      const a = animate(el, [{ transform: from }, { transform: s.transform }], { duration: ms, easing: 'ease-out' });
      if (a) a.onfinish = () => { if (done) done(); };
      else if (done) done();
    },
    remove() { el.remove(); },
  };
  s.width = w + 'px';
  s.height = h + 'px';
  ctl.moveTo(x, y);
  return ctl;
}

/**
 * Macht ein Element zum Startpunkt für Ziehen-und-Ablegen.
 * Optionen (alle Rückrufe außer canStart sind optional):
 *   canStart(e)            → Nutzlast (beliebiges Objekt) oder null, wenn hier nicht gezogen werden darf
 *   onStart(p, e)          Ziehen hat begonnen (Schwelle überschritten)
 *   makeGhost(p)           → { node, w, h? } Inhalt und Größe der Geisterfigur (ohne Rückgabe kein Geist)
 *   onMove(p, c, ghost)    Zeiger bewegt; c = { x, y } Mitte der Geisterfigur (bei Touch über dem Finger)
 *   onDrop(p, c, ghost)    losgelassen. true = angenommen (der Aufrufer kümmert sich um den Geist, z. B. remove),
 *                          sonst gleitet der Geist zurück
 *   home(p)                → { x, y } Ziel für das Zurückgleiten (Bildschirmkoordinaten)
 *   onEnd(p, accepted)     Ziehen ist vorbei (nach dem Zurückgleiten, wenn abgelehnt)
 *   onCancel(p)            Abbruch durch Esc oder das System
 *   onKey(e, p, ghost)     Taste während des Ziehens (z. B. R zum Drehen)
 *   threshold, lift        Schwelle in Pixeln (7) und Abstand der Mitte über dem Finger bei Touch
 */
export function attachDrag(el, o) {
  const threshold = o.threshold ?? 7;
  let st = null;

  const prevent = (e) => e.preventDefault();

  function centerOf(e, s) {
    const lift = s.touch ? (o.lift ?? (s.ghost ? s.ghost.h * 0.8 : 0)) : 0;
    return { x: e.clientX, y: e.clientY - lift };
  }

  function teardown() {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', cancel);
    document.removeEventListener('keydown', key, true);
    document.removeEventListener('selectstart', prevent);
  }

  // Der Klick, den der Browser nach dem Loslassen erzeugt, soll das gezogene Element nicht auch noch antippen.
  // Nur Klicks auf dieses Element (oder darüber/darunter) werden verschluckt, andere Knöpfe bleiben bedienbar.
  function suppressClick() {
    const stop = (ev) => {
      const t = ev.target;
      if (t && t.nodeType === 1 && !(el.contains(t) || t.contains(el))) return;
      ev.stopPropagation();
      ev.preventDefault();
    };
    document.addEventListener('click', stop, true);
    setTimeout(() => document.removeEventListener('click', stop, true), 60);
  }

  function goHome(s, cancelled) {
    const finish = () => { s.ghost?.remove(); o.onEnd?.(s.payload, false); };
    if (cancelled) o.onCancel?.(s.payload);
    const home = s.ghost && o.home ? o.home(s.payload) : null;
    if (home) s.ghost.slideTo(home.x, home.y, finish);
    else finish();
  }

  function down(e) {
    if (st) return;
    if (e.button !== undefined && e.button > 0) return;
    if (e.isPrimary === false) return;
    const payload = o.canStart(e);
    if (!payload) return;
    st = {
      id: e.pointerId, sx: e.clientX, sy: e.clientY, payload, dragging: false, ghost: null,
      touch: e.pointerType === 'touch' || e.pointerType === 'pen', last: null,
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key, true);
  }

  function move(e) {
    if (!st || e.pointerId !== st.id) return;
    if (!st.dragging) {
      if (Math.hypot(e.clientX - st.sx, e.clientY - st.sy) < threshold) return;
      st.dragging = true;
      document.addEventListener('selectstart', prevent);
      o.onStart?.(st.payload, e);
      const g = o.makeGhost ? o.makeGhost(st.payload) : null;
      if (g) st.ghost = createGhost(g.node, g.w, g.h ?? g.w, e.clientX, e.clientY);
    }
    const c = centerOf(e, st);
    st.last = c;
    st.ghost?.moveTo(c.x, c.y);
    o.onMove?.(st.payload, c, st.ghost);
  }

  function up(e) {
    if (!st || e.pointerId !== st.id) return;
    const s = st;
    st = null;
    teardown();
    if (!s.dragging) return;
    suppressClick();
    const c = centerOf(e, s);
    const accepted = !!o.onDrop?.(s.payload, c, s.ghost);
    if (accepted) o.onEnd?.(s.payload, true);
    else goHome(s, false);
  }

  function cancel(e) {
    if (!st || (e && e.pointerId !== st.id)) return;
    const s = st;
    st = null;
    teardown();
    if (s.dragging) goHome(s, true);
  }

  function key(e) {
    if (!st || !st.dragging) return;
    if (e.key === 'Escape') { e.preventDefault(); cancel(); return; }
    o.onKey?.(e, st.payload, st.ghost);
  }

  el.addEventListener('pointerdown', down);
  return {
    isDragging: () => !!st && st.dragging,
    cancel: () => cancel(),
    detach() { cancel(); el.removeEventListener('pointerdown', down); },
  };
}
