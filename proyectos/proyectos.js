/* Duracreto MarketView — módulo «Proyectos» / «Mis proyectos» (chat Mapa de mercado). v2 con líneas de producto.
 *
 * Datos: ctx.api('proyectos.cargar') → apps-script/Proyectos.gs. El servidor decide qué se ve:
 *   editor y visualizador reciben todos los proyectos; el asesor, solo los suyos; el rol area no tiene acceso.
 *   Escriben (guardar, estado) solo el editor, o el asesor en lo suyo. El visualizador nunca.
 * Pantalla: listado (filtros, tarjetas de totales, tabla ordenable, totales por mes, resumen en PDF, clientes de SAP) y formulario con líneas de producto
 *   (concreto, bloques, agregados, prefabricados) y su reparto por mes.
 * Reparto (mismas curvas que proyPesos_ en Proyectos.gs): editar un mes lo fija y reparte la diferencia entre los meses
 *   siguientes no fijados (si no hay, entre los demás libres), proporcional a la curva; nunca se tocan los meses anteriores
 *   al mes actual; todo en enteros y el último mes libre absorbe el redondeo.
 * Deep links: #proyectos?editar=PRY-0123 (lo usa «Actualizar» del mapa) · #proyectos?nuevo=1.
 * El formulario y el diálogo van en document.body (clase .proy-flotante) para cubrir toda la pantalla.
 */
(function () {
'use strict';

const LEAFLET = { css: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css', js: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js',
  altCss: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css', alt: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js' };
const OSM = 'https://tile.openstreetmap.org/';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ESTADOS = [
  { k: 'perspectiva', n: 'Perspectiva' }, { k: 'ganado', n: 'Ganado' },
  { k: 'competencia', n: 'Competencia' }, { k: 'perdido', n: 'Perdido' }, { k: 'sinestado', n: 'Sin estado' }
];
const TIPOS = ['vertical', 'casa', 'industria', 'vial', 'otro'];
const SEG_CORTO = { vertical: 'Vertical', casa: 'Horizontal', industria: 'Industrial', vial: 'Vial', otro: 'Otro' };
/* Ícono ilustrado del proyecto según su tipo (la misma tabla está en mapa/mapa.js). */
const SEG_ICO = {
  vertical: '<rect x="4.5" y="3" width="9.5" height="18" rx="1.2" fill="#4F7CB3"/><rect x="14" y="8.5" width="5.5" height="12.5" rx="1" fill="#8EB0D8"/><g fill="#E6F0FB"><rect x="6.5" y="5.5" width="2" height="2"/><rect x="10" y="5.5" width="2" height="2"/><rect x="6.5" y="9.5" width="2" height="2"/><rect x="10" y="9.5" width="2" height="2"/><rect x="6.5" y="13.5" width="2" height="2"/><rect x="10" y="13.5" width="2" height="2"/><rect x="15.8" y="11" width="2" height="1.6"/><rect x="15.8" y="14.3" width="2" height="1.6"/></g><rect x="8.2" y="17.5" width="2.4" height="3.5" fill="#2E4F78"/>',
  casa: '<path d="M2.5 12.5L8.5 7l6 5.5z" fill="#D9542C"/><rect x="4" y="12" width="9" height="8.5" fill="#F4DDB5"/><rect x="7.4" y="15.2" width="2.3" height="5.3" fill="#8B5A3C"/><path d="M12 13.5l4.8-4.3 4.7 4.3z" fill="#E8794E"/><rect x="13" y="13.2" width="7.4" height="7.3" fill="#FBE9CC"/><rect x="15.3" y="15.6" width="2.4" height="2.2" fill="#7FB0D9"/><rect x="2" y="20.3" width="20" height="1.2" rx=".6" fill="#7BA05B"/>',
  industria: '<rect x="15.6" y="3.5" width="2.8" height="9" fill="#6E747D"/><path d="M2.5 21V11.2l5 3.1v-3.1l5 3.1v-3.1l5 3.1V21z" fill="#959CA6"/><g fill="#F9C200"><rect x="5" y="16" width="2.4" height="2.2"/><rect x="10" y="16" width="2.4" height="2.2"/><rect x="15" y="16" width="2.4" height="2.2"/></g><path d="M16.5 3.5c0-1.3 1.8-1.6 2.6-.7" stroke="#B9BEC5" stroke-width="1.3" fill="none" stroke-linecap="round"/>',
  vial: '<path d="M8.8 3h6.4L21 21H3z" fill="#4D535C"/><path d="M12 4.8v2.6M12 10v3M12 15.8v3.6" stroke="#F9C200" stroke-width="1.7" stroke-linecap="round"/><path d="M8.8 3L3 21M15.2 3L21 21" stroke="#E9ECEF" stroke-width="1"/>',
  otro: '<path d="M9.6 3.5h4.8l4 15.5H5.6z" fill="#F07800"/><path d="M8.4 9h7.2M7.1 14h9.8" stroke="#fff" stroke-width="2"/><rect x="3.5" y="18.8" width="17" height="2.4" rx="1.2" fill="#6B6B68"/>'
};
/* Negocios de las líneas (glifos y colores iguales a los del mapa). */
const GLIFO = {
  concreto: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 16V8h9v8"/><path d="M11 10h4l3 3v3h-7"/><path d="M4.5 8l3-3 4 1"/><circle cx="6" cy="17.5" r="1.8" fill="#fff"/><circle cx="15.5" cy="17.5" r="1.8" fill="#fff"/></svg>',
  agregados: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M2 19l6.5-10 3.5 5 2.5-3.5L22 19z"/></svg>',
  bloques: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 12h18M9 5v7M15 12v7"/></svg>',
  prefabricados: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"><path d="M5 5h14M5 19h14M12 5v14"/></svg>'
};
const NEG = {
  concreto: { n: 'Concreto', u: 'm³', color: '#1D5FA8', cats: [] },
  bloques: { n: 'Bloques', u: 'u', color: '#C2410C', cats: ['Bloques', 'Adoquines'] },
  agregados: { n: 'Agregados', u: 'm³', color: '#8A6D1F', cats: ['Arena', 'Grava'] },
  prefabricados: { n: 'Prefabricados', u: 'u', color: '#0F766E', cats: null }
};
const NEGS = ['concreto', 'bloques', 'agregados', 'prefabricados'];
const ORDEN_AGREGAR = ['bloques', 'agregados', 'prefabricados', 'concreto'];
const IC_BUSCAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
const IC_DESCARGA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 20h14"/></svg>';
const IC_FLECHA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

/* ---------- utilidades ---------- */
const $ = id => document.getElementById('proy-' + id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const NF = new Intl.NumberFormat('es-HN', { maximumFractionDigits: 0 });
const fmt = n => NF.format(Math.round(Number(n) || 0));
const fmtMes = m => { const x = String(m || '').match(/^(\d{4})-(\d{2})/); return x ? MESES[Number(x[2]) - 1] + ' ' + x[1] : String(m || ''); };
const fmtMesCorto = m => { const x = String(m || '').match(/^(\d{4})-(\d{2})/); return x ? MESES[Number(x[2]) - 1] + ' ' + x[1].slice(2) : ''; };
const sumarMes = (k, n) => { let y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7)) + n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return y + '-' + String(m).padStart(2, '0'); };
const mesesDe = (mes, plazo) => { const out = []; for (let i = 0; i < plazo; i++) out.push(sumarMes(mes, i)); return out; };
const estadoK = e => { const n = norm(e); if (n === 'ganado') return 'ganado'; if (n === 'perspectiva') return 'perspectiva'; if (n.indexOf('competencia') === 0) return 'competencia'; if (n === 'perdido') return 'perdido'; return 'sinestado'; };
const estadoN = k => (ESTADOS.find(e => e.k === k) || ESTADOS[4]).n;
const esAprox = p => /^s[ií]/i.test(String(p.aprox || ''));
const activo = a => /^s[ií]/i.test(String(a.activo || ''));
const segK = p => { const n = norm(p.segmento) + ' ' + norm(p.tipo); if (/vertical|torre|edificio|apartament/.test(n)) return 'vertical'; if (/horizontal|residencial|urbaniz|casa|vivienda|condomin/.test(n)) return 'casa'; if (/industrial|bodega|nave|planta/.test(n)) return 'industria'; if (/vial|infraestructura|pavimen|puente|carretera|desnivel/.test(n)) return 'vial'; return 'otro'; };
const icoSeg = (sk, t) => `<svg viewBox="0 0 24 24" width="${t}" height="${t}" aria-hidden="true">${SEG_ICO[sk]}</svg>`;
const icoNeg = (neg, t) => `<span class="proy-neg" style="--w:${t}px" title="${esc((NEG[neg] || NEG.concreto).n)}">${(GLIFO[neg] || GLIFO.concreto).replace(/#fff/g, (NEG[neg] || NEG.concreto).color)}</span>`;
/* Ícono del proyecto: tipo suelto + punto de estado (hueco = ubicación aproximada), igual que en el mapa. */
const pinSvg = (ek, sk, aprox, w) => `<span class="mk-s${aprox ? ' ax' : ''}" style="--w:${w}px;--c:var(--proy-${ek})">${icoSeg(sk, w)}<i></i></span>`;
const mesHoy = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
function aviso(m, tipo) { if (CTX) CTX.aviso(m, tipo); }

/* ---------- reparto (mismas curvas que proyPesos_ en apps-script/Proyectos.gs) ---------- */
function pesos(tipo, n) {
  const w = [];
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? .5 : i / (n - 1), c = Math.sin(Math.PI * (i + .5) / n);
    w.push(tipo === 'vertical' ? (i === 0 ? 1.8 : (i < Math.ceil(n * .2) ? 1.3 : 1 - .35 * x)) : tipo === 'casa' ? .6 + c : tipo === 'industria' ? .6 + .9 * x : tipo === 'vial' ? .25 + c : 1);
  }
  return w;
}
/** Reparte un total entero entre unos meses según sus pesos: redondeo acumulado, el último absorbe el redondeo. */
function repartir(total, ks, ws) {
  const out = {}, t = ws.reduce((a, b) => a + b, 0) || 1;
  let acum = 0, antes = 0;
  ks.forEach((k, i) => { acum += ws[i]; const hasta = i === ks.length - 1 ? total : Math.round(total * acum / t); out[k] = hasta - antes; antes = hasta; });
  return out;
}
const R = {
  hoy: mesHoy(),
  meses: l => mesesDe(l.mes, l.plazo),
  peso: l => { const ks = R.meses(l), w = pesos(FP.d ? FP.d.tipo : 'otro', ks.length), o = {}; ks.forEach((k, i) => { o[k] = w[i]; }); return o; },
  suma: l => R.meses(l).reduce((a, k) => a + (l.m[k] || 0), 0),
  libre: (l, k) => k >= R.hoy && !l.fij.has(k),
  /** Toda la curva de nuevo (al crear la línea o al cambiar inicio/duración): borra los fijados. */
  todo(l) { l.fij.clear(); const ks = R.meses(l), w = R.peso(l); l.m = (Number(l.total) > 0) ? repartir(Number(l.total), ks, ks.map(k => w[k])) : {}; },
  /** Reparte lo que falta para el total entre «destinos», proporcional a la curva. Devuelve '' o el problema. */
  reparte(l, destinos) {
    const ks = R.meses(l), w = R.peso(l), total = Number(l.total) || 0;
    const resto = total - ks.filter(k => destinos.indexOf(k) < 0).reduce((a, k) => a + (l.m[k] || 0), 0);
    if (!destinos.length) return resto === 0 ? '' : 'sinlibres';
    if (resto < 0) return 'excede';
    Object.assign(l.m, repartir(resto, destinos, destinos.map(k => w[k])));
    return '';
  },
  /** Editar un mes: lo fija y reparte la diferencia entre los siguientes libres (o entre los demás libres). */
  editar(l, k, v) {
    if (k < R.hoy) return '';
    const ks = R.meses(l);
    let dest = ks.filter(x => x > k && R.libre(l, x));
    if (!dest.length) dest = ks.filter(x => x !== k && R.libre(l, x));
    const fijo = ks.filter(x => x !== k && dest.indexOf(x) < 0).reduce((a, x) => a + (l.m[x] || 0), 0);
    const max = Math.max(0, (Number(l.total) || 0) - fijo);
    let msg = '';
    v = Math.max(0, Math.round(Number(v) || 0));
    if (v > max) { msg = 'En ' + fmtMes(k) + ' solo caben ' + fmt(max) + ' ' + NEG[l.neg].u + ' (el resto ya está en otros meses).'; v = max; }
    l.m[k] = v; l.fij.add(k);
    R.reparte(l, dest);
    return msg;
  },
  /** Cambiar el total respeta los fijados y los meses pasados; reparte en los libres. */
  total(l) {
    const ks = R.meses(l);
    if (!ks.some(k => l.m[k])) { const f = new Set(l.fij); R.todo(l); f.forEach(k => l.fij.add(k)); return; }
    R.reparte(l, ks.filter(k => R.libre(l, k)));
  },
  /** Restablecer: quita los fijados y vuelve a la curva, sin tocar los meses ya pasados. */
  restablecer(l) {
    l.fij.clear();
    const ks = R.meses(l);
    if (!ks.some(k => k < R.hoy)) { R.todo(l); return; }
    R.reparte(l, ks.filter(k => k >= R.hoy));
  },
  estado(l) {
    const s = R.suma(l), t = Number(l.total) || 0, libres = R.meses(l).filter(k => R.libre(l, k)).length;
    return { suma: s, total: t, ok: t > 0 && s === t, libres };
  },
  /* ---- Líneas que no cuadran (proyectos existentes: total ≠ suma de los meses) ---- */
  /** Opción 1: el total pasa a ser la suma de los meses. */
  usarSuma(l) { l.total = R.suma(l); },
  /** Plan de la opción 2: en qué meses que vienen se reparte y si hay que alargar la duración. */
  planFalta(l) {
    const fin = R.meses(l).slice(-1)[0], hasta = [fin, sumarMes(R.hoy, 2)].sort()[1];
    const libresYa = R.meses(l).filter(k => R.libre(l, k));
    if (libresYa.length) return { plazo: Number(l.plazo), hasta: '' };
    let plazo = Number(l.plazo); while (mesesDe(l.mes, plazo).slice(-1)[0] < hasta) plazo++;
    return { plazo, hasta: plazo !== Number(l.plazo) ? hasta : '' };
  },
  /** Opción 2: suma lo que falta a los meses que vienen (libres), según la curva; alarga la duración si hace falta. */
  repartirFalta(l) {
    const falta = (Number(l.total) || 0) - R.suma(l); if (falta <= 0) return;
    l.plazo = R.planFalta(l).plazo;
    const ks = R.meses(l);
    let dest = ks.filter(k => R.libre(l, k));
    if (!dest.length) { dest = ks.filter(k => k >= R.hoy); dest.forEach(k => l.fij.delete(k)); }   // todos fijados: se liberan los que vienen
    const w = R.peso(l), extra = repartir(falta, dest, dest.map(k => w[k]));
    dest.forEach(k => { l.m[k] = (l.m[k] || 0) + extra[k]; });
  }
};

