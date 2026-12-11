/**
 * DURACRETO · MarketView — RANKING (la carrera de los asesores)                 Archivo del chat Mapa. Servidor: apps-script/Ranking.gs
 *
 * Cada asesor avanza según el % de SU meta del mes en Lempiras (facturado SAP ÷ meta): todos compiten parejo aunque las metas sean distintas.
 * Filtro «Contado»: % de lo facturado que es de contado (solo cuando SAP manda la condición de pago). Podio de los tres primeros.
 * Cada asesor elige su vehículo tocando su carril (el editor puede cambiar el de cualquiera).
 * Todos ven solo puntos (1,000 = su meta) para poder compartir capturas. Editor y visualizador ven los Lempiras solo al pasar el mouse
 * sobre el vehículo o el avatar del podio; a los asesores el servidor nunca se los manda.
 * Íconos: Twemoji (CC BY 4.0) y Noto Emoji (Apache 2.0) copiados en ranking/v/ para que funcionen sin conexión; pegaso.svg (sobre el caballo
 * de Fluent Emoji, MIT) y jaguar.svg dibujados para MarketView.
 */
(function () {
  'use strict';
  const V = {   // vehículos: imagen (Twemoji), voltear para que mire a la derecha (f), girar en grados (r), estela y terreno del carril
    motollamas: { n: 'Moto con llamas', i: '1f3cd', f: 1, e: 'fuego', t: 'pista' },
    pickup:     { n: 'Pickup tipo Hilux', i: '1f6fb', f: 1, e: 'polvo', t: 'tierra' },
    lancha:     { n: 'Lancha', i: '1f6a4', f: 1, e: 'agua', t: 'agua' },
    turismo:    { n: 'Carro turismo', i: '1f697', f: 1, e: 'viento', t: 'pista' },
    velero:     { n: 'Velero', i: '26f5', f: 0, e: 'agua', t: 'agua' },
    monstruo:   { n: 'Camión monstruo', i: '1f699', f: 1, e: 'polvo', t: 'tierra', c: 'monstruo' },
    jaguar:     { n: 'Jaguar', i: 'jaguar', f: 0, e: 'polvo', t: 'selva' },
    harley:     { n: 'Harley-Davidson', i: '1f3cd', f: 1, e: 'viento', t: 'ruta', c: 'harley' },
    pegaso:     { n: 'Unicornio / Pegaso', i: 'pegaso', f: 1, e: 'brillo', t: 'cielo' },
    f1:         { n: 'Fórmula 1', i: 'f1', f: 1, e: 'fuego', t: 'pista', c: 'formula' },
    deportiva:  { n: 'Deportivo rosa', i: '1f3ce', f: 1, e: 'brillo', t: 'pista', c: 'rosa', b: '1f496' },
    caballo:    { n: 'Caballo de carreras', i: '1f3c7', f: 1, e: 'polvo', t: 'tierra' },
    cohete:     { n: 'Cohete', i: '1f680', f: 0, e: 'fuego', t: 'cielo', c: 'cohete' },
    tiburon:    { n: 'Tiburón', i: 'tiburon', f: 0, e: 'agua', t: 'agua' },          // OpenMoji, de lado nadando
    aguila:     { n: 'Águila', i: 'aguila', f: 1, e: 'viento', t: 'cielo' },          // Fluent Emoji, en vuelo
    delfin:     { n: 'Delfín', i: '1f42c', f: 1, e: 'agua', t: 'agua' },
    scooter:    { n: 'Scooter', i: '1f6f5', f: 1, e: 'viento', t: 'pista' },
    camion:     { n: 'Camión', i: '1f69a', f: 1, e: 'polvo', t: 'tierra' },
    // ---- Nuevos (11/12/2026): animales veloces o inteligentes ----
    leopardo:   { n: 'Leopardo', i: '1f406', f: 1, e: 'polvo', t: 'selva' },
    tigre:      { n: 'Tigre', i: '1f405', f: 1, e: 'polvo', t: 'selva' },
    mustang:    { n: 'Mustang salvaje', i: 'mustang', f: 1, e: 'polvo', t: 'tierra' },
    conejo:     { n: 'Conejo veloz', i: '1f407', f: 1, e: 'viento', t: 'tierra' },
    galgo:      { n: 'Galgo', i: '1f415', f: 1, e: 'viento', t: 'pista' },
    gato:       { n: 'Gato ágil', i: '1f408', f: 1, e: 'viento', t: 'ruta' },
    pantera:    { n: 'Pantera negra', i: '1f408-200d-2b1b', f: 1, e: 'brillo', t: 'selva' },
    canguro:    { n: 'Canguro', i: '1f998', f: 1, e: 'polvo', t: 'tierra' },
    ardilla:    { n: 'Ardilla', i: '1f43f', f: 1, e: 'viento', t: 'selva' },
    elefante:   { n: 'Elefante sabio', i: '1f418', f: 1, e: 'polvo', t: 'tierra' },
    rinoceronte:{ n: 'Rinoceronte', i: '1f98f', f: 1, e: 'polvo', t: 'tierra' },
    bisonte:    { n: 'Bisonte', i: '1f9ac', f: 1, e: 'polvo', t: 'tierra' },
    cocodrilo:  { n: 'Cocodrilo', i: '1f40a', f: 1, e: 'agua', t: 'agua' },
    basilisco:  { n: 'Basilisco', i: '1f98e', f: 1, e: 'agua', t: 'selva' },
    trex:       { n: 'T-Rex', i: '1f996', f: 1, e: 'polvo', t: 'selva' },
    ballena:    { n: 'Ballena', i: '1f40b', f: 1, e: 'agua', t: 'agua' },
    pez:        { n: 'Pez tropical', i: '1f420', f: 1, e: 'agua', t: 'agua' },
    foca:       { n: 'Foca', i: '1f9ad', f: 1, e: 'agua', t: 'agua' },
    paloma:     { n: 'Paloma mensajera', i: '1f54a', f: 1, e: 'viento', t: 'cielo' },
    tortuga:    { n: 'Tortuga (paso firme)', i: '1f422', f: 1, e: 'polvo', t: 'tierra' },
    // ---- Mitológicos ----
    dragon:     { n: 'Dragón', i: '1f409', f: 1, e: 'fuego', t: 'cielo' },
    fenix:      { n: 'Fénix', i: '1f426-200d-1f525', f: 1, e: 'fuego', t: 'cielo' },
    sirena:     { n: 'Sirena', i: '1f9dc-200d-2640-fe0f', f: 1, e: 'agua', t: 'agua' },
    triton:     { n: 'Tritón', i: '1f9dc-200d-2642-fe0f', f: 1, e: 'agua', t: 'agua' },
    // ---- Deportistas (ella y él) ----
    corredora:  { n: 'Corredora', i: '1f3c3-200d-2640-fe0f', f: 1, e: 'viento', t: 'pista' },
    corredor:   { n: 'Corredor', i: '1f3c3-200d-2642-fe0f', f: 1, e: 'viento', t: 'pista' },
    ciclistam:  { n: 'Ciclista (ella)', i: '1f6b4-200d-2640-fe0f', f: 1, e: 'viento', t: 'ruta' },
    ciclistah:  { n: 'Ciclista (él)', i: '1f6b4-200d-2642-fe0f', f: 1, e: 'viento', t: 'ruta' },
    mtbm:       { n: 'Bici de montaña (ella)', i: '1f6b5-200d-2640-fe0f', f: 1, e: 'polvo', t: 'tierra' },
    mtbh:       { n: 'Bici de montaña (él)', i: '1f6b5-200d-2642-fe0f', f: 1, e: 'polvo', t: 'tierra' },
    surfm:      { n: 'Surfista (ella)', i: '1f3c4-200d-2640-fe0f', f: 1, e: 'agua', t: 'agua' },
    surfh:      { n: 'Surfista (él)', i: '1f3c4-200d-2642-fe0f', f: 1, e: 'agua', t: 'agua' },
    nadadora:   { n: 'Nadadora', i: '1f3ca-200d-2640-fe0f', f: 1, e: 'agua', t: 'agua' },
    nadador:    { n: 'Nadador', i: '1f3ca-200d-2642-fe0f', f: 1, e: 'agua', t: 'agua' },
    remera:     { n: 'Remera', i: '1f6a3-200d-2640-fe0f', f: 1, e: 'agua', t: 'agua' },
    remero:     { n: 'Remero', i: '1f6a3-200d-2642-fe0f', f: 1, e: 'agua', t: 'agua' },
    snowboard:  { n: 'Snowboard', i: '1f3c2', f: 1, e: 'brillo', t: 'cielo' },
    esqui:      { n: 'Esquiador', i: '26f7', f: 1, e: 'brillo', t: 'cielo' },
    // ---- Vehículos ----
    locomotora: { n: 'Locomotora', i: '1f682', f: 1, e: 'polvo', t: 'ruta' },
    trenbala:   { n: 'Tren bala', i: '1f684', f: 1, e: 'viento', t: 'pista' },
    tractor:    { n: 'Tractor', i: '1f69c', f: 1, e: 'polvo', t: 'tierra' },
    ambulancia: { n: 'Ambulancia', i: '1f691', f: 1, e: 'viento', t: 'ruta' },
    bomberos:   { n: 'Camión de bomberos', i: '1f692', f: 1, e: 'agua', t: 'ruta' },
    patrulla:   { n: 'Patrulla', i: '1f693', f: 1, e: 'viento', t: 'ruta' },
    taxi:       { n: 'Taxi', i: '1f695', f: 1, e: 'viento', t: 'ruta' },
    bus:        { n: 'Bus', i: '1f68c', f: 1, e: 'polvo', t: 'ruta' },
    rastra:     { n: 'Rastra', i: '1f69b', f: 1, e: 'polvo', t: 'ruta' },
    bici:       { n: 'Bicicleta', i: '1f6b2', f: 1, e: 'viento', t: 'ruta' },
    patinetaE:  { n: 'Patineta eléctrica', i: '1f6f4', f: 1, e: 'viento', t: 'pista' },
    mototaxi:   { n: 'Mototaxi', i: '1f6fa', f: 1, e: 'polvo', t: 'ruta' },
    helicoptero:{ n: 'Helicóptero', i: '1f681', f: 1, e: 'viento', t: 'cielo' },
    avion:      { n: 'Avión', i: '2708', f: 0, r: 45, e: 'viento', t: 'cielo' },
    avioneta:   { n: 'Avioneta', i: '1f6e9', f: 0, r: 45, e: 'viento', t: 'cielo' },
    ovni:       { n: 'OVNI', i: '1f6f8', f: 1, e: 'brillo', t: 'cielo' },
    lanchaR:    { n: 'Lancha rápida', i: '1f6e5', f: 1, e: 'agua', t: 'agua' },
    canoa:      { n: 'Canoa', i: '1f6f6', f: 1, e: 'agua', t: 'agua' },
    skate:      { n: 'Skate', i: '1f6f9', f: 0, r: 45, e: 'viento', t: 'pista' },
    patines:    { n: 'Patines', i: '1f6fc', f: 1, e: 'brillo', t: 'pista' }

  };
  const ESTELA = { fuego: '1f525', agua: '1f30a', brillo: '2728', viento: '1f4a8', polvo: '1f4a8' };
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const img = c => 'ranking/v/' + c + '.svg';
  const giro = v => v.r ? ` style="transform:${v.f ? 'scaleX(-1) ' : ''}rotate(${v.r}deg)"` : '';   // los que vienen en diagonal (avión, skate)
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = v => { v = Number(v) || 0; return Math.abs(v) >= 1e6 ? 'L ' + (v / 1e6).toFixed(2) + ' M' : 'L ' + Math.round(v / 1e3).toLocaleString('en-US') + ' mil'; };
  const corto = n => { const t = String(n).split(/\s+/); return t.length > 1 ? t[0] + ' ' + t[t.length - 1].charAt(0) + '.' : n; };
  const ini = n => String(n).split(/\s+/).filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  let raiz = null, C = null, D = null, filtro = 'meta', primera = true, mesSel = null, mesHoy = null, pidiendo = 0;

  function compat(ctx) {
    if (!ctx || ctx.cargar) return ctx;
    ctx.cargar = (a, f) => ctx.api(a).then(d => { f(d, {}); return d; });
    ctx.refrescar = () => ctx.api('ranking.cargar').then(d => aplicar(d, { fondo: true })).catch(() => {});
    ctx.enviar = (a, args, o) => ctx.api(a, args).then(r => { o && o.alListo && o.alListo(r); return r; }, e => { ctx.aviso(e.message, 'error'); o && o.alFallar && o.alFallar(e); });
    return ctx;
  }

  function valor(f) { return filtro === 'contado' ? (f.contado == null ? 0 : f.contado) : f.pct; }
  function orden() { return D.filas.slice().sort((a, b) => (valor(b) - valor(a)) || a.n.localeCompare(b.n)); }

  function aplicar(d, info, aMano) {
    if (!d || d.sinCambios) return;
    if (!aMano) { mesHoy = d.mes; if (mesSel && mesSel !== d.mes) return; }   // la actualización de fondo es del mes en curso
    D = d;
    if (filtro === 'contado' && !D.contado) filtro = 'meta';
    if (!raiz.querySelector('.rk')) esqueleto();
    pintar(!info || !info.fondo);
  }

  function esqueleto() {
    raiz.innerHTML = `<div class="rk">
      <header class="rk-cab"><div><label class="rk-eti rk-mes">Carrera de <select data-mes-sel aria-label="Mes de la carrera"></select></label><h2>¿Quién va adelante?</h2></div><div class="rk-dia" data-dia></div></header>
      <div class="rk-barra"><div class="rk-filtros" role="tablist" aria-label="Medir por">
        <button role="tab" data-f="meta">% de su meta</button>
        <button role="tab" data-f="contado">Contado vs crédito</button>
      </div><button class="rk-btn-est" data-estrellas aria-expanded="false">🏅 Medallas</button></div>
      <section class="rk-est" data-est-panel hidden></section>
      <p class="rk-nota" data-nota></p>
      <section class="rk-podio" aria-label="Podio" data-podio></section>
      <section class="rk-pista" aria-label="Carrera" data-pista></section>
      <p class="rk-pie" data-pie></p>
    </div>`;
    raiz.querySelector('.rk-filtros').onclick = e => {
      const b = e.target.closest('[data-f]'); if (!b || b.disabled || b.dataset.f === filtro) return;
      filtro = b.dataset.f; pintar(false);
    };
    raiz.querySelector('[data-estrellas]').onclick = () => {
      const pan = raiz.querySelector('[data-est-panel]'), b = raiz.querySelector('[data-estrellas]'), abre = pan.hidden;
      pan.hidden = !abre; b.setAttribute('aria-expanded', String(abre)); if (abre) pintarMedallas();
    };
    raiz.querySelector('[data-mes-sel]').onchange = e => cambiarMes(e.target.value);
    raiz.querySelector('[data-pista]').onclick = e => { const c = e.target.closest('[data-n]'); if (c && c.dataset.elige) elegir(c.dataset.n); };
  }

  function pintar(desdeCero) {
    const mes = Number(D.mes.slice(5, 7)) - 1, filas = orden(), q = s => raiz.querySelector(s);
    const sel = q('[data-mes-sel]'), ult = mesHoy || D.mes, ops = [];
    for (let m = ult; m >= '2026-01'; m = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 2, 1)).toISOString().slice(0, 7)) ops.push(m);
    if (sel.options.length !== ops.length) sel.innerHTML = ops.map(m => `<option value="${m}">${MES[+m.slice(5, 7) - 1]}${m.slice(0, 4) !== ult.slice(0, 4) ? ' ' + m.slice(0, 4) : ''}</option>`).join('');
    sel.value = D.mes;
    raiz.querySelector('.rk').classList.toggle('pasado', D.mes !== ult);
    const transcurridos = D.habiles - D.restantes, cerrado = D.esperado >= 100;
    q('[data-dia]').innerHTML = cerrado ? `<b>🏁</b><small>mes cerrado<br>${D.habiles} días hábiles</small>` : `<b>${pts(D.esperado)}</b><small>pts deberían llevar hoy<br>día ${Math.max(0, transcurridos)} de ${D.habiles}</small>`;
    raiz.querySelectorAll('[data-f]').forEach(b => {
      b.setAttribute('aria-selected', String(b.dataset.f === filtro));
      if (b.dataset.f === 'contado') { b.disabled = !D.contado; b.title = D.contado ? '' : 'Pronto: falta que SAP envíe la condición de pago (contado o crédito)'; }
    });
    q('[data-nota]').innerHTML = filtro === 'meta'
      ? 'Todos corren contra <b>su propia meta</b> del mes: <b>1,000 puntos = meta cumplida</b> (la bandera a cuadros). Por eso va adelante quien más avanza en su meta, no quien más factura. La línea amarilla marca cuántos puntos se deberían llevar hoy.'
      : 'Posición según el <b>% de lo facturado que es de contado</b>. Vender de contado es dinero en caja: también cuenta.';
    if (D.estimado && filtro === 'meta') q('[data-nota]').innerHTML += ` <span class="rk-estim">Este mes no tenía meta cargada: se usa como referencia la meta de ${MES[+D.estimado.slice(5, 7) - 1]}.</span>`;
    if (!q('[data-est-panel]').hidden) pintarEstrellas();
    // Podio
    const p = filas.slice(0, 3), orden3 = [p[1], p[0], p[2]], med = ['1f948', '1f947', '1f949'], lug = [2, 1, 3];
    q('[data-podio]').innerHTML = filas.length ? orden3.map((f, i) => f ? `<div class="rk-esc rk-l${lug[i]} ${f.yo ? 'yo' : ''}">
        <div class="rk-av"${f.l != null ? ` data-l="${esc(L(f.l) + ' de ' + L(f.meta))}"` : ''}><span>${esc(ini(f.n))}</span><img src="${img(med[i])}" alt="Lugar ${lug[i]}" class="rk-med"></div>
        <b class="rk-pn">${esc(f.n)}</b><span class="rk-pp">${fmtV(f)}</span>${filtro === 'meta' ? '<small>de 1,000 pts</small>' : ''}
        <div class="rk-bloque"><span>${lug[i]}</span></div></div>` : '<div class="rk-esc vacio"></div>').join('') : '';
    // Pista
    const pista = q('[data-pista]');
    if (!filas.length) { pista.innerHTML = '<div class="rk-vacio">Todavía no hay metas cargadas para este mes. En cuanto estén, empieza la carrera.</div>'; return; }
    const tope = filtro === 'meta' ? Math.min(200, Math.max(100, ...filas.map(f => f.pct)) * 1.06 + 4) : 100;
    const meta = filtro === 'meta' ? 100 / tope * 100 : null, ritmo = filtro === 'meta' ? Math.min(D.esperado, 100) / tope * 100 : null;
    pista.style.setProperty('--meta', meta == null ? '-10%' : meta + '%');
    pista.style.setProperty('--ritmo', ritmo == null ? '-10%' : ritmo + '%');
    pista.classList.toggle('sin-meta', meta == null);
    // FLIP: recordar dónde estaba cada carril
    const antes = {}; pista.querySelectorAll('[data-n]').forEach(c => { antes[c.dataset.n] = c.getBoundingClientRect().top; });
    const existentes = {}; pista.querySelectorAll('[data-n]').forEach(c => { existentes[c.dataset.n] = c; });
    const puede = n => D.elegir === 'todos' || (D.elegir === 'yo' && D.filas.some(f => f.n === n && f.yo));
    filas.forEach((f, i) => {
      let c = existentes[f.n];
      const v = V[f.veh] || V.turismo;
      if (!c || c.dataset.veh !== f.veh) {
        const nuevo = document.createElement('div');
        nuevo.innerHTML = carril(f, v);
        const el = nuevo.firstElementChild;
        if (c) { el.querySelector('.rk-veh').style.left = c.querySelector('.rk-veh').style.left; c.replaceWith(el); } else el.querySelector('.rk-veh').style.left = '0%';
        c = el;
      }
      c.className = 'rk-carril t-' + v.t + (f.yo ? ' yo' : '') + (i === 0 ? ' lider' : '');
      if (puede(f.n)) { c.dataset.elige = '1'; c.title = 'Toque para elegir su vehículo'; } else { delete c.dataset.elige; c.removeAttribute('title'); }
      c.querySelector('.rk-pos').textContent = filtro === 'meta' && i < 3 && f.pct > 0 ? MEDALLA[i] : i + 1;   // podio del mes en curso
      c.querySelector('.rk-pct').textContent = fmtV(f);
      const sub = c.querySelector('.rk-sub'), med = medallasDe(f.n); sub.innerHTML = (med ? `<span class="rk-mini">${med}</span> ` : '') + esc(String(f.z || '').replace(/^Zona /, ''));
      const veh = c.querySelector('.rk-veh'); if (f.l != null) veh.dataset.l = L(f.l) + ' de ' + L(f.meta); else delete veh.dataset.l;   // solo gerencia, al pasar el mouse
      pista.appendChild(c);
    });
    Object.keys(existentes).forEach(n => { if (!filas.some(f => f.n === n)) existentes[n].remove(); });
    // Animación de posiciones (carriles que suben o bajan) y de avance
    if (!reduce.matches) pista.querySelectorAll('[data-n]').forEach(c => {
      const t0 = antes[c.dataset.n]; if (t0 == null) return;
      const dy = t0 - c.getBoundingClientRect().top; if (!dy) return;
      c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
    const mover = () => filas.forEach((f, i) => {
      const c = pista.querySelector(`[data-n="${CSS.escape(f.n)}"]`), x = Math.max(0, Math.min(valor(f), tope)) / tope * 100;
      const veh = c.querySelector('.rk-veh');
      veh.style.transitionDelay = (primera ? i * 90 : 0) + 'ms';
      veh.style.left = `calc(${x}% - ${x / 100 * 56}px)`;
      veh.classList.toggle('izq', x > 76);
    });
    if (primera) { requestAnimationFrame(() => requestAnimationFrame(mover)); primera = false; } else mover();
    q('[data-pie]').innerHTML = `Puntos según lo facturado en SAP${D.corte ? ' al ' + esc(D.corte.slice(8, 10)) + ' de ' + MES[mes] : ''}, sin fletes. ${D.elegir ? 'Toque ' + (D.elegir === 'todos' ? 'un carril' : 'su carril') + ' para cambiar de vehículo. ' : ''}<span class="rk-cred">Íconos: Twemoji (CC BY 4.0), Noto Emoji (Apache 2.0), Fluent Emoji (MIT) y OpenMoji (CC BY-SA 4.0)</span>`;
  }

  /* Medallas (desde diciembre 2026): en cada mes cerrado, 1.º oro, 2.º plata, 3.º bronce, con lo alcanzado de su meta. */
  const MEDALLA = ['🥇', '🥈', '🥉'];
  const sinTilde = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function medallasDe(nombre) {
    const t = sinTilde(nombre).split(/\s+/), l = D.medallas || [];
    const x = l.find(e => e.n === nombre) || l.find(e => { const a = sinTilde(e.n).split(/\s+/); return a[0] === t[0] && t.slice(1).some(w => a.slice(1).indexOf(w) >= 0); });
    return x ? [['oro', 0], ['plata', 1], ['bronce', 2]].filter(k => x[k[0]]).map(k => MEDALLA[k[1]] + (x[k[0]] > 1 ? '×' + x[k[0]] : '')).join(' ') : '';
  }
  function pintarMedallas() {
    const pan = raiz.querySelector('[data-est-panel]'), lista = D.medallas || [], desde = D.medallasDesde || '2026-12';
    const vivo = D.mes === (mesHoy || D.mes) ? D.filas.slice().sort((a, b) => b.pct - a.pct).filter(f => f.pct > 0).slice(0, 3) : [];
    pan.innerHTML = `<div class="rk-est-h"><b>Medallas desde ${MES[+desde.slice(5, 7) - 1]} ${desde.slice(0, 4)}</b><small>Cada mes, con lo alcanzado de su meta:</small>
      <div class="rk-est-reglas"><span><i>🥇</i>1.º lugar<b>Oro</b></span><span><i>🥈</i>2.º lugar<b>Plata</b></span><span><i>🥉</i>3.º lugar<b>Bronce</b></span></div>
      <small>Las medallas se entregan al cerrar el mes.</small></div>` +
      (lista.length ? `<ol class="rk-est-l">${lista.map((x, i) => `<li class="${i === 0 ? 'top' : ''}"><span class="rk-est-p">${i + 1}</span><span class="rk-est-n">${esc(x.n)}<small>${x.meses.map(m => `<i title="${MES[+m[0].slice(5, 7) - 1]}">${MEDALLA[m[1] - 1]}${MES[+m[0].slice(5, 7) - 1].slice(0, 3)}</i>`).join('')}</small></span><b class="rk-est-e">${medallasDe(x.n)}</b></li>`).join('')}</ol>`
        : '<p class="rk-nota">Todavía no se ha cerrado ningún mes con medallas.</p>') +
      (vivo.length ? `<p class="rk-nota"><b>Así va el podio de este mes:</b> ${vivo.map((f, i) => MEDALLA[i] + ' ' + esc(f.n)).join(' · ')}</p>` : '');
  }

  async function cambiarMes(m) {
    mesSel = m === mesHoy ? null : m;
    const yo = ++pidiendo, pista = raiz.querySelector('[data-pista]');
    pista.classList.add('cargando');
    try {
      const d = await C.api('ranking.cargar', { mes: m });
      if (yo !== pidiendo || !raiz) return;
      primera = true; pista.innerHTML = '';
      aplicar(d, {}, true);
    } catch (e) { C.aviso(e.message || 'No se pudo cargar ese mes.', 'error'); }
    finally { if (yo === pidiendo && raiz) raiz.querySelector('[data-pista]').classList.remove('cargando'); }
  }

  // Puntos: 1,000 = la meta del mes de cada quien (así nadie ve los Lempiras de los demás y se entiende por qué va adelante)
  const pts = pct => Math.round((Number(pct) || 0) * 10).toLocaleString('en-US');
  function fmtV(f) {
    if (filtro === 'contado') return f.contado == null ? '—' : Math.round(f.contado) + ' % contado';
    return pts(f.pct) + ' pts';
  }

  function carril(f, v) {
    const est = ESTELA[v.e];
    return `<div class="rk-carril" data-n="${esc(f.n)}" data-veh="${esc(f.veh)}">
      <div class="rk-pos"></div>
      <div class="rk-nom"><b>${esc(corto(f.n))}</b>${f.yo ? '<em>Usted</em>' : ''}<small class="rk-sub"></small></div>
      <div class="rk-via">
        <div class="rk-ritmo" aria-hidden="true"></div><div class="rk-meta" aria-hidden="true"></div>
        <div class="rk-veh ${v.c || ''}">
          <span class="rk-estela e-${v.e}" aria-hidden="true"><img src="${img(est)}" alt=""><img src="${img(est)}" alt=""></span>
          <span class="rk-cuerpo">${v.c === 'monstruo' ? '<i class="rk-rueda a"></i><i class="rk-rueda b"></i>' : ''}<img class="rk-img ${v.f ? 'voltear' : ''}" src="${img(v.i)}" alt="${esc(v.n)}"${giro(v)}>${v.b ? `<img class="rk-insignia" src="${img(v.b)}" alt="">` : ''}</span>
          <img class="rk-corona" src="${img('1f451')}" alt="Va primero">
          <b class="rk-pct"></b>
        </div>
      </div>
    </div>`;
  }

  /* Elegir vehículo: hoja de abajo con todos los vehículos */
  function elegir(nombre) {
    const f = D.filas.find(x => x.n === nombre); if (!f) return;
    const capa = document.createElement('div'); capa.className = 'rk-hoja-capa';
    capa.innerHTML = `<div class="rk-hoja" role="dialog" aria-label="Elegir vehículo"><div class="rk-hoja-h"><b>Elija su vehículo</b><span>${esc(f.n)}</span></div>
      <div class="rk-grid">${(D.vehiculos || Object.keys(V)).filter(k => V[k]).map(k => `<button data-v="${k}" class="${k === f.veh ? 'sel' : ''} ${V[k].c || ''}"><img class="${V[k].f ? 'voltear' : ''}" src="${img(V[k].i)}" alt=""${giro(V[k])}><span>${esc(V[k].n)}</span></button>`).join('')}</div>
      <button class="mv-btn ancho" data-cerrar>Cerrar</button></div>`;
    document.body.appendChild(capa);
    const cerrar = () => capa.remove();
    capa.onclick = e => {
      if (e.target === capa || e.target.closest('[data-cerrar]')) return cerrar();
      const b = e.target.closest('[data-v]'); if (!b) return;
      const antes = f.veh; f.veh = b.dataset.v; cerrar(); pintar(false);
      C.enviar('ranking.elegirVehiculo', Object.assign({ v: f.veh }, D.elegir === 'todos' ? { asesor: f.n } : {}), {
        alListo: () => C.aviso('Listo: ahora corre en ' + V[f.veh].n.toLowerCase() + '.'),
        alFallar: () => { f.veh = antes; pintar(false); }
      });
    };
  }

  MV.registrar('ranking', {
    relleno: true,
    async montar(el, ctx) {
      raiz = el; C = compat(ctx); primera = true;
      el.innerHTML = '<div class="mv-pronto"><span class="mv-giro" style="width:28px;height:28px;color:var(--accent)"></span></div>';
      await C.cargar('ranking.cargar', aplicar);
    },
    mostrar(ctx) { C = compat(ctx) || C; },
    desmontar() { raiz = null; D = null; mesSel = null; }
  });
})();
