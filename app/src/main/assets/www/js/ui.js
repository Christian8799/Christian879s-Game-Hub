// DOM-Helfer. Es wird nur über textContent geschrieben - Spielernamen können also kein HTML einschleusen.

const SVG_NS = 'http://www.w3.org/2000/svg';

function appendKids(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) appendKids(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  appendKids(el, kids);
  return el;
}

export function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  appendKids(el, kids);
  return el;
}

export function clear(el) { el.replaceChildren(); return el; }

let toastBox = null;
export function toast(msg, ms = 2800) {
  if (!toastBox) {
    toastBox = h('div', { class: 'toasts', 'aria-live': 'polite' });
    document.body.append(toastBox);
  }
  const t = h('div', { class: 'toast', text: msg });
  toastBox.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

const resolve = (v, cfg) => (typeof v === 'function' ? v(cfg) : v);

/**
 * Baut aus einem Schema (Liste von Feldern) ein Formular.
 * Die Steuerelemente bleiben bestehen; update(cfg) setzt nur die Werte und blendet Felder ein/aus.
 */
export function buildForm(schema, { readonly = false, onChange = () => {} } = {}) {
  const root = h('div', { class: 'form' });
  const refs = {};
  const groups = new Map();
  let lastGroup = null;
  let cfg = {};

  const commit = (key, value) => { if (!readonly) onChange(key, value); };

  for (const f of schema) {
    if (f.group && f.group !== lastGroup) {
      const title = h('h4', { class: 'group-title', text: f.group });
      root.append(title);
      groups.set(f.group, { title, rows: [] });
      lastGroup = f.group;
    }
    const row = h('div', { class: 'field field-' + f.type });
    const label = h('label', { class: 'field-label', text: f.label });
    const id = 'f_' + f.key + '_' + Math.random().toString(36).slice(2, 6);
    label.setAttribute('for', id);
    const ref = { row, f };
    let control;

    if (f.type === 'bool') {
      control = h('input', { type: 'checkbox', id, class: 'switch' });
      control.addEventListener('change', () => commit(f.key, control.checked));
      row.append(label, control);
    } else if (f.type === 'number') {
      const step = f.step || 1;
      control = h('input', { type: 'range', id, step });
      const out = h('output', { class: 'field-value', for: id });
      ref.out = out;
      control.addEventListener('input', () => { out.textContent = fmt(f, Number(control.value)); });
      control.addEventListener('change', () => commit(f.key, Number(control.value)));
      const top = h('div', { class: 'field-top' }, label, out);
      row.append(top, control);
    } else if (f.type === 'select') {
      control = h('select', { id }, f.options.map((o) => h('option', { value: String(o.value), text: o.label })));
      control.addEventListener('change', () => {
        const opt = f.options.find((o) => String(o.value) === control.value);
        commit(f.key, opt ? opt.value : control.value);
      });
      row.append(label, control);
    } else {
      control = h('input', { type: 'text', id, maxlength: f.maxLength || 24, placeholder: f.placeholder || '' });
      control.addEventListener('change', () => commit(f.key, control.value));
      row.append(label, control);
    }
    if (readonly) control.disabled = true;
    if (f.help) row.append(h('p', { class: 'field-help', text: f.help }));
    ref.control = control;
    refs[f.key] = ref;
    root.append(row);
    if (f.group) groups.get(f.group).rows.push(ref);
  }

  function update(next) {
    cfg = next;
    for (const key of Object.keys(refs)) {
      const { row, f, control, out } = refs[key];
      row.hidden = f.show ? !f.show(cfg) : false;
      const v = cfg[key];
      if (f.type === 'number') {
        const min = resolve(f.min, cfg); const max = resolve(f.max, cfg);
        control.min = min; control.max = max;
        if (document.activeElement !== control) control.value = v;
        out.textContent = fmt(f, v);
      } else if (f.type === 'bool') {
        control.checked = !!v;
      } else if (document.activeElement !== control) {
        control.value = String(v ?? '');
      }
    }
    for (const g of groups.values()) g.title.hidden = g.rows.every((r) => r.row.hidden);
  }

  return { el: root, update };
}

function fmt(f, v) {
  if (v === 0 && f.zeroLabel) return f.zeroLabel;
  return v + (f.unit || '');
}

/** Zeigt eine Konfiguration als einfache Liste "Label: Wert" (z. B. für Zuschauer). */
export function describeConfig(schema, cfg) {
  const out = [];
  for (const f of schema) {
    if (f.show && !f.show(cfg)) continue;
    const v = cfg[f.key];
    let text;
    if (f.type === 'bool') text = v ? 'an' : 'aus';
    else if (f.type === 'select') text = f.options.find((o) => o.value === v)?.label ?? String(v);
    else if (f.type === 'number') text = fmt(f, v);
    else text = String(v);
    out.push([f.label, text]);
  }
  return out;
}
