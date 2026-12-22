// ============================================================
//  ScriptsOC.html — v5.1
//  1) Importador de OC en Excel (lectura en el navegador + IA)
//  2) Cotizaciones (no entran al historial ni al detalle mensual)
//  3) Entrega mensual (detalle de lo que va a la factura del mes)
// ============================================================

var impCola = [], impActual = null, ocRecibidas = [];
var cotLista = [], cotEditando = null, cotSoloLectura = false, cotFilaSeq = 0;
var entregaData = null;
var CLIENTE_DEFECTO_UI = 'CENTRO DE DIA PSC';

function alNavegarOC(page) {
  if (page === 'importar')     { cargarLibXLSX().catch(function () {}); cargarOCRecibidas(); actualizarPillIA(); }
  if (page === 'cotizaciones') cargarCotizaciones();
  if (page === 'entrega' && !entregaData) verEntrega();
}

function aplicarResumenOC(r) {
  var c = r && r.cotizaciones;
  if (!c) return;
  setTexto('qsCotPendVal', c.pendientes + (c.pendientes ? ' · $' + fmt(c.montoPendiente) : ''));
  setTexto('qsCotAcepVal', c.aceptadasMes + ' · $' + fmt(c.montoAceptadoMes));
  var k = document.getElementById('cotKpis');
  if (k) k.innerHTML =
    miniKpi('', 'Emitidas este mes', c.emitidasMes, '$' + fmt(c.montoEmitidoMes)) +
    miniKpi('green', 'Aceptadas este mes', c.aceptadasMes, '$' + fmt(c.montoAceptadoMes) + ' (se facturan aparte)') +
    miniKpi('amber', 'Pendientes de respuesta', c.pendientes, '$' + fmt(c.montoPendiente)) +
    miniKpi('', 'Tasa de aceptación (mes)', c.tasaAceptacion === null ? '—' : c.tasaAceptacion + '%', c.rechazadasMes + ' rechazada(s)');
}

function miniKpi(cls, l, v, s) {
  return '<div class="mini-kpi ' + cls + '"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>';
}

// ══════════════════════════════════════════════════════════════
//  LECTOR DE EXCEL (SheetJS, se carga solo cuando se necesita)
// ══════════════════════════════════════════════════════════════
var _xlsxPromesa = null;
function cargarLibXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (_xlsxPromesa) return _xlsxPromesa;
  _xlsxPromesa = new Promise(function (ok, fail) {
    var s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload  = function () { ok(window.XLSX); };
    s.onerror = function () { _xlsxPromesa = null; fail(new Error('No se pudo cargar el lector de Excel. Revisa tu conexión.')); };
    document.head.appendChild(s);
  });
  return _xlsxPromesa;
}

function normTxt(s) {
  return String(s === null || s === undefined ? '' : s).toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}
function celdaTexto(v) {
  if (v instanceof Date) return pad(v.getDate()) + '/' + pad(v.getMonth() + 1) + '/' + v.getFullYear();
  if (typeof v === 'number') return v;
  return v === null || v === undefined ? '' : String(v).trim();
}
function aNumero(v) {
  if (typeof v === 'number') return v;
  var s = String(v || '').replace(/\s/g, '');
  if (!s) return 0;
  if (/,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  var n = parseFloat(s.replace(/[^\d.\-]/g, ''));
  return isNaN(n) ? 0 : n;
}

function hashBuffer(buf) {
  if (window.crypto && crypto.subtle) {
    return crypto.subtle.digest('SHA-256', buf).then(function (h) {
      return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }
  var a = new Uint8Array(buf), h = 2166136261;              // respaldo (FNV-1a)
  for (var i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); }
  return Promise.resolve('fnv' + (h >>> 0).toString(16) + '_' + a.length);
}
function bufferABase64(buf) {
  var bytes = new Uint8Array(buf), bin = '', paso = 0x8000;
  for (var i = 0; i < bytes.length; i += paso) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + paso));
  return btoa(bin);
}
function leerBuffer(file) {
  if (file.arrayBuffer) return file.arrayBuffer();
  return new Promise(function (ok, fail) {
    var fr = new FileReader();
    fr.onload = function () { ok(fr.result); };
    fr.onerror = function () { fail(new Error('No se pudo leer el archivo.')); };
    fr.readAsArrayBuffer(file);
  });
}

// Busca la tabla de productos y los datos de cabecera en una hoja
function extraerEstructura(filas) {
  var cab = {}, h = -1, col = {};
  for (var r = 0; r < filas.length && h < 0; r++) {
    var fila = filas[r].map(normTxt);
    var iC = fila.findIndex(function (c) { return /^cant(idad)?\b/.test(c); });
    var iD = fila.findIndex(function (c) { return /^(detalle|descripcion|producto|articulo|glosa)/.test(c); });
    if (iC >= 0 && iD >= 0) {
      h = r; col.cant = iC; col.desc = iD;
      col.unid = fila.findIndex(function (c, j) { return j !== iC && j !== iD && /(unidad|medida|^u\.? ?m\.?$|cod.*prov|formato)/.test(c) && !/ceco/.test(c); });
    }
  }
  var items = [];
  if (h >= 0) {
    var vacias = 0;
    for (var k = h + 1; k < filas.length; k++) {
      var f = filas[k];
      var primera = f.map(normTxt).filter(Boolean)[0] || '';
      if (/^total/.test(primera)) break;
      var desc = String(f[col.desc] === undefined ? '' : f[col.desc]).trim();
      var cant = aNumero(f[col.cant]);
      if (!desc && !cant) { if (++vacias >= 8) break; continue; }
      vacias = 0;
      if (!desc) continue;
      items.push({ cantidad: cant, unidad: col.unid >= 0 ? String(f[col.unid] || '').trim() : '', descripcion: desc });
    }
  }
  filas.forEach(function (fila) {
    fila.forEach(function (celda, j) {
      var n = normTxt(celda);
      if (!n || typeof celda === 'number') return;
      var valor = function () {
        for (var x = j + 1; x < fila.length; x++) if (String(fila[x]).trim()) return String(fila[x]).trim();
        var partes = String(celda).split(':');
        return partes.length > 1 ? partes.slice(1).join(':').trim() : '';
      };
      if (!cab.referencia && /^referencia/.test(n)) cab.referencia = valor();
      else if (!cab.unidad && /^(unidad \(ceco\)|unidad ceco|centro de costo|unidad:?$)/.test(n)) cab.unidad = valor();
      else if (!cab.fecha && /^fecha( de)?( emision| pedido| solicitud)?:?$/.test(n)) cab.fecha = valor();
      else if (!cab.solicitante && /^solicita/.test(n)) cab.solicitante = valor();
      else if (!cab.cliente && /^razon social/.test(n)) cab.cliente = valor();
    });
  });
  var tabla = filas.filter(function (f) { return f.some(function (c) { return String(c).trim(); }); }).slice(0, 150)
    .map(function (f) { return f.slice(0, 12).map(function (c) { return String(c).slice(0, 80); }); });
  return { cabecera: cab, items: items, tabla: tabla };
}