/* ---------- estado del módulo ---------- */
let CTX = null, RAIZ = null, D = null, refrescando = null;
const V = { visible: true, sucio: false, cargado: 0, abierto: '', tm: false, orden: { col: 'act', dir: -1 } };   // por defecto: el más reciente primero (pedido de los asesores, 11/12/2026)
const F = { q: '', asesor: '', zona: '', seg: '', prod: '', estados: new Set(), meses: new Set() };   // meses: 'AAAA-MM' elegidos (por defecto, el mes en curso)
const FP = { p: null, d: null, map: null, marca: null, lugares: [], el: null, scrim: null, dlg: null };
const vivo = () => !!(RAIZ && RAIZ.isConnected);
const miNombre = () => (D && (D.miNombre || D.miAsesor)) || (CTX && CTX.usuario.nombre) || '';
/* Quién puede cambiar: el editor todo; el asesor lo suyo (el servidor ya le manda solo lo suyo);
   Oficina (Daniel, Pamela) solo los proyectos de «Oficina». El visualizador nunca. El servidor lo vuelve a revisar. */
const esDeOficina = p => !!(p && D && norm(p.asesor) === norm(D.nombreOficina || 'Oficina'));
const puedeEditar = p => !!(D && D.registrar && (D.editaTodo || D.esAsesor || (D.oficina && (!p || esDeOficina(p)))));
const verMapa = () => !!(CTX && CTX.usuario.roles && CTX.usuario.roles.mapa);
const catalogo = () => (D && D.catalogo) || [];
const prodNombre = id => { const p = catalogo().find(x => x.id === id); return p ? p.nombre + (p.esp ? ' (' + p.esp + ')' : '') : ''; };

/* Actualización en segundo plano: la hace el cascarón (ctx.cargar / ctx.refrescar) y llega por aplicar(d, info). */
function refrescar() { if (vivo() && CTX) CTX.refrescar(); }
function aplicar(d, info) {
  if (!d) return;
  // Datos nuevos en segundo plano con el formulario abierto: se aplican al cerrarlo (no se pierde lo escrito).
  if (info && info.fondo && FP.el && !FP.el.hidden) { V.pendiente = d; return; }
  D = d; V.cargado = Date.now(); V.pendiente = null;
  if (d.mesActual) R.hoy = d.mesActual;
  if (!F.meses.size) F.meses.add(R.hoy);
  if (vivo() && (!FP.el || FP.el.hidden)) quieto(pintar);
  if (vivo() && d.revisar && d.revisar.length && !V.revVisto && (!FP.el || FP.el.hidden)) { V.revVisto = true; setTimeout(abrirRevision, 400); }
}
/** Redibuja sin mover la pantalla (conserva el desplazamiento de la página y de la tabla). */
function quieto(fn) {
  const els = [document.scrollingElement, document.getElementById('mv-main'), RAIZ && RAIZ.querySelector('.tabla-w')].filter(Boolean);
  const pos = els.map(e => [e.scrollTop, e.scrollLeft]);
  fn();
  const els2 = [document.scrollingElement, document.getElementById('mv-main'), RAIZ && RAIZ.querySelector('.tabla-w')];
  els2.forEach((e, i) => { if (e && pos[i]) { e.scrollTop = pos[i][0]; e.scrollLeft = pos[i][1]; } });
}
/* ---------- envíos en cola (se ve guardado al instante; el servidor confirma después) ---------- */
const IDS = {};                                   // id provisional «TMP-…» → id real (proyectos y líneas)
const tmp = () => 'TMP-' + Math.random().toString(36).slice(2, 10);
const real = id => IDS[id] || id;
const hoyISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const SEG_LARGO = { vertical: 'Edificación vertical', casa: 'Edificación horizontal', industria: 'Edificación industrial', vial: 'Infraestructura vial', otro: 'Otro' };
/** Pone los ids reales que mandó el servidor en lo que ya está en pantalla. */
function renombrar() {
  if (!D) return;
  D.proyectos.forEach(p => { if (IDS[p.id]) { if (V.abierto === p.id) V.abierto = IDS[p.id]; p.id = IDS[p.id]; } (p.lineas || []).forEach(l => { if (IDS[l.id]) l.id = IDS[l.id]; }); });
}
/* Avisa al mapa que la base cambió, para que se actualice al volver. */
function avisarCambio() { window.dispatchEvent(new CustomEvent('mv-mapa:cambio', { detail: { origen: 'proyectos' } })); }
window.addEventListener('mv-mapa:cambio', e => {
  if (!vivo() || (e.detail && e.detail.origen === 'proyectos')) return;
  V.sucio = true;
  if (V.visible && !document.hidden) { V.sucio = false; refrescar(); }
});

/* ---------- filtros y cálculos del listado ---------- */
/** ¿La línea entra en el filtro de producto? 'neg:bloques' · 'cat:agregados:Arena' · 'prod:tub-24' */
function lineaEnFiltro(l) {
  if (!F.prod) return true;
  const [t, a, b] = F.prod.split(':');
  if (t === 'neg') return l.neg === a;
  if (t === 'cat') return l.neg === a && l.cat === b;
  if (t === 'prod') return l.prod === a;
  return true;
}
function enRango(l) {
  let s = 0;
  Object.keys(l.m || {}).forEach(k => { if (F.meses.has(k)) s += Number(l.m[k]) || 0; });
  return s;
}
/** Proyectos que pasan los filtros (sin contar el rango), con sus cantidades en el rango por negocio. */
function filas() {
  const q = norm(F.q);
  return D.proyectos.filter(p => {
    if (F.asesor === '__sin') { if (p.asesor) return false; } else if (F.asesor && norm(p.asesor) !== norm(F.asesor)) return false;
    if (F.zona && p.zona !== F.zona) return false;
    if (F.seg && segK(p) !== F.seg) return false;
    if (F.estados.size && !F.estados.has(estadoK(p.estado))) return false;
    if (F.prod && !(p.lineas || []).some(lineaEnFiltro)) return false;
    if (q && norm([p.cliente, p.proyecto, p.id, p.asesor].join(' ')).indexOf(q) < 0) return false;
    return true;
  }).map(p => {
    const r = { concreto: 0, bloques: 0, agregados: 0, prefabricados: 0 };
    (p.lineas || []).filter(lineaEnFiltro).forEach(l => { r[l.neg] = (r[l.neg] || 0) + enRango(l); });
    const llave = r.concreto * 1e6 + r.agregados * 1e3 + (r.bloques + r.prefabricados) / 1e3;
    return { p, r, llave, hay: NEGS.some(n => r[n] > 0) };
  });
}
function textoRango(r) {
  const t = NEGS.filter(n => r[n] > 0).map(n => `<span class="rg">${icoNeg(n, 14)}${fmt(r[n])} ${NEG[n].u}</span>`).join('');
  return t || '<span class="nota">—</span>';
}
function ordenar(rows) {
  const { col, dir } = V.orden, ek = r => ESTADOS.findIndex(e => e.k === estadoK(r.p.estado));
  const val = {
    cliente: r => norm((r.p.cliente || '') + ' ' + (r.p.proyecto || '')), asesor: r => norm(r.p.asesor), zona: r => norm(r.p.zona),
    estado: ek, productos: r => (r.p.lineas || []).length, rango: r => r.llave, inicio: r => String(r.p.mes || '9999'), act: r => String(r.p.act || '')
  }[col] || (r => r.llave);
  return rows.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * dir || norm(a.p.proyecto).localeCompare(norm(b.p.proyecto)); });
}
/** Opciones del filtro de producto: negocios, sus categorías y los prefabricados que aparecen en los proyectos. */
function opcionesProducto() {
  const usados = {}, prods = {};
  D.proyectos.forEach(p => (p.lineas || []).forEach(l => { usados[l.neg + ':' + (l.cat || '')] = true; if (l.prod) prods[l.prod] = l.cat || prodNombre(l.prod) || l.prod; }));
  let h = '<option value="">Todos los productos</option>';
  NEGS.forEach(n => {
    h += `<optgroup label="${NEG[n].n}"><option value="neg:${n}"${F.prod === 'neg:' + n ? ' selected' : ''}>${NEG[n].n} (todo)</option>`;
    (NEG[n].cats || []).forEach(c => { if (usados[n + ':' + c]) h += `<option value="cat:${n}:${esc(c)}"${F.prod === 'cat:' + n + ':' + c ? ' selected' : ''}>${esc(c)}</option>`; });
    if (n === 'prefabricados') Object.keys(prods).sort((a, b) => prods[a].localeCompare(prods[b], 'es')).forEach(id => { h += `<option value="prod:${esc(id)}"${F.prod === 'prod:' + id ? ' selected' : ''}>${esc(prods[id])}</option>`; });
    h += '</optgroup>';
  });
  return h;
}
function opcionesMes(sel, desde, hasta) {
  let h = '', k = desde;
  while (k <= hasta) { h += `<option value="${k}"${k === sel ? ' selected' : ''}>${fmtMes(k)}</option>`; k = sumarMes(k, 1); }
  return h;
}
/* ---------- Filtro de meses (selección múltiple) ---------- */
const mesesSel = () => [...F.meses].sort();
function textoMeses() {
  const ks = mesesSel(); if (!ks.length) return '—';
  if (ks.length === 1) return fmtMes(ks[0]);
  const seguidos = ks.every((k, i) => !i || sumarMes(ks[i - 1], 1) === k);
  return seguidos ? fmtMesCorto(ks[0]) + ' a ' + fmtMesCorto(ks[ks.length - 1]) : ks.length <= 3 ? ks.map(fmtMesCorto).join(', ') : ks.length + ' meses';
}
function selectorMeses() {
  const ini = sumarMes(R.hoy, -12), anios = {}; let k = ini;
  for (let i = 0; i < 37; i++) { (anios[k.slice(0, 4)] = anios[k.slice(0, 4)] || []).push(k); k = sumarMes(k, 1); }
  return `<div class="fld mes-fld"><span>Mes</span><details class="mes-sel"${V.mesAbierto ? ' open' : ''}><summary class="mv-input">${esc(textoMeses())}</summary>
    <div class="mes-pop" role="group" aria-label="Meses">
      <div class="mes-rap"><button type="button" data-mes-rap="hoy">Solo este mes</button><button type="button" data-mes-rap="sig3">Próximos 3</button><button type="button" data-mes-rap="anio">Este año</button></div>
      ${Object.keys(anios).map(a => `<div class="mes-anio"><b>${a}</b><div class="mes-grid">${anios[a].map(m => `<button type="button" class="mes-b${m === R.hoy ? ' hoy' : ''}" data-mes="${m}" aria-pressed="${F.meses.has(m)}">${MESES[Number(m.slice(5)) - 1].slice(0, 3)}</button>`).join('')}</div></div>`).join('')}
      <div class="mes-pie"><span class="nota">Toque varios para sumarlos.</span><button type="button" class="mv-btn primario" data-mes-rap="listo">Listo</button></div>
    </div></details></div>`;
}
function nFiltros() { return [F.q, F.asesor, F.zona, F.seg, F.prod, F.estados.size].filter(Boolean).length; }

