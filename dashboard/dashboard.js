/* Duracreto MarketView — módulo «Dashboard» (chat Dashboard).
 * Facturado directo de SAP, perspectivas de Proyectos de MarketView y metas del Forecast Comercial, a través del servidor
 * (dashboard.cargar / dashboard.refrescar → apps-script/Dashboard.gs). El servidor manda un CUBO por rango de meses y esta pantalla lo agrega
 * según los filtros (meses, planta, zona, asesor, vista). Sin librerías: el gráfico es SVG y todo usa las variables de core.css.
 * En el navegador solo se guardan los filtros; nunca los datos.
 */
(function () {
  'use strict';

  const K = { filtros: 'mv_dash_filtros2' };
  const POR_PAGINA = 25;
  const MES_N = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const OFICINAS = 'Oficinas (sin asesor)', INTERCO = 'Intercompany (empresas del grupo)';   // INTERCO: ventas a empresas del grupo (Dashboard.gs)
  const GRUPOS = [   // orden y agrupación de la tabla de unidades
    { t: 'CONCRETO', us: ['Concreto', 'Servicios de Concreto'], sub: 'Subtotal Concreto' },
    { t: 'PREFABRICADOS', us: ['Prefabricados Menores', 'Tuberías', 'Prefabricados Mayores'], sub: 'Subtotal Prefabricados' },
    { t: 'BLOQUES', us: ['Bloques'] },
    { t: 'AGREGADOS', us: ['Agregados'] }
  ];
  const NEG_TXT = { concreto: 'Concreto', bloques: 'Bloques', prefabricados: 'Prefabricados', 'trituración': 'Trituración', otros: 'Otras' };
  const NOM_U = { 'Servicios de Concreto': 'Servicios adicionales', 'Otros / sin meta': 'Otros' };   // solo lo que se muestra (Diego, 05/12/2026)
  const nomU = u => NOM_U[u] || u;
  // Proyección de cierre en vivo (Diego y Daniel, 14/12/2026; servidor: DashboardCruce.gs):
  //   facturado + ganado pendiente + negociación del mes × factor + servicios (7 % del concreto de ambos) + ajustes (21/12/2026).
  const PCFG = () => (D && D.proyCfg) || { adicional: 0.30, servicios: 0.07, servPartes: [{ pct: 0.04, precio: 515.01 }, { pct: 0.03, precio: 343.72 }] };
  const pctTxt = x => Math.round(x * 100) + ' %';
  /* Prefabricados por planta (Diego, 29/12/2026): las ventas de prefabricados salen de las plantas de concreto de San Pedro Sula y Tegucigalpa.
     En el filtro de plantas son opciones aparte («PREF:<planta>»): la planta de concreto ya no incluye sus prefabricados. */
  const PREF_US = new Set(['Prefabricados Menores', 'Tuberías', 'Prefabricados Mayores']), PREF_PL = ['SAN PEDRO SULA', 'TEGUCIGALPA'];
  const plKey = (planta, unidad) => PREF_US.has(unidad) && PREF_PL.indexOf(planta) >= 0 ? 'PREF:' + planta : planta;
  const plNom = k => /^PREF:/.test(String(k)) ? 'Prefabricados ' + (k.slice(5) === 'TEGUCIGALPA' ? 'Tegucigalpa' : 'San Pedro Sula') : k;
  const UM = { 'Concreto': 'm³', 'Servicios de Concreto': 'm³', 'Bloques': 'unid', 'Prefabricados Menores': 'unid', 'Tuberías': 'unid', 'Agregados': 'm³', 'Prefabricados Mayores': 'ml' };

  let raiz = null, C = null, P = null, D = null, generacion = 0, cargando = false, tBusca = 0, tAncho = 0, ro = null;
  const memo = new Map();                       // paquetes por rango, solo en memoria (se vacía con «Actualizar»)
  const est = { preset: 'mes', desde: null, hasta: null, plantas: [], zona: '', asesores: [], vista: 'L', unidad: null,
    mesGraf: null, tabla: false, q: '', estado: 'Ganado', unidadF: '', pagina: 0, filtrosAbiertos: false, pop: '' };
  let X = null;                                  // índices y resultados del último cálculo

  /* ===================== Utilidades ===================== */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => typeof v === 'number' && isFinite(v);
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento: no pasa nada */ } };
  const nf = (v, d) => v.toLocaleString('es-HN', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const mesTxt = k => MES_N[+k.slice(5) - 1] + ' ' + k.slice(0, 4);
  const mesCorto = k => MES_N[+k.slice(5) - 1] + (k.slice(0, 4) !== '2026' ? ' ' + k.slice(2, 4) : '');
  const mesesEntre = (a, b) => { const o = []; let y = +a.slice(0, 4), m = +a.slice(5); const y2 = +b.slice(0, 4), m2 = +b.slice(5); while ((y < y2 || (y === y2 && m <= m2)) && o.length < 240) { o.push(y + '-' + (m < 10 ? '0' : '') + m); if (++m > 12) { m = 1; y++; } } return o; };
  const sumaMeses = (k, n) => { let y = +k.slice(0, 4), m = +k.slice(5) + n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return y + '-' + (m < 10 ? '0' : '') + m; };
  /** «L 12.34 M» en tablas y tarjetas; menos de L 100 mil con la cifra completa. */
  function fm(v) {
    if (!num(v)) return '—';
    const a = Math.abs(v), s = v < 0 ? '−' : '';
    return a >= 1e5 ? s + 'L ' + nf(a / 1e6, 2) + ' M' : s + 'L ' + nf(Math.round(a));
  }
  const fl = v => num(v) ? (v < 0 ? '−' : '') + 'L ' + nf(Math.abs(v), 2) : '—';          // cifra completa, para los avisos
  const fp = v => num(v) ? nf(v * 100, 1) + ' %' : '—';
  const fn = (v, um) => num(v) ? nf(v, Math.abs(v) < 100 && v % 1 ? 1 : 0) + (um ? ' ' + um : '') : '—';
  const vol = () => est.vista === 'V';
  const fv = (v, um) => vol() ? fn(v, um) : fm(v);
  const fvFull = (v, um) => vol() ? fn(v, um) : fl(v);
  /** Cifra redondeada con la cifra completa al pasar el cursor (Diego, 29/12/2026). Solo en texto, nunca dentro de un atributo. */
  const tv = (v, um) => `<span class="dash-tv" title="${esc(fvFull(v, um))}">${fv(v, um)}</span>`;
  const tm = v => `<span class="dash-tv" title="${esc(fl(v))}">${fm(v)}</span>`;
  const fecha = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; };
  const fechaCorta = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] : '—'; };
  const diasDesde = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); if (!m) return null; const h = new Date(); h.setHours(0, 0, 0, 0); return Math.round((h - new Date(+m[1], m[2] - 1, +m[3])) / 864e5); };
  const zonaClave = z => { const k = norm(z).replace(/[^a-z]/g, ''); return /norte/.test(k) ? 'norte' : /centro|sur/.test(k) ? 'centrosur' : ''; };
  const zonaCorta = z => zonaClave(z) === 'norte' ? 'Norte' : zonaClave(z) === 'centrosur' ? 'Centro-Sur' : '';

  const IC = {
    alerta: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 21h20L12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M12 18v.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    cerrar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    actualizar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17l9-10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    abajo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    reloj: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    filtro: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 8v6l-4-2v-4L4 5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    tabla: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 10h16M10 10v9" stroke="currentColor" stroke-width="2"/></svg>',
    grafico: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18l5-6 4 3 7-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  const infoI = (txt) => `<button type="button" class="dash-i" data-acc="info" data-t="${esc(txt)}" aria-label="Más información" title="${esc(txt)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>`;

  /* ===================== Filtros guardados ===================== */
  function leerFiltros() {
    try {
      const o = JSON.parse(lsGet(K.filtros) || '{}');
      if (o && typeof o === 'object') {
        if (['mes', 'ant', 'tres', 'anio', 'custom'].indexOf(o.preset) >= 0) est.preset = o.preset;
        if (/^\d{4}-\d{2}$/.test(o.desde || '') && /^\d{4}-\d{2}$/.test(o.hasta || '')) { est.desde = o.desde; est.hasta = o.hasta; }
        if (Array.isArray(o.plantas)) est.plantas = o.plantas.filter(x => typeof x === 'string').slice(0, 40);
        if (o.zona === 'norte' || o.zona === 'centrosur') est.zona = o.zona;
        if (Array.isArray(o.asesores)) est.asesores = o.asesores.filter(x => typeof x === 'string').slice(0, 40);
        if (o.vista === 'V') est.vista = 'V';
        if (typeof o.unidad === 'string') est.unidad = o.unidad;
      }
    } catch (e) { /* filtros dañados: se usan los de siempre */ }
  }
  function guardarFiltros() {
    lsSet(K.filtros, JSON.stringify({ preset: est.preset, desde: est.desde, hasta: est.hasta, plantas: est.plantas, zona: est.zona, asesores: est.asesores, vista: est.vista, unidad: est.unidad }));
  }
  /** Rango de un acceso rápido, con los límites que ya conocemos (el servidor los confirma). */
  function rangoRapido(preset, actual, min) {
    const a = actual || sumaMeses('2026-01', 0);
    let d = a, h = a;
    if (preset === 'ant') { d = h = sumaMeses(a, -1); }
    else if (preset === 'tres') { d = sumaMeses(a, -2); h = a; }
    else if (preset === 'anio') { d = a.slice(0, 4) + '-01'; h = a.slice(0, 4) + '-12'; }
    if (min && d < min) d = min;
    return { desde: d, hasta: h };
  }

  /* ===================== Carga del cubo ===================== */
  const claveRango = () => est.desde + '|' + est.hasta + '|' + (est.mesGraf || '');
  const mesHoyCli = () => { const h = new Date(); return h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0'); };
  /** Mes del gráfico: el último del rango que ya empezó. */
  function ajustarMesGraf() {
    const tope = mesHoyCli() < est.hasta ? mesHoyCli() : est.hasta;
    if (!est.mesGraf || est.mesGraf < est.desde || est.mesGraf > est.hasta) est.mesGraf = tope < est.desde ? est.desde : tope;
  }
  async function pedir(args, forzar) {
    return C.api(forzar ? 'dashboard.refrescar' : 'dashboard.cargar', args, { tiempo: 90 });
  }
  /** Pide el rango; si el servidor aún está armando meses cerrados (incompleto), vuelve a pedir hasta que estén. */
  let otraCarga = null;                            // pedido que llegó mientras otro cargaba: se atiende al terminar
  async function cargar(forzar, silencioso) {
    if (cargando) { otraCarga = { forzar: !!forzar || !!(otraCarga && otraCarga.forzar), silencioso: !!silencioso && !(otraCarga && !otraCarga.silencioso) }; return; }
    cargando = true;
    ajustarMesGraf();
    const gen = generacion, btn = raiz && raiz.querySelector('[data-acc="actualizar"]');
    if (btn) { btn.disabled = true; btn.classList.add('girando'); }
    if (!D) esqueleto();
    else if (!silencioso) { raiz.classList.add('dash-ocupado'); chipCarga('Cargando ' + rangoTxt() + '…'); }
    try {
      const clave = claveRango();
      let paquete = !forzar && memo.get(clave);
      if (!paquete) {
        let intentos = 0;
        for (;;) {
          paquete = await pedir({ desde: est.desde, hasta: est.hasta, diario: est.mesGraf ? [est.mesGraf] : [] }, forzar && intentos === 0);
          if (gen !== generacion || !raiz) return;
          const falta = paquete && paquete.datos && paquete.datos.incompleto && paquete.datos.incompleto.faltan;
          if (!falta || ++intentos > 14) break;
          avisoProgreso(paquete.datos);
        }
      }
      if (gen !== generacion || !raiz) return;
      paquete._clave = clave;
      aplicar(paquete, forzar);
    } catch (e) {
      if (gen !== generacion || !raiz) return;
      if (D) { C.aviso(e.message || 'No se pudo actualizar.', 'error'); raiz.classList.remove('dash-ocupado'); }
      else if (e.codigo === 'permiso') pantallaSinAcceso(e.message); else pantallaError(e);
    } finally {
      if (gen === generacion) { cargando = false; chipCarga(''); if (raiz) raiz.classList.remove('dash-ocupado');
        if (otraCarga) { const o = otraCarga; otraCarga = null; if (o.forzar || claveRango() !== (P && P._clave)) setTimeout(() => cargar(o.forzar, o.silencioso), 0); } const b = raiz && raiz.querySelector('[data-acc="actualizar"]'); if (b) { b.disabled = false; b.classList.remove('girando'); } }
    }
  }
  /** Aviso fijo «Cargando…» arriba del Dashboard mientras llega un rango nuevo ('' lo quita). */
  function chipCarga(t) {
    if (!raiz) return;
    let el = raiz.querySelector('.dash-chip-carga');
    if (!t) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'dash-chip-carga'; el.setAttribute('role', 'status'); raiz.prepend(el); }
    el.innerHTML = '<span class="mv-giro"></span> ' + esc(t);
  }
  function avisoProgreso(d) {
    chipCarga('Preparando meses anteriores… faltan ' + d.incompleto.faltan.length);
    if (D) return;
    const el = raiz && raiz.querySelector('.dash-progreso');
    const texto = 'Preparando meses anteriores… faltan ' + d.incompleto.faltan.length;
    if (el) el.textContent = texto; else if (raiz) { const e = raiz.querySelector('.dash-cargando'); if (e) e.innerHTML = '<span class="mv-giro"></span> <span class="dash-progreso">' + esc(texto) + '</span>'; else C.aviso(texto); }
  }
  function aplicar(paquete, forzar) {
    const d = paquete.datos;
    P = paquete;
    if (d.nogo) { D = d; pantallaNoGo(d); return; }
    D = d;
    if (D.yo) { est.asesores = [D.yo]; est.zona = ''; est.plantas = []; }   // Dashboard personal: siempre solo el asesor
    if (forzar) memo.clear();
    // el servidor puede haber ajustado el rango (límites o copia guardada): se adopta
    if (D.rango) {
      if (est.desde !== D.rango.desde || est.hasta !== D.rango.hasta) { est.desde = D.rango.desde; est.hasta = D.rango.hasta; }
      if (!est.mesGraf || est.mesGraf < D.rango.desde || est.mesGraf > D.rango.hasta) est.mesGraf = D.rango.diario && D.rango.diario[0] || D.rango.hasta;
    }
    if (!(D.incompleto)) memo.set(paquete._clave || claveRango(), paquete);
    indexar();
    pintar();
    if (forzar) C.aviso(P.fuente.origen === 'respaldo' ? 'No se pudo actualizar desde SAP: se muestra la copia guardada.' : 'Dashboard actualizado desde SAP.', P.fuente.origen === 'respaldo' ? 'error' : undefined);
  }

  /* ===================== Índices y filtros ===================== */
  function indexar() {
    const ms = {}; D.meses.forEach(m => { ms[m.k] = m; });
    const zonaDe = {}; D.asesores.forEach(a => { zonaDe[a.nombre] = a.zona; });
    X = { ms: ms, zonaDe: zonaDe, mesesRango: D.meses.filter(m => m.k >= D.rango.desde && m.k <= D.rango.hasta), pend: new Set(D.metas.pendientes || []) };
    X.mesesVal = X.mesesRango.filter(m => !m.pendiente);
  }
  const hayPlanta = () => est.plantas.length > 0;
  const hayPersona = () => !!(D && D.yo) || !!est.zona || est.asesores.length > 0;   // D.yo: Dashboard personal del asesor
  /** Asesores permitidos por zona y selección (null = todos). */
  function asesoresSel() {
    if (!hayPersona()) return null;
    let s = D.asesores.filter(a => !est.zona || zonaClave(a.zona) === est.zona).map(a => a.nombre);
    if (est.asesores.length) s = s.filter(n => est.asesores.indexOf(n) >= 0);
    return new Set(s);
  }
  function filtros() {
    const pl = hayPlanta() ? new Set(est.plantas) : null, as = asesoresSel();
    return {
      fact: f => (!pl || pl.has(plKey(f[2], f[1]))) && (!as || as.has(f[3])),
      proy: e => (!pl || pl.has(plKey(e.planta, e.unidad))) && (!as || as.has(e.asesor)),
      pl: pl, as: as
    };
  }
  const avance = k => { const m = X.ms[k]; return m ? (m.avance || 0) : 0; };
  const horas = k => { const m = X.ms[k]; return m && m.horas_mes ? m.horas_mes : 0; };
  /** Ritmo esperado de un conjunto de meses: horas hábiles transcurridas ÷ horas hábiles (100 % si cerró, 0 si es futuro). */
  function ritmoDe(ks) {
    let t = 0, h = 0;
    ks.forEach(k => { const hh = horas(k) || 1; t += avance(k) * hh; h += hh; });
    return h ? t / h : 0;
  }
  function estatus(factMeta, meta, ritmo) {
    if (!num(meta) || meta <= 0) return 'Sin meta';
    if (!ritmo) return 'Sin facturación';
    const r = (factMeta / meta) / ritmo, u = D.umbrales || { en_ritmo: 1, en_riesgo: 0.85 };
    return r >= u.en_ritmo ? 'En ritmo' : r >= u.en_riesgo ? 'En riesgo' : 'Bajo ritmo';
  }
  const claseEst = t => t === 'En ritmo' ? 'ok' : t === 'En riesgo' ? 'warn' : t === 'Bajo ritmo' ? 'bad' : 'neutro';
  const ICONO_EST = { ok: IC.ok, warn: IC.alerta, bad: IC.abajo, neutro: IC.reloj };
  const chipEst = t => { const c = claseEst(t); return `<span class="dash-est ${c}">${ICONO_EST[c]}${esc(t)}</span>`; };

  /* ===================== Cálculos (todo sale del cubo) ===================== */
  /** Meses del rango que tienen meta cargada. */
  const mesesConMeta = () => X.mesesVal.filter(m => !X.pend.has(m.k)).map(m => m.k);
  function metaUnidad(u, ks) {
    if (!ks.length) return null;
    if (hayPersona() && !hayPlanta()) {                                 // con filtro de asesor: sus metas por categoría (Hoja de metas)
      const set = new Set(ks), as = asesoresSel(); let l = 0, c = 0, hay = false;
      D.metas.asesores.forEach(f => {
        const fl = (f[4] && f[4][u]) || 0, fc = (f[3] && f[3][u]) || 0;
        if (set.has(f[0]) && as.has(f[1]) && (fl || fc)) { l += fl; c += fc; hay = true; }
      });
      return hay ? { lps: l, cant: c } : null;
    }
    const set = new Set(ks); let l = 0, c = 0, hay = false;
    D.metas.filas.forEach(f => { if (set.has(f[0]) && f[1] === u && (!hayPlanta() || est.plantas.indexOf(plKey(f[2], f[1])) >= 0)) { l += f[3]; c += f[4]; hay = true; } });
    return hay ? { lps: l, cant: c } : null;
  }
  function metaTotal(ks) {
    if (!ks.length) return null;
    const set = new Set(ks); let l = 0, hay = false;
    if (hayPlanta() || !hayPersona()) {
      D.metas.filas.forEach(f => { if (set.has(f[0]) && (!hayPlanta() || est.plantas.indexOf(plKey(f[2], f[1])) >= 0)) { l += f[3]; hay = true; } });
    } else {
      const as = asesoresSel();
      D.metas.asesores.forEach(f => { if (set.has(f[0]) && as.has(f[1])) { l += f[2]; hay = true; } });
    }
    return hay ? l : null;
  }
  function metaAsesor(nombre, ks) {
    if (hayPlanta() || !ks.length) return null;
    const set = new Set(ks); let l = 0, c = 0, hay = false;
    D.metas.asesores.forEach(f => { if (set.has(f[0]) && f[1] === nombre) { l += f[2]; c += (f[3] && f[3][est.unidad]) || 0; hay = true; } });
    return hay ? { lps: l, cant: c } : null;
  }
  /** Unidades consideradas: las pedidas; en la vista de volumen, solo la unidad elegida (no se suman unidades de medida distintas). */
  const usDe = opc => opc && opc.us ? new Set(opc.us) : vol() && est.unidad ? new Set([est.unidad]) : null;
  /** Facturado (Lempiras o volumen) con los filtros; opcionalmente de unas unidades y unos meses. */
  function facturado(opc) {
    const F = filtros(), set = new Set(opc && opc.meses || X.mesesVal.map(m => m.k)), us = usDe(opc), i = vol() ? 5 : 4;
    let t = 0;
    D.fact.forEach(f => { if (set.has(f[0]) && (!us || us.has(f[1])) && F.fact(f) && (!opc || !opc.asesor || f[3] === opc.asesor) && (!opc || !opc.planta || f[2] === opc.planta)) t += f[i]; });
    return t;
  }
  /** Ganado (o en negociación) y la parte por facturar = ganado del mes × (1 − ritmo del mes). */
  function perspectivas(estado, opc) {
    const F = filtros(), ms = new Set(opc && opc.meses || X.mesesVal.map(m => m.k)), us = usDe(opc);
    const campo = vol() ? 'vm' : 'mm';
    let total = 0, porFact = 0, pendL = 0, pendConcL = 0; const ids = new Set();
    D.proy.forEach(e => {
      if (e.estado !== estado || !F.proy(e)) return;
      if (us && !us.has(e.unidad)) return;
      if (opc && opc.asesor && e.asesor !== opc.asesor) return;
      if (opc && opc.planta && e.planta !== opc.planta) return;
      Object.keys(e[campo]).forEach(k => {
        if (!ms.has(k)) return;
        total += e[campo][k]; ids.add(e.id);
        if (avance(k) >= 1) return;                                     // mes cerrado: ya no queda nada por facturar
        // lo que SAP aún no le factura a su cliente en el mes (fm = Lempiras ya facturados, del cruce del servidor)
        const mm = Number(e.mm[k]) || 0, ya = Math.min(mm, Number((e.fm || {})[k]) || 0), fr = mm > 0 ? (mm - ya) / mm : 1;
        porFact += e[campo][k] * fr; pendL += mm - ya;
        if (e.unidad === 'Concreto') pendConcL += mm - ya;
      });
    });
    return { total: total, porFact: porFact, prob: 0, n: ids.size, pendL: pendL, pendConcL: pendConcL };
  }
  /** Lo adicional de la proyección sobre lo pendiente (opc con meses abiertos): adicional fuera de la app y servicios adicionales. */
  function adicionales(opc) { const d = adicionalesDet(opc); return d.gan + d.neg + d.serv + d.aj; }
  /** Partes de lo adicional: gan = ganado pendiente; neg = negociación × factor; serv = servicios (y servP por tipo); aj = ajustes. */
  function adicionalesDet(opc) {
    // Factor de conversión (Diego, 21/12/2026): sobre lo que está EN NEGOCIACIÓN del mes, no sobre lo ganado.
    const c = PCFG(), us = usDe(opc), f = c.adicional;
    const pg = perspectivas('Ganado', opc), pn = perspectivas('Perspectiva', opc);
    const d = { gan: pg.porFact, neg: pn.porFact * f, serv: 0, servP: [], aj: 0, concGan: 0, concNeg: 0 };
    if (!us || us.has('Servicios de Concreto')) {
      const oc = Object.assign({}, opc, { us: ['Concreto'] });
      d.concGan = perspectivas('Ganado', oc).pendConcL; d.concNeg = perspectivas('Perspectiva', oc).pendConcL * f;   // siempre en Lempiras
      const conc = d.concGan + d.concNeg;
      d.servP = (c.servPartes || []).map(x => ({ n: x.n || 'Servicio', pct: x.pct, v: vol() ? conc * x.pct / x.precio : conc * x.pct, g: d.concGan * x.pct, ng: d.concNeg * x.pct }));
      d.serv = vol() ? d.servP.reduce((t, x) => t + x.v, 0) : conc * c.servicios;
    }
    // ajustes acordados por unidad (DashboardAjustes.gs): ya vienen calculados del servidor, sin el factor; sin filtro de planta
    if (!hayPlanta() && !(opc && opc.planta)) {
      const ks = new Set(opc && opc.meses || X.mesesVal.map(m => m.k)), as = asesoresSel();
      (D.ajustes || []).forEach(a => {
        if (!ks.has(a.mes) || avance(a.mes) >= 1) return;
        if (us && !us.has(a.unidad)) return;
        if (as && !as.has(a.asesor)) return;
        if (opc && opc.asesor && a.asesor !== opc.asesor) return;
        d.aj += vol() ? a.vol : a.lps;
      });
    }
    return d;
  }
  /* Proyección fija de diciembre 2026 (Gerencia Comercial, DashboardProyFija.gs): reemplaza la fórmula en ese mes mientras no cierre. */
  const PF = () => (D && D.proyFija && D.proyFija.filas) ? D.proyFija : null;
  function mesFijo(k, opc) { const p = PF(), m = X.ms[k]; return !!(p && p.meses.indexOf(k) >= 0 && m && !m.cerrado && !hayPlanta() && !(opc && opc.planta)); }
  const hayFijo = ks => (ks || X.mesesVal.map(m => m.k)).some(k => mesFijo(k));
  /** Proyección fija por asesor × unidad, nunca menor que lo ya facturado en esa misma celda (Diego, 07/12/2026). */
  function proyFija(opc, ks) {
    const p = PF(), set = new Set(ks), as = asesoresSel(), us = usDe(opc), i = vol() ? 3 : 4, j = vol() ? 5 : 4, g = {};
    const ok = (u, a) => (!us || us.has(u)) && (!as || as.has(a)) && (!opc || !opc.asesor || a === opc.asesor);
    const celda = k => g[k] || (g[k] = { p: 0, f: 0 });
    p.filas.forEach(f => { if (set.has(f[0]) && ok(f[1], f[2])) celda(f[1] + '|' + f[2]).p += f[i]; });
    D.fact.forEach(f => { if (set.has(f[0]) && ok(f[1], f[3])) celda(f[1] + '|' + f[3]).f += f[j]; });
    let t = 0; Object.keys(g).forEach(k => { t += Math.max(g[k].p, g[k].f); });
    return t;
  }
  /** Proyección de cierre de unos meses: facturado + ganado pendiente × (1 + adicional) + servicios (la fija de dic-2026 quedó apagada). */
  function proyDe(opc, ks) {
    const fj = ks.filter(k => mesFijo(k, opc)), ot = ks.filter(k => !mesFijo(k, opc));
    let p = fj.length ? proyFija(opc, fj) : 0;
    if (ot.length) { const o = Object.assign({}, opc, { meses: ot }); p += facturado(o) + adicionales(o); }
    return p;
  }
  /** Una fila de la tabla de unidades (o de ranking, plantas…). meta ya viene calculada. */
  function fila(opc, meta, ksMeta) {
    const fa = facturado(opc), pg = perspectivas('Ganado', opc), ne = perspectivas('Perspectiva', opc);
    const faM = ksMeta && ksMeta.length ? facturado(Object.assign({}, opc, { meses: ksMeta })) : 0;
    const pgM = ksMeta && ksMeta.length ? perspectivas('Ganado', Object.assign({}, opc, { meses: ksMeta })) : { porFact: 0 };
    const neM = ksMeta && ksMeta.length ? perspectivas('Perspectiva', Object.assign({}, opc, { meses: ksMeta })) : { prob: 0 };
    const ritmo = ritmoDe(ksMeta && ksMeta.length ? ksMeta : X.mesesVal.map(m => m.k));
    const m = meta === null || meta === undefined ? null : meta;
    return { fact: fa, meta: m, ganado: pg.total, porFact: pg.porFact, nGanado: pg.n, nego: ne.total, nNego: ne.n, negoProb: ne.prob, proy: proyDe(opc, opc && opc.meses || X.mesesVal.map(m => m.k)), proyM: ksMeta && ksMeta.length ? proyDe(opc, ksMeta) : 0, cumpl: m > 0 ? faM / m : null, estatus: estatus(faM, m, ritmo), ritmo: ritmo, factMeta: faM };
  }
  function calcular() {
    const ksAll = X.mesesVal.map(m => m.k), ksMeta = mesesConMeta();
    const R = { ksAll: ksAll, ksMeta: ksMeta, ritmo: ritmoDe(ksAll), ritmoMeta: ritmoDe(ksMeta), pendientes: X.mesesVal.filter(m => X.pend.has(m.k)).map(m => m.k) };
    // unidades
    R.unidades = {};
    D.unidades.forEach(u => {
      const mt = u === 'Otros / sin meta' ? null : metaUnidad(u, ksMeta);
      R.unidades[u] = fila({ us: [u] }, mt ? (vol() ? mt.cant : mt.lps) : null, ksMeta);
      R.unidades[u].um = UM[u] || '';
    });
    R.total = fila(null, (() => { if (vol()) return null; return metaTotal(ksMeta); })(), ksMeta);
    // asesores
    const as = asesoresSel();
    R.asesores = D.asesores.filter(a => !a.oficina && (!as || as.has(a.nombre))).map(a => {
      const mt = metaAsesor(a.nombre, ksMeta);
      const f = fila({ asesor: a.nombre }, vol() ? (mt && est.unidad ? mt.cant : null) : (mt ? mt.lps : null), ksMeta);
      f.nombre = a.nombre; f.zona = a.zona; return f;
    });
    if (vol() && est.unidad) R.asesores.forEach(a => { /* el volumen del asesor se muestra solo de la unidad elegida */ });
    R.asesores.sort((x, y) => (y.fact - x.fact) || x.nombre.localeCompare(y.nombre, 'es'));
    const ofi = D.asesores.filter(a => a.oficina && a.nombre === OFICINAS)[0], ico = D.asesores.filter(a => a.nombre === INTERCO)[0];
    R.oficinas = ofi && (!as || as.has(OFICINAS)) && !est.zona ? Object.assign(fila({ asesor: OFICINAS }, null, ksMeta), { nombre: OFICINAS }) : null;
    R.interco = ico && (!as || as.has(INTERCO)) && !est.zona ? Object.assign(fila({ asesor: INTERCO }, null, ksMeta), { nombre: INTERCO }) : null;
    // plantas (ignora el filtro de planta para poder compararlas; las seleccionadas se resaltan)
    const guardar = est.plantas; est.plantas = [];
    const F0 = filtros();
    const porPl = {};
    const usP = usDe(null), mv = new Set(X.mesesVal.map(m => m.k));
    D.fact.forEach(f => { if (mv.has(f[0]) && (!usP || usP.has(f[1])) && F0.fact(f)) { const k = plKey(f[2], f[1]); porPl[k] = (porPl[k] || 0) + f[vol() ? 5 : 4]; } });
    const metasPl = {};
    D.metas.filas.forEach(f => { if (ksMeta.indexOf(f[0]) >= 0 && f[2]) { const k = plKey(f[2], f[1]); metasPl[k] = (metasPl[k] || 0) + (vol() ? 0 : f[3]); } });
    est.plantas = guardar;
    R.plantas = Object.keys(porPl).map(n => ({ n: n, fact: porPl[n], meta: metasPl[n] && !hayPersona() && !vol() ? metasPl[n] : null, g: /^PREF:/.test(n) ? 'prefabricados' : (D.plantas.filter(p => p.n === n)[0] || {}).g || 'otros' }))
      .sort((a, b) => b.fact - a.fact);
    // perspectivas por estado
    R.ganado = perspectivas('Ganado'); R.nego = perspectivas('Perspectiva');
    return R;
  }

  /* ===================== Pantallas de estado ===================== */
  function esqueleto() {
    raiz.innerHTML = `<div class="dash-raiz">
      <div class="dash-barra dash-esq"><span></span><span></span><span></span></div>
      <div class="dash-cargando mv-card"><span class="mv-giro"></span> <span class="dash-progreso">Cargando el Dashboard…</span></div>
      <div class="dash-kpis">${'<div class="mv-card dash-kpi dash-esq"><span></span><span></span></div>'.repeat(5)}</div>
      <div class="mv-card dash-esq dash-esq-alto"></div></div>`;
  }
  function pantallaSinAcceso(msg) {
    raiz.innerHTML = `<div class="dash-raiz"><div class="mv-card dash-vacio">
      <div class="dash-vacio-ic">${IC.alerta}</div><h2>Sin acceso al Dashboard</h2>
      <p>${esc(msg || 'El Dashboard es solo para dirección y gerencia.')}</p>
      <p class="dash-nota">Si cree que debería verlo, escriba a Diego España.</p></div></div>`;
  }
  /** Veredicto NO-GO: los datos no pasaron la validación; el servidor no manda ninguna cifra y aquí se dice qué hay que corregir. */
  function pantallaNoGo(d) {
    const lista = (d.calidad || []).map(c => `<li><b>${esc(c.validacion || '')}</b>${c.detalle ? `<span>${esc(c.detalle)}</span>` : ''}</li>`).join('');
    raiz.innerHTML = `<div class="dash-raiz"><div class="mv-card dash-vacio dash-nogo">
      <div class="dash-vacio-ic bad">${IC.alerta}</div><h2>El Dashboard no se puede mostrar ahora</h2>
      <p>${esc(d.motivo || 'Los datos no pasaron la validación de calidad.')}</p>
      ${lista ? `<ul class="dash-nogo-l">${lista}</ul>` : ''}
      <p class="dash-nota">No se muestra ninguna cifra hasta que los datos pasen la validación. Intente de nuevo en unos minutos.</p>
      <button class="mv-btn primario" type="button" data-acc="reintentar">Reintentar</button></div></div>`;
  }
  function pantallaError(e) {
    const demo = C.demo ? '<p class="dash-nota">Modo de prueba: el Dashboard necesita el servidor (falta la dirección en config.js).</p>' : '';
    raiz.innerHTML = `<div class="dash-raiz"><div class="mv-card dash-vacio">
      <div class="dash-vacio-ic bad">${IC.alerta}</div><h2>No se pudo cargar el Dashboard</h2>
      <p>${esc((e && e.message) || 'Ocurrió un error.')}</p>${demo}
      <button class="mv-btn primario" type="button" data-acc="reintentar">Reintentar</button></div></div>`;
  }

  /* ===================== Piezas ===================== */
  const cab = (titulo, sub, der) => `<header class="dash-cab"><div class="dash-cab-t"><h2>${titulo}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${der ? `<div class="dash-cab-a">${der}</div>` : ''}</header>`;
  const seg = (acc, items, actual, etiqueta) => `<div class="dash-seg" role="group"${etiqueta ? ` aria-label="${esc(etiqueta)}"` : ''}>${items.map(i =>
    `<button type="button" data-acc="${acc}" data-v="${esc(i.v)}" aria-pressed="${i.v === actual}">${esc(i.n)}</button>`).join('')}</div>`;
  const rangoTxt = () => est.desde === est.hasta ? mesTxt(est.desde) : mesTxt(est.desde) + ' – ' + mesTxt(est.hasta);
  const pendTxt = ks => { if (!ks.length) return ''; const a = ks[0], b = ks[ks.length - 1]; return ks.length === 1 ? mesCorto(a) : mesCorto(a) + '–' + mesCorto(b); };
  const todosCerrados = () => X.mesesVal.length > 0 && X.mesesVal.every(m => m.cerrado);

  /** Barra de una fila: fondo = meta, naranja = facturado, naranja claro = ganado por facturar, línea negra = ritmo esperado. */
  function barra(f) {
    const meta = f.meta > 0 ? f.meta : 0, fa = Math.max(0, f.fact), pf = Math.max(0, f.porFact), tot = fa + pf;
    const esc_ = meta ? Math.max(meta, Math.min(tot, meta * 1.25)) : (tot || 1);
    const p = v => Math.max(0, Math.min(100, v / esc_ * 100));
    const pfa = p(fa), pgo = Math.min(p(pf), 100 - pfa), corta = meta && tot > meta * 1.25;
    const rit = meta && f.ritmo ? p(f.ritmo * meta) : null;
    return `<div class="dash-bar${meta ? '' : ' sin-meta'}" aria-hidden="true">${meta ? `<i class="m" style="width:${p(meta)}%"></i>` : ''}<i class="f" style="width:${pfa}%"></i><i class="g" style="left:${pfa}%;width:${pgo}%"></i>${rit !== null ? `<i class="r" style="left:${rit}%"></i>` : ''}${corta ? '<i class="cut"></i>' : ''}</div>`;
  }
  const celdaMeta = f => f.meta === null ? (X.mesesVal.length && !mesesConMeta().length ? '<span class="dash-pend">Pendiente de cargar</span>' : '—') : `<span title="${esc(fvFull(f.meta))}">${fv(f.meta, f.um)}</span>`;

  /* ===================== Barra de filtros ===================== */
  function nFiltrosActivos() {
    const r = rangoRapido('mes', D.rango.mesActual, D.rango.minimo);
    return (est.desde === r.desde && est.hasta === r.hasta ? 0 : 1) + (est.plantas.length ? 1 : 0) + (est.zona ? 1 : 0) + (est.asesores.length ? 1 : 0) + (est.vista === 'V' ? 1 : 0);
  }
  function opcionesMes(sel, desde, hasta) {
    return mesesEntre(desde, hasta).map(k => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(mesTxt(k))}</option>`).join('');
  }
  function gruposPlantas() {
    const o = {}; D.plantas.forEach(p => { (o[p.g] = o[p.g] || []).push(p.n); });
    o.prefabricados = (o.prefabricados || []).concat(PREF_PL.map(p => 'PREF:' + p).filter(k => (o.prefabricados || []).indexOf(k) < 0));
    return ['concreto', 'bloques', 'prefabricados', 'trituración', 'otros'].filter(g => o[g]).map(g => ({ g: g, t: NEG_TXT[g] || g, ps: o[g].sort((a, b) => a.localeCompare(b, 'es')) }));
  }
  function popPlantas() {
    return gruposPlantas().map(g => `<div class="dash-pg"><b>${esc(g.t)}</b>${g.ps.map(n => `<label><input type="checkbox" data-pl="${esc(n)}"${est.plantas.indexOf(n) >= 0 ? ' checked' : ''}> ${esc(/^PREF:/.test(n) ? (n.slice(5) === 'TEGUCIGALPA' ? 'Tegucigalpa' : 'San Pedro Sula') : n)}</label>`).join('')}</div>`).join('');
  }
  function popAsesores() {
    const lista = D.asesores.filter(a => !a.oficina && (!est.zona || zonaClave(a.zona) === est.zona)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const ofi = D.asesores.some(a => a.oficina);
    return `<div class="dash-pg">${lista.map(a => `<label><input type="checkbox" data-as="${esc(a.nombre)}"${est.asesores.indexOf(a.nombre) >= 0 ? ' checked' : ''}> ${esc(a.nombre)}${zonaCorta(a.zona) ? ` <small>${zonaCorta(a.zona)}</small>` : ''}</label>`).join('')}</div>
      ${ofi ? `<div class="dash-pg sep">${D.asesores.filter(a => a.oficina).map(a => `<label><input type="checkbox" data-as="${esc(a.nombre)}"${est.asesores.indexOf(a.nombre) >= 0 ? ' checked' : ''}> ${esc(a.nombre)}</label>`).join('')}</div>` : ''}`;
  }
  const resumenSel = (lista, todos, unidad) => !lista.length ? todos : lista.length === 1 ? esc(lista[0]) : lista.length + ' ' + unidad;
  function barraFiltros() {
    const f = P.fuente || {}, m = D.meta || {};
    const act = nFiltrosActivos();
    const puede = C.rol === 'editor' && !(C.usuario && C.usuario.soloLectura);
    const rapidos = [['mes', 'Este mes'], ['ant', 'Mes anterior'], ['tres', 'Últimos 3 meses'], ['anio', 'Año ' + D.rango.mesActual.slice(0, 4)]];
    const max = D.rango.maximo || est.hasta, min = D.rango.minimo || '2026-01';
    const unid = vol() ? `<div class="dash-unids" role="group" aria-label="Unidad de negocio">${UNIDADES_VOL().map(u => `<button type="button" class="dash-chip" data-acc="unidad" data-v="${esc(u)}" aria-pressed="${u === est.unidad}">${esc(nomU(u))} <small>${esc(UM[u])}</small></button>`).join('')}</div>` : '';
    return `<section class="mv-card dash-fb" aria-label="Filtros">
      <div class="dash-fb-top">
        <button type="button" class="mv-btn dash-fbtn" data-acc="filtros" aria-expanded="${est.filtrosAbiertos}">${IC.filtro}<span>Filtros</span>${act ? `<b class="dash-n">${act}</b>` : ''}</button>
        <span class="dash-fb-r">${esc(rangoTxt())}</span>
        ${estadoCorte()}
        ${puede ? `<button type="button" class="mv-btn dash-act" data-acc="actualizar" title="Volver a leer SAP y Proyectos ahora">${IC.actualizar}<span>Actualizar</span></button>` : ''}
      </div>
      <div class="dash-fb-cuerpo${est.filtrosAbiertos ? ' abierta' : ''}">
        <div class="dash-fc dash-fc-meses"><span class="dash-fl">Período</span>
          <div class="dash-meses"><select class="mv-input" data-f="desde" aria-label="Desde">${opcionesMes(est.desde, min, max)}</select><span>a</span><select class="mv-input" data-f="hasta" aria-label="Hasta">${opcionesMes(est.hasta, min, max)}</select></div>
          <div class="dash-rap">${rapidos.map(r => `<button type="button" class="dash-chip" data-acc="rapido" data-v="${r[0]}" aria-pressed="${est.preset === r[0]}">${esc(r[1])}</button>`).join('')}</div></div>
        ${D.yo ? `<div class="dash-fc"><span class="dash-fl">Asesor</span><span class="dash-yo">${esc(D.yo)}</span></div>` : `<div class="dash-fc"><span class="dash-fl">Planta</span>
          <button type="button" class="mv-input dash-sel" data-acc="pop" data-v="planta" aria-expanded="${est.pop === 'planta'}">${resumenSel(est.plantas.map(plNom), 'Todas las plantas', 'plantas')}</button>
          <div class="dash-pop"${est.pop === 'planta' ? '' : ' hidden'}>${popPlantas()}<button type="button" class="dash-lnk" data-acc="limpiar-pl">Quitar selección</button></div></div>
        <div class="dash-fc"><span class="dash-fl">Zona</span>${seg('zona', [{ v: '', n: 'Todas' }, { v: 'norte', n: 'Norte' }, { v: 'centrosur', n: 'Centro Sur' }], est.zona, 'Zona')}</div>
        <div class="dash-fc"><span class="dash-fl">Asesor</span>
          <button type="button" class="mv-input dash-sel" data-acc="pop" data-v="asesor" aria-expanded="${est.pop === 'asesor'}">${resumenSel(est.asesores, 'Todos los asesores', 'asesores')}</button>
          <div class="dash-pop"${est.pop === 'asesor' ? '' : ' hidden'}>${popAsesores()}<button type="button" class="dash-lnk" data-acc="limpiar-as">Quitar selección</button></div></div>`}
        <div class="dash-fc"><span class="dash-fl">Vista</span>${seg('vista', [{ v: 'L', n: 'Lempiras' }, { v: 'V', n: 'Volumen' }], est.vista, 'Vista')}</div>
        <div class="dash-fc dash-fc-lim"><button type="button" class="dash-lnk" data-acc="limpiar"${act || est.preset !== 'mes' ? '' : ' disabled'}>Limpiar filtros</button></div>
      </div>${unid}</section>`;
  }
  const UNIDADES_VOL = () => D.unidades.filter(u => UM[u]);
  function estadoCorte() {
    const f = P.fuente || {}, m = D.meta || {};
    const fFact = m.corte_facturado_txt || (m.corte_facturado ? fecha(m.corte_facturado) : '');
    const fCuadro = m.fecha_cuadro_txt || (m.fecha_cuadro ? fecha(m.fecha_cuadro) : '');
    const fechas = [fFact ? 'Facturado al ' + fFact : '', fCuadro ? 'Perspectivas al ' + fCuadro : ''].filter(Boolean).join(' · ') || ('Corte: ' + fecha(f.corte || m.generado));
    const atraso = diasDesde(m.corte_facturado);
    if (f.origen === 'respaldo') return `<span class="dash-corte aviso" title="${esc(f.aviso || '')} ${esc(fechas)}">${IC.alerta}<span>Copia guardada del ${esc(fecha(f.leido))}: no se pudo actualizar desde SAP</span></span>`;
    if (atraso > 3 && X.mesesVal.some(k => !k.cerrado)) return `<span class="dash-corte aviso" title="${esc(fechas)}">${IC.alerta}<span>Facturación sin actualizar desde hace ${atraso} días</span></span>`;
    const lect = f.aviso ? `<span class="dash-corte aviso" title="${esc(f.aviso)}">${IC.alerta}<span>Metas o precios de respaldo</span></span>` : '';
    return `<span class="dash-corte" title="${esc(m.ultimaConsultaSAP ? 'Última consulta a SAP: ' + String(m.ultimaConsultaSAP).slice(0, 16).replace('T', ' ') : '')}">${IC.reloj}<span>${esc(fechas)}</span></span>${lect}`;
  }

  /* ===================== KPIs ===================== */
  function kpi(titulo, valor, sub, extra, cls, info) {
    return `<div class="mv-card dash-kpi ${cls || ''}"><span class="dash-kpi-t">${titulo}${info ? infoI(info) : ''}</span><b class="dash-kpi-v">${valor}</b>${extra || ''}<span class="dash-kpi-s">${sub || ''}</span></div>`;
  }
  function seccionKpis(R) {
    const t = R.total, cerrado = todosCerrados(), um = vol() ? ' · ' + esc(nomU(est.unidad)) : '';
    const fu = vol() ? R.unidades[est.unidad] : t;                           // en volumen, todo es de la unidad elegida
    const sinMeta = fu.meta === null, pendiente = !mesesConMeta().length;
    const c = claseEst(fu.estatus), cumpl = fu.cumpl;
    const av = num(cumpl) ? `<div class="dash-av ${c}" aria-hidden="true"><i style="width:${Math.min(100, cumpl * 100)}%"></i>${R.ritmoMeta ? `<em style="left:${Math.min(100, R.ritmoMeta * 100)}%" title="Ritmo esperado"></em>` : ''}</div>` : '';
    const metaTxt = sinMeta ? (pendiente ? '<span class="dash-pend">Pendiente de cargar</span>' : '—') : `<span title="${esc(fvFull(fu.meta))}">${fv(fu.meta)}</span>`;
    const pendLinea = R.pendientes.length && !pendiente ? `Meta de ${pendTxt(R.pendientes)} pendiente de cargar` : '';
    const corte = D.meta && D.meta.corte_facturado_txt ? 'Facturado al ' + D.meta.corte_facturado_txt : '';
    const g = R.ganado;
    const nGan = g.n === 1 ? '1 proyecto ganado' : nf(g.n) + ' proyectos ganados';
    const pro = fu.proy;
    return `<section class="dash-kpis" aria-label="Indicadores">
      ${kpi('Cumplimiento' + um, num(cumpl) ? fp(cumpl) : '—', num(cumpl) ? 'Ritmo esperado: ' + fp(R.ritmoMeta) : (pendiente ? 'Meta pendiente de cargar' : 'Sin meta para este filtro'), chipEst(fu.estatus) + av, 'dash-kpi-cumpl ' + c,
        'Cumplimiento = facturado ÷ meta, solo de los meses que ya tienen meta cargada. El estatus compara el cumplimiento con el ritmo esperado: ' + fp(D.umbrales.en_ritmo) + ' o más del ritmo = En ritmo, ' + fp(D.umbrales.en_riesgo) + ' o más = En riesgo.')}
      ${kpi('Meta', metaTxt, pendLinea || (vol() ? 'Cantidad del Forecast Comercial' : 'Forecast Comercial'))}
      ${kpi('Facturado real', tv(fu.fact), corte || 'Reporte de ventas SAP')}
      ${kpiPersp(fu, R, cerrado,
        'Solo lo ganado que falta por facturar (Diego, 17/12/2026): el volumen del mes de los proyectos en estado Ganado de MarketView, valorado a precio promedio de la zona, menos lo que SAP ya le facturó a su cliente. Lo ya facturado está en «Facturado real», así que Facturado real + esta caja no se suman dos veces. Ganado total del mes (facturado y pendiente): ' + fv(vol() ? fu.ganado : g.total) + ' (' + nGan + '). Debajo: lo que está en negociación × ' + pctTxt(PCFG().adicional) + ' (factor de conversión). Toque cualquiera de las dos cifras para ver su detalle abajo.')}
      ${hayFijo() ? kpi('Proyección de cierre', tv(pro), 'Proyección de Gerencia Comercial al ' + esc(D.proyFija.fecha_txt), '', '',
        'Solo en diciembre: proyección fija de Gerencia Comercial (Excel de Daniel Cárcamo del ' + D.proyFija.fecha_txt + '): volumen proyectado por asesor y unidad × precio promedio de la zona del Forecast. No se le suma lo facturado ni las perspectivas, pero nunca queda por debajo de lo ya facturado en cada asesor y unidad. Servicios adicionales = 7 % del concreto proyectado. Con filtro de planta se usa la fórmula normal.')
        : kpi('Proyección de cierre', tv(pro), cerrado ? 'Mes cerrado: facturado final' : formulaProy(fu, pro), '', '',
        'Proyección = facturado real + ganado pendiente de facturar + lo que está en negociación en el mes × ' + pctTxt(PCFG().adicional) + ' (factor de conversión) + servicios adicionales (' + pctTxt(PCFG().servicios) + ' del concreto de ambos) + ajustes acordados. Ganado pendiente: el volumen del mes de cada proyecto Ganado de Mis proyectos (volumen × precio promedio de la zona) menos lo que SAP ya le facturó a su cliente; el cliente se cruza por el «Cliente SAP» vinculado o por el nombre. El ' + pctTxt(PCFG().adicional) + ' es el factor de conversión: la parte de lo que está en negociación que se espera ganar y facturar en el mes. Lo ganado pendiente se suma completo, una sola vez. El detalle línea por línea está en «Ganado pendiente y negociación», más abajo. En un mes cerrado la proyección es el facturado.')}
    </section>`;
  }

  /** Caja de perspectivas: ganado pendiente y, debajo, negociación × factor. Cada cifra lleva a su pestaña de la lista de abajo. */
  function kpiPersp(fu, R, cerrado, info) {
    const d = adicionalesDet(vol() ? { us: [est.unidad] } : {}), f = PCFG().adicional;
    return `<div class="mv-card dash-kpi dash-kpi-persp ${cerrado ? 'gris' : ''}"><span class="dash-kpi-t">Perspectivas ganadas pendientes${infoI(info)}</span>
      <button type="button" class="dash-kpi-ir" data-acc="ir-estado" data-v="Ganado" title="Ver el detalle de lo ganado pendiente"><b class="dash-kpi-v">${tv(fu.porFact)}</b></button>
      <button type="button" class="dash-kpi-ir dash-kpi-neg" data-acc="ir-estado" data-v="Perspectiva" title="Ver el detalle de lo que está en negociación"><b>+ ${tv(d.neg)}</b><span>${pctTxt(f)} de la negociación</span></button></div>`;
  }
  /** «A + B + C + D + E = total» de la proyección de cierre; los valores, en la «i». */
  function formulaProy(fu, pro) {
    const d = adicionalesDet(vol() ? { us: [est.unidad] } : {}), f = PCFG().adicional;
    const partes = [['A', 'Facturado', fu.fact], ['B', 'Ganado pendiente', d.gan], ['C', pctTxt(f) + ' negociación', d.neg], ['D', 'Servicios', d.serv]].concat(d.aj ? [['E', 'Ajustes', d.aj]] : []);
    return `<span class="dash-form">${partes.map(x => `<abbr title="${esc(x[1] + ': ' + fvFull(x[2]))}">${x[0]}</abbr>`).join(' + ')} = ${tv(pro)}</span>
      <span class="dash-form-l">${partes.map(x => `<b>${x[0]}</b> ${esc(x[1])} ${fv(x[2])}`).join(' · ')}</span>`;
  }

  /* ===================== Unidades de negocio ===================== */
  function sumarFilas(filas, um) {
    const s = { fact: 0, porFact: 0, ganado: 0, nego: 0, negoProb: 0, factMeta: 0, proy: 0, proyM: 0, meta: null, um: um, ritmo: filas[0] ? filas[0].ritmo : 0 };
    filas.forEach(f => { s.fact += f.fact; s.porFact += f.porFact; s.ganado += f.ganado; s.nego += f.nego; s.negoProb += f.negoProb || 0; s.factMeta += f.factMeta; s.proyM += f.proyM; if (f.meta !== null) s.meta = (s.meta || 0) + f.meta; });
    s.proy = 0; filas.forEach(f => { s.proy += f.proy; });
    s.cumpl = s.meta > 0 ? s.factMeta / s.meta : null;
    s.estatus = estatus(s.factMeta, s.meta, s.ritmo);
    return s;
  }
  function filaUnidad(nombre, f, cls) {
    const sub = f.meta > 0 && num(f.proyM) ? fp(f.proyM / f.meta) + ' de la meta' : '';
    return `<div class="dash-r ${cls || ''}" role="row"${!cls || cls === 'tot' ? ` data-acc="unidad-fila" data-v="${esc(nombre)}" title="Toque para ver el detalle de lo facturado"` : ''}>
      <div class="c-n" role="rowheader">${esc(nomU(nombre))}${UM[nombre] && !cls ? `<small>${UM[nombre]}</small>` : ''}${!cls || cls === 'tot' ? '<i class="dash-mas" aria-hidden="true">▸</i>' : ''}</div>
      <div class="c-b">${barra(f)}</div>
      <div class="c-m" data-l="Meta">${celdaMeta(f)}</div>
      <div class="c-f" data-l="Facturado" title="${esc(fvFull(f.fact, f.um))}">${fv(f.fact, f.um)}</div>
      <div class="c-c" data-l="Cumpl.">${num(f.cumpl) ? fp(f.cumpl) : '—'}</div>
      <div class="c-g" data-l="Ganado por facturar" title="${esc(fvFull(f.porFact, f.um))}">${fv(f.porFact, f.um)}</div>
      <div class="c-p" data-l="Proyección"><span title="${esc(fvFull(f.proy, f.um))}">${fv(f.proy, f.um)}</span>${sub ? `<small>${sub}</small>` : ''}</div>
      <div class="c-e" data-l="Estatus">${chipEst(f.estatus)}</div></div>`;
  }
  function seccionUnidades(R) {
    const filasU = R.unidades;
    const cuerpo = [];
    GRUPOS.forEach(g => {
      const fs = g.us.filter(u => filasU[u]);
      if (!fs.length) return;
      const items = fs.map(u => filaUnidad(u, filasU[u]));
      let sub = '';
      if (g.sub && fs.length > 1) {
        const ums = [...new Set(fs.map(u => UM[u]))];
        if (!vol() || ums.length === 1) sub = filaUnidad(g.sub, sumarFilas(fs.map(u => filasU[u]), ums[0]), 'sub');
        else sub = `<div class="dash-r sub" role="row"><div class="c-n" role="rowheader">${esc(g.sub)}</div><div class="c-b"></div><div class="c-m">—</div><div class="c-f">—</div><div class="c-c">—</div><div class="c-g">—</div><div class="c-p">—</div><div class="c-e"></div></div>`;
      }
      cuerpo.push(`<div class="dash-grp" role="rowgroup"><div class="dash-gh">${esc(g.t)}</div>${items.join('')}${sub}</div>`);
    });
    const otros = filasU['Otros / sin meta'];
    if (otros && (otros.fact || otros.ganado)) cuerpo.push(`<div class="dash-grp gris" role="rowgroup"><div class="dash-gh">OTROS</div>${filaUnidad('Otros / sin meta', otros)}</div>`);
    const tot = vol() ? '' : filaUnidad('TOTAL', R.total, 'tot');
    const ritmoTxt = X.mesesVal.length ? (todosCerrados() ? 'Mes cerrado: ritmo esperado 100 %' : (() => { const m = X.mesesVal.filter(x => !x.cerrado && !x.futuro).pop(); return m && m.ritmo_al ? 'Ritmo esperado al ' + fechaCorta(m.ritmo_al) + ': ' + fp(R.ritmo) : 'Ritmo esperado: ' + fp(R.ritmo); })()) : '';
    const sinMeta = R.pendientes.length && R.ksMeta.length ? `<p class="dash-nota">Meta de ${esc(pendTxt(R.pendientes))} pendiente de cargar; el cumplimiento y el estatus usan solo los meses con meta.</p>` : '';
    return `<section class="mv-card dash-sec dash-un" aria-label="Unidades de negocio">
      ${cab('Unidades de negocio', esc(ritmoTxt) + (ritmoTxt ? ' · ' : '') + (hayFijo() ? 'Proyección de diciembre: la de Gerencia Comercial (' + esc(D.proyFija.fecha_txt) + ')' : 'Proyección = facturado + ganado pendiente + ' + pctTxt(PCFG().adicional) + ' de la negociación + servicios') + ' · toque una unidad para ver el detalle' + infoI('Ganado por facturar = lo ganado del mes que SAP todavía no le factura al cliente (cruce por cliente). La proyección le suma el ' + pctTxt(PCFG().adicional) + ' de lo que está en negociación (factor de conversión) y los servicios adicionales (' + pctTxt(PCFG().servicios) + ' del concreto). En un mes cerrado la proyección es el facturado. Ritmo esperado = horas hábiles transcurridas ÷ horas hábiles del mes (lunes a viernes 9 h, sábado 4 h, domingo 0). Estatus: cumplimiento ÷ ritmo esperado (100 % o más En ritmo; 85 % o más En riesgo).') + (vol() ? ' · Volumen' : ''))}
      <div class="dash-leyenda" aria-hidden="true"><span><i class="lf"></i>Facturado</span><span><i class="lg"></i>Ganado por facturar</span><span><i class="lr"></i>Ritmo esperado</span><span><i class="lm"></i>Meta</span></div>
      <div class="dash-tbl" role="table" aria-label="Unidades de negocio">
        <div class="dash-r dash-rh" role="row"><div class="c-n" role="columnheader">Unidad</div><div class="c-b" role="columnheader">Avance</div><div class="c-m" role="columnheader">Meta</div><div class="c-f" role="columnheader">Facturado</div><div class="c-c" role="columnheader">Cumpl.</div><div class="c-g" role="columnheader">Ganado por facturar</div><div class="c-p" role="columnheader">Proyección</div><div class="c-e" role="columnheader">Estatus</div></div>
        ${cuerpo.join('')}${tot ? `<div class="dash-grp tot" role="rowgroup">${tot}</div>` : ''}</div>${sinMeta}
      ${vol() ? '<p class="dash-nota">En volumen cada unidad se mide en su propia unidad de medida; los subtotales solo se suman cuando coinciden.</p>' : ''}</section>`;
  }

  /* ===================== Gráfico: facturación acumulada ===================== */
  let G = null;                                    // datos del gráfico dibujado (para el cursor)
  function serieGrafico() {
    const k = est.mesGraf, m = X.ms[k];
    if (!m || m.pendiente) return null;
    const F = filtros(), us = vol() ? new Set([est.unidad]) : null, i = vol() ? 6 : 5, dias = m.dias;
    const porDia = new Array(dias + 1).fill(0);
    D.diario.forEach(f => { if (f[0] === k && (!us || us.has(f[2])) && F.fact([k, f[2], f[3], f[4]])) porDia[f[1]] += f[i]; });
    const ult = m.cerrado ? dias : (m.corte ? +String(m.corte).slice(8, 10) : 0);
    const acum = []; let t = 0;
    for (let d = 1; d <= ult; d++) { t += porDia[d]; acum.push(t); }
    // meta del mes con los filtros
    let meta = null;
    if (!X.pend.has(k)) {
      if (vol()) { const mt = metaUnidad(est.unidad, [k]); meta = mt ? mt.cant : null; }
      else meta = metaTotal([k]);
    }
    const ritmo = (m.ritmo || []).slice(0, dias);
    // proyección de cierre del mes (solo mes en curso): facturado + ganado por facturar
    let proy = null;
    if (!m.cerrado && !m.futuro && ult > 0 && mesFijo(k)) proy = proyFija({ us: vol() ? [est.unidad] : null }, [k]);
    else if (!m.cerrado && !m.futuro && ult > 0) {
      proy = t + adicionales({ meses: [k], us: vol() ? [est.unidad] : null });
    }
    return { k: k, dias: dias, porDia: porDia, acum: acum, ult: ult, meta: meta, ritmo: ritmo, proy: proy, cerrado: m.cerrado, corte: m.corte };
  }
  function seccionGrafico() {
    const meses = X.mesesVal.filter(m => !m.futuro);
    const sel = `<select class="mv-input dash-mg" data-f="mesGraf" aria-label="Mes del gráfico">${meses.map(m => `<option value="${m.k}"${m.k === est.mesGraf ? ' selected' : ''}>${esc(mesTxt(m.k))}</option>`).join('')}</select>`;
    const tog = `<button type="button" class="mv-btn dash-ver" data-acc="tabla">${est.tabla ? IC.grafico : IC.tabla}<span>${est.tabla ? 'Ver gráfico' : 'Ver como tabla'}</span></button>`;
    const S = serieGrafico();
    let cuerpo, nota = '';
    if (!S) cuerpo = '<p class="dash-nota">No hay datos diarios de este mes.</p>';
    else {
      if (S.meta === null) nota = X.pend.has(S.k) ? 'Meta pendiente de cargar' : 'Sin meta para este filtro';
      cuerpo = est.tabla ? tablaGrafico(S) : '<div class="dash-gw"><div class="dash-g" data-g></div><div class="dash-tip" hidden></div></div>';
    }
    const sub = S ? (S.cerrado ? 'Mes cerrado' : 'Al ' + fechaCorta(S.corte)) + ' · ' + (vol() ? esc(nomU(est.unidad)) : 'Lempiras') : '';
    return `<section class="mv-card dash-sec dash-graf" aria-label="Facturación acumulada">
      ${cab('Facturación acumulada', sub, sel + tog)}
      ${cuerpo}${nota ? `<p class="dash-nota dash-pend-n">${esc(nota)}</p>` : ''}</section>`;
  }
  function tablaGrafico(S) {
    const mt = S.meta, filas = [];
    for (let d = 1; d <= S.ult; d++) {
      const rit = mt !== null && S.ritmo[d - 1] != null ? mt * S.ritmo[d - 1] : null, a = S.acum[d - 1];
      if (!S.porDia[d] && d < S.ult && !(rit !== null && rit !== (S.ritmo[d - 2] != null ? mt * S.ritmo[d - 2] : null))) { /* se muestran todos los días */ }
      filas.push(`<tr><td>${String(d).padStart(2, '0')}/${S.k.slice(5)}</td><td>${tv(S.porDia[d])}</td><td>${tv(a)}</td><td>${rit !== null ? tv(rit) : '—'}</td><td class="${rit !== null && a < rit ? 'neg' : ''}">${rit !== null ? fv(a - rit) : '—'}</td></tr>`);
    }
    return `<div class="dash-tg"><table><thead><tr><th>Día</th><th>Facturado del día</th><th>Acumulado</th><th>Ritmo</th><th>Diferencia</th></tr></thead><tbody>${filas.join('')}</tbody></table></div>`;
  }
  /** Dibuja el SVG con las medidas reales de la tarjeta; los colores salen de variables CSS (el cambio de tema no necesita redibujar). */
  function dibujarGrafico() {
    const cont = raiz && raiz.querySelector('[data-g]');
    if (!cont) { G = null; return; }
    const S = serieGrafico(); if (!S) return;
    const W = Math.max(280, cont.clientWidth || 600), H = W < 480 ? 240 : 290, mI = 8, mD = W < 480 ? 12 : 22, mS = 14, mB = 26;
    const pa = S.acum.length ? S.acum[S.acum.length - 1] : 0;
    const finRit = S.meta;
    const tope = Math.max(S.meta || 0, S.proy || 0, pa, 1) * 1.08;
    const bonito = v => { const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
    const paso = bonito(tope / 4), techo = Math.ceil(tope / paso) * paso;
    const etiq = fv(0) && W; void etiq;
    const abrev = v => vol() ? nf(v) : v >= 1e6 ? 'L ' + nf(v / 1e6, v % 1e6 ? 1 : 0) + ' M' : v >= 1e3 ? 'L ' + nf(v / 1e3) + ' mil' : 'L ' + nf(v);
    const mIz = Math.max(46, abrev(techo).length * 6.4 + 10);
    const x0 = mIz, x1 = W - mD, y0 = H - mB, y1 = mS;
    const X_ = d => x0 + (S.dias <= 1 ? 0 : (d - 1) / (S.dias - 1)) * (x1 - x0), Y_ = v => y0 - Math.max(0, Math.min(techo, v)) / techo * (y0 - y1);
    const ej = [];
    for (let v = 0; v <= techo + 1e-6; v += paso) ej.push(`<line class="gl" x1="${x0}" x2="${x1}" y1="${Y_(v).toFixed(1)}" y2="${Y_(v).toFixed(1)}"/><text class="gt" x="${x0 - 6}" y="${(Y_(v) + 3.5).toFixed(1)}" text-anchor="end">${esc(abrev(v))}</text>`);
    const marcas = []; const cada = S.dias > 28 ? 5 : 4;
    for (let d = 1; d <= S.dias; d++) if (d === 1 || d === S.dias || d % cada === 0) { if (d !== 1 && d !== S.dias && S.dias - d < 2) continue; marcas.push(`<text class="gt" x="${X_(d).toFixed(1)}" y="${H - 8}" text-anchor="middle">${d}</text>`); }
    let linea = '', area = '', fin = '', rit = '', proy = '', etiMeta = '';
    if (S.acum.length) {
      const pts = S.acum.map((v, i) => X_(i + 1).toFixed(1) + ',' + Y_(v).toFixed(1));
      linea = `<polyline class="g-l" points="${pts.join(' ')}"/>`;
      area = `<polygon class="g-a" points="${X_(1).toFixed(1)},${y0} ${pts.join(' ')} ${X_(S.acum.length).toFixed(1)},${y0}"/>`;
      const xl = X_(S.acum.length), yl = Y_(pa), anc = xl > x1 - 120 ? 'end' : 'start', dx = anc === 'end' ? -8 : 8;
      fin = `<circle class="g-p" cx="${xl.toFixed(1)}" cy="${yl.toFixed(1)}" r="4"/><text class="g-e" x="${(xl + dx).toFixed(1)}" y="${(yl + 18).toFixed(1)}" text-anchor="${anc}">${esc(abrev(pa))} · ${esc(fechaCorta(S.corte || S.k + '-' + String(S.dias).padStart(2, '0')))}</text>`;
    }
    if (S.meta !== null && S.ritmo.length) {
      rit = `<polyline class="g-r" points="${S.ritmo.map((r, i) => X_(i + 1).toFixed(1) + ',' + Y_(S.meta * r).toFixed(1)).join(' ')}"/>`;
      etiMeta = `<text class="g-m" x="${x1}" y="${(Y_(S.meta) - 6).toFixed(1)}" text-anchor="end">Meta ${esc(vol() ? nf(S.meta) + ' ' + UM[est.unidad] : 'L ' + nf(S.meta / 1e6, 2) + ' M')}</text>`;
    }
    if (S.proy !== null && S.acum.length && S.proy > pa + 0.5) {
      proy = `<line class="g-y" x1="${X_(S.acum.length).toFixed(1)}" y1="${Y_(pa).toFixed(1)}" x2="${X_(S.dias).toFixed(1)}" y2="${Y_(S.proy).toFixed(1)}"/><circle class="g-yp" cx="${X_(S.dias).toFixed(1)}" cy="${Y_(S.proy).toFixed(1)}" r="3.5"/><text class="g-yt" x="${(X_(S.dias) - 6).toFixed(1)}" y="${(Y_(S.proy) - 9).toFixed(1)}" text-anchor="end">Proyección ${esc(vol() ? nf(S.proy) + ' ' + UM[est.unidad] : 'L ' + nf(S.proy / 1e6, 1) + ' M')}</text>`;
    }
    cont.innerHTML = `<svg class="dash-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Facturación acumulada de ${esc(mesTxt(S.k))}: ${esc(fvFull(pa))}">${ej.join('')}${marcas.join('')}${area}${rit}${linea}${proy}${fin}${etiMeta}<line class="g-v" x1="0" x2="0" y1="${y1}" y2="${y0}" hidden/><circle class="g-vp" r="4" hidden/><rect class="g-sens" x="${x0}" y="${y1}" width="${x1 - x0}" height="${y0 - y1}" fill="transparent"/></svg>`;
    G = { S: S, x0: x0, x1: x1, y0: y0, y1: y1, W: W, X_: X_, Y_: Y_ };
  }
  function moverCursor(ev) {
    if (!G || !raiz) return;
    const svg = raiz.querySelector('.dash-svg'), tip = raiz.querySelector('.dash-tip'); if (!svg || !tip) return;
    const r = svg.getBoundingClientRect(), p = ev.touches ? ev.touches[0] : ev, px = (p.clientX - r.left) * (G.W / r.width);
    const S = G.S; let d = Math.round(1 + (px - G.x0) / (G.x1 - G.x0) * (S.dias - 1)); d = Math.max(1, Math.min(S.dias, d));
    const lin = svg.querySelector('.g-v'), pun = svg.querySelector('.g-vp');
    const a = d <= S.acum.length ? S.acum[d - 1] : null, rit = S.meta !== null && S.ritmo[d - 1] != null ? S.meta * S.ritmo[d - 1] : null;
    const x = G.X_(d);
    lin.setAttribute('x1', x); lin.setAttribute('x2', x); lin.removeAttribute('hidden');
    if (a !== null) { pun.setAttribute('cx', x); pun.setAttribute('cy', G.Y_(a)); pun.removeAttribute('hidden'); } else pun.setAttribute('hidden', '');
    const dif = a !== null && rit !== null ? a - rit : null;
    tip.innerHTML = `<b>${String(d).padStart(2, '0')}/${S.k.slice(5)}/${S.k.slice(0, 4)}</b>
      ${a !== null ? `<span>Acumulado <em>${esc(fvFull(a))}</em></span>` : '<span>Sin facturación registrada</span>'}
      ${rit !== null ? `<span>Ritmo <em>${esc(fvFull(rit))}</em></span>` : ''}
      ${dif !== null ? `<span>Diferencia <em class="${dif < 0 ? 'neg' : ''}">${esc(fvFull(dif))}</em></span>` : ''}`;
    tip.hidden = false;
    const gw = tip.parentNode.getBoundingClientRect(), xpx = x * (r.width / G.W) + (r.left - gw.left), w = tip.offsetWidth;
    tip.style.left = Math.max(4, Math.min(gw.width - w - 4, xpx + 12 > gw.width - w ? xpx - w - 12 : xpx + 12)) + 'px';
    tip.style.top = '8px';
  }
  function ocultarCursor() {
    if (!raiz) return;
    raiz.querySelectorAll('.g-v,.g-vp').forEach(x => x.setAttribute('hidden', ''));
    const tip = raiz.querySelector('.dash-tip'); if (tip) tip.hidden = true;
  }

  /* ===================== Perspectivas por estado ===================== */
  const ESTADOS = [['Ganado', 'Ganado', 'ok'], ['Perspectiva', 'En negociación', 'neg'], ['Competencia', 'Competencia', 'bad']];
  function seccionEstados() {
    const F = filtros(), ms = new Set(X.mesesVal.map(m => m.k)), campo = vol() ? 'vm' : 'mm', us = vol() ? est.unidad : null;
    const g = {}; D.proy.forEach(e => {
      if (!F.proy(e) || (us && e.unidad !== us)) return;
      let t = 0; Object.keys(e[campo]).forEach(k => { if (ms.has(k)) t += e[campo][k]; });
      if (!t) return;
      const o = g[e.estado] || (g[e.estado] = { n: new Set(), t: 0 }); o.n.add(e.id); o.t += t;
    });
    const max = Math.max.apply(null, Object.keys(g).map(k => g[k].t).concat([1]));
    const filas = ESTADOS.filter(s => g[s[0]]).map(s => `<div class="dash-es"><div class="dash-es-t"><i class="${s[2]}"></i><b>${s[1]}</b><span>${g[s[0]].n.size} proy.</span></div>
      <div class="dash-es-b"><i class="${s[2]}" style="width:${Math.max(2, g[s[0]].t / max * 100)}%"></i></div><div class="dash-es-v" title="${esc(fvFull(g[s[0]].t))}">${fv(g[s[0]].t, vol() ? UM[est.unidad] : '')}</div></div>`).join('');
    return `<section class="mv-card dash-sec dash-est-s" aria-label="Perspectivas por estado">
      ${cab('Perspectivas por estado', 'Proyectos de MarketView' + (vol() ? ' · ' + esc(nomU(est.unidad)) : ''))}
      ${filas || '<p class="dash-nota">No hay proyectos con volumen en este período y filtro.</p>'}
      <p class="dash-nota">${hayFijo() ? 'En diciembre la proyección de cierre es la de Gerencia Comercial; corrija sus números en Proyectos para que coincidan.' : 'En la proyección se suma lo ganado que SAP aún no factura, el ' + pctTxt(PCFG().adicional) + ' de lo que está en negociación (factor de conversión) y los servicios adicionales.'}</p></section>`;
  }

  /* ===================== Ranking de asesores ===================== */
  function seccionRanking(R) {
    // % del total facturado que representa cada línea (asesores + Oficinas + Intercompany), redondeado (Diego, 29/12/2026)
    const totF = R.asesores.concat([R.oficinas, R.interco].filter(Boolean)).reduce((t, a) => t + (Number(a.fact) || 0), 0);
    const pctF = a => totF > 0 && a.fact ? Math.round(a.fact / totF * 100) + ' %' : '';
    const fila = (a, n) => {
      const zona = zonaCorta(a.zona), of = a.nombre === OFICINAS || a.nombre === INTERCO;
      const pr = a.meta > 0 && num(a.proyM) ? fp(a.proyM / a.meta) + ' de la meta' : '';
      return `<div class="dash-r dash-ra${of ? ' gris' : ''}" role="row" data-acc="asesor" data-v="${esc(a.nombre)}" tabindex="0">
        <div class="c-pos" role="cell">${of ? '' : n}</div>
        <div class="c-n" role="rowheader"><b>${esc(a.nombre)}</b>${zona ? `<span class="dash-zona ${zonaClave(a.zona)}">${zona}</span>` : ''}</div>
        <div class="c-b">${barra(a)}</div>
        <div class="c-f" data-l="Facturado" title="${esc(fvFull(a.fact))}${pctF(a) ? ' · ' + pctF(a) + ' del total' : ''}">${fv(a.fact)}${pctF(a) ? `<small class="dash-pctf">${pctF(a)}</small>` : ''}</div>
        <div class="c-m" data-l="Meta">${a.meta === null ? '—' : fv(a.meta)}</div>
        <div class="c-c" data-l="Cumpl.">${num(a.cumpl) ? fp(a.cumpl) : '—'}</div>
        <div class="c-g" data-l="Ganado por facturar" title="${esc(fvFull(a.porFact))}">${fv(a.porFact)}</div>
        <div class="c-p" data-l="Proyección"><span title="${esc(fvFull(a.proy))}">${fv(a.proy)}</span>${pr ? `<small>${pr}</small>` : ''}</div>
        <div class="c-e" data-l="Estatus">${chipEst(a.estatus)}</div></div>`;
    };
    const conDatos = R.asesores.filter(a => a.fact || a.ganado || a.nego || a.meta);
    const cuerpo = conDatos.map((a, i) => fila(a, i + 1)).join('');
    const ofi = (R.oficinas && (R.oficinas.fact || R.oficinas.ganado) ? `<div class="dash-sepof"></div>${fila(R.oficinas, '')}` : '') +
      (R.interco && (R.interco.fact || R.interco.ganado) ? `${R.oficinas && (R.oficinas.fact || R.oficinas.ganado) ? '' : '<div class="dash-sepof"></div>'}${fila(R.interco, '')}` : '');
    return `<section class="mv-card dash-sec dash-rank" aria-label="Ranking de asesores">
      ${cab('Ranking de asesores', 'Ordenado por facturado real · ' + esc(rangoTxt()) + (vol() ? ' · ' + esc(nomU(est.unidad)) : '') + (hayPlanta() ? ' · metas individuales no disponibles con filtro de planta' : ''))}
      ${cuerpo || ofi ? `<div class="dash-tbl" role="table" aria-label="Ranking de asesores">
        <div class="dash-r dash-ra dash-rh" role="row"><div class="c-pos" role="columnheader">#</div><div class="c-n" role="columnheader">Asesor</div><div class="c-b" role="columnheader">Avance</div><div class="c-f" role="columnheader">Facturado</div><div class="c-m" role="columnheader">Meta</div><div class="c-c" role="columnheader">Cumpl.</div><div class="c-g" role="columnheader">Ganado por facturar</div><div class="c-p" role="columnheader">Proyección</div><div class="c-e" role="columnheader">Estatus</div></div>
        ${cuerpo}${ofi}</div>` : '<p class="dash-nota">Ningún asesor coincide con los filtros.</p>'}</section>`;
  }

  /* ===================== Plantas ===================== */
  function seccionPlantas(R) {
    const max = Math.max.apply(null, R.plantas.map(p => p.fact).concat([1]));
    const filas = R.plantas.filter(p => p.fact > 0 || est.plantas.indexOf(p.n) >= 0).map(p => `<button type="button" class="dash-pl${est.plantas.indexOf(p.n) >= 0 ? ' sel' : ''}" data-acc="planta" data-v="${esc(p.n)}" aria-pressed="${est.plantas.indexOf(p.n) >= 0}">
      <span class="dash-pl-n">${esc(plNom(p.n))}<small>${esc(NEG_TXT[p.g] || '')}</small></span><span class="dash-pl-b"><i style="width:${Math.max(1.5, Math.max(0, p.fact) / max * 100)}%"></i></span><span class="dash-pl-v" title="${esc(fvFull(p.fact))}">${fv(p.fact)}</span></button>`).join('');
    return `<section class="mv-card dash-sec dash-plantas" aria-label="Plantas">
      ${cab('Plantas', 'Facturado de ' + esc(rangoTxt()) + (vol() ? ' · ' + esc(nomU(est.unidad)) : '') + ' · toque una para filtrar')}
      ${filas || '<p class="dash-nota">Sin facturación en este período.</p>'}</section>`;
  }

  /* ===================== Notas ===================== */
  function seccionNotas() {
    const cal = D.calidad || [], sup = D.supuestos || [];
    const sev = s => { const t = String(s || '').toLowerCase(); return t.indexOf('bloq') >= 0 ? 'bad' : t.indexOf('adv') >= 0 ? 'warn' : 'info'; };
    const m = D.meta || {};
    return `<details class="mv-card dash-notas dash-sec"><summary>${cab('Notas de los datos', cal.length + ' revisiones de calidad · ' + sup.length + ' supuestos')}</summary>
      ${cal.length ? `<h3>Revisión de calidad de los datos</h3><ul class="dash-cal">${cal.map(c => `<li>
        <span class="dash-badge ${sev(c.severidad)}">${esc(c.severidad || 'INFO')}</span><small>${esc(c.fuente || '')}${num(c.registros) ? ' · ' + nf(c.registros) + ' registros' : ''}${num(c.impacto) ? ' · ' + fl(c.impacto) : ''}</small>
        <b>${esc(c.validacion || '')}</b>${c.detalle ? `<p>${esc(c.detalle)}</p>` : ''}</li>`).join('')}</ul>` : ''}
      ${sup.length ? `<h3>Supuestos</h3><ul class="dash-sup">${sup.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      ${m.ultimaConsultaSAP ? `<p class="dash-nota">Última consulta a SAP: ${esc(fecha(m.ultimaConsultaSAP))} ${esc(String(m.ultimaConsultaSAP).slice(11, 16))} (Honduras).</p>` : ''}
      <p class="dash-nota"><b>Facturado: SAP (directo) · Perspectivas: Proyectos de MarketView · Metas: Forecast Comercial</b></p></details>`;
  }

  /* ===================== Proyectos ===================== */
  const CLASE_ESTADO = { ganado: 'ok', perspectiva: 'info', competencia: 'bad' };
  const etiquetaEstado = e => String(e || '').toLowerCase() === 'perspectiva' ? 'En negociación' : (e || 'Sin estado');
  const claseEstado = e => CLASE_ESTADO[String(e || '').toLowerCase()] || 'neutro';
  /** Proyectos del rango y filtros, con volumen y monto sumados de los meses del rango. */
  function proyectosRango(opc) {
    const F = filtros(), ms = new Set(X.mesesVal.map(m => m.k)), o = [];
    D.proy.forEach(e => {
      if (!(opc && opc.todos) && !F.proy(e)) return;
      if (opc && opc.asesor && e.asesor !== opc.asesor) return;
      if (vol() && est.unidad && !(opc && opc.todasUnidades) && e.unidad !== est.unidad) return;
      let v = 0, m = 0; Object.keys(e.vm).forEach(k => { if (ms.has(k)) v += e.vm[k]; }); Object.keys(e.mm).forEach(k => { if (ms.has(k)) m += e.mm[k]; });
      if (v || m) o.push(Object.assign({}, e, { v: v, m: m }));
    });
    return o.sort((a, b) => (b.m - a.m) || (b.v - a.v));
  }
  /**
   * «Ganado pendiente y negociación» (Diego, 21/12/2026): la lista que explica la proyección.
   *  · Ganado pendiente: por proyecto, total del mes, lo entregado (facturado en SAP) y lo pendiente; la suma = caja «Perspectivas ganadas pendientes».
   *  · En negociación: volumen y monto del mes y el monto × factor de conversión (lo que entra a la proyección).
   * Solo meses abiertos del rango (un mes cerrado ya no tiene nada pendiente).
   */
  function lineasPend(estado) {
    const F = filtros(), ms = new Set(X.mesesVal.map(m => m.k).filter(k => avance(k) < 1)), f = PCFG().adicional, q = norm(est.q), o = [];
    D.proy.forEach(e => {
      if (e.estado !== estado || !F.proy(e)) return;
      if (vol() && est.unidad && e.unidad !== est.unidad) return;
      if (est.unidadF && e.unidad !== est.unidadF) return;
      if (q && norm([e.cliente, e.proyecto, e.producto, e.asesor, e.planta, e.competidor, e.id].join(' ')).indexOf(q) < 0) return;
      let tL = 0, tV = 0, yL = 0, yV = 0;
      Object.keys(e.mm || {}).forEach(k => {
        if (!ms.has(k)) return;
        const mm = Number(e.mm[k]) || 0, vm = Number((e.vm || {})[k]) || 0, ya = estado === 'Ganado' ? Math.min(mm, Number((e.fm || {})[k]) || 0) : 0;
        tL += mm; tV += vm; yL += ya; yV += mm > 0 ? vm * ya / mm : 0;
      });
      if (tL <= 0.5 && tV <= 0) return;
      const x = Object.assign({}, e, { tL: tL, tV: tV, yL: yL, yV: yV, pL: tL - yL, pV: tV - yV, cL: tL * f, cV: tV * f });
      if (estado === 'Ganado' && x.pL < 0.5) return;
      o.push(x);
    });
    const k = estado === 'Ganado' ? 'pL' : 'tL';
    return o.sort((a, b) => b[k] - a[k]);
  }
  function seccionProyectos() {
    const g = lineasPend('Ganado'), n = lineasPend('Perspectiva'), f = PCFG().adicional;
    const sum = (xs, k) => xs.reduce((s, x) => s + x[k], 0);
    const gV = vol() ? sum(g, 'pV') : sum(g, 'pL'), nT = vol() ? sum(n, 'tV') : sum(n, 'tL');
    const unicos = [...new Set(g.concat(n).map(p => p.unidad).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    return `<section class="mv-card dash-sec dash-proy" aria-label="Ganado pendiente y negociación">
      ${cab('Ganado pendiente y negociación', 'Lo que explica la proyección de ' + esc(rangoTxt()) + ' · solo meses abiertos')}
      <div class="dash-chips">
        <button type="button" class="dash-chip ok" data-acc="estado" data-v="Ganado" aria-pressed="${est.estado === 'Ganado'}"><i></i>Ganado pendiente <b>${g.length}</b><span>${tv(gV)}</span></button>
        <button type="button" class="dash-chip info" data-acc="estado" data-v="Perspectiva" aria-pressed="${est.estado === 'Perspectiva'}"><i></i>En negociación <b>${n.length}</b><span>${tv(nT)} · ${pctTxt(f)} = ${fv(nT * f)}</span></button>
      </div>
      <div class="dash-filtros">
        <input class="mv-input dash-q" type="search" placeholder="Buscar cliente, proyecto o producto" value="${esc(est.q)}" aria-label="Buscar proyectos">
        <select class="mv-input" data-filtro="unidadF" aria-label="Unidad"><option value="">Todas las unidades</option>${unicos.map(u => `<option value="${esc(u)}"${u === est.unidadF ? ' selected' : ''}>${esc(u)}</option>`).join('')}</select>
      </div>
      <div class="dash-lista" aria-live="polite"></div></section>`;
  }
  async function guardarFactor() {
    const i = raiz.querySelector('[data-factor]'); if (!i) return;
    const pct = Number(i.value);
    if (!isFinite(pct) || pct < 0 || pct > 100) { C.aviso && C.aviso('El factor debe estar entre 0 % y 100 %.', 'error'); return; }
    const b = raiz.querySelector('[data-acc="factor"]'); if (b) { b.disabled = true; b.textContent = 'Guardando…'; }
    try {
      const r = await C.api('dashboard.guardarFactor', { pct: pct });
      D.proyCfg = Object.assign({}, D.proyCfg || {}, { adicional: r.adicional });
      C.aviso && C.aviso('Factor de conversión: ' + pctTxt(r.adicional) + '. La proyección ya lo usa.');
      cargar(false);
    } catch (e) { C.aviso && C.aviso((e && e.message) || 'No se pudo guardar el factor.', 'error'); if (b) { b.disabled = false; b.textContent = 'Guardar'; } }
  }
  /** «PRY-0001 ↗»: abre el proyecto en el módulo Proyectos de MarketView (solo si el usuario tiene ese módulo). */
  function enlaceProyecto(p) {
    if (!p.id || !C || !C.usuario || !C.usuario.roles || !C.usuario.roles.proyectos) return '';
    return `<button type="button" class="dash-abrir" data-acc="proyecto" data-v="${esc(p.id)}" title="Abrir ${esc(p.id)} en Proyectos de MarketView">${esc(p.id)} <span aria-hidden="true">↗</span><span class="dash-sr"> abrir en Proyectos</span></button>`;
  }
  function filaProyecto(p) {
    const al = (p.alertas || []).length ? `<span class="dash-alerta" title="${esc(p.alertas.join(' · '))}">${IC.alerta}<span class="dash-sr">${esc(p.alertas.join(', '))}</span></span>` : '';
    return `<div class="dash-pr" role="row">
      <div class="dash-pr-p" role="cell"><b>${esc(p.proyecto || '—')}</b>${al}<small>${esc(p.cliente || '')}</small>${enlaceProyecto(p)}</div>
      <div class="dash-pr-a" role="cell">${esc(p.asesor || '—')}<small>${esc(p.zona || '')}</small></div>
      <div class="dash-pr-u" role="cell">${esc(p.unidad || '—')}<small>${esc(p.producto || '')}${p.planta ? ' · ' + esc(p.planta) : ''}</small></div>
      <div class="dash-pr-e" role="cell"><span class="dash-badge ${claseEstado(p.estado)}">${esc(etiquetaEstado(p.estado))}</span>${p.competidor ? `<small>${esc(p.competidor)}</small>` : ''}</div>
      <div class="dash-pr-v" role="cell"><span class="dash-et">Volumen</span>${fn(p.v, p.um)}</div>
      <div class="dash-pr-r" role="cell"><span class="dash-et">Precio</span><span title="${esc(p.fuente_precio ? 'Precio usado: ' + p.fuente_precio : '')}">${num(p.precio_usado) ? fl(p.precio_usado) : '—'}</span></div>
      <div class="dash-pr-m" role="cell"><span class="dash-et">Monto</span><b>${tm(p.m)}</b></div></div>`;
  }
  function filaPend(p, gan) {
    const al = (p.alertas || []).length ? `<span class="dash-alerta" title="${esc(p.alertas.join(' · '))}">${IC.alerta}<span class="dash-sr">${esc(p.alertas.join(', '))}</span></span>` : '';
    const c = (et, v, b) => `<div class="dash-pr-v" role="cell"><span class="dash-et">${et}</span>${b ? '<b>' + v + '</b>' : v}</div>`;
    return `<div class="dash-pr dash-pr7" role="row">
      <div class="dash-pr-p" role="cell"><b>${esc(p.proyecto || '—')}</b>${al}<small>${esc(p.cliente || '')}${gan && p.sapCruce ? ' · SAP: ' + esc(p.sapCruce) : ''}</small>${enlaceProyecto(p)}</div>
      <div class="dash-pr-a" role="cell">${esc(p.asesor || '—')}<small>${esc(p.zona || '')}</small></div>
      <div class="dash-pr-u" role="cell">${esc(p.unidad || '—')}<small>${esc(p.producto || '')}${p.planta ? ' · ' + esc(p.planta) : ''}</small></div>
      ${gan ? c('Total del mes', fn(p.tV, p.um)) + c('Entregado', fn(p.yV, p.um)) + c('Pendiente', fn(p.pV, p.um)) + c('Monto pendiente', vol() ? fn(p.pV, p.um) : fm(p.pL), true)
            : c('Volumen del mes', fn(p.tV, p.um)) + c('Precio', num(p.precio_usado) ? fl(p.precio_usado) : '—') + c('Monto del mes', fm(p.tL)) + c(pctTxt(PCFG().adicional) + ' conversión', vol() ? fn(p.cV, p.um) : fm(p.cL), true)}</div>`;
  }
  function pintarProyectos() {
    const caja = raiz.querySelector('.dash-lista'); if (!caja) return;
    const gan = est.estado !== 'Perspectiva', lista = lineasPend(gan ? 'Ganado' : 'Perspectiva'), total = lista.length, pags = Math.max(1, Math.ceil(total / POR_PAGINA));
    est.pagina = Math.min(est.pagina, pags - 1);
    const desde = est.pagina * POR_PAGINA, pag = lista.slice(desde, desde + POR_PAGINA);
    const s = k => lista.reduce((a, x) => a + x[k], 0), f = PCFG().adicional;
    const cab = gan ? ['Proyecto · cliente', 'Asesor', 'Unidad · producto', 'Total del mes', 'Entregado (SAP)', 'Pendiente', 'Monto pendiente']
      : ['Proyecto · cliente', 'Asesor', 'Unidad · producto', 'Volumen del mes', 'Precio', 'Monto del mes', pctTxt(f) + ' conversión'];
    const d = adicionalesDet(vol() ? { us: [est.unidad] } : {});
    const serv = (base, k) => base > 0 ? `<div class="dash-serv"><span>Servicios adicionales ${pctTxt(PCFG().servicios)} sobre el concreto ${gan ? 'pendiente' : '(negociación × ' + pctTxt(f) + ')'}: ${fm(base)} de concreto</span><b>${fm(d.servP.reduce((t, x) => t + x[k], 0))}</b></div>` +
      d.servP.map(x => `<div class="dash-serv dash-serv-t"><span>${esc(x.n)} (${pctTxt(x.pct)})</span><b>${tm(x[k])}</b></div>`).join('') : '';
    const factor = gan ? '' : D.puedeFactor
      ? `<div class="dash-factor"><label>Factor de conversión <input class="mv-input" type="number" min="0" max="100" step="1" value="${Math.round(f * 1000) / 10}" data-factor aria-label="Factor de conversión en %"> %</label><button type="button" class="mv-btn" data-acc="factor">Guardar</button>${D.factorCambio ? `<small>Último cambio: ${esc(D.factorCambio.por)} · ${esc(fecha(D.factorCambio.en))} ${esc(String(D.factorCambio.en).slice(11, 16))}</small>` : ''}</div>`
      : `<div class="dash-factor"><span>Factor de conversión: <b>${pctTxt(f)}</b></span></div>`;
    const suma = gan
      ? `<div class="dash-suma"><span>${total} ${total === 1 ? 'línea' : 'líneas'}${est.q || est.unidadF ? ' (filtradas)' : ''} · total ${fv(vol() ? s('tV') : s('tL'))} · entregado ${fv(vol() ? s('yV') : s('yL'))}</span><b>Ganado pendiente: ${fv(vol() ? s('pV') : s('pL'))}</b><small>${est.q || est.unidadF ? 'Sin filtros de búsqueda o unidad, esta suma es la caja «Perspectivas ganadas pendientes».' : '= caja «Perspectivas ganadas pendientes»'}</small></div>` + (vol() ? '' : serv(d.concGan, 'g'))
      : `<div class="dash-suma"><span>${total} ${total === 1 ? 'línea' : 'líneas'} en negociación · monto del mes ${fv(vol() ? s('tV') : s('tL'))}</span><b>Entra a la proyección: ${fv(vol() ? s('cV') : s('cL'))} (${pctTxt(f)})</b></div>` + (vol() ? '' : serv(d.concNeg, 'ng'));
    caja.innerHTML = factor + suma + (total ? `<div class="dash-tabla" role="table" aria-label="${gan ? 'Ganado pendiente' : 'En negociación'}">
        <div class="dash-pr dash-pr7 dash-pr-h" role="row">${cab.map((t, i) => `<div role="columnheader"${i > 2 ? ' class="num"' : ''}>${t}</div>`).join('')}</div>
        ${pag.map(p => filaPend(p, gan)).join('')}</div>
      <div class="dash-pag"><span>${desde + 1}–${desde + pag.length} de ${total}</span>
        <button type="button" class="mv-btn" data-acc="pag" data-v="-1"${est.pagina ? '' : ' disabled'}>Anterior</button>
        <button type="button" class="mv-btn" data-acc="pag" data-v="1"${est.pagina < pags - 1 ? '' : ' disabled'}>Siguiente</button></div>`
      : `<p class="dash-nota">${gan ? 'No hay ganado pendiente de facturar con estos filtros.' : 'No hay proyectos en negociación con estos filtros.'}</p>`);
  }

  /* ---------- Panel de un asesor ---------- */
  function abrirAsesor(nombre) {
    const panel = raiz.querySelector('.dash-panel'); if (!panel) return;
    const info = D.asesores.filter(a => a.nombre === nombre)[0] || {};
    const ms = new Set(X.mesesVal.map(m => m.k)), por = {};
    D.fact.forEach(f => { if (ms.has(f[0]) && f[3] === nombre && (!hayPlanta() || est.plantas.indexOf(plKey(f[2], f[1])) >= 0)) por[f[1]] = (por[f[1]] || 0) + f[vol() ? 5 : 4]; });
    const unidades = Object.keys(por).filter(u => !vol() || UM[u] === UM[est.unidad]).sort((a, b) => por[b] - por[a]);
    const ps = proyectosRango({ asesor: nombre, todos: true, todasUnidades: true });
    const R = X.R, a = (nombre === OFICINAS ? R.oficinas : nombre === INTERCO ? R.interco : R.asesores.filter(x => x.nombre === nombre)[0]) || {};
    panel.innerHTML = `<div class="dash-velo" data-acc="cerrar"></div>
      <div class="dash-hoja" role="dialog" aria-modal="true" aria-labelledby="dash-hoja-t">
        <div class="dash-hoja-c"><div><h2 id="dash-hoja-t">${esc(nombre)}</h2><small>${esc(zonaCorta(info.zona))}${info.zona ? ' · ' : ''}${esc(rangoTxt())}</small></div>
          <button type="button" class="dash-x" data-acc="cerrar" aria-label="Cerrar">${IC.cerrar}</button></div>
        <div class="dash-mini"><div><span>Cumplimiento</span><b>${num(a.cumpl) ? fp(a.cumpl) : '—'}</b></div><div><span>Facturado</span><b>${tv(a.fact)}</b></div>
          <div><span>Meta</span><b>${a.meta == null ? '—' : tv(a.meta)}</b></div><div><span>Proyección</span><b>${tv(a.proy)}</b></div></div>
        <h3>Facturado por unidad</h3>
        <div class="dash-hoja-u">${unidades.length ? unidades.map(u => `<div><span>${esc(nomU(u))}</span><b>${tv(por[u], UM[u])}</b></div>`).join('') : '<p class="dash-nota">Sin facturación en este período.</p>'}</div>
        <h3>${ps.length} proyectos</h3>
        <div class="dash-hoja-l">${ps.length ? ps.map(filaProyecto).join('') : '<p class="dash-nota">No tiene proyectos con volumen en este período.</p>'}</div>
      </div>`;
    panel.hidden = false;
    document.addEventListener('keydown', teclaPanel);
    panel.querySelector('.dash-x').focus();
  }
  function cerrarPanel() {
    const panel = raiz && raiz.querySelector('.dash-panel');
    if (panel) { panel.hidden = true; panel.innerHTML = ''; }
    document.removeEventListener('keydown', teclaPanel);
  }
  function teclaPanel(e) { if (e.key === 'Escape') { cerrarPanel(); cerrarInfo(); } }

  /* ===================== Dibujo completo ===================== */
  function pintar() {
    if (D.nogo) { pantallaNoGo(D); return; }
    const scroll = raiz.scrollTop;
    est.unidad = UNIDADES_VOL().indexOf(est.unidad) >= 0 ? est.unidad : 'Concreto';
    if (!UNIDADES_VOL().length) est.vista = 'L';
    X.R = calcular();
    const R = X.R;
    raiz.innerHTML = `<div class="dash-raiz">${barraFiltros()}<div class="dash-cuerpo">
      ${seccionKpis(R)}
      <div class="dash-fila dash-f-un">${seccionUnidades(R)}</div>
      <div class="dash-fila dash-f-gr">${seccionGrafico()}${seccionEstados()}</div>
      ${D.yo ? '' : `<div class="dash-fila dash-f-rk">${seccionRanking(R)}</div>
      <div class="dash-fila dash-f-pl">${seccionPlantas(R)}${seccionNotas()}</div>`}
      ${seccionProyectos()}
      <p class="dash-pie">Facturado: SAP (directo) · Perspectivas: Proyectos de MarketView · Metas: Forecast Comercial</p>
    </div><div class="dash-panel" hidden></div></div>`;
    pintarProyectos();
    dibujarGrafico();
    raiz.scrollTop = scroll;
  }
  /** Solo la barra de filtros (sin repintar lo demás): se usa mientras llegan datos nuevos. */
  function pintarFiltros() {
    const b = raiz && raiz.querySelector('.dash-fb'); if (!b || !D) return;
    const t = document.createElement('div'); t.innerHTML = barraFiltros(); b.replaceWith(t.firstElementChild);
  }

  /* ===================== Texto emergente (ⓘ) ===================== */
  function cerrarInfo() { const x = raiz && raiz.querySelector('.dash-infobox'); if (x) x.remove(); }
  function mostrarInfo(btn) {
    const abierto = raiz.querySelector('.dash-infobox'), igual = abierto && abierto._b === btn;
    cerrarInfo(); if (igual) return;
    const d = document.createElement('div'); d.className = 'dash-infobox'; d.setAttribute('role', 'tooltip'); d.textContent = btn.dataset.t; d._b = btn;
    raiz.appendChild(d);
    const r = btn.getBoundingClientRect(), w = Math.min(300, window.innerWidth - 24);
    d.style.width = w + 'px'; d.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left - w / 2 + 8)) + 'px';
    const h = d.offsetHeight; d.style.top = (r.bottom + h + 12 > window.innerHeight ? Math.max(8, r.top - h - 8) : r.bottom + 8) + 'px';
  }
  /* ===================== Eventos ===================== */
  const mqMov = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  /** Después de cambiar algo de los filtros: si cambió el rango de meses hay que pedir datos; si no, solo se vuelve a calcular. */
  function filtrosCambiaron(rangoNuevo) {
    guardarFiltros();
    if (rangoNuevo) { est.pagina = 0; pintarFiltros(); cargar(false); }
    else { est.pagina = 0; pintar(); }
  }
  function fijarRango(d, h, preset) {
    const min = D.rango.minimo || '2026-01', max = D.rango.maximo || h;
    if (d < min) d = min; if (h > max) h = max; if (h < d) h = d;
    if (mesesEntre(d, h).length > (D.rango.limite || 24)) { h = sumaMeses(d, 23); }
    const cambio = d !== est.desde || h !== est.hasta;
    est.desde = d; est.hasta = h; est.preset = preset || 'custom';
    est.mesGraf = null; ajustarMesGraf();
    return cambio;
  }
  function alClic(e) {
    const t = e.target;
    if (est.pop && !t.closest('.dash-fc')) { est.pop = ''; pintarFiltros(); }
    const b = t.closest('[data-acc]');
    if (!(b && b.dataset.acc === 'info')) cerrarInfo();
    if (!b || !raiz.contains(b)) return;
    const acc = b.dataset.acc, v = b.dataset.v;
    if (acc === 'reintentar') { P = null; D = null; cargar(false); }
    else if (acc === 'actualizar') cargar(true);
    else if (acc === 'info') { e.stopPropagation(); mostrarInfo(b); }
    else if (!D || D.nogo) return;
    else if (acc === 'filtros') { est.filtrosAbiertos = !est.filtrosAbiertos; pintarFiltros(); }
    else if (acc === 'rapido') { const r = rangoRapido(v, D.rango.mesActual, D.rango.minimo); filtrosCambiaron(fijarRango(r.desde, r.hasta, v)); }
    else if (acc === 'pop') { est.pop = est.pop === v ? '' : v; pintarFiltros(); }
    else if (acc === 'zona') {
      est.zona = v; if (v) est.asesores = est.asesores.filter(n => { const a = D.asesores.filter(x => x.nombre === n)[0]; return !a || a.oficina || zonaClave(a.zona) === v; });
      filtrosCambiaron(false);
    }
    else if (acc === 'vista' && v !== est.vista) { est.vista = v; filtrosCambiaron(false); }
    else if (acc === 'unidad' && v !== est.unidad) { est.unidad = v; filtrosCambiaron(false); }
    else if (acc === 'limpiar') {
      const r = rangoRapido('mes', D.rango.mesActual, D.rango.minimo);
      est.plantas = []; est.zona = ''; est.asesores = []; est.vista = 'L'; est.pop = '';
      const cambio = fijarRango(r.desde, r.hasta, 'mes'); filtrosCambiaron(cambio);
    }
    else if (acc === 'limpiar-pl') { est.plantas = []; filtrosCambiaron(false); }
    else if (acc === 'limpiar-as') { est.asesores = []; filtrosCambiaron(false); }
    else if (acc === 'tabla') { est.tabla = !est.tabla; pintar(); }
    else if (acc === 'planta') { const i = est.plantas.indexOf(v); if (i >= 0) est.plantas.splice(i, 1); else est.plantas.push(v); filtrosCambiaron(false); }
    else if (acc === 'asesor') abrirAsesor(v);
    else if (acc === 'unidad-fila') detalleUnidad(b, v);
    else if (acc === 'estado') { est.estado = v; est.pagina = 0; sincronizarFiltros(); pintarProyectos(); }
    else if (acc === 'factor') guardarFactor();
    else if (acc === 'ir-estado') { est.estado = v; est.pagina = 0; sincronizarFiltros(); pintarProyectos(); const sec = raiz.querySelector('.dash-proy'); sec && sec.scrollIntoView({ block: 'start', behavior: mqMov.matches ? 'auto' : 'smooth' }); }
    else if (acc === 'pag') { est.pagina = Math.max(0, est.pagina + Number(v)); pintarProyectos(); const s = raiz.querySelector('.dash-proy'); s && s.scrollIntoView({ block: 'start', behavior: mqMov.matches ? 'auto' : 'smooth' }); }
    else if (acc === 'proyecto') { cerrarPanel(); C.abrir('proyectos', { editar: v }); }
    else if (acc === 'cerrar') cerrarPanel();
  }
  /* Detalle de lo facturado de una unidad (o del total): cuenta de ingreso de SAP, productos y clientes. Servidor: DashboardDetalle.gs */
  async function detalleUnidad(fila, unidad) {
    const sig = fila.nextElementSibling;
    if (sig && sig.classList.contains('dash-det')) { sig.remove(); fila.classList.remove('abierta'); return; }
    raiz.querySelectorAll('.dash-det').forEach(x => x.remove()); raiz.querySelectorAll('.dash-r.abierta').forEach(x => x.classList.remove('abierta'));
    fila.classList.add('abierta');
    const det = document.createElement('div'); det.className = 'dash-det'; det.setAttribute('role', 'region');
    det.innerHTML = '<p class="dash-nota">Cargando el detalle de SAP…</p>'; fila.after(det);
    try {
      const d = await C.api('dashboard.verDetalle', { desde: est.desde, hasta: est.hasta, unidad: unidad, plantas: est.plantas, asesores: est.asesores }, { tiempo: 90 });
      if (!det.isConnected) return;
      const lista = (t, xs, conQ) => `<div class="dash-det-c"><h4>${esc(t)}</h4>${xs.length ? `<ol>${xs.map(x => `<li><span>${esc(x.n)}${conQ && x.q ? `<small>${nf(x.q)}</small>` : ''}</span><b>${tm(x.l)}</b></li>`).join('')}</ol>` : '<p class="dash-nota">Sin líneas.</p>'}</div>`;
      const otros = unidad === 'Otros / sin meta' ? '<p class="dash-nota"><b>«Otros»</b> son ventas cuya cuenta de ingreso en SAP no corresponde a ninguna unidad con meta: sobre todo los fletes de la planta de bloques (cuenta «servicios Fesitranh») y cualquier cuenta sin regla. Suman al total, pero no a una unidad. Abajo se ve de qué cuentas se compone.</p>' : '';
      det.innerHTML = otros + `<p class="dash-nota">${esc(nomU(unidad === 'TOTAL' ? 'Todo lo facturado' : unidad))}: ${fv(d.total)} en ${nf(d.lineas)} líneas de factura · ${nf(d.nClientes)} clientes · ${nf(d.nProductos)} productos (del ${esc(d.desde)} al ${esc(d.hasta)}).</p>` +
        `<div class="dash-det-g">${lista('Por cuenta de ingreso (SAP)', d.cuentas)}${lista('Productos que más facturan', d.productos, true)}${lista('Clientes que más compran', d.clientes)}</div>`;
    } catch (e) { if (det.isConnected) det.innerHTML = `<p class="dash-nota">No se pudo traer el detalle: ${esc(e.message || 'revise la conexión')}.</p>`; }
  }
  function sincronizarFiltros() {
    raiz.querySelectorAll('.dash-chips [data-acc="estado"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === est.estado)));
    const s = raiz.querySelector('[data-filtro="estado"]'); if (s) s.value = est.estado;
  }
  function alCambiar(e) {
    const t = e.target, f = t.dataset && t.dataset.f;
    if (f === 'desde' || f === 'hasta') {
      let d = f === 'desde' ? t.value : est.desde, h = f === 'hasta' ? t.value : est.hasta;
      if (f === 'desde' && h < d) h = d; if (f === 'hasta' && h < d) d = h;
      filtrosCambiaron(fijarRango(d, h, 'custom')); return;
    }
    if (f === 'mesGraf') {
      est.mesGraf = t.value;
      if (D.rango.diario && D.rango.diario.indexOf(est.mesGraf) >= 0) pintar(); else cargar(false, true);
      return;
    }
    if (t.dataset && t.dataset.pl) { const i = est.plantas.indexOf(t.dataset.pl); if (t.checked && i < 0) est.plantas.push(t.dataset.pl); else if (!t.checked && i >= 0) est.plantas.splice(i, 1); filtrosCambiaron(false); return; }
    if (t.dataset && t.dataset.as) { const i = est.asesores.indexOf(t.dataset.as); if (t.checked && i < 0) est.asesores.push(t.dataset.as); else if (!t.checked && i >= 0) est.asesores.splice(i, 1); filtrosCambiaron(false); return; }
    const g = t.dataset && t.dataset.filtro;
    if (g) { est[g] = t.value; est.pagina = 0; if (g === 'estado') sincronizarFiltros(); pintarProyectos(); }
  }
  function alEscribir(e) {
    if (!e.target.classList.contains('dash-q')) return;
    clearTimeout(tBusca);
    tBusca = setTimeout(() => { est.q = e.target.value; est.pagina = 0; pintarProyectos(); }, 200);
  }
  function alTecla(e) {
    if (e.key === 'Escape') { if (est.pop) { est.pop = ''; pintarFiltros(); } cerrarInfo(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.dash-ra[data-acc="asesor"]')) { e.preventDefault(); abrirAsesor(e.target.dataset.v); }
  }
  function alMover(e) { if (e.target.closest && e.target.closest('.g-sens')) moverCursor(e); }
  function alSalir(e) { if (e.target.closest && e.target.closest('.g-sens')) ocultarCursor(); }
  function alAncho() {
    cancelAnimationFrame(tAncho);
    tAncho = requestAnimationFrame(() => { const c = raiz && raiz.querySelector('[data-g]'); if (c && G && Math.abs((c.clientWidth || 0) - G.W) > 4) dibujarGrafico(); });
  }

  /* ===================== Registro del módulo ===================== */
  MV.registrar('dashboard', {
    relleno: true,
    async montar(el, ctx) {
      raiz = el; C = ctx;
      leerFiltros();
      const r = rangoRapido(est.preset === 'custom' && est.desde ? 'custom' : est.preset, mesHoyCli(), '2026-01');
      if (est.preset !== 'custom' || !est.desde) { est.desde = r.desde; est.hasta = r.hasta; }
      if (est.hasta < est.desde) { est.desde = r.desde; est.hasta = r.hasta; est.preset = 'mes'; }
      est.mesGraf = null;
      el.addEventListener('click', alClic);
      el.addEventListener('change', alCambiar);
      el.addEventListener('input', alEscribir);
      el.addEventListener('keydown', alTecla);
      el.addEventListener('mousemove', alMover);
      el.addEventListener('touchmove', alMover, { passive: true });
      el.addEventListener('touchstart', alMover, { passive: true });
      el.addEventListener('mouseout', alSalir);
      if (window.ResizeObserver) { ro = new ResizeObserver(alAncho); ro.observe(el); }
      esqueleto();
      await cargar(false);
    },
    mostrar(ctx) { C = ctx || C; if (D && raiz) dibujarGrafico(); },
    ocultar() { cerrarPanel(); cerrarInfo(); },
    // Contrato del cascarón: al cerrar sesión o cambiar roles se descarta el div; el próximo montar() empieza de cero.
    desmontar() {
      generacion++; cargando = false;
      cerrarPanel(); clearTimeout(tBusca); cancelAnimationFrame(tAncho);
      if (ro) { ro.disconnect(); ro = null; }
      if (raiz) {
        ['click', 'change', 'input', 'keydown', 'mousemove', 'touchmove', 'touchstart', 'mouseout'].forEach((n, i) => raiz.removeEventListener(n, [alClic, alCambiar, alEscribir, alTecla, alMover, alMover, alMover, alSalir][i]));
        raiz.innerHTML = '';
      }
      raiz = null; C = null; P = null; D = null; X = null; G = null; memo.clear();
      Object.assign(est, { preset: 'mes', desde: null, hasta: null, plantas: [], zona: '', asesores: [], vista: 'L', unidad: null, mesGraf: null, tabla: false, q: '', estado: 'Ganado', unidadF: '', pagina: 0, filtrosAbiertos: false, pop: '' });
    }
  });
})();