function leerExcel(file) {
  return cargarLibXLSX().then(function (XLSX) {
    return leerBuffer(file).then(function (buf) {
      return hashBuffer(buf).then(function (hash) {
        var wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: true });
        var meta = (wb.Workbook && wb.Workbook.Sheets) || [];
        var visibles = wb.SheetNames.filter(function (n, i) { return !(meta[i] && meta[i].Hidden); });
        if (!visibles.length) throw new Error('El archivo no tiene hojas visibles.');
        var mejor = null;
        visibles.forEach(function (nombre) {
          var filas = XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: '' })
            .map(function (f) { return f.map(celdaTexto); });
          var est = extraerEstructura(filas);
          est.hoja = nombre;
          if (!mejor || est.items.length > mejor.items.length) mejor = est;
        });
        return {
          archivo: { nombre: file.name, mime: file.type || 'application/vnd.ms-excel', base64: bufferABase64(buf) },
          hash: hash, hoja: mejor.hoja, ocultas: wb.SheetNames.length - visibles.length,
          cabecera: mejor.cabecera, items: mejor.items, tabla: mejor.tabla
        };
      });
    });
  });
}

// ══════════════════════════════════════════════════════════════
//  IMPORTADOR: cola de archivos → análisis → vista previa → guardar
// ══════════════════════════════════════════════════════════════
(function prepararDropzone() {
  var dz = document.getElementById('dropzone');
  if (!dz) return;
  ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('drag'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('drag'); }); });
  dz.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files) seleccionarArchivos(e.dataTransfer.files); });
})();

function seleccionarArchivos(files) {
  var lista = Array.prototype.filter.call(files || [], function (f) { return /\.xlsx?$/i.test(f.name); });
  var inp = document.getElementById('impArchivos');
  if (inp) inp.value = '';
  if (!lista.length) { showToast('Elige archivos Excel (.xls o .xlsx).', 'error'); return; }
  impCola = impCola.concat(lista);
  if (!impActual) procesarSiguiente();
  else showToast(lista.length + ' archivo(s) agregado(s) a la cola.');
}

function procesarSiguiente() {
  var cont = document.getElementById('impPreview');
  if (!impCola.length) { impActual = null; cont.innerHTML = ''; return; }
  var file = impCola.shift();
  impActual = { nombre: file.name };
  cont.innerHTML = cargandoHtml('Leyendo ' + file.name + '…');
  leerExcel(file)
    .then(function (lectura) { impActual.lectura = lectura; return analizarActual(); })
    .catch(function (e) { mostrarErrorImport(file.name, e.message); });
}

function cargandoHtml(t) {
  return '<div class="card prev-card"><div class="prev-body muted-center"><i class="fa-solid fa-spinner fa-spin"></i> ' + escHtml(t) + '</div></div>';
}

function analizarActual(lineaForzada) {
  var L = impActual.lectura;
  if (lineaForzada) document.getElementById('impLinea').value = lineaForzada;
  document.getElementById('impPreview').innerHTML = cargandoHtml('Relacionando productos con tu catálogo' + (L.items.length ? '' : ' (la IA está leyendo el archivo)') + '…');
  return srv('analizarOC', {
    nombreArchivo: L.archivo.nombre, hash: L.hash, linea: valorDe('impLinea'),
    cabecera: L.cabecera, items: L.items, tabla: L.items.length ? [] : L.tabla
  }).then(function (res) {
    impActual.res = res;
    impActual.filas = res.filas.map(function (f) {
      f.recordar = f.confianza !== 'alias' && !!f.producto;
      f.omitir = false;
      return f;
    });
    impActual.destino = valorDe('impDestino');
    renderPreview();
    pintarPillIA(res.ia);
  }).catch(function (e) { mostrarErrorImport(L.archivo.nombre, e.message); });
}

function mostrarErrorImport(nombre, msg) {
  document.getElementById('impPreview').innerHTML =
    '<div class="card prev-card"><div class="prev-head"><i class="fa-solid fa-triangle-exclamation"></i><span class="t">' + escHtml(nombre) + '</span></div>' +
    '<div class="prev-body"><div class="alert alert-danger"><i class="fa-solid fa-circle-xmark"></i> ' + escHtml(msg) + '</div></div>' +
    '<div class="prev-foot"><span class="tot"></span><button class="btn btn-outline" onclick="procesarSiguiente()">' +
    (impCola.length ? 'Siguiente archivo' : 'Cerrar') + '</button></div></div>';
}

function catalogoLinea(linea) { return linea === 'Pan' ? allAlimentosPan : allAlimentos; }

var CONF_TXT = { alias: 'Guardada', alta: 'Coincide', convertido: 'Convertido', ia: 'IA', manual: 'Manual', revisar: 'Revisar' };