/* ---------- listado ---------- */
function pestanas() {
  if (!D.seguimiento) return '';
  return `<div class="proy-tabs" role="tablist"><button type="button" role="tab" data-vista="listado" aria-selected="${V.vista !== 'seguimiento'}">Listado</button><button type="button" role="tab" data-vista="seguimiento" aria-selected="${V.vista === 'seguimiento'}">Seguimiento</button></div>`;
}
function pintar() {
  if (!vivo() || !D) return;
  if (V.vista === 'seguimiento' && D.seguimiento) { pintarSeguimiento(); return; }
  // Solo los proyectos con volumen en los meses del filtro (Diego, 16/12/2026); los demás, con un botón.
  const todas = filas(), conRango = todas.filter(r => r.hay), rows = V.verTodos ? todas : conRango, ocultos = todas.length - conRango.length;
  const tot = { concreto: 0, bloques: 0, agregados: 0, prefabricados: 0 };
  rows.forEach(r => NEGS.forEach(n => { tot[n] += r.r[n]; }));
  ordenar(rows);
  const zonas = [...new Set(D.proyectos.map(p => p.zona).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const asesores = [...new Set(D.asesores.filter(activo).map(a => a.nombre).concat(D.proyectos.map(p => p.asesor).filter(Boolean)))].sort((a, b) => a.localeCompare(b, 'es'));
  const rangoTxt = textoMeses();
  const cnt = {}; filasSinEstado().forEach(p => { const k = estadoK(p.estado); cnt[k] = (cnt[k] || 0) + 1; });
  const titulo = D.esAsesor ? 'Mis proyectos' : 'Proyectos';
  const tenia = document.activeElement && document.activeElement.id === 'proy-q';
  const th = (c, t, cls) => `<th class="${cls || ''}" data-orden="${c}" aria-sort="${V.orden.col === c ? (V.orden.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button">${t}${V.orden.col === c ? (V.orden.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
  RAIZ.innerHTML = `<div class="proy-raiz"><div class="pagina-in">
    <div class="pag-h"><div><h1>${titulo}</h1><p>${D.esAsesor ? 'Registre sus proyectos y lo que van a necesitar mes a mes.' : D.editaTodo ? 'Proyectos de todo el equipo. Puede registrar y cambiar cualquiera.' : D.oficina ? 'Proyectos de todo el equipo. Puede registrar y cambiar los de Oficina (intercompany); los demás, solo consulta.' : 'Proyectos de todo el equipo (solo consulta).'}</p></div>
      ${puedeEditar() ? `<button type="button" class="mv-btn primario" data-accion="nuevo">+ Registrar proyecto</button>` : ''}</div>
    ${pestanas()}

    <section class="filtros mv-card${V.verFiltros ? ' abiertos' : ''}">
      <div class="f-top"><div class="buscar">${IC_BUSCAR}<input type="search" id="proy-q" class="mv-input" placeholder="Buscar cliente, proyecto o asesor" value="${esc(F.q)}" autocomplete="off"></div><button type="button" class="mv-btn ver-filtros" data-accion="ver-filtros" aria-expanded="${!!V.verFiltros}">Filtros${nFiltros() ? ` <em>${nFiltros()}</em>` : ''}</button></div>
      <div class="fgrid">
        ${D.esAsesor ? '' : `<label class="fld"><span>Asesor</span><select class="mv-input" data-f="asesor"><option value="">Todos</option>${asesores.map(a => `<option${norm(a) === norm(F.asesor) ? ' selected' : ''}>${esc(a)}</option>`).join('')}<option value="__sin"${F.asesor === '__sin' ? ' selected' : ''}>Sin asesor</option></select></label>`}
        <label class="fld"><span>Zona</span><select class="mv-input" data-f="zona"><option value="">Todas</option>${zonas.map(z => `<option${z === F.zona ? ' selected' : ''}>${esc(z)}</option>`).join('')}</select></label>
        <label class="fld"><span>Segmento</span><select class="mv-input" data-f="seg"><option value="">Todos</option>${TIPOS.map(t => `<option value="${t}"${t === F.seg ? ' selected' : ''}>${SEG_CORTO[t]}</option>`).join('')}</select></label>
        <label class="fld"><span>Producto</span><select class="mv-input" data-f="prod">${opcionesProducto()}</select></label>
        ${selectorMeses()}
      </div>
      <div class="grupo"><div class="sub-h"><span class="sub">Estado</span>${F.estados.size ? '<button type="button" class="todos" data-todos="1">Todos</button>' : ''}</div>
        <div class="pills${F.estados.size ? ' filtrado' : ''}" role="group" aria-label="Estado">${ESTADOS.filter(e => cnt[e.k] || F.estados.has(e.k)).map(e => `<button type="button" class="pill" data-est="${e.k}" aria-pressed="${F.estados.has(e.k)}"><i class="e-${e.k}"></i>${e.n}<small>${cnt[e.k] || 0}</small></button>`).join('')}</div></div>
      ${nFiltros() ? '<button type="button" class="limpiar" data-accion="limpiar">Quitar filtros</button>' : ''}
    </section>

    <section class="kpis" aria-label="Totales de ${esc(rangoTxt)}">
      <div class="kpi"><small>Proyectos con movimiento</small><b>${fmt(conRango.length)}</b><span>de ${fmt(todas.length)} filtrados</span></div>
      ${NEGS.map(n => `<div class="kpi"><small>${icoNeg(n, 16)}${NEG[n].n}</small><b>${fmt(tot[n])}</b><span>${NEG[n].u === 'u' ? 'unidades' : 'm³'}</span></div>`).join('')}
      <p class="kpi-nota">${esc(rangoTxt)} · según los filtros</p>
    </section>

    ${avisoRevisar()}${avisoSAP()}
    <div class="acc-lista">
      <button type="button" class="mv-btn" data-accion="pdf">${IC_DESCARGA}Descargar resumen (PDF)</button>
    </div>

    <div class="tabla-w">
      <table class="tabla">
        <thead><tr>${th('cliente', 'Cliente / Proyecto')}${D.esAsesor ? '' : th('asesor', 'Asesor')}${th('estado', 'Estado')}${th('productos', 'Productos')}${th('rango', 'En el rango', 'num')}${th('inicio', 'Inicio')}${th('act', 'Actualizado')}</tr></thead>
        <tbody>${rows.length ? rows.slice(0, V.max || 150).map(fila).join('') : `<tr><td colspan="8" class="vacio">${D.proyectos.length ? (ocultos ? 'Ningún proyecto con volumen en ' + esc(rangoTxt) + '.' : 'Ningún proyecto con estos filtros.') : 'Aún no hay proyectos registrados.'}</td></tr>`}</tbody>
      </table>
    </div>
    ${ocultos ? `<button type="button" class="mv-btn ver-ocultos" data-accion="ver-todos">${V.verTodos ? 'Ocultar los ' + fmt(ocultos) + ' proyectos sin volumen en ' + esc(rangoTxt) : 'Mostrar también ' + fmt(ocultos) + (ocultos === 1 ? ' proyecto' : ' proyectos') + ' sin volumen en ' + esc(rangoTxt)}</button>` : ''}
    ${rows.length > (V.max || 150) ? `<button type="button" class="mv-btn" data-accion="mas">Ver ${Math.min(150, rows.length - (V.max || 150))} más (de ${rows.length})</button>` : ''}

    <section class="tm">
      <button type="button" class="tm-h" data-accion="tm" aria-expanded="${V.tm}">Totales por mes ${IC_FLECHA}</button>
      ${V.tm ? totalesPorMes(rows) : ''}
    </section>

  </div></div>`;
  if (tenia) { const i = $('q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  // Barras por mes con muchos meses: que se vea el mes en curso (se puede desplazar a los lados)
  RAIZ.querySelectorAll('.dl-g .barras').forEach(el => { const h = el.querySelector('.b.hoy'); if (h && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, h.offsetLeft - el.offsetLeft - el.clientWidth / 2); });
}
/* ---------- Seguimiento del equipo (solo Diego, Jorge y Daniel) ---------- */
async function cargarSeguimiento(semana) {
  V.segCargando = true; pintar();
  try { V.seg = await CTX.api('proyectos.cargarSeguimiento', { semana: semana || (V.seg && V.seg.semana) || '' }); }
  catch (e) { aviso(e.message || 'No se pudo cargar el seguimiento.', 'error'); }
  finally { V.segCargando = false; if (vivo()) pintar(); }
}
function fechaCorta(f) { if (!f) return ''; const p = f.split('-'); return Number(p[2]) + ' ' + MESES[Number(p[1]) - 1].slice(0, 3); }
function haceCuanto(f) {
  if (!f) return 'Nunca';
  const p = f.split('-').map(Number), d = Math.round((new Date(new Date().toDateString()) - new Date(p[0], p[1] - 1, p[2])) / 864e5);
  return d <= 0 ? 'Hoy' : d === 1 ? 'Ayer' : d < 7 ? 'Hace ' + d + ' días' : fechaCorta(f);
}
function pintarSeguimiento() {
  const s = V.seg, SEM = { verde: 'Al día', amarillo: 'Entró sin actualizar', rojo: 'No entró' };
  let cuerpo;
  if (!s) cuerpo = `<div class="proy-cargando"><span class="mv-giro"></span> Cargando seguimiento…</div>`;
  else {
    const c = { verde: 0, amarillo: 0, rojo: 0 }; s.filas.forEach(x => { c[x.semaforo]++; });
    cuerpo = `
    <section class="seg-top mv-card">
      <label class="fld"><span>Semana</span><select class="mv-input" id="proy-seg-sem">${s.semanas.map((w, i) => `<option value="${w}"${w === s.semana ? ' selected' : ''}>${i === 0 ? 'Esta semana' : i === 1 ? 'Semana pasada' : 'Semana del ' + fechaCorta(w)}</option>`).join('')}</select></label>
      <div class="seg-res"><span class="sem verde"></span>${c.verde} al día <span class="sem amarillo"></span>${c.amarillo} sin actualizar <span class="sem rojo"></span>${c.rojo} no entraron</div>
      <p class="nota">Del ${fechaCorta(s.semana)} al ${fechaCorta(s.hasta)}${s.enCurso ? ' (en curso)' : ''}. Toque un asesor para ver los proyectos que necesitan atención.</p>
    </section>
    <div class="tabla-w"><table class="tabla seg-t">
      <thead><tr><th>Asesor</th><th>Último ingreso</th><th class="num">Proyectos</th><th class="num">Nuevos</th><th class="num">Actualizados</th><th class="num">Sin ubicar</th><th class="num">Sin tocar +30 días</th></tr></thead>
      <tbody>${s.filas.map(x => `<tr class="fila${V.segAbierto === x.id ? ' abierta' : ''}">
          <td data-l="Asesor"><button type="button" class="seg-n" data-seg-abrir="${esc(x.id)}" aria-expanded="${V.segAbierto === x.id}"><span class="sem ${x.semaforo}" title="${SEM[x.semaforo]}"></span>${esc(x.nombre)}</button></td>
          <td data-l="Último ingreso">${esc(haceCuanto(x.ultimo))}</td>
          <td data-l="Proyectos" class="num">${x.proyectos}</td><td data-l="Nuevos" class="num">${x.nuevos || ''}</td><td data-l="Actualizados" class="num">${x.actualizados || ''}</td>
          <td data-l="Sin ubicar" class="num${x.sinUbicar ? ' alerta' : ''}">${x.sinUbicar || ''}</td><td data-l="Sin tocar +30 días" class="num${x.sinTocar ? ' alerta' : ''}">${x.sinTocar || ''}</td></tr>
          ${V.segAbierto === x.id ? `<tr class="detalle"><td colspan="7">${x.pendientes.length ? `<div class="seg-pend">${x.pendientes.map(p => `<div class="sp"><div><b>${esc(p.proyecto || 'Sin nombre')}</b><small>${esc(p.cliente)} · ${esc(p.id)} · ${esc(p.estado || 'Sin estado')}</small></div><span class="sp-m">${p.motivos.map(esc).join(' · ')}</span>${D.editaTodo ? `<button type="button" class="mv-btn" data-editar="${esc(p.id)}">Editar</button>` : ''}</div>`).join('')}</div>` : '<p class="nota" style="padding:8px 0">Todos sus proyectos están ubicados y al día.</p>'}</td></tr>` : ''}`).join('')}
      </tbody>
      <tfoot><tr><th>Equipo</th><th></th><th class="num">${s.equipo.proyectos}</th><th class="num">${s.equipo.nuevos}</th><th class="num">${s.equipo.actualizados}</th><th class="num">${s.equipo.sinUbicar}</th><th class="num">${s.equipo.sinTocar}</th></tr></tfoot>
    </table></div>
    <p class="leido"><span class="sem verde"></span> entró y movió sus proyectos en la semana · <span class="sem amarillo"></span> entró pero no actualizó · <span class="sem rojo"></span> no entró. «Último ingreso» puede tardar hasta 6 horas en reflejarse. Cada sábado a las 8 a. m. llega este resumen por correo.</p>`;
  }
  RAIZ.innerHTML = `<div class="proy-raiz"><div class="pagina-in">
    <div class="pag-h"><div><h1>Proyectos</h1><p>Seguimiento del uso de la app por asesor.</p></div>${V.segCargando && s ? '<span class="nota"><span class="mv-giro"></span> Actualizando…</span>' : ''}</div>
    ${pestanas()}
    ${cuerpo}
  </div></div>`;
}
/** Proyectos que pasan los demás filtros (para contar por estado sin el propio filtro de estado). */
function filasSinEstado() { const e = F.estados; F.estados = new Set(); const r = filas().map(x => x.p); F.estados = e; return r; }
function fila(r) {
  const p = r.p, ek = estadoK(p.estado), abierto = V.abierto === p.id;
  const negs = [...new Set((p.lineas || []).map(l => l.neg))];
  return `<tr class="fila${abierto ? ' abierta' : ''}" data-abrir="${esc(p.id)}" tabindex="0">
      <td class="c-cli" data-l="Cliente"><div class="cc">${pinSvg(ek, segK(p), esAprox(p), 24)}<div><b>${esc(p.cliente || 'Sin cliente')}${p.sap ? `<span class="sap-ok" title="En SAP: ${esc(p.sap)}">SAP</span>` : ''}</b><small>${esc(p.proyecto || 'Sin nombre')} · ${esc(p.id)}</small></div></div></td>
      ${D.esAsesor ? '' : `<td data-l="Asesor">${esc(p.asesor || '—')}</td>`}
      <td data-l="Estado"><span class="chip"><i class="e-${ek}"></i>${estadoN(ek)}</span></td>
      <td data-l="Productos" class="c-prod">${negs.map(n => icoNeg(n, 18)).join('')}</td>
      <td data-l="En el rango" class="num c-rango">${textoRango(r.r)}</td>
      <td data-l="Inicio">${esc(fmtMes(p.mes))}</td>
      <td data-l="Actualizado">${esc(p.act || '—')}</td>
    </tr>${abierto ? `<tr class="detalle"><td colspan="8">${detalle(p)}</td></tr>` : ''}`;
}
/** Tarjeta de un producto en el detalle (Diego, 22/12/2026): «Este mes» y «Avance general» a la izquierda, barras por mes a la derecha. */
function tarjetaLinea(l) {
  const ks = mesesDe(l.mes, l.plazo), u = NEG[l.neg].u, hoy = R.hoy, total = Number(l.total) || 0;
  const conSap = !!l.sapSust || (l.fac && l.fac[hoy] !== undefined && l.neg !== 'prefabricados');
  const pasado = ks.filter(k => k < hoy).reduce((t, k) => t + (Number(l.m[k]) || 0), 0);
  const facHoy = l.fac && l.fac[hoy] !== undefined ? Number(l.fac[hoy]) || 0 : null, proyHoy = Number(l.m[hoy]) || 0;
  const hecho = conSap ? pasado + (facHoy || 0) : pasado, falta = Math.max(0, total - hecho);
  const pct = (a, b) => b > 0 ? Math.min(100, Math.round(a / b * 100)) : 0;
  const barra = (v, de, color) => `<span class="pb"><i style="width:${pct(v, de)}%;background:${color}"></i></span>`;
  // Este mes
  let mes;
  if (!ks.includes(hoy)) mes = `<div class="pr"><span class="pl">Este mes</span><span class="pt nota">${ks[0] > hoy ? 'Arranca en ' + fmtMes(ks[0]) : 'Sin volumen programado en ' + fmtMes(hoy)}</span></div>`;
  else if (facHoy !== null) mes = `<div class="pr"><span class="pl">Este mes</span>${barra(facHoy, proyHoy, '#F0A030')}<span class="pt"><b>${fmt(facHoy)} de ${fmt(proyHoy)} ${u}</b> <small>${pct(facHoy, proyHoy)} % · ${fmtMes(hoy)}</small></span></div>`;
  else mes = `<div class="pr"><span class="pl">Este mes</span><span class="pt"><b>${fmt(proyHoy)} ${u}</b> proyectados <small>· ${fmtMes(hoy)}</small></span></div>`;
  // Avance general
  const av = `<div class="pr"><span class="pl">Avance general del proyecto</span>${barra(hecho, total, conSap ? '#1F8A4C' : '#A0A19F')}<span class="pt"><b>${fmt(hecho)} de ${fmt(total)} ${u}</b> <small>${pct(hecho, total)} %</small></span></div>
    <div class="pr2">${conSap ? `Facturado <b class="c-fac">${fmt(hecho)} ${u}</b>` : `Meses pasados <b>${fmt(hecho)} ${u}</b> <small>(según lo proyectado)</small>`} · Pendiente <b class="c-pend">${fmt(falta)} ${u}</b></div>`;
  // Barras por mes (se desplazan a la derecha si son muchos meses)
  const max = Math.max(1, ...ks.map(k => Number(l.m[k]) || 0));
  const tit = k => l.plan && l.plan[k] !== undefined ? `${fmtMes(k)}: ${fmt(l.m[k] || 0)} ${u} facturados en SAP (proyectado: ${fmt(l.plan[k])} ${u})` : `${fmtMes(k)}: ${fmt(l.m[k] || 0)} ${u}`;
  const col = k => {
    const v = Number(l.m[k]) || 0, h = Math.max(2, v / max * 100), esHoy = k === hoy, fac = l.plan && l.plan[k] !== undefined;
    const rot = esHoy && facHoy !== null ? `${fmt(facHoy)}/${fmt(v)}` : fmt(v);
    const rel = esHoy && facHoy !== null ? `background:linear-gradient(to top,#F0A030 ${pct(facHoy, v)}%,#F8DCAE ${pct(facHoy, v)}%)` : '';
    return `<div class="b${fac ? ' fac' : ''}${esHoy ? ' hoy' : ''}${!fac && !esHoy && k < hoy ? ' pas' : ''}${F.meses.has(k) ? ' en' : ''}" title="${esc(tit(k))}"><em>${v ? rot : ''}</em><i style="height:${h}%;${rel}"></i><span>${fmtMesCorto(k)}</span></div>`;
  };
  const ley = [conSap ? '<span><i class="lf"></i>Facturado SAP</span>' : '', ks.some(k => k < hoy && !(l.plan && l.plan[k] !== undefined)) ? '<span><i class="la"></i>Meses pasados</span>' : '', ks.includes(hoy) ? '<span><i class="lh"></i>Mes en curso</span>' : '', '<span><i class="lp"></i>Proyectado</span>'].join('');
  return `<div class="dl">
    <div class="dl-h">${icoNeg(l.neg, 18)}<b>${NEG[l.neg].n}${l.cat ? ' · ' + esc(l.cat) : ''}</b><span>· ${fmt(total)} ${u} en ${l.plazo} ${l.plazo === 1 ? 'mes' : 'meses'} (${fmtMes(ks[0])}${ks.length > 1 ? ' – ' + fmtMes(ks[ks.length - 1]) : ''})</span></div>
    <div class="dl-c"><div class="dl-p">${mes}${av}</div>
      <div class="dl-g"><div class="barras">${ks.map(col).join('')}</div><div class="dl-ley">${ley}</div></div></div>
  </div>`;
}
function detalle(p) {
  const ek = estadoK(p.estado), ed = puedeEditar(p);
  const lineas = (p.lineas || []).map(tarjetaLinea).join('');
  const planta = p.planta ? 'Planta ' + String(p.planta).replace(/^Duracreto\s*-\s*Planta\s*/i, '') : '';
  const sapTxt = p.sap ? `<span>Cliente SAP: <b>${esc(p.sap)}</b>${p.sapCod ? ' · ' + esc(p.sapCod) : ''}</span>` : `<span class="nota">Cliente aún sin vincular a SAP.${ek === 'ganado' ? ' Vincúlelo para ver lo que se le va facturando.' : ''}</span>`;
  const sapBtn = ed && p.cliente ? `<button type="button" class="btn ghost" data-sap-cli="${esc(p.id)}">${p.sap ? 'Cambiar' : 'Buscar en SAP'}</button>` : '';
  const sm = p.sapMes && p.sapMes.u && p.sapMes.u.length ? p.sapMes : null;
  return `<div class="det">
    <div class="det-datos">${[p.segmento, planta, p.comp ? 'Competencia: ' + p.comp : ''].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('')}<span class="det-sap">${sapTxt}${sapBtn}</span></div>
    ${p.notas ? `<p class="det-notas">${esc(p.notas)}</p>` : ''}
    ${lineas}
    ${(p.lineas || []).some(l => l.desdeFila) ? '<p class="nota">Datos tomados de la fila del proyecto (aún sin líneas guardadas).</p>' : ''}
    ${sm ? `<details class="det-fac"><summary><b>Todo lo facturado a este cliente en ${fmtMes(sm.mes)}</b> (todos sus proyectos): <b>L ${fmt(sm.u.reduce((t, x) => t + (Number(x[1]) || 0), 0))}</b><small>Ver detalle</small></summary>
      <div>${sm.u.map(x => `<span>${esc(UNI_SAP[x[0]] ? UNI_SAP[x[0]][0] : x[0])} <b>${fmt(x[2])}${UNI_SAP[x[0]] && UNI_SAP[x[0]][1] ? ' ' + UNI_SAP[x[0]][1] : ''}</b> · L ${fmt(x[1])}</span>`).join('')}</div></details>` : ''}
    <div class="acc">
      ${ed ? `<div class="estsel" role="group" aria-label="Estado">${['perspectiva', 'ganado', 'competencia', 'perdido'].map(k => `<button type="button" data-est-p="${esc(p.id)}" data-est-v="${k}" aria-pressed="${ek === k}"><i class="e-${k}"></i>${estadoN(k)}</button>`).join('')}</div>` : ''}
      <span style="flex:1"></span>
      ${p.lat != null && verMapa() ? `<button type="button" class="mv-btn" data-ver="${esc(p.id)}">Ver en mapa</button>` : ''}
      ${ed ? `<button type="button" class="mv-btn" data-eliminar="${esc(p.id)}" style="color:var(--bad);border-color:var(--bad)">Eliminar</button>` : ''}
      ${ed ? `<button type="button" class="mv-btn primario" data-editar="${esc(p.id)}">Editar</button>` : ''}
    </div></div>`;
}
/** Unidades de SAP (Dashboard) → nombre y unidad para el detalle. */
const UNI_SAP = { 'Concreto': ['Concreto', 'm³'], 'Servicios de Concreto': ['Servicios adicionales', 'serv.'], 'Bloques': ['Bloques', 'u'], 'Agregados': ['Agregados', 'm³'],
  'Prefabricados Menores': ['Prefabricados menores', 'u'], 'Tuberías': ['Tuberías', 'u'], 'Prefabricados Mayores': ['Prefabricados mayores', 'ml'] };
/** Volumen aún pendiente de una línea: lo de este mes en adelante. */
function pendiente(l) { let s = 0; Object.keys(l.m || {}).forEach(k => { if (k >= R.hoy) s += Number(l.m[k]) || 0; }); return s; }
function totalesPorMes(rows) {
  const ks = mesesSel();
  const t = {}; NEGS.forEach(n => { t[n] = {}; });
  rows.forEach(r => (r.p.lineas || []).filter(lineaEnFiltro).forEach(l => ks.forEach(m => { t[l.neg][m] = (t[l.neg][m] || 0) + (Number(l.m[m]) || 0); })));
  const negs = NEGS.filter(n => ks.some(m => t[n][m]));
  if (!negs.length) return '<p class="nota" style="padding:8px 0">No hay cantidades en el rango con estos filtros.</p>';
  return `<div class="tm-w"><table class="tm-t"><thead><tr><th>Negocio</th>${ks.map(m => `<th>${fmtMesCorto(m)}</th>`).join('')}<th>Total</th></tr></thead>
    <tbody>${negs.map(n => `<tr><th>${icoNeg(n, 16)}${NEG[n].n} <small>${NEG[n].u}</small></th>${ks.map(m => `<td>${t[n][m] ? fmt(t[n][m]) : ''}</td>`).join('')}<td><b>${fmt(ks.reduce((a, m) => a + (t[n][m] || 0), 0))}</b></td></tr>`).join('')}</tbody></table></div>`;
}

/* ---------- Resumen en PDF de lo filtrado (reemplaza los CSV, Diego 08/12/2026) ---------- */
function textoFiltros() {
  const out = [];
  if (F.q) out.push('Búsqueda: «' + F.q + '»');
  RAIZ.querySelectorAll('select[data-f]').forEach(sel => {
    if (!sel.value) return;
    const lab = sel.closest('label'), t = lab ? lab.querySelector('span').textContent : sel.dataset.f;
    out.push(t + ': ' + (sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : sel.value));
  });
  if (F.estados.size) out.push('Estado: ' + [...F.estados].map(estadoN).join(', '));
  return out;
}
async function descargarPdf(b) {
  const rows = ordenar(filas().filter(r => V.verTodos || r.hay)), tot = { concreto: 0, bloques: 0, agregados: 0, prefabricados: 0 };
  rows.forEach(r => NEGS.forEach(n => { tot[n] += r.r[n]; }));
  const ks = mesesSel(), t = {}; NEGS.forEach(n => { t[n] = {}; });
  rows.forEach(r => (r.p.lineas || []).filter(lineaEnFiltro).forEach(l => ks.forEach(m => { t[l.neg][m] = (t[l.neg][m] || 0) + (Number(l.m[m]) || 0); })));
  const negsT = NEGS.filter(n => ks.some(m => t[n][m]));
  const cols = ['Cliente / Proyecto'].concat(D.esAsesor ? [] : ['Asesor'], ['Estado', 'En el rango', 'Inicio', 'Actualizado']);
  const envio = {
    titulo: D.esAsesor ? 'Mis proyectos' : 'Proyectos', quien: miNombre() || (CTX && CTX.usuario.nombre) || '',
    rango: textoMeses(), filtros: textoFiltros(),
    kpis: [{ t: 'Proyectos con movimiento', v: fmt(rows.filter(r => r.hay).length), u: 'de ' + fmt(rows.length) + ' filtrados' }].concat(NEGS.map(n => ({ t: NEG[n].n, v: fmt(tot[n]), u: NEG[n].u === 'u' ? 'unidades' : 'm³' }))),
    cols,
    filas: rows.map(r => {
      const p = r.p, rango = NEGS.filter(n => r.r[n] > 0).map(n => NEG[n].n + ' ' + fmt(r.r[n]) + ' ' + NEG[n].u).join(' · ') || '—';
      return [(p.cliente || 'Sin cliente') + (p.sap && norm(p.sap) !== norm(p.cliente) ? ' (SAP: ' + p.sap + ')' : '') + '\n' + (p.proyecto || '') + ' · ' + p.id]
        .concat(D.esAsesor ? [] : [p.asesor || '—'], [estadoN(estadoK(p.estado)) + (p.comp ? ' · ' + p.comp : ''), rango, fmtMes(p.mes), p.act || '—']);
    }),
    totales: negsT.length ? { cab: ['Negocio'].concat(ks.map(fmtMesCorto), ['Total']), filas: negsT.map(n => [NEG[n].n + ' (' + NEG[n].u + ')'].concat(ks.map(m => t[n][m] ? fmt(t[n][m]) : ''), [fmt(ks.reduce((a, m) => a + (t[n][m] || 0), 0))])) } : null
  };
  const txt = b.innerHTML; b.disabled = true; b.textContent = 'Generando PDF…';
  try {
    const r = await CTX.api('proyectos.leerPdf', envio, { tiempo: 90 });
    const bin = atob(r.pdf), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); a.download = r.nombre || 'Proyectos.pdf';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  } catch (e) { aviso('No se pudo generar el PDF: ' + ((e && e.message) || e), 'error'); }
  finally { b.disabled = false; b.innerHTML = txt; }
}

/* ---------- Revisión de proyectos archivados por la limpieza (ProyectosRevision.gs, 11/12/2026) ----------
   Cada asesor decide uno a uno: «Devolver» (vuelve a su lista) o «Dejar archivado». Se abre sola una vez por sesión. */
function avisoRevisar() {
  const l = (D && D.revisar) || []; if (!l.length) return '';
  return `<div class="sap-aviso rev-aviso mv-card"><div><b>${l.length === 1 ? '1 proyecto suyo se archivó' : l.length + ' proyectos suyos se archivaron'} por no tener volumen desde este mes</b><span>Revise si alguno sigue vivo: lo devuelve a su lista con un toque.</span></div><button type="button" class="mv-btn primario" data-accion="revisar">Revisar</button></div>`;
}
function abrirRevision() {
  flotantes();
  const dlg = FP.dlg, hechos = {};
  let devolvio = false;
  const fila = x => {
    const h = hechos[x.id];
    return `<li data-rev="${esc(x.id)}"><div><b>${esc(x.cliente || 'Sin cliente')}</b><small>${esc(x.proyecto || '')} · ${esc(x.id)}${x.estado ? ' · ' + esc(x.estado) : ''}</small></div>
      ${h ? `<span class="rev-ok">${h === 'dev' ? 'Devuelto a su lista' : h === 'arch' ? 'Queda archivado' : esc(h)}</span>`
        : `<span class="rev-b"><button type="button" class="mv-btn primario" data-rev-dev="${esc(x.id)}">Devolver</button><button type="button" class="mv-btn" data-rev-arch="${esc(x.id)}">Dejar archivado</button></span>`}</li>`;
  };
  const pintarDlg = () => {
    const l = D.revisar || [];
    dlg.innerHTML = `<div class="dlg-c rev-dlg" role="dialog" aria-modal="true" aria-labelledby="proy-rev-t"><h3 id="proy-rev-t">Proyectos archivados por falta de volumen</h3>
      <p class="nota">No tenían volumen de ${esc(fmtMes(R.hoy))} en adelante. Si alguno sigue vivo, devuélvalo y actualice sus meses.</p>
      <ul class="rev-l">${l.map(fila).join('')}</ul>
      <div class="fila-b" style="justify-content:flex-end"><button type="button" class="mv-btn" id="proy-rev-x">Cerrar</button></div></div>`;
    dlg.hidden = false;
    $('rev-x').onclick = cerrar;
  };
  const cerrar = () => {
    dlg.hidden = true; dlg.innerHTML = '';
    D.revisar = (D.revisar || []).filter(x => !hechos[x.id] || /^No se pudo/.test(hechos[x.id]));
    quieto(pintar); if (devolvio) { avisarCambio(); refrescar(); }
  };
  dlg.onclick = async e => {
    if (e.target === dlg) { cerrar(); return; }
    const b = e.target.closest('[data-rev-dev],[data-rev-arch]'); if (!b) return;
    const id = b.dataset.revDev || b.dataset.revArch, dev = !!b.dataset.revDev;
    b.closest('.rev-b').innerHTML = '<span class="nota">Guardando…</span>';
    try {
      const r = await CTX.api('proyectos.revisarArchivado', { id, devolver: dev }, { tiempo: 60 });
      hechos[id] = dev ? 'dev' : 'arch'; if (dev) devolvio = true;
      if (r && r.datos && dev) { const rev = D.revisar; D = r.datos; D.revisar = rev; }
    } catch (err) { hechos[id] = 'No se pudo: ' + ((err && err.message) || err); }
    pintarDlg();
  };
  pintarDlg();
}

/* ---------- Cliente en SAP (ProyectosClientes.gs) ----------
   El cliente se registra con el nombre que el asesor quiera. Pasados SAP_DIAS días se le pregunta con qué razón social se factura
   en SAP; si responde «todavía no está en SAP», se vuelve a preguntar a los SAP_REPREGUNTAR días. Se aplica a todos sus proyectos de ese cliente. */
const SAP_DIAS = 7, SAP_REPREGUNTAR = 30;
const diasDesde = f => { const m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Math.floor((Date.now() - new Date(+m[1], +m[2] - 1, +m[3], 12)) / 864e5) : 9999; };
const creadoEl = p => { const m = String(p.hist || '').match(/\d{4}-\d{2}-\d{2}/); return m ? m[0] : (p.act || ''); };
function pendientesSAP() {
  if (!D || !D.registrar) return [];
  const g = new Map();
  D.proyectos.forEach(p => {
    if (!p.cliente || p.sap || !puedeEditar(p) || estadoK(p.estado) === 'perdido') return;
    if (diasDesde(creadoEl(p)) < SAP_DIAS) return;
    if (p.sapRev && diasDesde(p.sapRev) < SAP_REPREGUNTAR) return;
    const k = norm(p.cliente); if (V.sapLuego && V.sapLuego.has(k)) return;
    if (!g.has(k)) g.set(k, { cliente: p.cliente, n: 0 }); g.get(k).n++;
  });
  return [...g.values()].sort((a, b) => b.n - a.n || a.cliente.localeCompare(b.cliente, 'es'));
}
function avisoSAP() {
  const l = pendientesSAP(); if (!l.length) return '';
  return `<div class="sap-aviso mv-card"><div><b>${l.length === 1 ? '1 cliente' : l.length + ' clientes'} sin vincular a SAP</b><span>Indique con qué nombre se factura cada uno en SAP. Así podremos comparar lo que proyecta con lo que se factura.</span></div><button type="button" class="mv-btn primario" data-accion="sap-vincular">Vincular ahora</button></div>`;
}
/** Diálogo: busca la razón social en SAP. → {sap, codigo} · {noEsta: true} · 'luego' · null (cerrar) */
function pedirClienteSAP(cliente, n, pos, de) {
  flotantes();
  return new Promise(res => {
    const dlg = FP.dlg; let lista = [], tq = 0, pedido = 0;
    dlg.innerHTML = `<div class="dlg-c sap-dlg" role="dialog" aria-modal="true" aria-labelledby="proy-sap-t">
      ${de > 1 ? `<span class="nota">${pos} de ${de}</span>` : ''}
      <h3 id="proy-sap-t">¿Cómo se llama «${esc(cliente)}» en SAP?</h3>
      <p class="nota">Busque la razón social con la que se le factura${n > 1 ? ` (se aplica a sus ${n} proyectos de este cliente)` : ''}.</p>
      <input type="search" id="proy-sap-q" class="mv-input" value="${esc(cliente)}" placeholder="Nombre o parte del nombre" autocomplete="off">
      <div id="proy-sap-res" class="sap-res"><p class="nota">Buscando…</p></div>
      <div class="fila-b sap-pie"><button type="button" class="mv-btn" id="proy-sap-no">Todavía no está en SAP</button><span style="flex:1"></span>
        <button type="button" class="btn ghost" id="proy-sap-luego">${de > 1 ? 'Saltar' : 'Después'}</button>${de > 1 ? '<button type="button" class="btn ghost" id="proy-sap-x">Cerrar</button>' : ''}</div></div>`;
    dlg.hidden = false;
    const q = $('sap-q'), out = $('sap-res');
    const fin = v => { dlg.hidden = true; dlg.innerHTML = ''; document.removeEventListener('keydown', esc1); res(v); };
    const esc1 = e => { if (e.key === 'Escape') fin(null); };
    const buscar = async () => {
      const t = q.value.trim(), yo = ++pedido;
      if (t.length < 2) { out.innerHTML = '<p class="nota">Escriba al menos 2 letras.</p>'; return; }
      out.innerHTML = '<p class="nota">Buscando…</p>';
      try { lista = (await CTX.api('proyectos.buscarClienteSAP', { texto: t }, { tiempo: 90 })) || []; }
      catch (e) { if (yo === pedido) out.innerHTML = `<p class="nota">No se pudo buscar en SAP: ${esc((e && e.message) || e)}</p>`; return; }
      if (yo !== pedido) return;
      out.innerHTML = lista.length ? lista.map((c, i) => `<button type="button" class="sap-r" data-i="${i}"><b>${esc(c.n)}</b><small>${[c.c, c.u ? 'última compra: ' + c.u : ''].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('')
        : '<p class="nota">No aparece. Pruebe con otra parte del nombre (la razón social suele ser distinta al nombre comercial). Solo aparecen clientes que han comprado este año.</p>';
    };
    document.addEventListener('keydown', esc1);
    dlg.onclick = e => {
      if (e.target === dlg) { fin(null); return; }
      const r = e.target.closest('.sap-r'); if (r) { const c = lista[Number(r.dataset.i)]; if (c) fin({ sap: c.n, codigo: c.c || '' }); }
    };
    q.oninput = () => { clearTimeout(tq); tq = setTimeout(buscar, 400); };
    $('sap-no').onclick = () => fin({ noEsta: true });
    $('sap-luego').onclick = () => fin('luego');
    if ($('sap-x')) $('sap-x').onclick = () => fin(null);
    q.focus(); q.select(); buscar();
  });
}
/** Lo que aclara el nombre escrito y no es el cliente de SAP. Igual que proyAclaracionCliente_ en ProyectosClientes.gs (cambiar las dos). */
function aclaracionCliente(escrito, sap) {
  const STOP = ['de', 'la', 'el', 'y', 'del', 's', 'sa', 'rl', 'cv', 'sociedad', 'anonima', 'responsabilidad', 'limitada', 'capital', 'variable', 'srl', 'cia', 'compania'];
  const N = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const pal = t => N(t).split(' ').filter(w => w.length >= 2 && !STOP.includes(w));
  const sp = pal(sap), sj = sp.join(''), ini = sp.map(w => w[0]).join('');
  const piezas = String(escrito || '').split(/\s*(?:\/+|\(|\)|\[|\]|\s[-–]\s)\s*/).map(t => t.trim().replace(/^[:\-–,.]+|[:\-–,.]+$/g, '').trim()).filter(Boolean);
  if (piezas.length < 2) return '';
  const coincide = t => {
    const w = pal(t); if (!w.length) return true;
    const j = w.join(''); if (j.length >= 3 && (ini.startsWith(j) || sj.startsWith(j))) return true;
    return w.filter(x => sp.some(y => y === x || (x.length >= 4 && (y.startsWith(x) || x.startsWith(y))))).length / w.length >= 0.5;
  };
  if (!piezas.some(coincide)) return piezas.join(' / ');
  return piezas.filter(t => !coincide(t)).join(' / ');
}
function conAclaracion(proyecto, acl) {
  if (!acl) return String(proyecto || '');
  const N = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
  const pr = ' ' + N(proyecto).replace(/\s+/g, ' ') + ' ', w = N(acl).split(/\s+/).filter(x => x.length >= 3);
  if (w.length && w.every(x => pr.includes(x))) return String(proyecto || '');
  return (String(proyecto || '').trim() ? String(proyecto).trim() + ' (' + acl + ')' : acl).slice(0, 160);
}
/** ¿Cambiar el nombre escrito por el de SAP? → true / false (sin preguntar si ya son iguales). */
async function preguntarNombreSAP(cliente, sap, n) {
  if (!sap || String(cliente).trim() === String(sap).trim()) return false;
  const acl = aclaracionCliente(cliente, sap);
  return confirmar('¿Usar el nombre de SAP?', `«${cliente}» pasará a llamarse «${sap}»${n > 1 ? ` en sus ${n} proyectos` : ''}, para que todos lo encuentren igual.` +
    (acl ? ` Lo que aclaraba el nombre («${acl}») pasa al nombre del proyecto.` : ''), 'Usar el de SAP', 'Dejar mi nombre');
}
/** Aplica la respuesta a todos los proyectos de ese cliente que el usuario puede cambiar (en pantalla y en el servidor). */
async function guardarSAP(cliente, r) {
  const hoy = hoyISO(), k = norm(cliente);
  const mios = D.proyectos.filter(p => norm(p.cliente) === k && puedeEditar(p));
  const reemplazar = !r.noEsta && await preguntarNombreSAP(cliente, r.sap, mios.length);
  mios.forEach(p => {
    p.sapRev = hoy; if (r.noEsta) return;
    p.sap = r.sap; p.sapCod = r.codigo || '';
    if (reemplazar && p.cliente !== r.sap) { p.proyecto = conAclaracion(p.proyecto, aclaracionCliente(p.cliente, r.sap)); p.cliente = r.sap; }
  });
  const n = mios.length;
  CTX.enviar('proyectos.vincularSAP', { cliente, sap: r.sap || '', codigo: r.codigo || '', noEsta: !!r.noEsta, reemplazar }, { alListo: avisarCambio });
  aviso(r.noEsta ? `Listo: le volveremos a preguntar por «${cliente}» más adelante.` : `«${cliente}» quedó vinculado a ${r.sap}${n > 1 ? ` (${n} proyectos)` : ''}${reemplazar ? ' y ahora se llama así' : ''}.`);
}
async function vincularPendientes() {
  const l = pendientesSAP();
  for (let i = 0; i < l.length; i++) {
    const r = await pedirClienteSAP(l[i].cliente, l[i].n, i + 1, l.length);
    if (r === null) break;
    if (r === 'luego') { (V.sapLuego = V.sapLuego || new Set()).add(norm(l[i].cliente)); continue; }
    await guardarSAP(l[i].cliente, r);
  }
  quieto(pintar);
}

/* ---------- eventos del listado ---------- */
function eventosLista() {
  RAIZ.addEventListener('click', async ev => {
    if (!D) return;
    const sm = ev.target.closest('.mes-sel > summary');
    if (sm) { setTimeout(() => { V.mesAbierto = sm.parentElement.open; }, 0); return; }
    const th = ev.target.closest('th[data-orden]');
    if (th) { const c = th.dataset.orden; V.orden = { col: c, dir: V.orden.col === c ? -V.orden.dir : (c === 'rango' || c === 'act' ? -1 : 1) }; pintar(); return; }
    const b = ev.target.closest('button');
    const p = id => D.proyectos.find(x => x.id === id);
    if (b) {
      const a = b.dataset.accion;
      if (a === 'nuevo') { abrirFormulario(null); return; }
      if (b.dataset.mes) { const m = b.dataset.mes; if (F.meses.has(m)) { if (F.meses.size > 1) F.meses.delete(m); } else F.meses.add(m); V.mesAbierto = true; V.max = 150; pintar(); return; }
      if (b.dataset.mesRap) {
        const r = b.dataset.mesRap;
        if (r === 'listo') { V.mesAbierto = false; pintar(); return; }
        F.meses.clear();
        if (r === 'hoy') F.meses.add(R.hoy);
        if (r === 'sig3') for (let i = 0; i < 3; i++) F.meses.add(sumarMes(R.hoy, i));
        if (r === 'anio') for (let i = 1; i <= 12; i++) F.meses.add(R.hoy.slice(0, 4) + '-' + String(i).padStart(2, '0'));
        V.mesAbierto = true; V.max = 150; pintar(); return;
      }
      if (b.dataset.vista) { V.vista = b.dataset.vista; pintar(); if (V.vista === 'seguimiento' && !V.seg) cargarSeguimiento(); return; }
      if (b.dataset.segAbrir !== undefined) { V.segAbierto = V.segAbierto === b.dataset.segAbrir ? '' : b.dataset.segAbrir; pintar(); return; }
      if (a === 'mas') { V.max = (V.max || 150) + 150; pintar(); return; }
      if (a === 'ver-todos') { V.verTodos = !V.verTodos; quieto(pintar); return; }
      if (a === 'tm') { V.tm = !V.tm; pintar(); return; }
      if (a === 'ver-filtros') { V.verFiltros = !V.verFiltros; pintar(); return; }
      if (a === 'limpiar') { Object.assign(F, { q: '', asesor: '', zona: '', seg: '', prod: '' }); F.estados.clear(); pintar(); return; }
      if (a === 'pdf') { descargarPdf(b); return; }
      if (a === 'sap-vincular') { vincularPendientes(); return; }
      if (a === 'revisar') { abrirRevision(); return; }
      if (b.dataset.sapCli) {
        const pr = p(b.dataset.sapCli); if (!pr) return;
        const n = D.proyectos.filter(x => norm(x.cliente) === norm(pr.cliente) && puedeEditar(x)).length;
        const r = await pedirClienteSAP(pr.cliente, n, 1, 1);
        if (r && r !== 'luego') { await guardarSAP(pr.cliente, r); quieto(pintar); }
        return;
      }
      if (b.dataset.todos) { F.estados.clear(); pintar(); return; }
      if (b.dataset.est) {
        // Un estado a la vez (pedido de los asesores, 11/12/2026): tocar otro lo cambia; tocar el elegido vuelve a «todos».
        const k = b.dataset.est, ya = F.estados.has(k) && F.estados.size === 1;
        F.estados.clear(); if (!ya) F.estados.add(k);
        pintar(); return;
      }
      if (b.dataset.editar) { abrirFormulario(p(b.dataset.editar)); return; }
      if (b.dataset.eliminar) { eliminarProyecto(p(b.dataset.eliminar)); return; }
      if (b.dataset.ver) { CTX.abrir('mapa', { id: b.dataset.ver }); return; }
      if (b.dataset.estP) {
        const pr = p(b.dataset.estP), k = b.dataset.estV; if (!pr || estadoK(pr.estado) === k) return;
        let comp = '';
        if (k === 'competencia') { comp = await pedirCompetidor(pr.comp); if (comp === null) return; }
        const estado = estadoN(k);
        pr.estado = estado; pr.act = hoyISO();
        if (k === 'competencia') pr.comp = comp; if (k === 'ganado') pr.comp = '';
        quieto(pintar); aviso(`${pr.proyecto || pr.id}: ${estado}.`);
        CTX.enviar('proyectos.estado', () => { const id = real(pr.id); return /^TMP-/.test(id) ? null : { id, estado, comp }; }, { alListo: avisarCambio });
        return;
      }
      return;
    }
    const tr = ev.target.closest('tr[data-abrir]');
    if (tr) { V.abierto = V.abierto === tr.dataset.abrir ? '' : tr.dataset.abrir; pintar(); }
  });
  RAIZ.addEventListener('keydown', ev => {
    const tr = ev.target.closest && ev.target.closest('tr[data-abrir]');
    if (tr && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); V.abierto = V.abierto === tr.dataset.abrir ? '' : tr.dataset.abrir; pintar(); }
  });
  RAIZ.addEventListener('change', ev => {
    if (ev.target.id === 'proy-seg-sem') { cargarSeguimiento(ev.target.value); return; }
    const f = ev.target.dataset.f; if (!f) return;
    F[f] = ev.target.value;
    V.max = 150; pintar();
  });
  let tq;
  RAIZ.addEventListener('input', ev => { if (ev.target.id === 'proy-q') { const v = ev.target.value; clearTimeout(tq); tq = setTimeout(() => { F.q = v; pintar(); }, 250); } });
}

/* ---------- capas flotantes (formulario y diálogo) ---------- */
function flotantes() {
  if (FP.el && FP.el.isConnected) return;
  FP.scrim = document.createElement('div'); FP.scrim.className = 'proy-flotante proy-scrim'; FP.scrim.hidden = true;
  FP.el = document.createElement('aside'); FP.el.className = 'proy-flotante proy-drawer'; FP.el.hidden = true; FP.el.setAttribute('aria-label', 'Formulario de proyecto');
  FP.dlg = document.createElement('div'); FP.dlg.className = 'proy-flotante proy-dlg'; FP.dlg.hidden = true;
  document.body.append(FP.scrim, FP.el, FP.dlg);
  FP.scrim.addEventListener('click', () => cerrarFormulario());
  FP.el.addEventListener('click', clicFormulario);
  FP.el.addEventListener('change', cambioFormulario);
  /* Pegar un enlace de Google Maps o unas coordenadas en «¿Dónde queda?» ubica el punto solo. */
  FP.el.addEventListener('paste', ev => { if (ev.target.id === 'proy-fp-ref') setTimeout(() => { const t = ev.target.value.trim(); if (pareceUbicacion(t)) ubicarDesdeTexto(t); }, 0); });
}
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape' || !FP.el || FP.el.hidden) return;
  if (FP.dlg && !FP.dlg.hidden) return;
  cerrarFormulario();
});

/* Competidor: se escribe y se busca en la lista (datalist); si coincide con uno conocido se usa su nombre exacto. */
const compCanon = t => { t = String(t || '').trim(); const c = (D.competidores || []).find(x => norm(x) === norm(t)); return c || t; };
/* Diálogo para elegir el competidor (con buscador) */
function pedirCompetidor(actual) {
  flotantes();
  return new Promise(res => {
    const comps = D.competidores || [], dlg = FP.dlg;
    dlg.innerHTML = `<div class="dlg-c" role="dialog" aria-modal="true" aria-labelledby="proy-dlg-t"><h3 id="proy-dlg-t">¿Con qué competidor está?</h3>
      <input type="search" id="proy-dlg-sel" class="mv-input" list="proy-dlg-comps" value="${esc(actual || '')}" placeholder="Escriba para buscar el competidor" autocomplete="off">
      <datalist id="proy-dlg-comps">${comps.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <span class="nota">Si no está en la lista, escriba el nombre y se agrega.</span>
      <span class="err" id="proy-dlg-err"></span>
      <div class="fila-b" style="justify-content:flex-end"><button type="button" class="mv-btn" id="proy-dlg-no">Cancelar</button><button type="button" class="mv-btn primario" id="proy-dlg-ok">Guardar</button></div></div>`;
    dlg.hidden = false;
    const sel = $('dlg-sel');
    const fin = v => { dlg.hidden = true; dlg.innerHTML = ''; document.removeEventListener('keydown', esc1); res(v); };
    const esc1 = e => { if (e.key === 'Escape') fin(null); };
    document.addEventListener('keydown', esc1);
    dlg.onclick = e => { if (e.target === dlg) fin(null); };
    const ok = () => { const v = compCanon(sel.value); if (!v) { $('dlg-err').textContent = 'Escriba el competidor.'; return; } fin(v); };
    $('dlg-no').onclick = () => fin(null);
    $('dlg-ok').onclick = ok;
    sel.onkeydown = e => { if (e.key === 'Enter') ok(); };
    sel.focus(); sel.select();
  });
}
/* ---------- Eliminar un proyecto (p. ej. duplicado) ----------
   No se borra: el servidor lo pasa a la pestaña «Proyectos – archivo» con quién, cuándo y por qué. */
const MOTIVOS_BAJA = ['Proyecto finalizado', 'Duplicado', 'Registrado por error', 'Cancelado / ya no se hará', 'Otro'];   // finalizado → «Proyectos – terminados»
function pedirMotivoBaja(pr) {
  flotantes();
  return new Promise(res => {
    const dlg = FP.dlg;
    dlg.innerHTML = `<div class="dlg-c" role="alertdialog" aria-modal="true" aria-labelledby="proy-baja-t"><h3 id="proy-baja-t">Quitar «${esc(pr.proyecto || pr.id)}» de la lista</h3>
      <p class="nota">${esc(pr.cliente || '')}${pr.cliente ? ' · ' : ''}${esc(pr.id)}. Dejará de aparecer en su lista y en el mapa. Si ya terminó, elija «Proyecto finalizado»: pasa al histórico de terminados.</p>
      <label class="fld"><span>Motivo</span><select id="proy-baja-mot" class="mv-input"><option value="">Elija el motivo</option>${MOTIVOS_BAJA.map(m => `<option>${m}</option>`).join('')}</select></label>
      <input type="text" id="proy-baja-nota" class="mv-input" placeholder="Opcional: ¿cuál es el proyecto que se queda?" hidden>
      <span class="err" id="proy-baja-err"></span>
      <div class="fila-b" style="justify-content:flex-end"><button type="button" class="mv-btn" id="proy-baja-no">Cancelar</button><button type="button" class="mv-btn primario" id="proy-baja-si" style="background:var(--bad);border-color:var(--bad);color:#fff">Eliminar</button></div></div>`;
    dlg.hidden = false;
    const sel = $('baja-mot'), nota = $('baja-nota');
    sel.onchange = () => { const fz = sel.value === 'Proyecto finalizado', si = $('baja-si'); si.textContent = fz ? 'Marcar finalizado' : 'Eliminar'; si.style.background = si.style.borderColor = fz ? 'var(--ok)' : 'var(--bad)'; nota.hidden = !sel.value || sel.value === 'Registrado por error'; nota.placeholder = sel.value === 'Duplicado' ? 'Opcional: ¿cuál es el proyecto que se queda?' : sel.value === 'Otro' ? 'Escriba el motivo' : 'Opcional: comentario'; };
    const fin = v => { dlg.hidden = true; dlg.innerHTML = ''; document.removeEventListener('keydown', esc1); res(v); };
    const esc1 = e => { if (e.key === 'Escape') fin(null); };
    document.addEventListener('keydown', esc1);
    dlg.onclick = e => { if (e.target === dlg) fin(null); };
    $('baja-no').onclick = () => fin(null);
    $('baja-si').onclick = () => {
      const m = sel.value, n = nota.hidden ? '' : nota.value.trim();
      if (!m) { $('baja-err').textContent = 'Elija el motivo.'; return; }
      if (m === 'Otro' && !n) { $('baja-err').textContent = 'Escriba el motivo.'; return; }
      fin({ motivo: m, nota: n });
    };
    sel.focus();
  });
}
async function eliminarProyecto(pr, desdeFormulario) {
  if (!pr || !puedeEditar(pr)) return;
  const r0 = await pedirMotivoBaja(pr); if (!r0) return;
  D.proyectos = D.proyectos.filter(x => x !== pr);
  if (V.abierto === pr.id) V.abierto = '';
  if (desdeFormulario) cerrarFormulario(); else quieto(pintar);
  aviso(r0.motivo === 'Proyecto finalizado' ? `«${pr.proyecto || pr.id}» pasó a proyectos terminados.` : `Se eliminó «${pr.proyecto || pr.id}».`);
  CTX.enviar('proyectos.eliminar', () => { const id = real(pr.id); return /^TMP-/.test(id) ? null : { id, motivo: r0.motivo, nota: r0.nota }; }, { alListo: avisarCambio });
}
/* Confirmación simple (sí / no) */
function confirmar(titulo, texto, si, no) {
  flotantes();
  return new Promise(res => {
    const dlg = FP.dlg;
    dlg.innerHTML = `<div class="dlg-c" role="alertdialog" aria-modal="true"><h3>${esc(titulo)}</h3><p class="nota">${esc(texto)}</p>
      <div class="fila-b" style="justify-content:flex-end"><button type="button" class="mv-btn" id="proy-cf-no">${esc(no || 'Cancelar')}</button><button type="button" class="mv-btn primario" id="proy-cf-si">${esc(si)}</button></div></div>`;
    dlg.hidden = false;
    const fin = v => { dlg.hidden = true; dlg.innerHTML = ''; res(v); };
    $('cf-no').onclick = () => fin(false); $('cf-si').onclick = () => fin(true);
    dlg.onclick = e => { if (e.target === dlg) fin(false); };
    $('cf-si').focus();
  });
}

/* ---------- formulario ---------- */
function nuevaLinea(neg, base) {
  const ref = base || {};
  return { id: '', neg, cat: '', prod: '', total: '', mes: ref.mes || sumarMes(R.hoy, 1), plazo: ref.plazo || 3, m: {}, fij: new Set() };
}
function abrirFormulario(p) {
  if (!puedeEditar(p)) { aviso(p ? 'Este proyecto no es de Oficina: puede verlo, pero no cambiarlo.' : 'Su usuario puede ver los proyectos, pero no cambiarlos.', 'error'); return; }
  flotantes();
  FP.p = p; FP.lugares = [];
  FP.d = p ? { id: p.id, cliente: p.cliente || '', proyecto: p.proyecto || '', tipo: segK(p), ref: p.ref || '', lat: p.lat, lng: p.lng,
      estado: estadoN(estadoK(p.estado)), comp: p.comp || '', notas: p.notas || '', asesor: p.asesor || '', sap: p.sap || '', sapCod: p.sapCod || '',
      lineas: (p.lineas || []).map(l => ({ id: l.id || '', neg: l.neg, cat: l.cat || '', prod: l.prod || '', total: l.total, mes: l.mes, plazo: l.plazo, m: Object.assign({}, l.m), fij: new Set(l.fij || []) })) }
    : { cliente: '', proyecto: '', tipo: '', ref: '', lat: null, lng: null, estado: 'Perspectiva', comp: '', notas: '', sap: '', sapCod: '', asesor: D.editaTodo ? (D.miAsesor || '') : D.oficina ? (D.nombreOficina || 'Oficina') : miNombre(), lineas: [nuevaLinea('concreto')] };
  if (FP.d.estado === 'Sin estado') FP.d.estado = 'Perspectiva';
  if (!FP.d.lineas.length) FP.d.lineas.push(nuevaLinea('concreto'));
  pintarFormulario();
  FP.scrim.hidden = false; FP.el.hidden = false; FP.el.scrollTop = 0;
  iniciarMiniMapa();
  setTimeout(() => { const i = $('fp-cliente'); if (i && !p) i.focus(); }, 60);
}
function cerrarFormulario() {
  if (!FP.el) return;
  FP.el.hidden = true; FP.scrim.hidden = true; FP.dlg.hidden = true;
  if (FP.map) { FP.map.remove(); FP.map = null; FP.marca = null; }
  if (V.pendiente) { D = V.pendiente; V.pendiente = null; if (D.mesActual) R.hoy = D.mesActual; }
  if (vivo()) quieto(pintar);
}
function pintarFormulario() {
  const d = FP.d;
  // Proyectos de Oficina: primero los clientes intercompany sugeridos (se puede escribir otro).
  const deOficina = D.oficina || esDeOficina(d);
  const clientes = [...new Set((deOficina ? (D.clientesOficina || []) : []).concat(D.proyectos.map(p => String(p.cliente || '').trim()).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'))))].slice(0, 800);
  const asesores = [...new Set(D.asesores.filter(activo).map(a => a.nombre).concat([D.nombreOficina || 'Oficina']))].sort((a, b) => a.localeCompare(b, 'es'));
  const estados = ['Perspectiva', 'Ganado', 'Competencia', 'Perdido'];
  FP.el.innerHTML = `<div class="drawer-h"><h2>${FP.p ? 'Actualizar proyecto' : 'Registrar proyecto'}</h2><button type="button" class="btn ghost" data-fp="cerrar" aria-label="Cerrar">✕</button></div>
    <div class="fp-sec"><span class="lbl"><em>1</em>Proyecto</span>
      <div class="fld"><label for="proy-fp-cliente">Cliente</label><input type="text" class="mv-input" id="proy-fp-cliente" list="proy-fp-clientes" value="${esc(d.cliente)}" placeholder="${deOficina ? 'Elija o escriba la empresa' : 'Empresa o persona'}" autocomplete="off"><datalist id="proy-fp-clientes">${clientes.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div class="sap-fp" id="proy-fp-sap">${sapForm(d)}</div>
      <div class="fld"><label for="proy-fp-proyecto">Nombre del proyecto</label><input type="text" class="mv-input" id="proy-fp-proyecto" value="${esc(d.proyecto)}" placeholder="Ej. Torre Los Álamos, bodega en Choloma"></div>
      <span class="lbl2">Tipo de proyecto</span>
      <div class="tipos">${TIPOS.map(k => `<button type="button" class="tipo" data-fp-tipo="${k}" aria-pressed="${d.tipo === k}">${icoSeg(k, 28)}${SEG_CORTO[k]}</button>`).join('')}</div>
    </div>
    <div class="fp-sec"><span class="lbl"><em>2</em>¿Dónde queda?</span>
      <div class="fila-b"><input type="text" class="mv-input" id="proy-fp-ref" value="${esc(d.ref)}" placeholder="Dirección, referencia o enlace de Google Maps"><button type="button" class="mv-btn" data-fp="buscar">Buscar</button></div>
      <div id="proy-fp-lugares"></div>
      <div id="proy-fp-mapa"></div>
      <div class="fila-b" style="justify-content:space-between;align-items:center"><span class="nota" id="proy-fp-punto">${d.lat != null ? 'Punto marcado. Puede arrastrarlo para afinarlo.' : 'Toque el mapa para marcar el punto (opcional si escribe la dirección).'}</span><button type="button" class="btn ghost" data-fp="gps">Usar mi ubicación</button></div>
    </div>
    <div class="fp-sec"><span class="lbl"><em>3</em>Estado</span>
      <div class="estados4">${estados.map(e => `<button type="button" data-fp-estado="${e}" aria-pressed="${d.estado === e}"><i class="e-${estadoK(e)}"></i>${e}</button>`).join('')}</div>
      <div class="fld" id="proy-fp-comp-w" ${d.estado === 'Competencia' ? '' : 'hidden'}><label for="proy-fp-comp">¿Con qué competidor?</label><input type="search" class="mv-input" id="proy-fp-comp" list="proy-fp-comps" value="${esc(d.comp)}" placeholder="Escriba para buscar el competidor" autocomplete="off"><datalist id="proy-fp-comps">${(D.competidores || []).map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
      ${D.editaTodo ? `<div class="fld"><label for="proy-fp-asesor">Asesor</label><select class="mv-input" id="proy-fp-asesor"><option value="">Sin asesor asignado</option>${asesores.map(a => `<option${norm(a) === norm(d.asesor) ? ' selected' : ''}>${esc(a)}</option>`).join('')}${d.asesor && !asesores.some(a => norm(a) === norm(d.asesor)) ? `<option selected>${esc(d.asesor)}</option>` : ''}</select></div>` : ''}
    </div>
    ${D.oficina && !D.editaTodo ? `<p class="nota" style="margin:-4px 0 0">Se registra como proyecto de <b>Oficina</b> (sin asesor).</p>` : ''}
    <div class="fp-sec"><span class="lbl"><em>4</em>Productos</span>
      <div id="proy-lineas"></div>
      <div class="agregar"><span class="nota">+ Agregar producto:</span>${(D && D.pais === 'SV' ? ['concreto'] : ORDEN_AGREGAR).map(n => `<button type="button" class="pill" data-agregar="${n}">${icoNeg(n, 16)}${NEG[n].n}</button>`).join('')}</div>
    </div>
    <div class="fld"><label for="proy-fp-notas">Notas (opcional)</label><textarea class="mv-input" id="proy-fp-notas" placeholder="Ej. losas y pavimento; decide el ingeniero residente">${esc(d.notas)}</textarea></div>
    ${FP.p && FP.p.hist ? `<details><summary class="nota" style="cursor:pointer">Historial de cambios</summary><p class="nota" style="white-space:pre-line;margin-top:6px">${esc(FP.p.hist)}</p></details>` : ''}
    <span class="err" id="proy-fp-err"></span>
    <div class="fp-pie">${FP.p ? `<button type="button" class="mv-btn" data-fp="eliminar" style="margin-right:auto;color:var(--bad);border-color:var(--bad)">Eliminar</button>` : ''}<button type="button" class="mv-btn" data-fp="cerrar">Cancelar</button><button type="button" class="mv-btn primario" data-fp="guardar">${FP.p ? 'Guardar cambios' : 'Registrar proyecto'}</button></div>`;
  pintarLineas();
}
function sapForm(d) {
  return d.sap ? `<span>En SAP: <b>${esc(d.sap)}</b></span><button type="button" class="btn ghost" data-fp="sap">Cambiar</button><button type="button" class="btn ghost" data-fp="sap-quitar" aria-label="Quitar">✕</button>`
    : `<button type="button" class="btn ghost" data-fp="sap">¿Ya está en SAP? Buscar su razón social</button>`;
}
function opcionesCatalogo(sel) {
  const fam = {};
  catalogo().forEach(p => { (fam[p.familia] = fam[p.familia] || []).push(p); });
  return `<option value="">Elija el producto</option>` + Object.keys(fam).map(f => `<optgroup label="${esc(f)}">${fam[f].map(p => `<option value="${esc(p.id)}"${p.id === sel ? ' selected' : ''}>${esc(p.nombre + (p.esp ? ' · ' + p.esp : ''))}</option>`).join('')}</optgroup>`).join('');
}
/* Redibuja las líneas. Si un campo con foco dispara «change» al quitarlo (blur), ese cambio se aplica y se redibuja una vez más al final. */
function pintarLineas() {
  if (FP.pintando) { FP.repintar = true; return; }
  FP.pintando = true;
  try {
    const a = document.activeElement, el = $('lineas');
    if (el && a && el.contains(a)) a.blur();
    pintarLineas_();
  } finally { FP.pintando = false; }
  if (FP.repintar) { FP.repintar = false; pintarLineas(); }
}
function pintarLineas_() {
  const el = $('lineas'); if (!el) return;
  const ls = FP.d.lineas;
  el.innerHTML = ls.map((l, i) => {
    const n = NEG[l.neg], st = R.estado(l), ks = R.meses(l);
    const inicioOps = opcionesMes(l.mes, [sumarMes(R.hoy, -12), l.mes].sort()[0], sumarMes(R.hoy, 36));
    const plazos = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 18, 24, 30, 36];
    if (plazos.indexOf(Number(l.plazo)) < 0) plazos.push(Number(l.plazo));
    const dif = st.total - st.suma;
    const msg = !st.total ? 'Escriba el total para repartirlo por mes.' :
      st.ok ? `Suma ${fmt(st.suma)} / ${fmt(st.total)} ✓` :
      `Suma ${fmt(st.suma)} / ${fmt(st.total)} · ${dif > 0 ? 'faltan ' + fmt(dif) : 'sobran ' + fmt(-dif)}`;
    // No cuadra (típico en proyectos que vienen del cuadro): dos salidas en un toque. Si sobra, solo la primera.
    const plan = dif > 0 ? R.planFalta(l) : null;
    const cuadre = st.total && !st.ok ? `<div class="cuadre" role="alert"><p><b>Esta línea no cuadra:</b> los meses suman ${fmt(st.suma)} ${n.u} y el total es ${fmt(st.total)} ${n.u}.</p>
        <div class="cuadre-acc">${st.suma > 0 ? `<button type="button" class="mv-btn" data-cuadre="suma">Usar la suma de los meses como total (${fmt(st.suma)})</button>` : ''}
        ${dif > 0 ? `<button type="button" class="mv-btn primario" data-cuadre="repartir">Repartir lo que falta (${fmt(dif)}) en los meses que vienen</button>` : ''}</div>
        ${plan && plan.hasta ? `<p class="nota">Para repartirlo se alarga la duración hasta ${fmtMes(plan.hasta)} (${plan.plazo} meses).</p>` : ''}</div>` : '';
    return `<div class="linea" data-i="${i}">
      <div class="linea-h">${icoNeg(l.neg, 22)}<b>${n.n}</b><span class="nota">${n.u === 'u' ? 'unidades' : 'm³'}</span><span style="flex:1"></span>
        ${ls.length > 1 ? `<button type="button" class="btn ghost quitar" data-quitar="${i}" aria-label="Quitar ${n.n}">Quitar</button>` : ''}</div>
      ${n.cats && n.cats.length ? `<div class="cats"><span class="nota">Opcional:</span>${n.cats.map(c => `<button type="button" class="pill" data-cat="${esc(c)}" aria-pressed="${l.cat === c}">${esc(c)}</button>`).join('')}</div>` : ''}
      ${n.cats === null ? `<div class="fld"><label>Producto</label><select class="mv-input" data-l="prod">${opcionesCatalogo(l.prod)}</select></div>` : ''}
      <div class="grid3">
        <div class="fld"><label>Total (${n.u})</label><input type="number" class="mv-input" data-l="total" min="1" step="1" inputmode="numeric" value="${esc(l.total)}"></div>
        <div class="fld"><label>Inicio</label><select class="mv-input" data-l="mes">${inicioOps}</select></div>
        <div class="fld"><label>Duración</label><select class="mv-input" data-l="plazo">${plazos.sort((a, b) => a - b).map(x => `<option value="${x}"${Number(l.plazo) === x ? ' selected' : ''}>${x} ${x === 1 ? 'mes' : 'meses'}</option>`).join('')}</select></div>
      </div>
      <div class="tira" role="group" aria-label="Reparto por mes">${ks.map(k => {
        const pas = k < R.hoy, fijo = l.fij.has(k);
        return `<div class="mesc${fijo ? ' fijo' : ''}${pas ? ' pasado' : ''}"><span>${fmtMesCorto(k)}${fijo ? `<button type="button" class="candado" data-soltar="${k}" title="Mes fijado: toque para liberarlo" aria-label="Liberar ${fmtMes(k)}">🔒</button>` : ''}</span>
          <input type="number" min="0" step="1" inputmode="numeric" data-mes="${k}" value="${l.m[k] || 0}"${pas ? ' disabled title="Mes pasado: no se cambia"' : ''} aria-label="${fmtMes(k)}"></div>`;
      }).join('')}</div>
      <div class="suma${st.ok ? ' ok' : st.total ? ' mal' : ''}"><span>${msg}</span><button type="button" class="btn ghost" data-restablecer="${i}">Restablecer</button></div>
      ${cuadre}
    </div>`;
  }).join('');
}
function leerForm() {
  const d = FP.d, v = id => { const e = $(id); return e ? e.value : ''; };
  d.cliente = v('fp-cliente').trim(); d.proyecto = v('fp-proyecto').trim(); d.ref = v('fp-ref').trim(); d.notas = v('fp-notas').trim();
  if ($('fp-asesor')) d.asesor = v('fp-asesor');
  d.comp = compCanon(v('fp-comp'));
  return d;
}
async function cambioFormulario(ev) {
  const t = ev.target;
  if (t.id === 'proy-fp-comp') return;
  const box = t.closest('.linea'); if (!box) return;
  const l = FP.d.lineas[Number(box.dataset.i)];
  if (t.dataset.mes) {
    const msg = R.editar(l, t.dataset.mes, t.value);
    pintarLineas(); if (msg) aviso(msg);
    const sig = FP.el.querySelector(`.linea[data-i="${box.dataset.i}"] input[data-mes="${sumarMes(t.dataset.mes, 1)}"]`); if (sig && !sig.disabled) sig.focus();
    return;
  }
  const c = t.dataset.l;
  if (c === 'prod') { l.prod = t.value; return; }
  if (c === 'total') { l.total = Math.max(0, Math.round(Number(t.value) || 0)) || ''; R.total(l); pintarLineas(); return; }
  if (c === 'mes' || c === 'plazo') {
    const nuevo = c === 'mes' ? t.value : Number(t.value);
    const habiaFijos = l.fij.size > 0;
    if (habiaFijos && !(await confirmar('¿Cambiar ' + (c === 'mes' ? 'el inicio' : 'la duración') + '?', 'Se borran los meses fijados (🔒) de esta línea y el total se vuelve a repartir con la curva del tipo de proyecto.', 'Cambiar'))) { pintarLineas(); return; }
    l[c] = nuevo; R.todo(l); pintarLineas();
  }
}
/* Mini mapa para marcar el punto. Leaflet se carga aquí si el mapa no lo cargó antes. */
function cargarCss(href) { if (document.querySelector('link[href="' + href + '"]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
function cargarJs(src) { return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = () => ok(); s.onerror = () => { s.remove(); mal(new Error(src)); }; document.head.appendChild(s); }); }
let cargandoL = null;
function cargarLeaflet() {
  cargarCss(LEAFLET.css);
  if (window.L) return Promise.resolve();
  return cargandoL || (cargandoL = cargarJs(LEAFLET.js).catch(() => { cargarCss(LEAFLET.altCss); return cargarJs(LEAFLET.alt); }).finally(() => { cargandoL = null; }));
}
/* ---------- Enlaces de Google Maps y coordenadas pegadas ----------
   Acepta: enlaces largos (…/@15.50,-88.02,17z, …!3d15.50!4d-88.02, ?q=15.50,-88.02), enlaces cortos
   (maps.app.goo.gl/…, goo.gl/maps/…: los abre el servidor para ver a dónde llevan), «15.50, -88.02» y
   «15°28'01.7"N 87°59'43.9"W». Solo se aceptan puntos dentro de Honduras o El Salvador. */
const CAJA_HN_SV = { s: 12.9, n: 16.6, w: -90.2, e: -83.1 };
const enCaja = (la, ln) => la >= CAJA_HN_SV.s && la <= CAJA_HN_SV.n && ln >= CAJA_HN_SV.w && ln <= CAJA_HN_SV.e;
const esEnlaceCorto = t => /(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\//i.test(t);
function pareceUbicacion(t) { return /google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(t) || !!coordsDeTexto(t); }
function coordsDeTexto(t) {
  t = String(t || '');
  const ok = (la, ln) => { la = Number(la); ln = Number(ln); if (!isFinite(la) || !isFinite(ln)) return null; if (ln > 0 && enCaja(la, -ln)) ln = -ln; return enCaja(la, ln) ? [la, ln] : null; };
  let m = t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);           // punto exacto del lugar
  if (m) return ok(m[1], m[2]);
  m = t.match(/[?&](?:q|query|ll|destination|daddr)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i);
  if (m) return ok(m[1], m[2]);
  m = t.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);                   // centro de la vista
  if (m) return ok(m[1], m[2]);
  m = t.match(/(\d{1,2})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*["″]?\s*([NS])[\s,]+(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*["″]?\s*([EOW])/i);
  if (m) { const g = (d, mi, s, h) => (Number(d) + Number(mi) / 60 + Number(s) / 3600) * (/[SWO]/i.test(h) ? -1 : 1); return ok(g(m[1], m[2], m[3], m[4]), g(m[5], m[6], m[7], m[8])); }
  m = t.match(/^\s*(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{1,3}\.\d{3,})\s*$/);    // «15.5012, -88.0251»
  if (m) return ok(m[1], m[2]);
  return null;
}
async function ubicarDesdeTexto(t, boton) {
  let ll = coordsDeTexto(t);
  if (!ll && esEnlaceCorto(t)) {
    if (boton) { boton.disabled = true; boton.textContent = 'Abriendo enlace…'; }
    try { const r = await CTX.api('proyectos.lugarDeEnlace', { url: t.match(/https?:\/\/\S+/i) ? t.match(/https?:\/\/\S+/i)[0] : t }); if (r && r.lat != null) ll = [r.lat, r.lng]; }
    catch (e) { console.error(e); }
    finally { if (boton) { boton.disabled = false; boton.textContent = 'Buscar'; } }
  }
  if (!ll) { aviso('No se pudo leer la ubicación de ese enlace. En Google Maps use «Compartir › Copiar vínculo», o marque el punto en el mapa.', 'error'); return; }
  const lug = $('fp-lugares'); if (lug) lug.innerHTML = '';
  ponerMarca(ll, true); if (FP.map) FP.map.setView(ll, 17);
  aviso('Ubicación tomada del enlace. Revise el punto y arrástrelo si hace falta.');
}
/** Centro por defecto según la zona: del asesor del proyecto o, si no, del usuario. */
function ciudadZona(asesor) {
  if (D && D.pais === 'SV') return [13.807, -89.179];   // El Salvador: Apopa (29/12/2026)
  const as = (D && D.asesores) || [], yo = CTX.usuario.id;
  const a = (asesor && as.find(x => norm(x.nombre) === norm(asesor))) || as.find(x => String(x.usuario || '').toLowerCase() === yo) || as.find(x => norm(x.nombre) === norm(miNombre()));
  const z = norm(a && a.zona);
  return z.indexOf('centro') >= 0 || z.indexOf('sur') >= 0 ? [14.075, -87.205] : [15.505, -88.025];
}
async function iniciarMiniMapa() {
  try { await cargarLeaflet(); } catch (e) { const m = $('fp-mapa'); if (m) m.innerHTML = '<p class="nota" style="padding:12px">No se pudo cargar el mapa. Escriba la dirección; se ubicará sola.</p>'; return; }
  if (!FP.el || FP.el.hidden || !$('fp-mapa')) return;
  if (FP.map) { FP.map.remove(); FP.map = null; FP.marca = null; }
  /* Sin punto todavía: arranca en la ciudad de la zona del asesor (Zona Norte → San Pedro Sula; Zona Centro Sur → Tegucigalpa). */
  const d = FP.d, zc = ciudadZona(d.asesor), c = d.lat != null ? [d.lat, d.lng] : zc;
  const mm = FP.map = L.map('proy-fp-mapa', { zoomControl: true, attributionControl: false }).setView(c, d.lat != null ? 16 : 12);
  /* Siempre satélite (con nombres de lugares): es lo más cómodo para marcar el punto, en modo claro u oscuro. */
  L.tileLayer(ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19 }).addTo(mm);
  L.tileLayer(ESRI + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, opacity: .9 }).addTo(mm);
  if (d.lat != null) ponerMarca([d.lat, d.lng], false);
  mm.on('click', ev => ponerMarca([ev.latlng.lat, ev.latlng.lng], true));
  setTimeout(() => { if (FP.map === mm) mm.invalidateSize(); }, 120);   // el formulario pudo cerrarse antes
}
function ponerMarca(ll, centrar) {
  const d = FP.d; d.lat = Math.round(ll[0] * 1e6) / 1e6; d.lng = Math.round(ll[1] * 1e6) / 1e6;
  if (!FP.map) return;
  if (!FP.marca) {
    FP.marca = L.marker(ll, { draggable: true, icon: L.divIcon({ className: 'proy-sin-fondo', html: '<div class="mover-pin"></div>', iconSize: [26, 26], iconAnchor: [13, 30] }) }).addTo(FP.map);
    FP.marca.on('dragend', () => { const p = FP.marca.getLatLng(); FP.d.lat = Math.round(p.lat * 1e6) / 1e6; FP.d.lng = Math.round(p.lng * 1e6) / 1e6; });
  } else FP.marca.setLatLng(ll);
  if (centrar) FP.map.panTo(ll);
  const t = $('fp-punto'); if (t) t.textContent = 'Punto marcado. Puede arrastrarlo para afinarlo.';
}
async function clicFormulario(ev) {
  const b = ev.target.closest('button'); if (!b) return;
  const d = FP.d;
  if (b.dataset.fpTipo) {
    leerForm(); d.tipo = b.dataset.fpTipo;
    FP.el.querySelectorAll('[data-fp-tipo]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    d.lineas.forEach(l => { if (Number(l.total) > 0) R.total(l); });   // la curva cambia con el tipo; se respetan los fijados
    pintarLineas(); return;
  }
  if (b.dataset.fpEstado) { d.estado = b.dataset.fpEstado; FP.el.querySelectorAll('[data-fp-estado]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); $('fp-comp-w').hidden = d.estado !== 'Competencia'; return; }
  if (b.dataset.lugar !== undefined) { const l = FP.lugares[Number(b.dataset.lugar)]; if (l) { ponerMarca([l.lat, l.lng], true); if (FP.map) FP.map.setZoom(16); $('fp-lugares').innerHTML = ''; } return; }
  if (b.dataset.agregar) {
    const c = d.lineas.find(l => l.neg === 'concreto') || d.lineas[0];
    d.lineas.push(nuevaLinea(b.dataset.agregar, c)); pintarLineas();
    const ult = FP.el.querySelector('.linea:last-child'); if (ult) { ult.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const i = ult.querySelector('[data-l="prod"], [data-l="total"]'); if (i) i.focus(); }
    return;
  }
  const box = b.closest('.linea'), l = box ? d.lineas[Number(box.dataset.i)] : null;
  if (b.dataset.quitar !== undefined) { if (d.lineas.length > 1) { d.lineas.splice(Number(b.dataset.quitar), 1); pintarLineas(); } return; }
  if (b.dataset.cat !== undefined && l) { l.cat = l.cat === b.dataset.cat ? '' : b.dataset.cat; pintarLineas(); return; }
  if (b.dataset.soltar && l) { l.fij.delete(b.dataset.soltar); pintarLineas(); return; }
  if (b.dataset.restablecer !== undefined && l) { R.restablecer(l); pintarLineas(); return; }
  if (b.dataset.cuadre && l) {
    if (b.dataset.cuadre === 'suma') { R.usarSuma(l); aviso(NEG[l.neg].n + ': el total quedó en ' + fmt(l.total) + ' ' + NEG[l.neg].u + '.'); }
    else { R.repartirFalta(l); aviso(NEG[l.neg].n + ': lo que faltaba quedó repartido en los meses que vienen.'); }
    const e = $('fp-err'); if (e) e.textContent = '';
    pintarLineas(); return;
  }
  const a = b.dataset.fp;
  if (a === 'cerrar') { cerrarFormulario(); return; }
  if (a === 'sap' || a === 'sap-quitar') {
    leerForm();
    if (a === 'sap') {
      if (!d.cliente) { aviso('Escriba primero el cliente.'); return; }
      const r = await pedirClienteSAP(d.cliente, 1, 1, 1);
      if (!r || r === 'luego' || r.noEsta) return;
      d.sap = r.sap; d.sapCod = r.codigo || '';
      if (await preguntarNombreSAP(d.cliente, r.sap, 1)) {
        d.proyecto = conAclaracion(d.proyecto, aclaracionCliente(d.cliente, r.sap)); d.cliente = r.sap;
        if ($('fp-cliente')) $('fp-cliente').value = d.cliente;
        if ($('fp-proyecto')) $('fp-proyecto').value = d.proyecto;
      }
    } else { d.sap = ''; d.sapCod = ''; }
    $('fp-sap').innerHTML = sapForm(d); return;
  }
  if (a === 'eliminar') { if (FP.p) eliminarProyecto(FP.p, true); return; }
  if (a === 'buscar') {
    const t = $('fp-ref').value.trim(); if (t.length < 3) { aviso('Escriba al menos 3 letras de la dirección.'); return; }
    if (pareceUbicacion(t)) { ubicarDesdeTexto(t, b); return; }
    b.disabled = true; b.textContent = 'Buscando…';
    try {
      FP.lugares = (await CTX.api('proyectos.buscarLugar', { texto: t })) || [];
      $('fp-lugares').innerHTML = FP.lugares.length ? `<div class="lugares">${FP.lugares.map((l2, i) => `<button type="button" data-lugar="${i}">${esc(l2.nombre)}</button>`).join('')}</div>` : `<p class="nota">No se encontró esa dirección. Marque el punto en el mapa o deje solo la referencia escrita.</p>`;
    } catch (e) { aviso('No se pudo buscar la dirección.', 'error'); }
    finally { b.disabled = false; b.textContent = 'Buscar'; }
    return;
  }
  if (a === 'gps') {
    if (!navigator.geolocation) { aviso('Su navegador no permite usar la ubicación.', 'error'); return; }
    navigator.geolocation.getCurrentPosition(pos => { ponerMarca([pos.coords.latitude, pos.coords.longitude], true); if (FP.map) FP.map.setZoom(17); },
      () => aviso('No se pudo obtener su ubicación. Marque el punto en el mapa.', 'error'), { enableHighAccuracy: true, timeout: 10000 });
    return;
  }
  if (a === 'guardar') {
    leerForm(); const err = $('fp-err'); err.textContent = '';
    const malLinea = d.lineas.map((l2, i) => {
      const n = NEG[l2.neg].n, st = R.estado(l2);
      if (l2.neg === 'prefabricados' && !l2.prod) return `${n}: elija el producto.`;
      if (!st.total) return `${n}: escriba el total.`;
      if (!st.ok) return `${n}: los meses no suman el total. Elija una de las opciones del aviso de esa línea.`;
      return '';
    }).filter(Boolean)[0];
    const falta = !d.cliente ? 'Escriba el cliente.' : !d.proyecto ? 'Escriba el nombre del proyecto.' : !d.tipo ? 'Elija el tipo de proyecto.' : (d.lat == null && !d.ref) ? 'Marque el punto en el mapa o escriba la dirección.' : (d.estado === 'Competencia' && !d.comp) ? 'Indique el competidor.' : malLinea || '';
    if (falta) {
      err.textContent = falta;
      const cu = FP.el.querySelector('.cuadre');
      (malLinea && cu && /no suman/.test(malLinea) ? cu : err).scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    // Se ve guardado al instante; el envío va en la cola (en orden) y el servidor confirma después.
    const nuevo = !FP.p, idLocal = nuevo ? tmp() : d.id;
    const lineas = d.lineas.map(l2 => { const m = {}; R.meses(l2).forEach(k => { m[k] = Number(l2.m[k]) || 0; }); return { id: l2.id || tmp(), neg: l2.neg, cat: l2.cat, prod: l2.prod, total: Number(l2.total), mes: l2.mes, plazo: Number(l2.plazo), m, fij: [...l2.fij] }; });
    const envio = { cliente: d.cliente, proyecto: d.proyecto, tipo: d.tipo, ref: d.ref, lat: d.lat, lng: d.lng, estado: d.estado, comp: d.estado === 'Ganado' ? '' : d.comp, notas: d.notas, sap: d.sap || '', sapCod: d.sapCod || '',
      asesor: D.editaTodo ? d.asesor : undefined, lineas };
    const base = FP.p || {};
    const movio = d.lat != null && (base.lat !== d.lat || base.lng !== d.lng);
    const pl = Object.assign(base, {
      id: idLocal, cliente: d.cliente, proyecto: d.proyecto, segmento: SEG_LARGO[d.tipo] || base.segmento, ref: d.ref, lat: d.lat, lng: d.lng,
      estado: d.estado, comp: envio.comp, notas: d.notas, act: hoyISO(), sap: d.sap || '', sapCod: d.sapCod || '', sapRev: d.sap && d.sap !== base.sap ? hoyISO() : base.sapRev,
      asesor: D.editaTodo ? d.asesor : (base.asesor || (D.oficina ? (D.nombreOficina || 'Oficina') : miNombre())),
      aprox: movio ? 'No – marcada en el mapa' : (d.lat == null ? 'Sí – por la dirección escrita' : base.aprox),
      mes: lineas.map(l => l.mes).sort()[0] || base.mes,
      lineas: lineas.map(l => Object.assign({}, l, { cat: l.neg === 'prefabricados' ? (prodNombre(l.prod) || l.cat) : l.cat, uni: NEG[l.neg].u }))
    });
    if (nuevo) D.proyectos.unshift(pl);
    V.abierto = idLocal;
    cerrarFormulario();
    aviso(nuevo ? 'Proyecto registrado.' : 'Proyecto actualizado.');
    CTX.enviar('proyectos.guardar', () => {
      const id = nuevo ? undefined : real(idLocal);
      if (id && /^TMP-/.test(id)) return null;          // su registro no llegó al servidor: este cambio ya no aplica
      return Object.assign({}, envio, { id, lineas: envio.lineas.map(l => Object.assign({}, l, { id: real(l.id) })) });
    }, { alListo: r => {
      if (!r) return;
      if (nuevo && r.id) IDS[idLocal] = r.id;
      Object.assign(IDS, r.lineas || {});
      if (pl.lat == null && r.lat != null) { pl.lat = r.lat; pl.lng = r.lng; }   // ubicado por la dirección escrita
      renombrar(); avisarCambio();
      if (vivo() && (!FP.el || FP.el.hidden)) quieto(pintar);
    } });
  }
}

/* ---------- deep links ---------- */
function atenderParams(params) {
  // Solo si el pedido está en la dirección actual (el cascarón conserva los params de la última navegación).
  if (params && D && D.seguimiento && params.vista === 'seguimiento') { V.vista = 'seguimiento'; pintar(); cargarSeguimiento(); history.replaceState(null, '', '#proyectos'); return; }
  if (!params || !D || !/[?&](editar|nuevo)=/.test(location.hash)) return;
  if (params.editar) {
    const p = D.proyectos.find(x => x.id === params.editar);
    if (p) { V.abierto = p.id; pintar(); abrirFormulario(p); } else aviso('No se encontró el proyecto ' + params.editar + '.', 'error');
  } else if (params.nuevo) abrirFormulario(null);
  history.replaceState(null, '', '#proyectos');
}

/* ---------- registro en el cascarón ---------- */
document.addEventListener('visibilitychange', () => { if (!document.hidden && vivo() && V.visible && (!FP.el || FP.el.hidden)) refrescar(); });
/* Compatibilidad: si el teléfono todavía tiene el cascarón anterior a 2.0 (en caché), ctx no trae cargar/enviar/refrescar:
   se usan llamadas directas al servidor hasta que se actualice solo. */
let COMPAT_ULT = null;
function compat(ctx) {
  if (!ctx || ctx.cargar) return ctx;
  ctx.cargar = (a, f) => ctx.api(a).then(d => { COMPAT_ULT = [a, f]; f(d, {}); return d; });
  ctx.refrescar = () => { const u = COMPAT_ULT; if (u) ctx.api(u[0]).then(d => u[1](d, { fondo: true })).catch(() => {}); };
  ctx.enviar = (a, args, o) => {
    o = o || {}; let x = null; try { x = typeof args === 'function' ? args() : args; } catch (e) { x = null; }
    if (!x) return Promise.resolve(null);
    return ctx.api(a, Object.assign({}, x, { _ligero: true })).then(
      r => { try { o.alListo && o.alListo(r); } catch (e) { console.error(e); } ctx.refrescar(); return r; },
      e => { ctx.aviso(e.message || 'No se pudo guardar el cambio.', 'error'); try { o.alFallar && o.alFallar(e); } catch (x2) {} ctx.refrescar(); return { error: e }; });
  };
  return ctx;
}
MV.registrar('proyectos', {
  relleno: false,
  async montar(el, ctx) {
    CTX = compat(ctx); RAIZ = el; D = null;
    Object.assign(V, { visible: true, sucio: false, abierto: '', max: 150 });
    Object.assign(F, { q: '', asesor: '', zona: '', seg: '', prod: '' }); F.estados.clear(); F.meses.clear();
    V.vista = 'listado'; V.seg = null; V.segAbierto = ''; V.mesAbierto = false;
    if (FP.el) cerrarFormulario();
    el.innerHTML = '<div class="proy-raiz"><div class="proy-cargando"><span class="mv-giro"></span> Cargando proyectos…</div></div>';
    let primera = true;
    // Lo último guardado en el dispositivo se muestra al instante; el cascarón actualiza en segundo plano.
    await ctx.cargar('proyectos.cargar', (d, info) => {
      // Si el cascarón volvió a montar el módulo mientras esperábamos (p. ej. cambiaron los roles), este montaje ya no vale.
      if (RAIZ !== el || !el.isConnected) return;
      if (!primera) { aplicar(d, info); return; }
      primera = false;
      aplicar(d);
      eventosLista();
      pintar();
      atenderParams(ctx.params);
    });
  },
  async mostrar(ctx) {
    CTX = compat(ctx); V.visible = true;          // el cascarón actualiza en segundo plano al volver
    atenderParams(ctx.params);
  },
  ocultar() { V.visible = false; if (FP.el && !FP.el.hidden) cerrarFormulario(); }
});
})();
