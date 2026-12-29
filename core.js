/* Duracreto MarketView — cascarón de la app (chat Núcleo / Plataforma).
 *
 * Hace: inicio de sesión, sesión guardada en el teléfono, menú de módulos, carga de cada módulo desde su carpeta,
 * conexión con el servidor (MV.api), tema claro/oscuro, instalación en el celular y avisos.
 *
 * CONTRATO DE MÓDULOS (lo que tiene que hacer cada chat en su carpeta):
 *   web/<modulo>/<modulo>.js   (obligatorio)   web/<modulo>/<modulo>.css   (opcional)
 *   El .js llama una sola vez a:
 *     MV.registrar('<modulo>', {
 *       montar(el, ctx) { ... },   // la primera vez que se abre: dibujar dentro de «el» (un div que ocupa toda el área)
 *       mostrar(ctx)   { ... },    // opcional: cada vez que se vuelve al módulo
 *       ocultar()      { ... },    // opcional: al cambiar a otro módulo (el div NO se borra; el estado se conserva)
 *       desmontar()    { ... },    // opcional: el cascarón descarta el div (cambio de roles o cierre de sesión). Quitar oyentes
 *                                  //   de window/document, temporizadores, etc.: el próximo montar() empieza de cero.
 *       relleno: true              // opcional: el área lleva márgenes (false para mapas a pantalla completa)
 *     });
 *   ctx = { usuario, rol, modulo, api(accion, args), aviso(texto, tipo), abrir(modulo, params), params, tema(), esCelular() }
 *     ctx.api('mapa.cargar', {...}) → Promise con «data». Si falla, el error trae .codigo ('red'|'permiso'|'servidor'|'accion').
 *     Espera hasta 60 s; las acciones cuyo nombre empieza con «subir» (ej. precios.subirAnexo) esperan 300 s.
 *     Otro tiempo: ctx.api('precios.exportar', args, { tiempo: 120 }).
 *   Cambio de tema: window.addEventListener('mv:tema', e => e.detail.tema)  ('light' | 'dark').
 *
 * VELOCIDAD (2.0): datos guardados en el dispositivo y envíos en cola.
 *   ctx.cargar('mod.cargar', (datos, info) => {...})  → entrega al instante lo último guardado en el dispositivo
 *       (info.cache = true) y actualiza en segundo plano; si el servidor trae algo distinto, vuelve a llamar con
 *       info.fondo = true. Sin nada guardado (o tras recargar la página) espera la carga completa. Promise = primeros datos.
 *   ctx.refrescar()  → actualiza en segundo plano todo lo que el módulo cargó con ctx.cargar (no hace esperar).
 *   ctx.enviar('mod.accion', args | () => args, { alListo(r), alFallar(e) })  → cola en orden al servidor. El módulo
 *       ya pintó el cambio; si el servidor lo rechaza, aviso + los datos vuelven a lo que diga el servidor.
 *       args como función: se arma al momento de enviar (para usar ids que llegaron antes); si devuelve null, se omite.
 *   Mientras haya envíos o refrescos, el ⟳ gira. ⟳, deslizar hacia abajo o recargar la página = carga completa.
 *   Todo lo del módulo va con prefijo propio (.mapa-…, precios…) y sin variables globales sueltas.
 */
