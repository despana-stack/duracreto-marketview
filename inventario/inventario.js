/**
 * DURACRETO · MarketView — INVENTARIO DISPONIBLE PARA VENTA                Archivo del chat Mapa (Diego, 15/12/2026). Servidor: apps-script/Inventario.gs
 *
 * Se consulta UN producto a la vez (escribiéndolo o eligiéndolo de la lista): la lista llega sin cantidades y las cifras de cada
 * producto se piden al servidor al elegirlo. Lo principal es «Disponible para venta»; debajo, en pequeño, lo que está en curado
 * (y cuándo se libera), lo comprometido y el stock total. Solo lectura.
 */
(function () {
  'use strict';
  let raiz = null, C = null, L = null, porEtiqueta = {}, pidiendo = 0;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NF = new Intl.NumberFormat('es-HN', { maximumFractionDigits: 0 });
  const fmt = n => NF.format(Math.round(Number(n) || 0));
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fecha = f => { const m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Number(m[3]) + '-' + MES[Number(m[2]) - 1] : f; };
  const etiqueta = p => p.n + (p.c && p.c !== 'Primera' ? ' · ' + p.c : '') + ' (' + p.neg + ')';
  const claseEstado = e => { const n = String(e || '').toLowerCase(); return /disponible/.test(n) ? 'ok' : /m[ií]nimo/.test(n) ? 'warn' : 'bad'; };

  function pintarBase() {
    raiz.innerHTML = `<div class="inv">
      <div class="inv-h"><div><h1>Inventario disponible</h1><p>Consulte un producto a la vez. ${L.actualizado ? 'Actualizado: <b>' + esc(L.actualizado) + '</b>' : ''}</p></div></div>
      <div class="inv-buscar mv-card">
        <input type="search" id="inv-q" class="mv-input" list="inv-lista" placeholder="Escriba o elija un producto (ej. Bloque 6)" autocomplete="off" aria-label="Producto">
        <datalist id="inv-lista">${L.productos.map(p => `<option value="${esc(etiqueta(p))}"></option>`).join('')}</datalist>
      </div>
      <div id="inv-res" class="inv-res"><p class="inv-vacio">Elija un producto para ver cuánto hay disponible para venta.</p></div>
    </div>`;
    const q = raiz.querySelector('#inv-q');
    const elegir = () => { const k = porEtiqueta[q.value.trim()]; if (k) ver(k); };
    q.addEventListener('change', elegir);
    q.addEventListener('input', () => { if (porEtiqueta[q.value.trim()]) elegir(); });
    q.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const t = q.value.trim().toLowerCase(); if (!t) return;
      const p = L.productos.find(x => etiqueta(x).toLowerCase().indexOf(t) >= 0);
      if (p) { q.value = etiqueta(p); ver(p.k); }
    });
  }

  async function ver(k) {
    const res = raiz.querySelector('#inv-res'), yo = ++pidiendo;
    res.innerHTML = '<p class="inv-vacio"><span class="mv-giro"></span> Consultando…</p>';
    try {
      const d = await C.api('inventario.verProducto', { k: k });
      if (yo !== pidiendo || !raiz) return;
      res.innerHTML = tarjeta(d);
    } catch (e) {
      if (yo !== pidiendo || !raiz) return;
      res.innerHTML = `<p class="inv-vacio">${esc((e && e.message) || 'No se pudo consultar.')}</p>`;
    }
  }

  function tarjeta(d) {
    const u = d.u || 'unidades';
    const plantas = d.plantas.map(p => {
      const ce = claseEstado(p.estado), disp = Math.max(0, p.disp), falta = p.disp < 0 ? -p.disp : 0;
      return `<div class="inv-pl mv-card ${ce}">
        <div class="inv-pl-h"><b>${esc(p.planta)}</b><span class="inv-est ${ce}">${esc(p.estado || '—')}</span></div>
        <div class="inv-disp"><b>${fmt(disp)}</b><span>${esc(u)} disponibles para venta</span></div>
        ${falta ? `<p class="inv-falta">Faltan ${fmt(falta)} ${esc(u)} para cubrir lo comprometido.</p>` : ''}
        <div class="inv-sec">
          <span>En curado: <b>${fmt(p.curado)}</b>${p.lib ? ` · se liberan ${fmt(p.lib.cant)} el ${esc(fecha(p.lib.fecha))}` : ''}</span>
          <span>Comprometido: <b>${fmt(p.comp)}</b></span>
          <span>Stock total: ${fmt(p.total)}</span>
        </div>
      </div>`;
    }).join('');
    const mios = d.misPedidosDisponible
      ? (d.mios && d.mios.length
        ? `<div class="inv-mios mv-card"><b>Sus pedidos pendientes de entrega con este producto</b><ul>${d.mios.map(m => `<li><span>${esc(m.cliente)}</span><b>${fmt(m.pend)} ${esc(u)}</b></li>`).join('')}</ul><p>Si a alguno no le urge, puede acordar con él o con otro asesor liberar parte de lo comprometido.</p></div>`
        : '<p class="inv-nota">Usted no tiene pedidos pendientes de entrega con este producto.</p>')
      : '<p class="inv-nota">Pronto: aquí verá si usted tiene este producto comprometido con algún cliente y cuánto falta entregar.</p>';
    return `<div class="inv-prod"><h2>${esc(d.n)}</h2><span>${esc(d.neg)}${d.c ? ' · ' + esc(d.c) : ''}</span></div>
      <div class="inv-pls">${plantas}</div>${mios}
      <p class="inv-pie">Fuente: Duracreto 360 · actualizado ${esc(d.actualizado || '')}. Disponible para venta = stock total − comprometido.</p>`;
  }

  MV.registrar('inventario', {
    relleno: true,
    async montar(el, ctx) {
      raiz = el; C = ctx;
      el.innerHTML = '<div class="inv"><p class="inv-vacio"><span class="mv-giro"></span> Cargando…</p></div>';
      try {
        L = await C.api('inventario.cargar', {});
        porEtiqueta = {}; L.productos.forEach(p => { porEtiqueta[etiqueta(p)] = p.k; });
        if (raiz) pintarBase();
      } catch (e) {
        if (raiz) el.innerHTML = `<div class="inv"><p class="inv-vacio">${esc((e && e.message) || 'No se pudo cargar el inventario.')}</p></div>`;
      }
    },
    mostrar(ctx) { C = ctx || C; },
    desmontar() { raiz = null; L = null; porEtiqueta = {}; }
  });
})();