function renderPreview() {
  var r = impActual.res, L = impActual.lectura, cat = catalogoLinea(r.linea);
  var nombres = Object.keys(cat).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  var opcionesProd = nombres.map(function (n) { return '<option value="' + escHtml(n) + '">' + escHtml(n) + '</option>'; }).join('');

  var html = '<div class="card prev-card">' +
    '<div class="prev-head"><i class="fa-solid fa-file-excel"></i><span class="t">' + escHtml(L.archivo.nombre) +
      (L.hoja ? ' · hoja "' + escHtml(L.hoja) + '"' : '') + '</span>' +
      (impCola.length ? '<span class="cola">+' + impCola.length + ' en cola</span>' : '') + '</div>' +
    '<div class="prev-body">' +
    '<div class="prev-meta">' +
      '<div class="fg"><label>Unidad / CECO</label><input class="inp" id="impUnidad" value="' + escHtml(r.cabecera.unidad) + '"></div>' +
      '<div class="fg"><label>Referencia</label><input class="inp" id="impRef" value="' + escHtml(r.cabecera.referencia) + '"></div>' +
      '<div class="fg"><label>Fecha del documento</label><div class="ro">' + (escHtml(r.cabecera.fecha) || '—') + '</div></div>' +
      '<div class="fg"><label>Fecha del pedido (define el mes) *</label><input class="inp" id="impFecha" type="date" value="' + r.fechaPedido + '"></div>' +
      '<div class="fg"><label>Línea</label><select class="inp" id="impLineaPrev" onchange="analizarActual(this.value)">' +
        ['General', 'Pan'].map(function (l) { return '<option' + (l === r.linea ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select></div>' +
      '<div class="fg"><label>Guardar como</label><select class="inp" id="impDestinoPrev" onchange="impActual.destino=this.value;renderResumenPreview()">' +
        '<option value="pedido"' + (impActual.destino === 'pedido' ? ' selected' : '') + '>Pedido semanal</option>' +
        '<option value="cotizacion"' + (impActual.destino === 'cotizacion' ? ' selected' : '') + '>Cotización</option></select></div>' +
    '</div>';

  if (r.duplicado) html += '<div class="alert alert-danger"><i class="fa-solid fa-copy"></i><div>' + escHtml(r.duplicado.motivo) + ': <b>' +
    escHtml(r.duplicado.id) + '</b> (cargada el ' + escHtml(r.duplicado.fechaCarga) + '). Para volver a cargarla, primero anúlala en "OC cargadas".</div></div>';
  if (L.ocultas) html += '<div class="alert alert-info"><i class="fa-solid fa-eye-slash"></i> Se ignoraron ' + L.ocultas + ' hoja(s) oculta(s) del archivo.</div>';
  r.avisos.forEach(function (a) { html += '<div class="alert alert-warn"><i class="fa-solid fa-triangle-exclamation"></i> ' + escHtml(a) + '</div>'; });

  html += '<div class="leyenda">Estado: ' + Object.keys(CONF_TXT).map(function (k) { return '<span class="conf conf-' + k + '">' + CONF_TXT[k] + '</span>'; }).join('') +
          ' · "Recordar" guarda la equivalencia para las próximas OC.</div>';

  html += '<div style="overflow:auto"><table class="prev-table"><thead><tr>' +
    '<th>#</th><th>En la OC</th><th>Cant.</th><th>Unidad OC</th><th style="min-width:190px">Producto del catálogo</th><th>Unidad</th>' +
    '<th>Factor</th><th>Cant. final</th><th>P. unit</th><th>Subtotal</th><th>Estado</th><th>Recordar</th><th>Omitir</th></tr></thead><tbody>';
  impActual.filas.forEach(function (f, i) {
    var cods = f.producto && cat[f.producto] ? Object.keys(cat[f.producto]) : [];
    html += '<tr id="pv_' + i + '" class="' + (f.omitir ? 'omitida' : (f.confianza === 'revisar' ? 'revisar' : '')) + '">' +
      '<td>' + (i + 1) + '</td>' +
      '<td><div class="desc">' + escHtml(f.descripcion) + '</div><div class="nota" id="nt_' + i + '">' + escHtml(f.nota || '') + '</div></td>' +
      '<td class="num">' + f.cantidadOrigen + '</td>' +
      '<td>' + escHtml(f.unidadOrigen) + '</td>' +
      '<td><select id="pr_' + i + '" onchange="pvProducto(' + i + ')"><option value="">— Elegir —</option>' + opcionesProd + '</select></td>' +
      '<td><select id="cd_' + i + '" onchange="pvCodigo(' + i + ')">' + cods.map(function (c) {
        return '<option value="' + escHtml(c) + '"' + (c === f.codigo ? ' selected' : '') + '>' + escHtml(c) + '</option>'; }).join('') + '</select></td>' +
      '<td><input type="number" step="any" min="0" id="fa_' + i + '" value="' + f.factor + '" oninput="pvFactor(' + i + ')"></td>' +
      '<td><input type="number" step="any" min="0" id="ca_' + i + '" value="' + f.cantidad + '" oninput="pvCantidad(' + i + ')"></td>' +
      '<td class="num" id="pu_' + i + '">$' + fmt(f.precio) + '</td>' +
      '<td class="num" id="st_' + i + '">$' + fmt(f.precio * f.cantidad) + '</td>' +
      '<td><span class="conf conf-' + f.confianza + '" id="cf_' + i + '">' + CONF_TXT[f.confianza] + '</span></td>' +
      '<td class="c"><input type="checkbox" id="rc_' + i + '"' + (f.recordar ? ' checked' : '') + ' onchange="impActual.filas[' + i + '].recordar=this.checked"></td>' +
      '<td class="c"><input type="checkbox" id="om_' + i + '"' + (f.omitir ? ' checked' : '') + ' onchange="pvOmitir(' + i + ', this.checked)"></td>' +
    '</tr>';
  });
  html += '</tbody></table></div></div>' +
    '<div class="prev-foot"><div class="tot" id="pvTotal"></div>' +
    '<button class="btn btn-outline" onclick="descartarArchivo()"><i class="fa-solid fa-xmark"></i> Descartar archivo</button>' +
    '<button class="btn btn-green" id="btnConfirmarImp" onclick="confirmarImport()"' + (r.duplicado ? ' disabled' : '') + '>' +
      '<i class="fa-solid fa-circle-check"></i> Confirmar y guardar</button></div></div>';

  document.getElementById('impPreview').innerHTML = html;
  impActual.filas.forEach(function (f, i) { var s = document.getElementById('pr_' + i); if (s) s.value = f.producto || ''; });
  renderResumenPreview();
}

function pvMarcarManual(i) {
  var f = impActual.filas[i];
  f.confianza = f.producto ? 'manual' : 'revisar';
  f.recordar = !!f.producto;
  var cf = document.getElementById('cf_' + i);
  cf.className = 'conf conf-' + f.confianza; cf.textContent = CONF_TXT[f.confianza];
  document.getElementById('rc_' + i).checked = f.recordar;
  document.getElementById('pv_' + i).className = f.omitir ? 'omitida' : (f.confianza === 'revisar' ? 'revisar' : '');
}
function pvRecalcular(i) {
  var f = impActual.filas[i], cat = catalogoLinea(impActual.res.linea);
  f.precio = f.producto && cat[f.producto] ? (cat[f.producto][f.codigo] || 0) : 0;
  document.getElementById('pu_' + i).textContent = '$' + fmt(f.precio);
  document.getElementById('st_' + i).textContent = '$' + fmt(f.precio * f.cantidad);
  renderResumenPreview();
}
function pvProducto(i) {
  var f = impActual.filas[i], cat = catalogoLinea(impActual.res.linea);
  f.producto = valorDe('pr_' + i);
  var cods = f.producto ? Object.keys(cat[f.producto]) : [];
  var sel = document.getElementById('cd_' + i);
  sel.innerHTML = cods.map(function (c) { return '<option value="' + escHtml(c) + '">' + escHtml(c) + '</option>'; }).join('');
  var mismo = cods.filter(function (c) { return normTxt(c) === normTxt(f.unidadOrigen); })[0];
  f.codigo = mismo || cods[0] || '';
  sel.value = f.codigo;
  pvMarcarManual(i);
  pvRecalcular(i);
}
function pvCodigo(i) { impActual.filas[i].codigo = valorDe('cd_' + i); pvMarcarManual(i); pvRecalcular(i); }
function pvFactor(i) {
  var f = impActual.filas[i];
  f.factor = parseFloat(valorDe('fa_' + i)) || 0;
  f.cantidad = Math.round(f.cantidadOrigen * f.factor * 1000) / 1000;
  document.getElementById('ca_' + i).value = f.cantidad;
  pvMarcarManual(i); pvRecalcular(i);
}
function pvCantidad(i) { impActual.filas[i].cantidad = parseFloat(valorDe('ca_' + i)) || 0; pvRecalcular(i); }
function pvOmitir(i, v) {
  var f = impActual.filas[i]; f.omitir = v;
  document.getElementById('pv_' + i).className = v ? 'omitida' : (f.confianza === 'revisar' ? 'revisar' : '');
  renderResumenPreview();
}

function renderResumenPreview() {
  var el = document.getElementById('pvTotal');
  if (!el || !impActual || !impActual.filas) return;
  var activas = impActual.filas.filter(function (f) { return !f.omitir; });
  var total = activas.reduce(function (s, f) { return s + f.precio * f.cantidad; }, 0);
  var pend = activas.filter(function (f) { return !f.producto || !(f.cantidad > 0); }).length;
  el.innerHTML = '$' + fmt(total) + '<small>' + activas.length + ' producto(s)' +
    (pend ? ' · <span style="color:var(--red)">' + pend + ' por completar</span>' : '') +
    ' · se guardará como ' + (impActual.destino === 'cotizacion' ? '<b>cotización</b>' : '<b>pedido semanal</b>') + '</small>';
}

function descartarArchivo() { procesarSiguiente(); }

function confirmarImport() {
  var r = impActual.res, L = impActual.lectura;
  var activas = impActual.filas.filter(function (f) { return !f.omitir; });
  var faltan = activas.filter(function (f) { return !f.producto || !(f.cantidad > 0); });
  if (!activas.length) { showToast('Todas las líneas están omitidas.', 'error'); return; }
  if (faltan.length) { showToast('Completa producto y cantidad en ' + faltan.length + ' línea(s), u omítelas.', 'error'); return; }
  var fecha = valorDe('impFecha');
  if (!fecha) { showToast('Indica la fecha del pedido.', 'error'); return; }
  var btn = document.getElementById('btnConfirmarImp');
  btnCargando(btn, true, 'Guardando…');
  srv('confirmarImportacion', {
    hash: L.hash, archivo: L.archivo, linea: r.linea, destino: impActual.destino, fechaPedido: fecha,
    cabecera: { referencia: valorDe('impRef'), unidad: valorDe('impUnidad'), fecha: r.cabecera.fecha, solicitante: r.cabecera.solicitante },
    filas: impActual.filas.map(function (f) {
      return { descripcion: f.descripcion, unidadOrigen: f.unidadOrigen, cantidadOrigen: f.cantidadOrigen, producto: f.producto,
               codigo: f.codigo, factor: f.factor, cantidad: f.cantidad, recordar: !!f.recordar && !!f.producto, omitir: !!f.omitir };
    })
  }).then(function (res) {
    showToast(res.mensaje);
    aplicarResumen(res.resumen);
    cargarOCRecibidas();
    entregaData = null;
    procesarSiguiente();
  }).catch(function (e) {
    showToast(e.message, 'error');
    btnCargando(btn, false);
  });
}

// ── OC cargadas ──
function cargarOCRecibidas() {
  srv('listarOCRecibidas').then(renderOCRecibidas).catch(function (e) { showToast(e.message, 'error'); });
}
function renderOCRecibidas(lista) {
  ocRecibidas = lista || [];
  var body = document.getElementById('ocRecBody');
  if (!body) return;
  body.innerHTML = ocRecibidas.length ? ocRecibidas.map(function (o) {
    return '<tr>' +
      '<td><b>' + escHtml(o.id) + '</b>' + (o.enlace ? ' <a href="' + escHtml(o.enlace) + '" target="_blank" title="Ver archivo original"><i class="fa-solid fa-paperclip"></i></a>' : '') + '</td>' +
      '<td>' + o.fechaCarga + '</td><td>' + escHtml(o.linea) + '</td>' +
      '<td>' + escHtml(o.destino) + (o.documento ? ' <span class="badge badge-blue">' + escHtml(o.documento) + '</span>' : '') + '</td>' +
      '<td>' + escHtml(o.referencia) + '</td><td>' + o.fechaPedido + '</td><td class="num">' + o.lineas + '</td>' +
      '<td class="num">$' + fmt(o.total) + '</td><td><span class="est est-' + escHtml(o.estado) + '">' + escHtml(o.estado) + '</span></td>' +
      '<td><button class="btn btn-danger btn-sm" onclick="anularOC(\'' + jsArg(o.id) + '\')" title="Eliminar"><i class="fa-solid fa-trash"></i></button></td>' +
    '</tr>';
  }).join('') : '<tr><td colspan="10" class="muted-center">Aún no has importado órdenes.</td></tr>';
}
function anularOC(id) {
  var o = ocRecibidas.filter(function (x) { return x.id === id; })[0];
  var msg = o && o.destino === 'Cotización'
    ? '¿Eliminar ' + id + '? También se eliminará la cotización ' + o.documento + '.'
    : '¿Eliminar ' + id + '?\n\nSe quitarán del historial los ' + (o ? o.lineas : '') + ' registro(s) que se crearon con esta OC.';
  if (!confirm(msg + '\nEsta acción no se puede deshacer.')) return;
  srv('eliminarOCRecibida', id).then(function (r) {
    showToast(r.mensaje); renderOCRecibidas(r.lista); aplicarResumen(r.resumen); entregaData = null;
  }).catch(function (e) { showToast(e.message, 'error'); });
}

// ── Configuración de IA ──
function pintarPillIA(e) {
  var p = document.getElementById('iaPill');
  if (!p || !e) return;
  p.className = 'ia-pill ' + (e.configurada ? 'on' : 'off');
  p.querySelector('span').textContent = e.configurada ? 'IA activa · ' + e.modelo : 'IA sin configurar';
}
function actualizarPillIA() { srv('estadoIA').then(pintarPillIA).catch(function () {}); }
function abrirModalIA() {
  document.getElementById('iaClave').value = '';
  var est = document.getElementById('iaEstado');
  est.className = 'alert alert-info'; est.textContent = 'Consultando…';
  abrirModal('modalIABg');
  srv('estadoIA').then(function (e) {
    document.getElementById('iaModelo').value = e.configurada ? e.modelo : '';
    est.className = 'alert ' + (e.configurada ? 'alert-ok' : 'alert-warn');
    est.textContent = e.configurada ? '✓ Hay una clave guardada (modelo ' + e.modelo + ').' : 'Aún no hay una clave guardada.';
  });
}
function guardarConfigIA() {
  srv('guardarClaveIA', valorDe('iaClave'), valorDe('iaModelo')).then(function (r) {
    showToast(r.mensaje); pintarPillIA(r.estado);
    document.getElementById('iaClave').value = '';
    var est = document.getElementById('iaEstado');
    est.className = 'alert ' + (r.estado.configurada ? 'alert-ok' : 'alert-warn');
    est.textContent = r.estado.configurada ? '✓ Clave guardada. Ahora prueba la conexión.' : 'Aún no hay una clave guardada.';
  }).catch(function (e) { showToast(e.message, 'error'); });
}
function probarConexionIA() {
  var est = document.getElementById('iaEstado');
  est.className = 'alert alert-info'; est.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Probando…';
  srv('probarIA').then(function (r) {
    est.className = 'alert alert-ok'; est.textContent = r.mensaje; pintarPillIA(r.estado);
  }).catch(function (e) { est.className = 'alert alert-danger'; est.textContent = e.message; });
}

// ══════════════════════════════════════════════════════════════
//  v5.1 · CAMBIAR NOMBRE DE PRODUCTO (General y Pan)
// ══════════════════════════════════════════════════════════════
function abrirRenombrar(linea, nombre) {
  document.getElementById('rnLinea').value  = linea;
  document.getElementById('rnActual').value = nombre;
  document.getElementById('rnActualTxt').textContent = nombre;
  document.getElementById('rnNuevo').value  = nombre;
  document.getElementById('rnHist').checked = true;
  abrirModal('modalRenombrarBg');
  setTimeout(function () { var i = document.getElementById('rnNuevo'); i.focus(); i.select(); }, 50);
}

function guardarRenombrar() {
  var linea = valorDe('rnLinea'), actual = valorDe('rnActual'), nuevo = valorDe('rnNuevo').trim().replace(/\s+/g, ' ');
  var hist = document.getElementById('rnHist').checked;
  if (!nuevo) { showToast('Escribe el nuevo nombre.', 'error'); return; }
  if (nuevo === actual) { cerrarModal('modalRenombrarBg'); return; }
  var btn = document.getElementById('btnRenombrar');
  btnCargando(btn, true, 'Guardando…');
  srv('renombrarProducto', linea, actual, nuevo, hist).then(function (r) {
    showToast(r.mensaje, linea === 'Pan' ? 'pan' : '');
    var carro = linea === 'Pan' ? cartPan : cart;
    carro.forEach(function (it) { if (it.alimento === actual) it.alimento = nuevo; });
    if (linea === 'Pan') {
      allAlimentosPan = r.alimentos;
      filtrarPreciosPan(); renderProductosGridPan(valorDe('prodSearchPan')); renderCarritoPan();
      popularSelectAlimentoPan('editAlimentoPan', '— Selecciona —');
      if (hist) allHistorialPan.forEach(function (c) { if (c.alimento === actual) c.alimento = nuevo; });
      aplicarFiltroHist('pan');
    } else {
      allAlimentos = r.alimentos; categoriasGuardadas = r.categorias || categoriasGuardadas;
      filtrarPrecios(); renderProductosGrid(valorDe('prodSearch')); renderCarrito();
      popularSelectAlimento('editAlimento', '— Selecciona —');
      if (hist) allHistorial.forEach(function (c) { if (c.alimento === actual) c.alimento = nuevo; });
      aplicarFiltroHist('gen');
    }
    aplicarResumen(r.resumen);
    entregaData = null;
    cerrarModal('modalRenombrarBg');
  }).catch(function (e) { showToast(e.message, 'error'); })
    .then(function () { btnCargando(btn, false); });
}

// ══════════════════════════════════════════════════════════════
//  COTIZACIONES
// ══════════════════════════════════════════════════════════════
function filtroCot() {
  return { mes: valorDe('cotMes'), anio: valorDe('cotAnio'), estado: valorDe('cotEstado'), linea: valorDe('cotLinea') };
}
function cargarCotizaciones() {
  var b = document.getElementById('cotBody');
  b.innerHTML = '<tr><td colspan="9" class="muted-center"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</td></tr>';
  srv('listarCotizaciones', filtroCot()).then(renderCotizaciones).catch(function (e) { showToast(e.message, 'error'); });
}
function renderCotizaciones(lista) {
  cotLista = lista || [];
  var b = document.getElementById('cotBody');
  if (!b) return;
  if (!cotLista.length) { b.innerHTML = '<tr><td colspan="9" class="muted-center">No hay cotizaciones con este filtro.</td></tr>'; return; }
  b.innerHTML = cotLista.map(function (c) {
    var id = jsArg(c.id), acc = [];
    var boton = function (cls, icono, fn, titulo) { return '<button class="btn ' + cls + '" title="' + titulo + '" onclick="' + fn + '"><i class="fa-solid ' + icono + '"></i></button>'; };
    if (c.estado === 'Pendiente') {
      acc.push(boton('btn-outline', 'fa-pen', "abrirCotizacion('" + id + "', false)", 'Editar'));
      acc.push(boton('btn-green', 'fa-check', "estadoCot('" + id + "','Aceptada')", 'Marcar aceptada'));
      acc.push(boton('btn-danger', 'fa-xmark', "estadoCot('" + id + "','Rechazada')", 'Marcar rechazada'));
    } else {
      acc.push(boton('btn-outline', 'fa-eye', "abrirCotizacion('" + id + "', true)", 'Ver'));
      if (c.estado !== 'Anulada') acc.push(boton('btn-outline', 'fa-rotate-left', "estadoCot('" + id + "','Pendiente')", 'Volver a pendiente'));
    }
    acc.push(boton('btn-outline', 'fa-file-pdf', "pdfCot('" + id + "')", 'PDF'));
    if (c.estado !== 'Anulada') acc.push(boton('btn-mail', 'fa-envelope', "emailCot('" + id + "')", 'Enviar por email'));
    acc.push(boton('btn-danger', 'fa-trash', "eliminarCot('" + id + "')", 'Eliminar'));
    return '<tr>' +
      '<td><b>' + escHtml(c.id) + '</b></td><td>' + c.fechaDisplay + '</td><td>' + escHtml(c.linea) + '</td>' +
      '<td>' + escHtml(c.cliente) + '</td><td>' + escHtml(c.referencia) + '</td><td class="num">' + c.items + '</td>' +
      '<td class="num"><b>$' + fmt(c.total) + '</b></td>' +
      '<td><span class="est est-' + escHtml(c.estado) + '">' + escHtml(c.estado) + '</span>' +
        (c.fechaRespuesta ? '<div class="nota" style="font-size:10.5px;color:var(--muted)">' + c.fechaRespuesta + '</div>' : '') + '</td>' +
      '<td><div class="acciones">' + acc.join('') + '</div></td></tr>';
  }).join('');
}

function estadoCot(id, estado) {
  var pregunta = { Aceptada: '¿Marcar ' + id + ' como ACEPTADA?\nSe facturará aparte; no entra al detalle mensual.',
                   Rechazada: '¿Marcar ' + id + ' como RECHAZADA?',
                   Anulada: '¿Anular ' + id + '? Quedará registrada como anulada.',
                   Pendiente: '¿Volver ' + id + ' a PENDIENTE?' }[estado];
  if (!confirm(pregunta)) return;
  srv('cambiarEstadoCotizacion', id, estado, filtroCot()).then(function (r) {
    showToast(r.mensaje); renderCotizaciones(r.lista); aplicarResumen(r.resumen); entregaData = null;
  }).catch(function (e) { showToast(e.message, 'error'); });
}
// v5.1: eliminar borra la cotización; si era la última, su número se vuelve a usar
function eliminarCot(id) {
  var c = cotLista.filter(function (x) { return x.id === id; })[0] || {};
  var extra = c.estado === 'Aceptada' ? '\n\nATENCIÓN: está ACEPTADA por el cliente.' : '';
  if (/^OC-/.test(c.origen || '')) extra += '\nTambién se quitará su carga ' + c.origen + ' (podrás volver a importar el archivo).';
  if (!confirm('¿Eliminar la cotización ' + id + '?\nEsta acción no se puede deshacer.' + extra)) return;
  srv('eliminarCotizacion', id, filtroCot()).then(function (r) {
    showToast(r.mensaje); renderCotizaciones(r.lista); aplicarResumen(r.resumen); entregaData = null;
    if (document.getElementById('ocRecBody')) cargarOCRecibidas();
  }).catch(function (e) { showToast(e.message, 'error'); });
}

function pdfCot(id) {
  showToast('Generando PDF de la cotización…', 'warn');
  srv('exportarCotizacionPDF', id).then(onPDFReady).catch(function (e) { showToast('Error generando PDF: ' + e.message, 'error'); });
}
function emailCot(id) {
  var c = cotLista.filter(function (x) { return x.id === id; })[0] || {};
  var hoy = new Date();
  abrirModalEmail('cotizacion', { id: id, referencia: c.referencia, mes: hoy.getMonth() + 1, anio: hoy.getFullYear() });
}

// ── Editor ──
function hoyISO() { var h = new Date(); return h.getFullYear() + '-' + pad(h.getMonth() + 1) + '-' + pad(h.getDate()); }

function nuevaCotizacion() {
  cotEditando = null; cotSoloLectura = false;
  document.getElementById('cotTitulo').textContent = 'Nueva Cotización';
  document.getElementById('cotFecha').value = hoyISO();
  document.getElementById('cotLineaEd').value = 'General';
  document.getElementById('cotCliente').value = CLIENTE_DEFECTO_UI;
  document.getElementById('cotReferencia').value = '';
  document.getElementById('cotObs').value = '';
  document.getElementById('cotItems').innerHTML = '';
  cambiarLineaCot();
  agregarFilaCot();
  modoLecturaCot(false);
  abrirModal('modalCotBg');
}

function abrirCotizacion(id, soloLectura) {
  srv('obtenerCotizacion', id).then(function (c) {
    cotEditando = c.id; cotSoloLectura = !!soloLectura;
    document.getElementById('cotTitulo').textContent = (soloLectura ? 'Cotización ' : 'Editar cotización ') + c.id + ' · ' + c.estado;
    document.getElementById('cotFecha').value = c.fecha;
    document.getElementById('cotLineaEd').value = c.linea;
    document.getElementById('cotCliente').value = c.cliente;
    document.getElementById('cotReferencia').value = c.referencia;
    document.getElementById('cotObs').value = c.observacion;
    document.getElementById('cotItems').innerHTML = '';
    cambiarLineaCot();
    c.detalle.forEach(function (it) { agregarFilaCot(it); });
    modoLecturaCot(cotSoloLectura);
    abrirModal('modalCotBg');
  }).catch(function (e) { showToast(e.message, 'error'); });
}

function modoLecturaCot(ro) {
  document.querySelectorAll('#modalCotBg input, #modalCotBg select').forEach(function (el) { el.disabled = ro; });
  document.querySelectorAll('#cotItems .cot-del').forEach(function (b) { b.style.display = ro ? 'none' : ''; });
  document.getElementById('cotAddRow').style.display = ro ? 'none' : '';
  document.getElementById('btnGuardarCot').style.display = ro ? 'none' : '';
}

function cambiarLineaCot() {
  var cat = catalogoLinea(valorDe('cotLineaEd'));
  document.getElementById('dlCotProductos').innerHTML = Object.keys(cat).sort(function (a, b) { return a.localeCompare(b, 'es'); })
    .map(function (n) { return '<option value="' + escHtml(n) + '"></option>'; }).join('');
}

function agregarFilaCot(it) {
  it = it || {};
  var n = ++cotFilaSeq;
  var tr = document.createElement('tr');
  tr.id = 'cr_' + n;
  tr.innerHTML =
    '<td style="min-width:220px"><input list="dlCotProductos" class="ci-prod" value="' + escHtml(it.producto || '') + '" placeholder="Escribe o elige…" onchange="cotProducto(' + n + ')"></td>' +
    '<td style="width:120px"><input list="dlu_' + n + '" class="ci-cod" value="' + escHtml(it.codigo || '') + '" onchange="cotCodigo(' + n + ')"><datalist id="dlu_' + n + '"></datalist></td>' +
    '<td style="width:100px"><input type="number" step="any" min="0" class="ci-cant" value="' + (it.cantidad || 1) + '" oninput="cotTotales()"></td>' +
    '<td style="width:120px"><input type="number" step="any" min="0" class="ci-precio" value="' + (it.precio !== undefined ? it.precio : '') + '"' +
      (it.precio !== undefined ? '' : ' data-auto="1"') + ' oninput="this.removeAttribute(\'data-auto\');cotTotales()"></td>' +
    '<td class="sub">$0</td>' +
    '<td style="width:36px"><button class="btn-icon-del cot-del" onclick="this.closest(\'tr\').remove();cotTotales()"><i class="fa-solid fa-trash"></i></button></td>';
  document.getElementById('cotItems').appendChild(tr);
  llenarUnidadesCot(n);
  cotTotales();
}

function llenarUnidadesCot(n) {
  var tr = document.getElementById('cr_' + n), cat = catalogoLinea(valorDe('cotLineaEd'));
  var prod = tr.querySelector('.ci-prod').value;
  var cods = cat[prod] ? Object.keys(cat[prod]) : [];
  document.getElementById('dlu_' + n).innerHTML = cods.map(function (c) { return '<option value="' + escHtml(c) + '"></option>'; }).join('');
  return cods;
}
function cotProducto(n) {
  var tr = document.getElementById('cr_' + n);
  var cods = llenarUnidadesCot(n), cod = tr.querySelector('.ci-cod');
  if (cods.length && cods.indexOf(cod.value) === -1) cod.value = cods[0];
  cotCodigo(n);
}
function cotCodigo(n) {
  var tr = document.getElementById('cr_' + n), cat = catalogoLinea(valorDe('cotLineaEd'));
  var prod = tr.querySelector('.ci-prod').value, cod = tr.querySelector('.ci-cod').value, pr = tr.querySelector('.ci-precio');
  if (cat[prod] && cat[prod][cod] !== undefined && (pr.dataset.auto === '1' || pr.value === '')) { pr.value = cat[prod][cod]; pr.dataset.auto = '1'; }
  cotTotales();
}
function cotTotales() {
  var total = 0;
  document.querySelectorAll('#cotItems tr').forEach(function (tr) {
    var sub = (parseFloat(tr.querySelector('.ci-cant').value) || 0) * (parseFloat(tr.querySelector('.ci-precio').value) || 0);
    tr.querySelector('.sub').textContent = '$' + fmt(sub);
    total += sub;
  });
  document.getElementById('cotTotal').textContent = '$' + fmt(total);
}

function guardarCot() {
  var items = [];
  document.querySelectorAll('#cotItems tr').forEach(function (tr) {
    var p = tr.querySelector('.ci-prod').value.trim();
    if (!p) return;
    items.push({ producto: p, codigo: tr.querySelector('.ci-cod').value.trim(),
                 cantidad: parseFloat(tr.querySelector('.ci-cant').value) || 0, precio: parseFloat(tr.querySelector('.ci-precio').value) });
  });
  if (!items.length) { showToast('Agrega al menos un producto.', 'error'); return; }
  var mal = items.filter(function (it) { return !it.codigo || !(it.cantidad > 0) || isNaN(it.precio) || it.precio < 0; });
  if (mal.length) { showToast('Revisa unidad, cantidad y precio de "' + mal[0].producto + '".', 'error'); return; }
  var btn = document.getElementById('btnGuardarCot');
  btnCargando(btn, true, 'Guardando…');
  srv('guardarCotizacion', {
    id: cotEditando, fecha: valorDe('cotFecha'), linea: valorDe('cotLineaEd'), cliente: valorDe('cotCliente'),
    referencia: valorDe('cotReferencia'), observacion: valorDe('cotObs'), items: items
  }, filtroCot()).then(function (r) {
    showToast(r.mensaje);
    cerrarModal('modalCotBg');
    renderCotizaciones(r.lista);
    aplicarResumen(r.resumen);
    entregaData = null;
  }).catch(function (e) { showToast(e.message, 'error'); })
    .then(function () { btnCargando(btn, false); });
}

// ══════════════════════════════════════════════════════════════
//  ENTREGA MENSUAL
// ══════════════════════════════════════════════════════════════
function periodoEntrega() {
  return { mes: parseInt(valorDe('entMes'), 10), anio: parseInt(valorDe('entAnio'), 10), linea: valorDe('entLinea') || 'General' };
}

function verEntrega() {
  var p = periodoEntrega(), cont = document.getElementById('entregaContenido');
  cont.innerHTML = '<p class="muted-center"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</p>';
  return srv('obtenerEntregaMensual', p.mes, p.anio, p.linea).then(function (d) {
    entregaData = d; renderEntrega(d); return d;
  }).catch(function (e) { cont.innerHTML = ''; showToast(e.message, 'error'); });
}

function renderEntrega(d) {
  var nomMes = MESES[d.mes - 1] + ' ' + d.anio;
  var nExcel = d.documentos.filter(function (x) { return x.origen === 'Excel'; }).length;
  var nManual = d.documentos.length - nExcel;
  var html = '<div class="ent-cards">' +
    miniKpi('green', 'Total del detalle · ' + nomMes, '$' + fmt(d.total), 'Línea ' + d.linea + ' · ' + d.registros + ' registro(s)') +
    miniKpi('', 'Órdenes incluidas', d.documentos.length, nExcel + ' importada(s) · ' + nManual + ' manual') +
    miniKpi('', 'Productos distintos', d.porProducto.length, 'consolidados por unidad') +
    miniKpi('amber', 'Cotizaciones aceptadas (aparte)', '$' + fmt(d.totalCotAceptadas), d.cotAceptadas.length + ' aceptada(s) · ' + d.cotPendientes + ' pendiente(s)') +
  '</div>';

  if (!d.registros) {
    document.getElementById('entregaContenido').innerHTML = html + '<p class="muted-center">No hay pedidos registrados para ' + nomMes + ' en la línea ' + d.linea + '.</p>';
    return;
  }
  html += '<div class="ent-sems">' + d.porSemana.map(function (s) {
    return '<span class="ent-sem">Semana ' + s.semana + ': $' + fmt(s.total) + '</span>';
  }).join('') + '</div><div class="ent-grid">';

  html += '<div class="card table-card" style="overflow:auto"><div class="card-head" style="padding:14px 16px 0"><i class="fa-solid fa-file-lines"></i> Órdenes incluidas en el detalle</div>' +
    '<table class="dtable dtable-free"><thead><tr><th>Documento</th><th>Origen</th><th>Referencia</th><th>Fecha pedido</th><th class="num">Líneas</th><th class="num">Total</th></tr></thead><tbody>' +
    d.documentos.map(function (x) {
      return '<tr><td><b>' + escHtml(x.id) + '</b>' + (x.enlace ? ' <a href="' + escHtml(x.enlace) + '" target="_blank"><i class="fa-solid fa-paperclip"></i></a>' : '') + '</td>' +
        '<td>' + x.origen + '</td><td>' + escHtml(x.referencia) + '</td><td>' + escHtml(x.fechaPedido) + '</td>' +
        '<td class="num">' + x.lineas + '</td><td class="num">$' + fmt(x.total) + '</td></tr>';
    }).join('') + '</tbody></table></div>';

  html += '<div class="card table-card" style="overflow:auto"><div class="card-head" style="padding:14px 16px 0"><i class="fa-solid fa-list-check"></i> Detalle consolidado por producto</div>' +
    '<table class="dtable dtable-free"><thead><tr><th>Producto</th><th>Unidad</th><th class="num">Cantidad</th><th class="num">P. unit</th><th class="num">Total</th></tr></thead><tbody>' +
    d.porProducto.map(function (p) {
      return '<tr><td>' + escHtml(p.producto) + '</td><td>' + escHtml(p.codigo) + '</td><td class="num">' + p.cantidad + '</td>' +
        '<td class="num">$' + fmt(p.precio) + (p.variosPrecios ? ' <span title="Precio promedio: hubo distintos precios en el mes">*</span>' : '') + '</td>' +
        '<td class="num">$' + fmt(p.monto) + '</td></tr>';
    }).join('') +
    '</tbody><tfoot><tr><td colspan="4">TOTAL ' + nomMes.toUpperCase() + '</td><td class="num">$' + fmt(d.total) + '</td></tr></tfoot></table></div>';

  if (d.cotAceptadas.length) {
    html += '<div class="card table-card" style="overflow:auto"><div class="card-head" style="padding:14px 16px 0"><i class="fa-solid fa-file-signature"></i> Cotizaciones aceptadas del mes · <span style="color:var(--amber-dk)">NO incluidas en este detalle</span></div>' +
      '<table class="dtable dtable-free"><thead><tr><th>N°</th><th>Fecha</th><th>Referencia</th><th class="num">Total</th></tr></thead><tbody>' +
      d.cotAceptadas.map(function (c) { return '<tr><td><b>' + escHtml(c.id) + '</b></td><td>' + c.fecha + '</td><td>' + escHtml(c.referencia) + '</td><td class="num">$' + fmt(c.total) + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
  }
  html += '</div>';
  document.getElementById('entregaContenido').innerHTML = html;
}

function entregaPDF() {
  var p = periodoEntrega();
  showToast('Generando PDF… puede tardar unos segundos.', 'warn');
  srv(p.linea === 'Pan' ? 'exportarOrdenCompraPanPDF' : 'exportarOrdenCompraPDF', p.mes, p.anio)
    .then(onPDFReady).catch(function (e) { showToast('Error generando PDF: ' + e.message, 'error'); });
}
function entregaEmail() {
  var p = periodoEntrega();
  abrirModalEmail(p.linea === 'Pan' ? 'pan' : 'orden', { mes: p.mes, anio: p.anio });
}
function entregaExcel() {
  var p = periodoEntrega();
  var listo = entregaData && entregaData.mes === p.mes && entregaData.anio === p.anio && entregaData.linea === p.linea
    ? Promise.resolve(entregaData) : verEntrega();
  Promise.all([listo, cargarLibXLSX()]).then(function (res) {
    var d = res[0], XLSX = res[1];
    if (!d || !d.registros) { showToast('No hay datos para exportar en ese mes.', 'error'); return; }
    var wb = XLSX.utils.book_new();
    var det = [['Producto', 'Unidad', 'Cantidad', 'Precio unitario', 'Total']]
      .concat(d.porProducto.map(function (x) { return [x.producto, x.codigo, x.cantidad, x.precio, x.monto]; }))
      .concat([['', '', '', 'TOTAL', d.total]]);
    var docs = [['Documento', 'Origen', 'Referencia', 'Fecha pedido', 'Líneas', 'Total']]
      .concat(d.documentos.map(function (x) { return [x.id, x.origen, x.referencia, x.fechaPedido, x.lineas, x.total]; }));
    var sems = [['Semana', 'Registros', 'Total']].concat(d.porSemana.map(function (s) { return [s.semana, s.lineas, s.total]; }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(det), 'Detalle');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(docs), 'Ordenes');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sems), 'Semanas');
    XLSX.writeFile(wb, 'Detalle_Mensual_' + d.linea + '_' + MESES[d.mes - 1] + '_' + d.anio + '.xlsx');
  }).catch(function (e) { showToast(e.message, 'error'); });
}