(function () {
  'use strict';
  const VERSION = '2.2.0';              // súbala junto con VERSION en sw.js cada vez que publique cambios
  const API_URL = String(window.API_URL || '').trim();
  const DEMO = !API_URL;
  const K = { ses: 'mv_sesion', mod: 'mv_modulo', tema: 'mv_tema', tip: 'mv_tip_instalar', pais: 'mv_pais' };
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ===================== Países (Diego, 29/12/2026) =====================
     Honduras y El Salvador: datos independientes. El país va en cada solicitud (args._pais) y el servidor lo valida (columna «País»).
     En El Salvador por ahora solo Mapa y Proyectos (montos en US$); el resto muestra un aviso. Cambiar de país recarga la app. */
  const PAIS_NOM = { HN: 'Honduras', SV: 'El Salvador' };
  const BANDERA = {
    HN: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" fill="#0073CF"/><rect y="8" width="24" height="8" fill="#fff"/><g fill="#0073CF"><circle cx="12" cy="12" r="1.15"/><circle cx="8.2" cy="10.4" r=".95"/><circle cx="8.2" cy="13.6" r=".95"/><circle cx="15.8" cy="10.4" r=".95"/><circle cx="15.8" cy="13.6" r=".95"/></g></svg>',
    SV: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" fill="#0F47AF"/><rect y="8" width="24" height="8" fill="#fff"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="#C9A227" stroke-width="1"/><path d="M12 10.3l1.5 2.6h-3z" fill="#2E7D32"/></svg>'
  };
  const NO_SV = {
    dashboard: { etq: 'En construcción', txt: 'El Dashboard de El Salvador estará disponible cuando definamos de dónde se tomará la facturación.' },
    inventario: { etq: 'No disponible', txt: 'No disponible actualmente para El Salvador.' },
    ranking: { etq: 'No disponible', txt: 'No disponible actualmente para El Salvador.' },
    precios: { etq: 'No disponible', txt: 'No disponible actualmente para El Salvador.' }
  };
  const misPaises = () => (S && S.usuario && S.usuario.paises && S.usuario.paises.length) ? S.usuario.paises : [{ p: 'HN' }];
  function paisActual() {
    const l = misPaises(), g = S ? store.get(K.pais + ':' + S.usuario.id) : null;
    return l.some(x => x.p === g) ? g : l[0].p;
  }
  function cambiarPais(p) {
    if (!S || p === paisActual() || !misPaises().some(x => x.p === p)) return;
    if (COLA.length || enviando) { aviso('Espere a que terminen de enviarse sus cambios para cambiar de país.', 'error'); return; }
    store.set(K.pais + ':' + S.usuario.id, p);
    aviso('Cambiando a ' + PAIS_NOM[p] + '…');
    setTimeout(() => location.reload(), 250);
  }
  function chipPais() {
    const l = misPaises(), p = paisActual(), varios = l.length > 1, v = (l.find(x => x.p === p) || {}).vista;
    return `<button type="button" class="mv-pais" id="mvPais" ${varios ? 'aria-haspopup="true"' : 'disabled'} title="${esc(PAIS_NOM[p] + (v ? ' (solo vista)' : '') + (varios ? ' · tocar para cambiar de país' : ''))}" aria-label="País: ${esc(PAIS_NOM[p])}${varios ? '. Cambiar de país' : ''}"><span class="mv-pais-b">${BANDERA[p]}</span><span class="mv-pais-n">${esc(PAIS_NOM[p])}${v ? ' · vista' : ''}</span></button>`;
  }
  function menuPais(btn) {
    const ya = $('#mvPaisMenu'); if (ya) { ya.remove(); return; }
    const p = paisActual(), r = btn.getBoundingClientRect();
    const m = document.createElement('div'); m.className = 'mv-pais-menu'; m.id = 'mvPaisMenu'; m.setAttribute('role', 'menu');
    m.style.top = Math.round(r.bottom + 6) + 'px'; m.style.left = Math.round(Math.max(8, r.left)) + 'px';
    m.innerHTML = misPaises().map(x => `<button type="button" role="menuitemradio" aria-checked="${x.p === p}" data-pais="${x.p}"><span class="mv-pais-b">${BANDERA[x.p]}</span><span>${esc(PAIS_NOM[x.p])}${x.vista ? ' <small>solo vista</small>' : ''}</span>${x.p === p ? '<b>✓</b>' : ''}</button>`).join('');
    document.body.appendChild(m);
    const fuera = e => { if (!m.contains(e.target) && e.target !== btn && !btn.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', fuera, true); } };
    document.addEventListener('pointerdown', fuera, true);
    m.onclick = e => { const b = e.target.closest('[data-pais]'); if (b) { m.remove(); document.removeEventListener('pointerdown', fuera, true); cambiarPais(b.dataset.pais); } };
  }

  /* ===================== Íconos ===================== */
  const I = {
    cerrar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    resumen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    mapa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>',
    proyectos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8.5 3.5V2.5h7v1M8 10l2 2 4-4M8 16h8"/></svg>',
    precios: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12.6V4a1 1 0 0 1 1-1h8.6a1 1 0 0 1 .7.3l7.4 7.4a1 1 0 0 1 0 1.4l-8.6 8.6a1 1 0 0 1-1.4 0L3.3 13.3a1 1 0 0 1-.3-.7z"/><circle cx="8" cy="8" r="1.6"/></svg>',
    ranking: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/></svg>',
    inventario: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>',
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/></svg>',
    luna: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/></svg>',
    instalar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3M10 18.5h4"/></svg>',
    actualizar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
    sol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>',
    persona: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.2-4 4.3-6 8-6s6.8 2 8 6"/></svg>',
    salir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/></svg>',
    ojo: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    compartir: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>'
  };

  /* ===================== Módulos ===================== */
  // Orden = orden del menú. «dir» = carpeta en web/. El rol de cada uno lo manda el servidor (columnas de Usuarios).
  const MODULOS = [
    { id: 'mapa', nom: 'Mapa', largo: 'Mapa de mercado', dir: 'mapa' },
    { id: 'proyectos', nom: 'Mis proyectos', largo: 'Mis proyectos', dir: 'proyectos' },
    { id: 'ranking', nom: 'Ranking', largo: 'Ranking de asesores', dir: 'ranking' },   // chat Mapa
    { id: 'precios', nom: 'Precios', largo: 'Estudio de precios', dir: 'precios' },
    { id: 'inventario', nom: 'Inventario', largo: 'Inventario disponible', dir: 'inventario' },
    { id: 'dashboard', nom: 'Dashboard', largo: 'Dashboard', dir: 'dashboard' }
  ];
  const MODX = Object.fromEntries(MODULOS.map(m => [m.id, m]));
  const ROLES = { editor: 'Editor', asesor: 'Asesor comercial', visualizador: 'Visualizador', area: 'Gerente de área', consulta: 'Visualizador' };

  let S = store.get(K.ses);             // { token, usuario: {id, nombre, cargo, correo, inicio, roles:{mapa:'editor',…}} }
  if (S && (!S.token || !S.usuario)) S = null;
  const REG = {};                       // definiciones registradas por los módulos
  const EST = {};                       // id → { el, cargado(Promise), montado }
  let actual = null, params = {};

  const misModulos = () => MODULOS.filter(m => S && S.usuario.roles && S.usuario.roles[m.id]);
  /** Texto bajo el nombre en el encabezado (lo manda el servidor; si es una sesión vieja, se arma con los roles). */
  const perfilDe = u => u.perfil || (Object.values(u.roles || {}).map(r => ROLES[r]).filter(Boolean)[0] || '');
  const iniciales = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  const esCelular = () => !matchMedia('(min-width:1024px)').matches;
  const temaActual = () => document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  /* ===================== Datos guardados en el dispositivo (IndexedDB, por usuario) ===================== */
  const IDB = (() => {
    let dbp = null;
    const abrirDb = () => dbp || (dbp = new Promise((ok, mal) => {
      try {
        const r = indexedDB.open('marketview', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('datos');
        r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
      } catch (e) { mal(e); }
    }));
    const op = (modo, fn) => abrirDb().then(db => new Promise((ok, mal) => {
      const t = db.transaction('datos', modo), q = fn(t.objectStore('datos'));
      t.oncomplete = () => ok(q && q.result); t.onerror = () => mal(t.error); t.onabort = () => mal(t.error);
    })).catch(() => null);
    return { get: k => op('readonly', st => st.get(k)), set: (k, v) => op('readwrite', st => st.put(v, k)), vaciar: () => op('readwrite', st => st.clear()) };
  })();
  // Recargar la página (F5, ⟳, deslizar hacia abajo) = carga completa desde el servidor, sin usar lo guardado.
  const RECARGA = (() => { try { const n = performance.getEntriesByType('navigation')[0]; return !!n && n.type === 'reload'; } catch (e) { return false; } })();
  const completos = {};                 // acciones ya cargadas completas en esta recarga
  const SUBS = {};                      // accion → { mod, alDatos, v }
  const enCurso = {};                   // accion → Promise del refresco en segundo plano
  const COLA = [];                      // envíos pendientes, en orden
  let enviando = false, genCola = 0, ocupados = 0;
  const porRefrescar = new Set(), porForzar = new Set();
  const claveDatos = a => 'u:' + (S && S.usuario.id) + '|' + (paisActual() === 'HN' ? '' : paisActual() + '|') + a;
  function giro() { const b = $('#mvRef'); if (b) b.classList.toggle('girando', ocupados > 0 || COLA.length > 0 || enviando); }
  function ocupar(d) { ocupados = Math.max(0, ocupados + d); giro(); }
  function guardarDatos(accion, d) {
    if (!S || !d) return;
    if (SUBS[accion]) SUBS[accion].v = d._v || null;
    IDB.set(claveDatos(accion), { v: d._v || null, d: d, t: Date.now() });
  }
  async function cargarDatos(mod, accion, alDatos) {
    const s = SUBS[accion] = { mod: mod, alDatos: alDatos, v: null };
    if (!(RECARGA && !completos[accion])) {
      const g = await IDB.get(claveDatos(accion));
      if (g && g.d && SUBS[accion] === s) {
        s.v = g.v; alDatos(g.d, { cache: true });
        refrescarFondo(accion);
        return g.d;
      }
    }
    completos[accion] = true;
    const d = await api(accion, {});
    if (SUBS[accion] !== s) return d;
    guardarDatos(accion, d); alDatos(d, {});
    return d;
  }
  /** Pide los datos en segundo plano (con la huella de lo que ya hay: si no cambió, el servidor responde «sin cambios»). */
  function refrescarFondo(accion, forzar) {
    const s = SUBS[accion];
    if (!s || !S || DEMO) return Promise.resolve();
    if (COLA.length || enviando) { porRefrescar.add(accion); if (forzar) porForzar.add(accion); return Promise.resolve(); }
    if (enCurso[accion]) return enCurso[accion];
    const gen = genCola;
    ocupar(1);
    return (enCurso[accion] = api(accion, forzar ? {} : { _v: s.v }).then(d => {
      if (!d || SUBS[accion] !== s) return;
      // Si mientras tanto se guardó algo, esta respuesta puede no incluirlo: se repite al vaciarse la cola.
      if (gen !== genCola || COLA.length || enviando) { porRefrescar.add(accion); if (forzar) porForzar.add(accion); return; }
      if (d.sinCambios) return;
      guardarDatos(accion, d);
      s.alDatos(d, { fondo: true });
    }).catch(e => console.error(e)).finally(() => { delete enCurso[accion]; ocupar(-1); }));
  }
  function refrescarMod(mod, forzar) { Object.keys(SUBS).forEach(a => { if (SUBS[a].mod === mod) refrescarFondo(a, forzar); }); }
  function olvidarMod(mod) { Object.keys(SUBS).forEach(a => { if (!mod || SUBS[a].mod === mod) delete SUBS[a]; }); }

  /** Cola de envíos: uno a la vez, en orden. Nunca rechaza (el aviso de error lo da la cola). */
  function enviar(mod, accion, args, opts) {
    return new Promise(ok => {
      COLA.push({ mod: mod, accion: accion, args: args, opts: opts || {}, ok: ok });
      genCola++; giro(); procesarCola();
    });
  }
  let avisoRed = false;
  async function procesarCola() {
    if (enviando) return;
    enviando = true; giro();
    try {
      while (COLA.length && S) {
        const it = COLA[0];
        let args;
        try { args = typeof it.args === 'function' ? it.args() : it.args; } catch (e) { console.error(e); args = null; }
        if (args === null || args === undefined) { COLA.shift(); it.ok(null); continue; }
        try {
          const r = await api(it.accion, Object.assign({}, args, { _ligero: true }));
          COLA.shift(); avisoRed = false;
          try { it.opts.alListo && it.opts.alListo(r); } catch (e) { console.error(e); }
          it.ok(r);
        } catch (e) {
          if (e.codigo === 'red' && S) {           // sin conexión: se reintenta en unos segundos, en el mismo orden
            if (!avisoRed) { avisoRed = true; aviso('Sin conexión: sus cambios se enviarán al volver la conexión.', 'error'); }
            await new Promise(r => setTimeout(r, 5000));
            continue;
          }
          COLA.shift();
          aviso(e.message || 'No se pudo guardar el cambio.', 'error');
          try { it.opts.alFallar && it.opts.alFallar(e); } catch (x) { console.error(x); }
          porForzar.add('*' + it.mod);              // la pantalla vuelve a lo que diga el servidor
          it.ok({ error: e });
        }
      }
    } finally { enviando = false; giro(); }
    if (!S || COLA.length) return;
    // Cola vacía: se trae del servidor lo que quedó pendiente (y lo del módulo que tuvo un rechazo, completo).
    const forz = new Set(porForzar); porForzar.clear(); porRefrescar.clear();
    Object.keys(SUBS).forEach(a => refrescarFondo(a, forz.has(a) || forz.has('*' + SUBS[a].mod)));
  }
  window.addEventListener('beforeunload', e => { if (COLA.length || enviando) { e.preventDefault(); e.returnValue = 'Hay cambios que todavía se están enviando.'; return e.returnValue; } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S && actual) refrescarMod(actual); });

  /* ===================== Servidor ===================== */
  // opts.tiempo = segundos de espera (por defecto 60; las acciones que suben archivos, «…subir…», esperan 300).
  async function api(accion, args, opts) {
    if (DEMO) return demoApi(accion, args || {});
    const a2 = Object.assign({}, args || {});
    if (S && accion !== 'nucleo.login') a2._pais = paisActual();   // país de la solicitud (lo valida el servidor)
    const cuerpo = JSON.stringify({ action: accion, token: S && S.token, args: a2 });
    const seg = (opts && opts.tiempo) || (/\.subir/i.test(accion) ? 300 : 60);
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), seg * 1000);
    let r, j;
    try {
      // Sin encabezados: el navegador lo envía como texto simple y Apps Script no necesita permisos especiales (CORS).
      r = await fetch(API_URL, { method: 'POST', body: cuerpo, signal: ctrl.signal, redirect: 'follow' });
      j = await r.json();
    } catch (e) {
      throw falla('red', navigator.onLine === false ? 'Sin internet. Revise la conexión.' : 'No se pudo conectar con el servidor. Intente de nuevo.');
    } finally { clearTimeout(t); }
    if (!j.ok) {
      if (j.error === 'sesion' && accion !== 'nucleo.login') { cerrarLocal(); render(); aviso('Su sesión terminó. Vuelva a iniciar sesión.', 'error'); }
      throw falla(j.error || 'servidor', j.mensaje || 'Ocurrió un error en el servidor.');
    }
    return j.data;
  }
  function falla(codigo, msg) { const e = new Error(msg); e.codigo = codigo; return e; }

  /* Modo de prueba (config.js sin API_URL): no hay servidor; usuario «demo», contraseña «demo». */
  function demoApi(accion, a) {
    return new Promise((ok, mal) => setTimeout(() => {
      const u = { id: 'demo', nombre: 'Usuario de prueba', cargo: 'Modo de prueba', correo: '', inicio: '', roles: { mapa: 'editor', proyectos: 'editor', precios: 'editor', inventario: 'editor', dashboard: 'editor' } };
      if (accion === 'nucleo.login') return a.usuario === 'demo' && a.clave === 'demo' ? ok({ token: 'demo', usuario: u }) : mal(falla('credenciales', 'En modo de prueba use usuario «demo» y contraseña «demo».'));
      if (accion === 'nucleo.sesion') return ok({ usuario: u });
      if (accion === 'nucleo.logout' || accion === 'nucleo.ping') return ok({ pong: true });
      mal(falla('accion', 'Modo de prueba: no hay servidor para «' + accion + '».'));
    }, 350));
  }

  /* ===================== Avisos ===================== */
  let tAviso = 0;
  function aviso(texto, tipo, accion) {
    const el = $('#mv-toast');
    el.className = 'mv-toast' + (tipo === 'error' ? ' error' : '');
    el.innerHTML = '<span>' + esc(texto) + '</span>' + (accion ? '<button type="button">' + esc(accion.texto) + '</button>' : '');
    if (accion) el.querySelector('button').onclick = () => { el.hidden = true; accion.fn(); };
    el.hidden = false;
    clearTimeout(tAviso);
    tAviso = setTimeout(() => { el.hidden = true; }, accion ? 12000 : 4200);
  }

  /* ===================== Inicio de sesión ===================== */
  function vistaLogin(error, escrito) {
    const ult = escrito != null ? escrito : (store.get('mv_ultimo_usuario') || '');
    $('#app').innerHTML = `<main class="mv-login"><form class="mv-login-card" id="mvLogin" novalidate>
      <img class="mv-login-logo" src="icons/${temaActual() === 'dark' ? 'logo-oscuro' : 'logo-claro'}.png" alt="Duracreto">
      <h1>Market<b>View</b></h1>
      <p class="sub">Inteligencia de mercado y ventas</p>
      ${DEMO ? '<div class="mv-demo"><b>Modo de prueba.</b> Falta la dirección del servidor en config.js. Entre con usuario <b>demo</b> y contraseña <b>demo</b>.</div>' : ''}
      ${error ? `<div class="mv-error" role="alert">${esc(error)}</div>` : ''}
      <label class="mv-campo"><span>Usuario o correo</span><input class="mv-input" id="mvU" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(ult)}" placeholder="Ej.: despana" required></label>
      <label class="mv-campo"><span>Contraseña</span><div class="mv-clave"><input class="mv-input" id="mvP" name="password" type="password" autocomplete="current-password" required><button type="button" id="mvVer" aria-label="Mostrar contraseña" title="Mostrar contraseña">${I.ojo}</button></div></label>
      <button class="mv-btn primario ancho" id="mvEntrar" type="submit">Ingresar</button>
      <p class="pie">Si tiene usuario en Duracreto 360, use esa misma contraseña.<br>¿Problemas para entrar? Escriba a Diego España.</p>
    </form></main>`;
    const f = $('#mvLogin'), u = $('#mvU'), p = $('#mvP');
    (ult ? p : u).focus();
    $('#mvVer').onclick = () => { const v = p.type === 'password'; p.type = v ? 'text' : 'password'; $('#mvVer').setAttribute('aria-label', v ? 'Ocultar contraseña' : 'Mostrar contraseña'); };
    f.onsubmit = async ev => {
      ev.preventDefault();
      if (!u.value.trim() || !p.value) return vistaLogin('Escriba su usuario y contraseña.', u.value);
      const b = $('#mvEntrar'); b.disabled = true; b.innerHTML = '<span class="mv-giro"></span> Ingresando…';
      try {
        const d = await api('nucleo.login', { usuario: u.value.trim(), clave: p.value, dispositivo: dispositivo() });
        S = { token: d.token, usuario: d.usuario };
        store.set(K.ses, S); store.set('mv_ultimo_usuario', u.value.trim());
        render();
      } catch (e) {
        vistaLogin(e.message, u.value);
      }
    };
  }
  function dispositivo() {
    const ua = navigator.userAgent;
    const so = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Otro';
    return so + (instalada() ? ' · app' : ' · navegador');
  }
  /** Descarta los módulos montados (antes de redibujar todo): ocultar() y desmontar() de cada uno, y se olvidan sus div. */
  function soltarModulos() {
    Object.keys(EST).forEach(k => {
      const def = REG[k];
      try { def && def.ocultar && def.ocultar(); } catch (e) { console.error(e); }
      try { def && def.desmontar && EST[k].montado && def.desmontar(); } catch (e) { console.error(e); }
      delete EST[k];
    });
    olvidarMod(null);
    actual = null;
  }
  function cerrarLocal() {
    S = null; store.del(K.ses);
    COLA.length = 0; olvidarMod(null);
    IDB.vaciar();                       // lo guardado en el dispositivo se borra al cerrar sesión
    soltarModulos();
  }
  async function cerrarSesion() {
    const tk = S && S.token;
    cerrarLocal();
    render();
    if (tk && !DEMO) fetch(API_URL, { method: 'POST', body: JSON.stringify({ action: 'nucleo.logout', token: tk }) }).catch(() => {});
  }

  /* ===================== Estructura de la app ===================== */
  function vistaApp() {
    MODX.proyectos.nom = MODX.proyectos.largo = (S.usuario.roles || {}).proyectos === 'asesor' ? 'Mis proyectos' : 'Proyectos';   // chat Mapa: etiqueta según el rol
    const mods = misModulos();
    if (!mods.length) {
      $('#app').innerHTML = `<main class="mv-login"><div class="mv-login-card" style="text-align:center"><h1>Sin acceso</h1><p class="sub">Su usuario no tiene acceso a ningún módulo de MarketView. Pida acceso a Diego España.</p><button class="mv-btn ancho" id="mvSalir">Cerrar sesión</button></div></main>`;
      $('#mvSalir').onclick = cerrarSesion; return;
    }
    $('#app').innerHTML = `
      <header class="mv-top">
        <a class="mv-marca" href="#${mods[0].id}" aria-label="Inicio de MarketView"><img src="icons/icon-192.png" alt=""><b><span class="mv-marca-app">MarketView</span><span class="mv-marca-mod" id="mvTit"></span></b></a>
        ${chipPais()}
        <nav class="mv-nav" id="mvNav" aria-label="Módulos" ${mods.length < 2 ? 'data-uno' : ''}>
          ${mods.map(m => `<button data-mod="${m.id}" title="${esc(m.largo)}"><span class="ic">${I[m.id] || I.mapa}</span><em>${esc(m.nom)}</em></button>`).join('')}
        </nav>
        <div class="mv-top-acc">
          <button class="mv-quien" id="mvYo" aria-label="Menú de ${esc(S.usuario.nombre)}" aria-haspopup="true"><b>${esc(S.usuario.nombre)}</b><small>${esc(perfilDe(S.usuario))}</small></button>
          <button class="mv-ib" id="mvRef" title="Actualizar" aria-label="Actualizar">${I.actualizar}</button>
          <button class="mv-ib" id="mvTemaB" title="Modo oscuro" aria-label="Modo oscuro" aria-pressed="${temaActual() === 'dark'}">${I.luna}</button>
          <button class="mv-ib mv-ib-yo" id="mvYoCel" aria-label="Menú de ${esc(S.usuario.nombre)}" aria-haspopup="true">${I.persona}</button>
        </div>
      </header>
      <main id="mv-main" class="${mods.length < 2 && esCelular() ? 'sin-nav' : ''}"></main>`;
    if (mods.length < 2 && esCelular()) $('#mvNav').hidden = true;
    $('#mvNav').onclick = e => { const b = e.target.closest('[data-mod]'); if (b) irA(b.dataset.mod); };
    $('#mvYo').onclick = abrirMenu; $('#mvYoCel').onclick = abrirMenu;
    $('#mvTemaB').onclick = () => { cambiarTema(); $('#mvTemaB').setAttribute('aria-pressed', String(temaActual() === 'dark')); };
    $('#mvRef').onclick = recargar;
    const bp = $('#mvPais'); if (bp && !bp.disabled) bp.onclick = () => menuPais(bp);
    activarDeslizar($('#mv-main'));
    giro();
    abrir(modDesdeHash() || store.get(K.mod) || mods[0].id);
    sugerirInstalar();
    if (params.resumen) verResumen(params.resumen); else setTimeout(buscarResumen, 1500);   // chat Mapa: resumen del sábado
  }

  /** ⟳ y deslizar hacia abajo: recarga la página = todo completo desde el servidor. */
  function recargar() { const b = $('#mvRef'); if (b) b.classList.add('girando'); setTimeout(() => location.reload(), 150); }
  function activarDeslizar(main) {
    if (!main || !('ontouchstart' in window)) return;
    let y0 = null, dy = 0, ind = null;
    const arriba = t => { for (let e = t; e && e !== document.body; e = e.parentElement) { if (e.scrollTop > 0) return false; } return (window.scrollY || 0) <= 0; };
    main.addEventListener('touchstart', e => {
      y0 = null; dy = 0;
      if (e.touches.length !== 1 || e.target.closest('.leaflet-container, input, textarea, select, [data-sin-deslizar]') || !arriba(e.target)) return;
      y0 = e.touches[0].clientY;
    }, { passive: true });
    main.addEventListener('touchmove', e => {
      if (y0 === null) return;
      dy = e.touches[0].clientY - y0;
      if (dy <= 0) { if (ind) { ind.remove(); ind = null; } return; }
      if (!ind) { ind = document.createElement('div'); ind.className = 'mv-deslizar'; ind.innerHTML = I.actualizar; document.body.appendChild(ind); }
      const k = Math.min(1, dy / 90);
      ind.style.transform = 'translate(-50%,' + Math.round(k * 64) + 'px) rotate(' + Math.round(k * 270) + 'deg)';
      ind.classList.toggle('listo', dy > 90);
    }, { passive: true });
    main.addEventListener('touchend', () => {
      if (ind) { ind.remove(); ind = null; }
      if (y0 !== null && dy > 90) recargar();
      y0 = null; dy = 0;
    });
  }

  function modDesdeHash() {
    const h = decodeURIComponent(location.hash.replace(/^#/, ''));
    const [id, q] = h.split('?');
    if (!MODX[id]) return null;
    params = Object.fromEntries(new URLSearchParams(q || ''));
    return id;
  }
  function irA(id, p) {
    const q = p && Object.keys(p).length ? '?' + new URLSearchParams(p).toString() : '';
    if (location.hash === '#' + id + q) abrir(id); else location.hash = id + q;
  }
  window.addEventListener('hashchange', () => { if (S) { const id = modDesdeHash(); if (id) abrir(id); if (id && params.resumen) verResumen(params.resumen); } });

  async function abrir(id) {
    const mods = misModulos();
    if (!mods.some(m => m.id === id)) id = mods[0].id;
    const m = MODX[id];
    if (location.hash.replace(/^#/, '').split('?')[0] !== id) history.replaceState(null, '', '#' + id);
    store.set(K.mod, id);
    document.title = 'MarketView';            // corto: es lo que se ve en la barra de la ventana y en la pestaña
    const tit = $('#mvTit'); if (tit) tit.textContent = m.largo;
    document.querySelectorAll('#mvNav [data-mod]').forEach(b => { if (b.dataset.mod === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });

    if (actual && actual !== id && EST[actual]) {
      EST[actual].el.hidden = true;
      try { REG[actual] && REG[actual].ocultar && REG[actual].ocultar(); } catch (e) { console.error(e); }
    }
    actual = id;
    const main = $('#mv-main');
    if (!main) return;
    let st = EST[id];
    if (!st || !main.contains(st.el)) {
      const el = document.createElement('section');
      el.className = 'mv-mod'; el.id = 'mod-' + id; el.setAttribute('aria-label', m.largo);
      el.innerHTML = '<div class="mv-pronto"><span class="mv-giro" style="width:28px;height:28px;color:var(--accent)"></span></div>';
      main.appendChild(el);
      st = EST[id] = { el: el, montado: false };
    }
    st.el.hidden = false;
    if (paisActual() === 'SV' && NO_SV[id]) {     // módulo sin datos de El Salvador: aviso (el botón se queda para el futuro)
      const n = NO_SV[id];
      st.montado = false; st.el.classList.add('relleno');
      st.el.innerHTML = `<div class="mv-pronto"><div class="ic">${I[id] || I.mapa}</div><span class="etq">${esc(n.etq)}</span><h2>${esc(m.largo)} · El Salvador</h2><p>${esc(n.txt)}</p></div>`;
      return;
    }
    try {
      await cargarModulo(m);
      if (actual !== id) return;
      const def = REG[id], ctx = contexto(id);
      st.el.classList.toggle('relleno', def.relleno !== false);
      if (!st.montado) { st.el.innerHTML = ''; st.montado = true; await def.montar(st.el, ctx); }
      else { if (def.mostrar) await def.mostrar(ctx); refrescarMod(id); }
    } catch (e) {
      console.error(e);
      st.montado = false;
      st.el.classList.add('relleno');
      st.el.innerHTML = `<div class="mv-pronto"><div class="ic">${I[id] || I.mapa}</div><h2>No se pudo abrir ${esc(m.largo)}</h2><p>${esc(e.codigo === 'red' ? e.message : 'Revise su conexión e intente de nuevo.')}</p><button class="mv-btn primario" id="mvReint">Intentar de nuevo</button></div>`;
      $('#mvReint', st.el).onclick = () => { delete CARGAS[m.id]; abrir(id); };
    }
  }

  const CARGAS = {};
  function cargarModulo(m) {
    if (REG[m.id]) return Promise.resolve();
    if (CARGAS[m.id]) return CARGAS[m.id];
    const base = m.dir + '/' + m.dir;
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = base + '.css?v=' + VERSION; css.onerror = () => css.remove(); // el .css es opcional
    document.head.appendChild(css);
    return (CARGAS[m.id] = new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = base + '.js?v=' + VERSION; s.async = true;
      s.onload = () => REG[m.id] ? ok() : mal(falla('modulo', 'El módulo ' + m.id + ' no se registró.'));
      s.onerror = () => { s.remove(); delete CARGAS[m.id]; mal(falla('red', 'No se pudo descargar el módulo. Revise la conexión.')); };
      document.body.appendChild(s);
    }));
  }

  function contexto(id) {
    return {
      usuario: S.usuario, rol: S.usuario.roles[id], modulo: id, params: Object.assign({}, params),
      api: api, aviso: aviso, abrir: irA, tema: temaActual, esCelular: esCelular, version: VERSION, demo: DEMO,
      cargar: (accion, alDatos) => cargarDatos(id, accion, alDatos),
      refrescar: forzar => refrescarMod(id, forzar),
      enviar: (accion, args, opts) => enviar(id, accion, args, opts)
    };
  }

  /* ===================== Menú de usuario ===================== */
  function abrirMenu() {
    cerrarMenu();
    const u = S.usuario, dark = temaActual() === 'dark';
    const roles = MODULOS.filter(m => u.roles[m.id]).map(m => `<span class="mv-rol">${esc(m.largo)}: <b>${esc(ROLES[u.roles[m.id]] || u.roles[m.id])}</b></span>`).join('');
    const capa = document.createElement('div'); capa.className = 'mv-capa'; capa.id = 'mvCapa';
    const menu = document.createElement('div'); menu.className = 'mv-menu'; menu.id = 'mvMenu'; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Menú de usuario');
    menu.innerHTML = `<div class="mv-menu-h"><span class="mv-yo">${esc(iniciales(u.nombre))}</span><div><b>${esc(u.nombre)}</b><small>${esc(u.cargo || u.id)}</small></div></div>
      <div class="mv-roles">${roles}</div>
      <button class="mv-mi" id="mvTema" role="switch" aria-checked="${dark}">${I.luna}<span>Modo oscuro</span><span class="mv-sw ${dark ? 'on' : ''}" aria-hidden="true"></span></button>
      ${tieneResumen() ? `<button class="mv-mi" id="mvRes">${I.resumen}<span>Mis resúmenes</span></button>` : ''}
      ${instalada() ? '' : `<button class="mv-mi" id="mvInst">${I.instalar}<span>Instalar en el celular</span></button>`}
      <button class="mv-mi" id="mvAct">${I.actualizar}<span>Buscar actualizaciones</span></button>
      <button class="mv-mi peligro" id="mvSal">${I.salir}<span>Cerrar sesión</span></button>
      <div class="mv-ver">Duracreto MarketView · versión ${VERSION}${DEMO ? ' · modo de prueba' : ''}</div>`;
    document.body.append(capa, menu);
    capa.onclick = cerrarMenu;
    $('#mvTema').onclick = () => { cambiarTema(); abrirMenu(); };
    if ($('#mvInst')) $('#mvInst').onclick = () => { cerrarMenu(); instalar(); };
    $('#mvAct').onclick = actualizarApp;
    if ($('#mvRes')) $('#mvRes').onclick = () => { cerrarMenu(); misResumenes(); };
    $('#mvSal').onclick = () => { cerrarMenu(); cerrarSesion(); };
    document.addEventListener('keydown', escMenu);
    $('#mvTema').focus();
  }
  function escMenu(e) { if (e.key === 'Escape') cerrarMenu(); }
  function cerrarMenu() { ['#mvCapa', '#mvMenu', '#mvModal'].forEach(s => { const x = $(s); if (x) x.remove(); }); document.removeEventListener('keydown', escMenu); }

  function cambiarTema() {
    const n = temaActual() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = n;
    try { localStorage.setItem(K.tema, n); } catch (e) {}
    window.dispatchEvent(new CustomEvent('mv:tema', { detail: { tema: n } }));
    const b = $('#mvTemaB'); if (b) b.setAttribute('aria-pressed', String(n === 'dark'));
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!document.documentElement.dataset.theme) window.dispatchEvent(new CustomEvent('mv:tema', { detail: { tema: temaActual() } })); });

  async function actualizarApp() {
    cerrarMenu(); aviso('Buscando actualizaciones…');
    try { const r = await navigator.serviceWorker?.getRegistration(); if (r) await r.update(); } catch (e) {}
    setTimeout(() => location.reload(), 600);
  }

  /* ===================== Instalación en el celular ===================== */
  let promptInstalar = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptInstalar = e; });
  window.addEventListener('appinstalled', () => { promptInstalar = null; aviso('MarketView quedó instalada en su celular.'); });
  const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  async function instalar() {
    if (promptInstalar) { promptInstalar.prompt(); try { await promptInstalar.userChoice; } catch (e) {} promptInstalar = null; return; }
    const capa = document.createElement('div'); capa.className = 'mv-capa'; capa.id = 'mvCapa';
    const md = document.createElement('div'); md.className = 'mv-modal'; md.id = 'mvModal'; md.setAttribute('role', 'dialog');
    md.innerHTML = esIOS()
      ? `<h2>Instalar en iPhone</h2><ol><li>Abra esta página en <b>Safari</b>.</li><li>Toque <b>Compartir</b> ${I.compartir} (abajo).</li><li>Elija <b>Agregar a pantalla de inicio</b> y toque <b>Agregar</b>.</li></ol><button class="mv-btn primario ancho" id="mvOk">Entendido</button>`
      : `<h2>Instalar en Android</h2><ol><li>Abra esta página en <b>Chrome</b>.</li><li>Toque el menú <b>⋮</b> (arriba a la derecha).</li><li>Elija <b>Instalar aplicación</b> (o <i>Agregar a la pantalla principal</i>).</li></ol><button class="mv-btn primario ancho" id="mvOk">Entendido</button>`;
    document.body.append(capa, md);
    capa.onclick = cerrarMenu; $('#mvOk').onclick = cerrarMenu; $('#mvOk').focus();
  }
  function sugerirInstalar() {
    if (instalada() || !esCelular() || store.get(K.tip) || $('#mvTip')) return;
    setTimeout(() => {
      if (!S || instalada() || $('#mvTip')) return;
      const t = document.createElement('div'); t.className = 'mv-tip'; t.id = 'mvTip';
      t.innerHTML = `<img src="icons/icon-192.png" alt=""><div><b>Instale MarketView</b><br>Ábrala como una app desde su pantalla de inicio.</div><button class="mv-btn primario" id="mvTipSi" style="height:36px;padding:0 12px">Instalar</button><button class="x" id="mvTipNo" aria-label="Cerrar">×</button>`;
      document.body.appendChild(t);
      const fuera = () => { t.remove(); store.set(K.tip, Date.now()); };
      $('#mvTipSi').onclick = () => { fuera(); instalar(); };
      $('#mvTipNo').onclick = fuera;
    }, 2500);
  }


  /* ===================== Resúmenes del sábado (chat Mapa · servidor: Reporte.gs) ===================== */
  // Cada sábado el servidor deja el resumen de cada asesor (y el del equipo para gerencia). Al abrir la app, si hay uno sin ver,
  // baja una tarjeta desde arriba; «Ver completo» lo abre a pantalla completa. «Mis resúmenes» (menú) muestra los anteriores.
  function tieneResumen() { return !!(S && S.usuario && S.usuario.roles && S.usuario.roles.proyectos) && !DEMO; }
  async function buscarResumen() {
    if (!tieneResumen() || document.getElementById('mvResCard')) return;
    try { const d = await api('proyectos.cargarResumen', {}); if (d && d.pendiente && S) tarjetaResumen(d.pendiente); } catch (e) {}
  }
  function marcarVisto(id) { api('proyectos.verResumen', { id: id }).catch(() => {}); }
  function tarjetaResumen(r) {
    const c = r.cifras || {}, k = [['Facturado', c.f], ['De su meta', c.m], ['Necesita por día', c.d]].filter(x => x[1] && x[1] !== '—');
    const el = document.createElement('div'); el.className = 'mv-res-card'; el.id = 'mvResCard'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Su resumen');
    el.innerHTML = `<div class="mv-res-et">${I.resumen}<span>${r.tipo === 'mes' ? 'Cierre del mes' : 'Su avance del mes'}</span></div>
      <b class="mv-res-tit">${esc(r.titulo)}</b><p>${esc(r.frase)}</p>
      ${k.length ? `<div class="mv-res-k">${k.map(x => `<div><small>${esc(x[0])}</small><b>${esc(x[1])}</b></div>`).join('')}</div>` : ''}
      <div class="mv-res-acc"><button class="mv-btn" data-no>Más tarde</button><button class="mv-btn primario" data-si>Ver completo</button></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('abierta'));
    const quitar = () => { el.classList.remove('abierta'); setTimeout(() => el.remove(), 250); marcarVisto(r.id); };
    el.querySelector('[data-no]').onclick = quitar;
    el.querySelector('[data-si]').onclick = () => { quitar(); verResumen(r.id, r); };
  }
  function capaResumen(titulo) {
    cerrarResumen();
    const c = document.createElement('div'); c.className = 'mv-res-capa'; c.id = 'mvResCapa'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', titulo);
    c.innerHTML = `<div class="mv-res-bar"><button class="mv-ib" data-cerrar aria-label="Cerrar">${I.cerrar}</button><b>${esc(titulo)}</b></div><div class="mv-res-cuerpo"><div class="mv-pronto"><span class="mv-giro" style="width:28px;height:28px;color:var(--accent)"></span></div></div>`;
    document.body.appendChild(c);
    c.querySelector('[data-cerrar]').onclick = cerrarResumen;
    document.addEventListener('keydown', escResumen);
    return c.querySelector('.mv-res-cuerpo');
  }
  function escResumen(e) { if (e.key === 'Escape') cerrarResumen(); }
  function cerrarResumen() { const c = document.getElementById('mvResCapa'); if (c) c.remove(); document.removeEventListener('keydown', escResumen); }
  async function verResumen(id, r) {
    if (location.hash.indexOf('resumen=') >= 0) history.replaceState(null, '', '#' + (actual || 'proyectos'));
    const cuerpo = capaResumen((r && r.titulo) || 'Resumen');
    try {
      if (!r || !r.html) r = (await api('proyectos.cargarResumen', { id: id })).resumen;
      if (!document.getElementById('mvResCapa')) return;
      document.querySelector('#mvResCapa .mv-res-bar b').textContent = r.titulo;
      const f = document.createElement('iframe'); f.className = 'mv-res-html'; f.title = r.titulo;
      f.srcdoc = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style>' + r.html;
      f.onload = () => {   // los enlaces del resumen («Ponerme al día», «Ver su resumen») se abren dentro de la app
        try { f.contentDocument.addEventListener('click', e => {
          const a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
          const h = a.getAttribute('href'), i = h.indexOf('#'); if (i < 0) return;
          e.preventDefault(); const [mod, q] = h.slice(i + 1).split('?'), p = Object.fromEntries(new URLSearchParams(q || ''));
          if (p.resumen) verResumen(p.resumen); else { cerrarResumen(); irA(mod, p); }
        }); } catch (e) {}
      };
      cuerpo.innerHTML = ''; cuerpo.appendChild(f);
      if (!r.leido) marcarVisto(r.id);
    } catch (e) { cuerpo.innerHTML = `<div class="mv-pronto"><h2>No se pudo abrir el resumen</h2><p>${esc(e.message || 'Revise su conexión.')}</p></div>`; }
  }
  async function misResumenes() {
    const cuerpo = capaResumen('Mis resúmenes');
    try {
      const d = await api('proyectos.cargarResumen', {}), l = (d && d.lista) || [];
      if (!document.getElementById('mvResCapa')) return;
      cuerpo.innerHTML = l.length ? `<div class="mv-res-lista">${l.map(r => `<button class="mv-res-it" data-id="${esc(r.id)}"><span><b>${esc(r.titulo)}</b><small>${esc(r.frase)}</small></span><em>${esc(String(r.generado).slice(0, 10))}${r.leido ? '' : ' · nuevo'}</em></button>`).join('')}</div>`
        : `<div class="mv-pronto"><div class="ic">${I.resumen}</div><h2>Todavía no hay resúmenes</h2><p>Le llega uno los lunes y viernes, y el cierre de cada mes el día 3: cómo va contra su meta, con lo facturado en SAP.</p></div>`;
      cuerpo.querySelectorAll('[data-id]').forEach(b => { b.onclick = () => verResumen(b.dataset.id); });
    } catch (e) { cuerpo.innerHTML = `<div class="mv-pronto"><h2>No se pudieron cargar</h2><p>${esc(e.message || 'Revise su conexión.')}</p></div>`; }
  }

  /* ===================== Arranque ===================== */
  function render() { cerrarMenu(); if (!S) vistaLogin(); else vistaApp(); }

  // API pública para los módulos
  window.MV = {
    version: VERSION, demo: DEMO,
    registrar(id, def) {
      if (!MODX[id]) { console.error('MarketView: módulo desconocido «' + id + '»'); return; }
      if (!def || typeof def.montar !== 'function') { console.error('MarketView: el módulo «' + id + '» no tiene montar(el, ctx)'); return; }
      REG[id] = def;
    },
    api: api, aviso: aviso, abrir: irA, escapar: esc, icono: id => I[id] || '',
    /** Pantalla «Pronto» para módulos en construcción (la usan los marcadores de posición). */
    pronto(el, o) {
      el.innerHTML = `<div class="mv-pronto"><div class="ic">${I[o.icono] || I.mapa}</div><span class="etq">${esc(o.etiqueta || 'En construcción')}</span><h2>${esc(o.titulo)}</h2><p>${esc(o.texto)}</p><button class="mv-btn" data-ping>Probar conexión con el servidor</button></div>`;
      el.querySelector('[data-ping]').onclick = async ev => {
        const b = ev.currentTarget; b.disabled = true;
        try { await api('nucleo.ping'); aviso(DEMO ? 'Modo de prueba: todavía no hay servidor configurado.' : 'Conexión correcta con el servidor.'); }
        catch (e) { aviso(e.message, 'error'); } finally { b.disabled = false; }
      };
    },
    usuario: () => (S ? S.usuario : null), tema: temaActual,
    /** Hay envíos pendientes en la cola (para que un módulo no se recargue encima). */
    pendientes: () => COLA.length + (enviando ? 1 : 0),
    /** Abre un resumen del sábado a pantalla completa (chat Mapa). */
    verResumen: id => verResumen(id)
  };

  render();
  // Refresca nombre y roles con el servidor sin hacer esperar (si cambiaron en la Hoja, se aplican aquí).
  if (S) api('nucleo.sesion').then(d => {
    if (!S || !d || !d.usuario) return;
    const antes = JSON.stringify(S.usuario.roles), antesP = JSON.stringify(S.usuario.paises || null);
    S.usuario = d.usuario; store.set(K.ses, S);
    if (JSON.stringify(d.usuario.roles) !== antes || JSON.stringify(d.usuario.paises || null) !== antesP) { soltarModulos(); render(); }   // roles nuevos: cada módulo se vuelve a montar limpio
  }).catch(() => {});

  // Service worker: instalación y apertura rápida. Avisa cuando hay una versión nueva.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      const yaHabia = !!navigator.serviceWorker.controller; // la primera visita no es «versión nueva»
      navigator.serviceWorker.register('sw.js').then(reg => {
        reg.addEventListener('updatefound', () => {
          const w = reg.installing; if (!w) return;
          w.addEventListener('statechange', () => {
            if (w.state === 'activated' && yaHabia) aviso('Hay una versión nueva de MarketView.', '', { texto: 'Actualizar', fn: () => location.reload() });
          });
        });
      }).catch(() => {});
    });
  }
  let anchoCel = esCelular();
  window.addEventListener('resize', () => { if (S && esCelular() !== anchoCel) { anchoCel = esCelular(); vistaAppKeep(); } });
  function vistaAppKeep() {
    // Cambió entre celular y computadora: el menú pasa de abajo (celular) al encabezado (computadora); los módulos no se vuelven a montar.
    const nav = $('#mvNav'), main = $('#mv-main');
    if (nav && main) { const uno = misModulos().length < 2; nav.hidden = uno && esCelular(); main.classList.toggle('sin-nav', uno && esCelular()); }
  }
})();
