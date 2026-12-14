// Gemeinsame Helfer für Konfigurations-Schemas (jedes Spiel beschreibt seine Optionen als Liste von Feldern).

const resolve = (v, cfg) => (typeof v === 'function' ? v(cfg) : v);

export function defaultsOf(schema) {
  const o = {};
  for (const f of schema) o[f.key] = f.default;
  return o;
}

/** Bringt beliebige Eingaben in gültige Werte (Grenzen, Auswahlmöglichkeiten, Typen). */
export function sanitizeBySchema(schema, input) {
  const cfg = defaultsOf(schema);
  for (const f of schema) {
    let v = input && f.key in input ? input[f.key] : f.default;
    if (f.type === 'number') {
      v = Number(v);
      if (!Number.isFinite(v)) v = f.default;
      const step = f.step || 1;
      v = Math.round(v / step) * step;
      const min = resolve(f.min, cfg);
      const max = resolve(f.max, cfg);
      if (min != null) v = Math.max(min, v);
      if (max != null) v = Math.min(max, v);
    } else if (f.type === 'bool') {
      v = v === true || v === 'true';
    } else if (f.type === 'select') {
      if (!f.options.some((o) => o.value === v)) v = f.default;
    } else {
      v = String(v ?? '').slice(0, f.maxLength || 24);
    }
    cfg[f.key] = v;
  }
  return cfg;
}
