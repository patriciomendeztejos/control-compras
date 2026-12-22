// ============================================================
//  Scripts.html — v5.1 (módulos nuevos en ScriptsOC.html)
//  v4.1 (Fase 0 + Fase 1)
//  - Arranque con una sola llamada al servidor (bootstrap)
//  - Pedido completo y borrados en una sola llamada
//  - Cada cambio trae el resumen actualizado (sin recargar todo)
//  - Precios y catálogo se actualizan en memoria
//  - Gráficos se dibujan una vez por actualización de datos
//  - Nombres con apóstrofes o comillas ya no rompen botones
// ============================================================

var allAlimentos    = {};   // catálogo general
var allAlimentosPan = {};   // catálogo pan
var categoriasGuardadas = {};
var allHistorial    = [], vistaHist    = [];
var allHistorialPan = [], vistaHistPan = [];
var pdfHistorial    = [];
var cart            = [];   // carrito general
var cartPan         = [];   // carrito pan
var editOriginal    = null, editOriginalPan = null;

var MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
             'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

// ── Llamada al servidor como promesa ─────────────────────────
function srv(fn) {
  var args = Array.prototype.slice.call(arguments, 1);
  return new Promise(function (ok, fail) {
    var r = google.script.run.withSuccessHandler(ok).withFailureHandler(fail);
    r[fn].apply(r, args);
  });
}

// Muestra un spinner en un botón y lo restaura después
function btnCargando(btn, on, texto) {
  if (!btn) return;
  if (on) {
    btn.dataset.html = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> ' + (texto || 'Procesando…');
  } else {
    btn.disabled = false;
    if (btn.dataset.html) btn.innerHTML = btn.dataset.html;
  }
}

// ── Boot: UNA sola llamada trae catálogos, categorías y resumen ──
window.addEventListener('load', function () {
  setupNav();
  initSelects();
  setDefaultDate();
  srv('bootstrap')
    .then(function (d) {
      allAlimentos        = d.alimentos    || {};
      allAlimentosPan     = d.alimentosPan || {};
      categoriasGuardadas = d.categorias   || {};
      popularSelectAlimento('editAlimento', '— Selecciona —');
      popularSelectAlimentoPan('editAlimentoPan', '— Selecciona —');
      renderProductosGrid();
      renderProductosGridPan();
      aplicarResumen(d.resumen);
    })
    .catch(function (e) { showToast('No se pudo cargar el sistema: ' + e.message, 'error'); });
});

// ══════════════════════════════════════════════════════════════
//  NAVEGACIÓN
// ══════════════════════════════════════════════════════════════
function setupNav() {
  document.querySelectorAll('.nav-link[data-page]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      navigate(el.dataset.page);
      closeSidebar();
    });
  });
}

function navigate(page) {
  document.querySelectorAll('.nav-link').forEach(function (l) { l.classList.remove('active'); });
  var link = document.querySelector('.nav-link[data-page="' + page + '"]');
  if (link) link.classList.add('active');

  document.querySelectorAll('.page').forEach(function (p) { p.classList.remove('active'); });
  var pg = document.getElementById('page-' + page);
  if (pg) pg.classList.add('active');

  var titles = {
    'dashboard'       : 'Resumen General',
    'registro'        : 'Nueva Compra',
    'historial'       : 'Historial de Compras',
    'precios'         : 'Gestión de Precios',
    'registro-pan'    : '🍞 Nueva Compra Pan',
    'historial-pan'   : '🍞 Historial Pan',
    'precios-pan'     : '🍞 Precios Pan',
    'reporte-mensual' : 'Reporte Mensual',
    'exportar'        : 'Exportar & Enviar',
    'importar'        : 'Importar OC desde Excel',
    'cotizaciones'    : 'Cotizaciones',
    'entrega'         : 'Entrega Mensual'
  };
  document.getElementById('pageTitle').textContent = titles[page] || page;

  if (page === 'historial')     cargarHistorial();
  if (page === 'historial-pan') cargarHistorialPan();
  if (page === 'precios')       cargarPrecios();
  if (page === 'precios-pan')   cargarPreciosPan();
  if (typeof alNavegarOC === 'function') alNavegarOC(page);   // ScriptsOC.html
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('overlay').classList.toggle('open');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('overlay').classList.remove('open');
}

// ══════════════════════════════════════════════════════════════
//  SELECTORES DE MES / AÑO
// ══════════════════════════════════════════════════════════════
function initSelects() {
  var hoy = new Date(), mes = hoy.getMonth() + 1, anio = hoy.getFullYear();

  ['histMes','histMesPan','repMes','expMes','expMesPan','cotMes','entMes'].forEach(function (id) {
    var sel = document.getElementById(id);
    if (!sel) return;
    var tieneAll = id === 'histMes' || id === 'histMesPan' || id === 'cotMes';
    sel.innerHTML = tieneAll ? '<option value="">Todos</option>' : '';
    MESES.forEach(function (m, i) {
      var opt = document.createElement('option');
      opt.value = i + 1; opt.textContent = m;
      if (i + 1 === mes) opt.selected = true;
      sel.appendChild(opt);
    });
  });

  ['histAnio','histAnioPan','repAnio','expAnio','expAnioPan','cotAnio','entAnio'].forEach(function (id) {
    var sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '';
    [anio, anio - 1, anio - 2].forEach(function (a) {
      var opt = document.createElement('option');
      opt.value = a; opt.textContent = a;
      if (a === anio) opt.selected = true;
      sel.appendChild(opt);
    });
  });
}

// ══════════════════════════════════════════════════════════════
//  CATÁLOGOS (selectores del modal Editar)
// ══════════════════════════════════════════════════════════════
function llenarSelect(sel, opciones, placeholder) {
  if (!sel) return;
  sel.innerHTML = '';
  var o0 = document.createElement('option'); o0.value = ''; o0.textContent = placeholder; sel.appendChild(o0);
  opciones.forEach(function (v) {
    var o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o);
  });
}

function popularSelectAlimento(id, placeholder) {
  llenarSelect(document.getElementById(id), Object.keys(allAlimentos).sort(), placeholder);
}
function popularSelectAlimentoPan(id, placeholder) {
  llenarSelect(document.getElementById(id), Object.keys(allAlimentosPan).sort(), placeholder);
}

function actualizarCodigosEdit() {
  var a = document.getElementById('editAlimento').value;
  llenarSelect(document.getElementById('editCodigo'), a && allAlimentos[a] ? Object.keys(allAlimentos[a]) : [], '— Selecciona unidad —');
}
function actualizarCodigosEditPan() {
  var a = document.getElementById('editAlimentoPan').value;
  llenarSelect(document.getElementById('editCodigoPan'), a && allAlimentosPan[a] ? Object.keys(allAlimentosPan[a]) : [], '— Selecciona unidad —');
}

// ══════════════════════════════════════════════════════════════
//  EMOJIS Y COLORES
// ══════════════════════════════════════════════════════════════
var EMOJI_COLORS = ['pe-blue','pe-indigo','pe-teal','pe-orange','pe-red','pe-green','pe-pink','pe-purple'];

function getProductEmoji(nombre) {
  var n = String(nombre).toLowerCase();
  if (n.includes('marraqueta') || n.includes('hallulla') || n.includes('pan')) return '🍞';
  if (n.includes('baguette') || n.includes('ciabatta'))  return '🥖';
  if (n.includes('tomate'))                              return '🍅';
  if (n.includes('lechuga') || n.includes('verde'))      return '🥬';
  if (n.includes('cebolla'))                             return '🧅';
  if (n.includes('ajo'))                                 return '🧄';
  if (n.includes('papa') || n.includes('patata'))        return '🥔';
  if (n.includes('zanahoria'))                           return '🥕';
  if (n.includes('pepino'))                              return '🥒';
  if (n.includes('piment'))                              return '🫑';
  if (n.includes('brocoli'))                             return '🥦';
  if (n.includes('coliflor'))                            return '🥦';
  if (n.includes('espinaca') || n.includes('acelga'))    return '🥬';
  if (n.includes('apio'))                                return '🥬';
  if (n.includes('repollo'))                             return '🥬';
  if (n.includes('zapallo'))                             return '🎃';
  if (n.includes('manzana'))                             return '🍎';
  if (n.includes('naranja'))                             return '🍊';
  if (n.includes('limon'))                               return '🍋';
  if (n.includes('palta'))                               return '🥑';
  if (n.includes('frutilla'))                            return '🍓';
  if (n.includes('uva'))                                 return '🍇';
  if (n.includes('sandia'))                              return '🍉';
  if (n.includes('melon'))                               return '🍈';
  if (n.includes('plátano') || n.includes('platano'))    return '🍌';
  if (n.includes('kiwi'))                                return '🥝';
  if (n.includes('durazno'))                             return '🍑';
  if (n.includes('pera'))                                return '🍐';
  if (n.includes('pollo') || n.includes('pechuga'))      return '🍗';
  if (n.includes('carne') || n.includes('vacuno'))       return '🥩';
  if (n.includes('cerdo') || n.includes('costilla'))     return '🥓';
  if (n.includes('pescado'))                             return '🐟';
  if (n.includes('leche'))                               return '🥛';
  if (n.includes('queso'))                               return '🧀';
  if (n.includes('huevo'))                               return '🥚';
  if (n.includes('harina'))                              return '🌾';
  if (n.includes('sal'))                                 return '🧂';
  return '🛒';
}

function getProductColor(nombre) {
  var sum = 0;
  for (var i = 0; i < nombre.length; i++) sum += nombre.charCodeAt(i);
  return EMOJI_COLORS[sum % EMOJI_COLORS.length];
}

function makeId(nombre) { return nombre.replace(/[^a-zA-Z0-9]/g, '_'); }

// ══════════════════════════════════════════════════════════════
//  CATEGORÍAS
// ══════════════════════════════════════════════════════════════
var CATEGORIAS = ['Frutas','Verduras','Carnes','Congelados','Pescados','Abarrotes'];
var CAT_ICONOS = { Frutas:'fa-apple-whole', Verduras:'fa-carrot', Carnes:'fa-drumstick-bite',
                   Congelados:'fa-snowflake', Pescados:'fa-fish', Abarrotes:'fa-wheat-awn', Otros:'fa-tags' };
var categoriaActiva = 'Todas';

var CAT_PRODUCTOS = {
  Frutas: ['durazno nectarin','durazno conservero','durazno 200 gr','durazno platano','frutillas','huesillos sin caroso',
           'kiwi','limones','manzanas fuji 250 gramos','manzanas fuji','manzanas verdes','melon calameño','melon tuna',
           'naranja','palta hass','pera','pera 250 gramos','piña','plátano','sandia extra','uva'],
  Verduras: ['acelga','albahacas','ajos','apio','apio verdura chica','arverjas','beterragas','brocoli','cebollas','cebollin',
             'champiñon','choclo','chucoca','cilantro','cochayuyo rubio','coliflor','diente de dragón','espinaca',
             'lechuga escarola','lechuga milanesa','papas','pepino ensalada','pepino fruta','perejil','pimenton verde',
             'pimenton rojo','poroto verde natural','repollo morado','repollo verde','tomate larga vida','zanahoria',
             'zapallo camote','zapallo italiano'],
  Carnes: ['longaniza artesanal','pate surtido pf','carne molida','sobrecostilla','pulpa de cerdo','guatitas',
           'mortadela jamonada receta del abuelo','pechuga deshuesada','vienesas sureñas pf'],
  Congelados: ['choclo congelado','masa sopaipillas'],
  Pescados: ['pescado'],
  Abarrotes: ['aceitunas','harina tostada','huevos','oregano','salsa de aji','aji color','queso crema','margarina soprole',
              'queso gauda soprole 17 laminas','torta']
};

// Para productos nuevos que quieras forzar a una categoría: 'nombre en minúsculas': 'Categoría'
var CATEGORIAS_EXTRA = {
  // 'tomate cherry': 'Verduras',
};

var CAT_MAP = {};
Object.keys(CAT_PRODUCTOS).forEach(function (c) {
  CAT_PRODUCTOS[c].forEach(function (n) { CAT_MAP[n] = c; });
});

function getCategoria(nombre) {
  var n = String(nombre).toLowerCase().trim();
  if (categoriasGuardadas[n]) return categoriasGuardadas[n];   // categoría elegida en Precios (columna D)
  if (CATEGORIAS_EXTRA[n]) return CATEGORIAS_EXTRA[n];
  if (CAT_MAP[n]) return CAT_MAP[n];
  // Palabras clave para productos nuevos
  if (/congelad/.test(n)) return 'Congelados';
  if (/pescado|salm|merluza|reineta|jurel|atun|atún|camaron|camarón|choritos/.test(n)) return 'Pescados';
  if (/carne|pollo|pechuga|cerdo|vacuno|costilla|longaniza|vienesa|jamon|jamón|mortadela|salchicha|guata|lomo/.test(n)) return 'Carnes';
  if (/manzana|pera|naranja|durazno|uva|sandia|sandía|melon|melón|kiwi|palta|frutilla|plátano|platano|limon|limón|piña|cereza|ciruela|mandarina|mango|arándano|arandano/.test(n)) return 'Frutas';
  if (/tomate|lechuga|cebolla|zanahoria|papa|zapallo|pepino|repollo|pimenton|pimentón|ajo|apio|acelga|espinaca|brocoli|brócoli|coliflor|choclo|poroto|betera|perejil|cilantro/.test(n)) return 'Verduras';
  if (/harina|aceite|arroz|azucar|azúcar|fideo|sal |huevo|queso|leche|margarina|mantequilla|aji|ají|oregano|orégano|salsa|aceituna|torta|conserva|legumbre|lenteja|garbanzo/.test(n)) return 'Abarrotes';
  return 'Otros';
}

function setCategoria(cat) {
  categoriaActiva = cat;
  document.querySelectorAll('#catBar .cat-chip').forEach(function (b) {
    b.classList.toggle('active', b.dataset.cat === cat);
  });
  renderProductosGrid(valorDe('prodSearch'));
}

// ══════════════════════════════════════════════════════════════
//  GRILLA DE PRODUCTOS (General y Pan)
// ══════════════════════════════════════════════════════════════
function tarjetaProducto(nombre, catalogo, esPan) {
  var codigos = Object.keys(catalogo[nombre]);
  var primerCod = codigos[0];
  var uid = makeId((esPan ? 'pan_' : '') + nombre);
  var sfx = esPan ? 'Pan' : '';
  var arg = jsArg(nombre);

  var codigoHtml = codigos.length > 1
    ? '<select class="prod-cod-sel" id="cod_' + uid + '" onchange="actualizarPrecioProd' + sfx + '(\'' + arg + '\')">' +
        codigos.map(function (c) {
          return '<option value="' + escHtml(c) + '">' + escHtml(c) + ' — $' + fmt(catalogo[nombre][c]) + '</option>';
        }).join('') +
      '</select>'
    : '<div class="prod-precio" id="cod_' + uid + '" data-cod="' + escHtml(primerCod) + '">' + escHtml(primerCod) + '</div>';

  return '<div class="producto-card' + (esPan ? ' producto-card-pan' : '') + '" id="pcard_' + uid + '">' +
    '<div class="prod-emoji ' + (esPan ? 'pe-amber' : getProductColor(nombre)) + '">' + getProductEmoji(nombre) + '</div>' +
    '<div class="prod-nombre">' + escHtml(nombre) + '</div>' +
    codigoHtml +
    '<div class="prod-precio" id="precio_' + uid + '">$' + fmt(catalogo[nombre][primerCod]) + '</div>' +
    '<div class="prod-qty-row">' +
      '<button class="qty-btn-sm" onclick="changeQtyProd' + sfx + '(\'' + arg + '\',-1)">−</button>' +
      '<input class="qty-inp-sm" id="qty_' + uid + '" type="number" value="1" min="0.1" step="any" style="width:48px">' +
      '<button class="qty-btn-sm" onclick="changeQtyProd' + sfx + '(\'' + arg + '\',1)">+</button>' +
    '</div>' +
    '<button class="btn-add-cart' + (esPan ? ' btn-add-cart-pan' : '') + '" id="addbtn_' + uid + '" onclick="agregarAlCarrito' + sfx + '(\'' + arg + '\')">' +
      '<i class="fa-solid fa-plus"></i> Agregar' +
    '</button>' +
  '</div>';
}

function renderProductosGrid(filter) {
  var grid = document.getElementById('productosGrid');
  if (!grid) return;
  filter = (filter || '').toLowerCase().trim();
  var filtrados = Object.keys(allAlimentos).sort().filter(function (n) {
    var okTexto = !filter || n.toLowerCase().includes(filter);
    var okCat   = categoriaActiva === 'Todas' || getCategoria(n) === categoriaActiva;
    return okTexto && okCat;
  });
  var countEl = document.getElementById('prodCount');
  if (countEl) countEl.textContent = filtrados.length + ' producto(s)';
  grid.innerHTML = filtrados.length
    ? filtrados.map(function (n) { return tarjetaProducto(n, allAlimentos, false); }).join('')
    : '<p class="muted-center" style="grid-column:1/-1">Sin productos encontrados.</p>';
}

function renderProductosGridPan(filter) {
  var grid = document.getElementById('productosGridPan');
  if (!grid) return;
  filter = (filter || '').toLowerCase().trim();
  var filtrados = Object.keys(allAlimentosPan).sort().filter(function (n) { return !filter || n.toLowerCase().includes(filter); });
  var countEl = document.getElementById('prodCountPan');
  if (countEl) countEl.textContent = filtrados.length + ' producto(s)';
  grid.innerHTML = filtrados.length
    ? filtrados.map(function (n) { return tarjetaProducto(n, allAlimentosPan, true); }).join('')
    : '<p class="muted-center" style="grid-column:1/-1">Sin panes encontrados.</p>';
}

function filtrarProductos()    { renderProductosGrid(valorDe('prodSearch')); }
function filtrarProductosPan() { renderProductosGridPan(valorDe('prodSearchPan')); }

function actualizarPrecioCard(nombre, catalogo, uid) {
  var sel = document.getElementById('cod_' + uid);
  if (!sel || sel.tagName !== 'SELECT') return;
  var precio = catalogo[nombre] && catalogo[nombre][sel.value] ? catalogo[nombre][sel.value] : 0;
  var el = document.getElementById('precio_' + uid);
  if (el) el.textContent = '$' + fmt(precio);
}
function actualizarPrecioProd(nombre)    { actualizarPrecioCard(nombre, allAlimentos, makeId(nombre)); }
function actualizarPrecioProdPan(nombre) { actualizarPrecioCard(nombre, allAlimentosPan, makeId('pan_' + nombre)); }

function cambiarCantidad(uid, delta) {
  var inp = document.getElementById('qty_' + uid);
  if (!inp) return;
  inp.value = Math.max(1, Math.round(((parseFloat(inp.value) || 1) + delta) * 10) / 10);
}
function changeQtyProd(nombre, delta)    { cambiarCantidad(makeId(nombre), delta); }
function changeQtyProdPan(nombre, delta) { cambiarCantidad(makeId('pan_' + nombre), delta); }

// ══════════════════════════════════════════════════════════════
//  CARRITOS (General y Pan comparten la lógica)
// ══════════════════════════════════════════════════════════════
function agregarItem(carrito, catalogo, nombre, uid) {
  var codEl = document.getElementById('cod_' + uid);
  var qtyEl = document.getElementById('qty_' + uid);
  var btn   = document.getElementById('addbtn_' + uid);
  var codigo = (codEl && codEl.tagName === 'SELECT') ? codEl.value
             : (codEl && codEl.dataset.cod) ? codEl.dataset.cod : Object.keys(catalogo[nombre])[0];
  var cantidad = parseFloat(qtyEl ? qtyEl.value : 1);
  if (!(cantidad > 0)) { showToast('Ingresa una cantidad mayor a 0.', 'error'); return false; }
  var precio = (catalogo[nombre] && catalogo[nombre][codigo]) || 0;

  var idx = carrito.findIndex(function (i) { return i.alimento === nombre && i.codigo === codigo; });
  if (idx >= 0) carrito[idx].cantidad = Math.round((carrito[idx].cantidad + cantidad) * 100) / 100;
  else carrito.push({ alimento: nombre, codigo: codigo, cantidad: cantidad, precio: precio });

  if (btn) {
    btn.classList.add('added');
    btn.innerHTML = '<i class="fa-solid fa-check"></i> Agregado';
    setTimeout(function () { btn.classList.remove('added'); btn.innerHTML = '<i class="fa-solid fa-plus"></i> Agregar'; }, 1200);
  }
  if (qtyEl) qtyEl.value = 1;
  return true;
}

function agregarAlCarrito(nombre)    { if (agregarItem(cart, allAlimentos, nombre, makeId(nombre))) renderCarrito(); }
function agregarAlCarritoPan(nombre) { if (agregarItem(cartPan, allAlimentosPan, nombre, makeId('pan_' + nombre))) renderCarritoPan(); }

function quitarDelCarrito(idx)    { cart.splice(idx, 1); renderCarrito(); }
function quitarDelCarritoPan(idx) { cartPan.splice(idx, 1); renderCarritoPan(); }
function vaciarCarrito()    { if (!cart.length || !confirm('¿Vaciar el carrito?')) return; cart = []; renderCarrito(); }
function vaciarCarritoPan() { if (!cartPan.length || !confirm('¿Vaciar el carrito Pan?')) return; cartPan = []; renderCarritoPan(); }

function dibujarCarrito(carrito, ids, quitarFn, vacioHtml) {
  var itemsEl  = document.getElementById(ids.items);
  var footerEl = document.getElementById(ids.footer);
  var countEl  = document.getElementById(ids.count);
  var totalEl  = document.getElementById(ids.total);
  if (countEl) countEl.textContent = Math.round(carrito.reduce(function (s, i) { return s + i.cantidad; }, 0) * 100) / 100;

  if (!carrito.length) {
    itemsEl.innerHTML = vacioHtml;
    if (footerEl) footerEl.style.display = 'none';
    return;
  }
  var total = 0;
  itemsEl.innerHTML = '<div class="cart-items">' + carrito.map(function (item, idx) {
    var sub = item.precio * item.cantidad;
    total += sub;
    return '<div class="cart-item">' +
      '<span class="cart-item-emoji">' + getProductEmoji(item.alimento) + '</span>' +
      '<div class="cart-item-info">' +
        '<div class="cart-item-name">' + escHtml(item.alimento) + '</div>' +
        '<div class="cart-item-detail">' + escHtml(item.codigo) + ' × ' + item.cantidad + '</div>' +
      '</div>' +
      '<span class="cart-item-price">$' + fmt(sub) + '</span>' +
      '<button class="cart-item-del" onclick="' + quitarFn + '(' + idx + ')"><i class="fa-solid fa-times"></i></button>' +
    '</div>';
  }).join('') + '</div>';
  if (totalEl) totalEl.textContent = '$' + fmt(total);
  if (footerEl) footerEl.style.display = 'block';
}

function renderCarrito() {
  dibujarCarrito(cart, { items: 'cartItems', footer: 'cartFooter', count: 'cartCount', total: 'cartTotalVal' }, 'quitarDelCarrito',
    '<div class="cart-empty"><i class="fa-solid fa-cart-shopping"></i>Agrega productos<br>para armar tu pedido</div>');
}
function renderCarritoPan() {
  dibujarCarrito(cartPan, { items: 'cartItemsPan', footer: 'cartFooterPan', count: 'cartCountPan', total: 'cartTotalValPan' }, 'quitarDelCarritoPan',
    '<div class="cart-empty"><i class="fa-solid fa-bread-slice"></i>Agrega panes<br>para armar tu pedido</div>');
}

// ══════════════════════════════════════════════════════════════
//  CERRAR PEDIDO — una sola llamada para todo el carrito
//  (se guarda completo o no se guarda nada)
// ══════════════════════════════════════════════════════════════
function enviarPedido(carrito, fechaId, btnId, funcion, tipoToast, alTerminar) {
  if (!carrito.length) { showToast('El carrito está vacío.', 'error'); return; }
  var fecha = valorDe(fechaId);
  if (!fecha) { showToast('Selecciona la fecha del pedido.', 'error'); return; }
  var btn = document.getElementById(btnId);
  btnCargando(btn, true, 'Registrando…');
  var items = carrito.map(function (i) { return { alimento: i.alimento, codigo: i.codigo, cantidad: i.cantidad }; });
  srv(funcion, items, fecha)
    .then(function (r) {
      showToast(r.mensaje, tipoToast);
      alTerminar();
      aplicarResumen(r.resumen);
    })
    .catch(function (e) { showToast('No se registró el pedido: ' + e.message, 'error'); })
    .then(function () { btnCargando(btn, false); });
}

function cerrarPedido() {
  enviarPedido(cart, 'regFecha', 'btnCerrarPedido', 'registrarPedido', '', function () { cart = []; renderCarrito(); });
}
function cerrarPedidoPan() {
  enviarPedido(cartPan, 'regFechaPan', 'btnCerrarPedidoPan', 'registrarPedidoPan', 'pan', function () { cartPan = []; renderCarritoPan(); });
}

// ══════════════════════════════════════════════════════════════
//  RESUMEN (Dashboard)
// ══════════════════════════════════════════════════════════════
function cargarDashboard() {
  srv('getResumen').then(aplicarResumen)
    .catch(function (e) { showToast('Error en el resumen: ' + e.message, 'error'); });
}

function aplicarResumen(r) {
  if (!r) return;
  renderDashboard(r.dashboard);
  renderVentasSemanales(r.comprasMes);
  graficosData = r.graficos;
  actualizarGraficos();
  if (typeof aplicarResumenOC === 'function') aplicarResumenOC(r);   // ScriptsOC.html
}

function renderDashboard(d) {
  var nomMes = MESES[d.mesActual - 1];
  var sub = document.getElementById('dashBannerSub');
  if (sub) sub.textContent = nomMes + ' ' + d.anioActual + ' — Semana ' + d.semanaActual;
  document.getElementById('weekPill').innerHTML = '<i class="fa-solid fa-calendar-week"></i> Semana ' + d.semanaActual;

  document.getElementById('kpiRow').innerHTML =
    kpi('blue',   'Total del Mes',      '$' + fmt(d.totalMes),    nomMes + ' ' + d.anioActual, 'fa-store') +
    kpi('orange', 'Venta Esta Semana',  '$' + fmt(d.totalSemana), 'Semana ' + d.semanaActual, 'fa-chart-line') +
    kpi('teal',   'Pedidos del Mes',    d.numCompras,             'registros totales', 'fa-receipt') +
    kpi('indigo', 'Catálogo General',   d.numProductos,           'productos activos', 'fa-boxes-stacked') +
    kpi('amber',  '🍞 Total Pan del Mes', '$' + fmt(d.totalMesPan),
        d.numComprasPan + ' pedido(s) · ' + d.numProductosPan + ' producto(s)', 'fa-bread-slice');

  setTexto('qsSemanaVal',    'Sem. ' + d.semanaActual);
  setTexto('qsProductosVal', d.numProductos);
  setTexto('qsComprasVal',   d.numCompras);
  setTexto('qsPanVal',       d.numComprasPan);
  setTexto('dashMesLabel',   nomMes + ' ' + d.anioActual);

  var top = document.getElementById('topTable');
  if (d.top && d.top.length) {
    var numClasses = ['rank-1','rank-2','rank-3','rank-n','rank-n'];
    var numLabels  = ['🥇','🥈','🥉','4°','5°'];
    top.innerHTML = d.top.slice(0, 5).map(function (p, i) {
      return '<div class="top-rank">' +
        '<div class="top-rank-num ' + numClasses[i] + '">' + numLabels[i] + '</div>' +
        '<div class="top-rank-info">' +
          '<div class="top-rank-name">' + escHtml(p.alimento) + '</div>' +
          '<div class="top-rank-cod">' + escHtml(p.codigo) + ' · ' + p.cantidad + ' uds.</div>' +
        '</div>' +
        '<div class="top-rank-monto">$' + fmt(p.monto) + '</div>' +
      '</div>';
    }).join('');
  } else {
    top.innerHTML = '<p class="muted-center">Sin ventas este mes.</p>';
  }
}

function kpi(color, lbl, val, sub, icono) {
  return '<div class="kpi-card ' + color + '">' +
    '<div class="kpi-lbl">' + lbl + '</div>' +
    '<div class="kpi-val">' + val + '</div>' +
    '<div class="kpi-sub">' + sub + '</div>' +
    '<i class="fa-solid ' + icono + ' kpi-icon"></i>' +
  '</div>';
}

function renderVentasSemanales(data) {
  var row = document.getElementById('semanasRow');
  if (!row) return;
  if (!data || !data.length) {
    row.innerHTML = '<p class="vsem-empty-state"><i class="fa-solid fa-calendar-xmark" style="opacity:.3;font-size:28px;display:block;margin-bottom:8px"></i>Sin ventas registradas este mes.</p>';
    return;
  }
  var porSemana = {};
  data.forEach(function (c) {
    var s = c.semana;
    if (!porSemana[s]) porSemana[s] = { total: 0, items: 0, productos: {} };
    porSemana[s].total += c.monto;
    porSemana[s].items++;
    porSemana[s].productos[c.alimento] = true;
  });
  row.innerHTML = Object.keys(porSemana).sort(function (a, b) { return a - b; }).map(function (s) {
    var sem = porSemana[s];
    return '<div class="venta-sem-card">' +
      '<div class="vsem-label"><i class="fa-solid fa-calendar-week"></i>Venta <span class="vsem-badge">Semana ' + s + '</span></div>' +
      '<div class="vsem-total">$' + fmt(sem.total) + '</div>' +
      '<div class="vsem-detail">' +
        '<span><i class="fa-solid fa-box"></i> ' + Object.keys(sem.productos).length + ' producto(s)</span>' +
        '<span><i class="fa-solid fa-receipt"></i> ' + sem.items + ' registro(s)</span>' +
      '</div>' +
    '</div>';
  }).join('');
}

// ══════════════════════════════════════════════════════════════
//  GRÁFICOS: se dibujan al entrar en pantalla y solo se
//  vuelven a dibujar cuando cambian los datos.
// ══════════════════════════════════════════════════════════════
var graficosData  = null;
var chartInst     = {};
var chartVersion  = 0;
var chartDibujado = {};
var chartObserver = null;

function actualizarGraficos() {
  chartVersion++;
  if (!chartObserver) {
    if (!('IntersectionObserver' in window)) {
      document.querySelectorAll('.chart-card').forEach(function (el) { el.classList.add('in-view'); dibujarGrafico(el.dataset.chart); });
      return;
    }
    chartObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in-view');
        var id = en.target.dataset.chart;
        if (chartDibujado[id] !== chartVersion) dibujarGrafico(id);
      });
    }, { threshold: 0.25 });
    document.querySelectorAll('.chart-card').forEach(function (el) { chartObserver.observe(el); });
  }
  // Los que ya están visibles se actualizan de inmediato
  document.querySelectorAll('.chart-card.in-view').forEach(function (el) {
    if (el.offsetParent !== null) dibujarGrafico(el.dataset.chart);
  });
}

function destruirGrafico(id) {
  if (chartInst[id]) { chartInst[id].destroy(); delete chartInst[id]; }
}

function tipFmt(ctx) {
  var v = (typeof ctx.parsed === 'object') ? (ctx.parsed.y != null ? ctx.parsed.y : ctx.parsed.x) : ctx.parsed;
  return ' ' + (ctx.dataset.label && ctx.dataset.label !== '' ? ctx.dataset.label : ctx.label) + ': $' + fmt(v);
}

function dibujarGrafico(id) {
  var d  = graficosData;
  var cv = document.getElementById(id);
  if (!d || !cv || !window.Chart) return;
  destruirGrafico(id);
  chartDibujado[id] = chartVersion;

  if (window.Chart) Chart.defaults.font.family = "'Nunito', sans-serif";

  var AZUL = '#2563eb', AMBAR = '#d97706';
  var ejeMoneda = function (horizontal) {
    var ejeV = { beginAtZero: true, ticks: { callback: function (v) { return '$' + fmt(v); } }, grid: { color: 'rgba(100,116,139,.15)' } };
    var ejeC = { grid: { display: false } };
    return horizontal ? { x: ejeV, y: ejeC } : { x: ejeC, y: ejeV };
  };
  var base = function (extra) {
    var o = {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: tipFmt } } }
    };
    for (var k in extra) o[k] = extra[k];
    return o;
  };
  var cfg;

  if (id === 'chSemanas') {
    cfg = { type: 'bar',
      data: { labels: d.semLabels, datasets: [
        { label: 'General', data: d.semGen, backgroundColor: AZUL,  borderRadius: 8 },
        { label: 'Pan',     data: d.semPan, backgroundColor: AMBAR, borderRadius: 8 } ] },
      options: base({ scales: ejeMoneda(false),
        animation: { duration: 1100, easing: 'easeOutQuart', delay: function (c) { return c.dataIndex * 140; } } }) };

  } else if (id === 'chReparto') {
    cfg = { type: 'doughnut',
      data: { labels: ['General', 'Pan'], datasets: [{ data: [d.totalGen, d.totalPan], backgroundColor: [AZUL, AMBAR], borderWidth: 3, borderColor: '#fff' }] },
      options: base({ cutout: '62%', animation: { animateRotate: true, animateScale: true, duration: 1200 } }) };

  } else if (id === 'chDiario') {
    cfg = { type: 'line',
      data: { labels: d.dLabels, datasets: [
        { label: 'General', data: d.dGen, borderColor: AZUL,  backgroundColor: 'rgba(37,99,235,.15)', fill: true, tension: .35, pointRadius: 2 },
        { label: 'Pan',     data: d.dPan, borderColor: AMBAR, backgroundColor: 'rgba(217,119,6,.15)', fill: true, tension: .35, pointRadius: 2 } ] },
      options: base({ scales: ejeMoneda(false), animation: { duration: 1400, easing: 'easeOutCubic' } }) };

  } else if (id === 'chTop') {
    cfg = { type: 'bar',
      data: { labels: d.top.map(function (t) { return t.nombre; }),
              datasets: [{ label: '', data: d.top.map(function (t) { return t.monto; }),
                backgroundColor: ['#2563eb','#3b82f6','#6366f1','#8b5cf6','#14b8a6','#0891b2'], borderRadius: 8 }] },
      options: base({ indexAxis: 'y', scales: ejeMoneda(true), plugins: { legend: { display: false }, tooltip: { callbacks: { label: tipFmt } } },
        animation: { duration: 1100, delay: function (c) { return c.dataIndex * 120; } } }) };

  } else if (id === 'chMeses') {
    cfg = { type: 'bar',
      data: { labels: d.mLabels, datasets: [
        { label: 'General', data: d.mGen, backgroundColor: AZUL,  borderRadius: 6 },
        { label: 'Pan',     data: d.mPan, backgroundColor: AMBAR, borderRadius: 6 } ] },
      options: base({ scales: ejeMoneda(false), animation: { duration: 1100, delay: function (c) { return c.dataIndex * 100; } } }) };
  }

  if (cfg) chartInst[id] = new Chart(cv.getContext('2d'), cfg);
}

// ══════════════════════════════════════════════════════════════
//  HISTORIAL (General y Pan comparten la lógica)
//  Cada acción envía la "huella" del registro: si la fila cambió,
//  el servidor rechaza la operación en vez de tocar otra fila.
// ══════════════════════════════════════════════════════════════
var HIST = {
  gen: { mes: 'histMes', anio: 'histAnio', buscar: 'histSearch', body: 'histBody', totales: 'histTotales',
         check: 'hist-check', selAll: 'selectAll', btnDel: 'btnBorrarSeleccionados', cnt: 'deleteCount',
         listar: 'obtenerCompras', borrar: 'eliminarCompras', editar: 'editarCompra',
         badge: 'badge-blue', color: 'var(--blue)', etiqueta: 'TOTAL', toast: '', vacio: 'Sin registros.' },
  pan: { mes: 'histMesPan', anio: 'histAnioPan', buscar: 'histSearchPan', body: 'histBodyPan', totales: 'histTotalesPan',
         check: 'hist-check-pan', selAll: 'selectAllPan', btnDel: 'btnBorrarSeleccionadosPan', cnt: 'deleteCountPan',
         listar: 'obtenerComprasPan', borrar: 'eliminarComprasPan', editar: 'editarCompraPan',
         badge: 'badge-amber', color: 'var(--amber-dk)', etiqueta: 'TOTAL PAN', toast: 'pan', vacio: 'Sin registros de Pan.' }
};

function filtroHist(cfg) { return { mes: valorDe(cfg.mes), anio: parseInt(valorDe(cfg.anio), 10) }; }
function huella(c) { return { fila: c.fila, fecha: c.fecha, alimento: c.alimento, codigo: c.codigo, cantidad: c.cantidad }; }

function setLista(linea, data) {
  if (linea === 'pan') allHistorialPan = data || []; else allHistorial = data || [];
  aplicarFiltroHist(linea);
}

function cargarHistGen(linea) {
  var cfg = HIST[linea], f = filtroHist(cfg);
  document.getElementById(cfg.body).innerHTML = '<tr><td colspan="9" class="muted-center"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</td></tr>';
  srv(cfg.listar, f.mes, f.anio)
    .then(function (data) { setLista(linea, data); })
    .catch(function (e) { showToast('Error: ' + e.message, 'error'); });
}
function cargarHistorial()    { cargarHistGen('gen'); }
function cargarHistorialPan() { cargarHistGen('pan'); }

function aplicarFiltroHist(linea) {
  var cfg = HIST[linea];
  var q = valorDe(cfg.buscar).toLowerCase();
  var base = linea === 'pan' ? allHistorialPan : allHistorial;
  var vista = !q ? base.slice() : base.filter(function (c) {
    return c.alimento.toLowerCase().includes(q) || c.codigo.toLowerCase().includes(q);
  });
  if (linea === 'pan') vistaHistPan = vista; else vistaHist = vista;
  renderHistGen(linea, vista);
}
function filtrarHistorial()    { aplicarFiltroHist('gen'); }
function filtrarHistorialPan() { aplicarFiltroHist('pan'); }

function renderHistGen(linea, data) {
  var cfg = HIST[linea];
  var sa = document.getElementById(cfg.selAll);
  if (sa) sa.checked = false;
  if (!data.length) {
    document.getElementById(cfg.body).innerHTML = '<tr><td colspan="9" class="muted-center">' + cfg.vacio + '</td></tr>';
    document.getElementById(cfg.totales).innerHTML = '';
    updateDeleteGen(linea);
    return;
  }
  document.getElementById(cfg.body).innerHTML = data.map(function (c, i) {
    return '<tr>' +
      '<td><input type="checkbox" class="' + cfg.check + '" data-idx="' + i + '" onchange="onCheckGen(\'' + linea + '\', this)"></td>' +
      '<td>' + c.fechaDisplay + '</td>' +
      '<td><span class="badge ' + cfg.badge + '">S' + c.semana + '</span></td>' +
      '<td><strong>' + escHtml(c.alimento) + '</strong></td>' +
      '<td>' + escHtml(c.codigo) + '</td>' +
      '<td>' + c.cantidad + '</td>' +
      '<td>$' + fmt(c.precioUnitario) + '</td>' +
      '<td style="color:' + cfg.color + ';font-weight:700">$' + fmt(c.monto) + '</td>' +
      '<td>' +
        '<button class="btn btn-outline btn-icon" onclick="abrirEditarGen(\'' + linea + '\',' + i + ')"><i class="fa-solid fa-pen"></i></button>' +
        '<button class="btn btn-danger btn-icon" style="margin-left:4px" onclick="eliminarUnoGen(\'' + linea + '\',' + i + ')"><i class="fa-solid fa-trash"></i></button>' +
      '</td>' +
    '</tr>';
  }).join('');

  var total = 0, porSem = {};
  data.forEach(function (c) { total += c.monto; porSem[c.semana] = (porSem[c.semana] || 0) + c.monto; });
  document.getElementById(cfg.totales).innerHTML =
    '<span class="tot-item" style="color:' + cfg.color + '"><strong>' + cfg.etiqueta + ': $' + fmt(total) + '</strong></span>' +
    Object.keys(porSem).map(function (s) { return '<span class="tot-item">Sem.' + s + ': <span>$' + fmt(porSem[s]) + '</span></span>'; }).join('');
  updateDeleteGen(linea);
}

function onCheckGen(linea, cb) {
  var cfg = HIST[linea];
  var row = cb.closest('tr');
  if (row) row.classList.toggle('row-selected', cb.checked);
  var all  = document.querySelectorAll('.' + cfg.check);
  var chkd = document.querySelectorAll('.' + cfg.check + ':checked');
  var sa   = document.getElementById(cfg.selAll);
  if (sa) sa.checked = all.length > 0 && chkd.length === all.length;
  updateDeleteGen(linea);
}
function toggleSelectAllGen(linea) {
  var cfg = HIST[linea], sa = document.getElementById(cfg.selAll);
  document.querySelectorAll('.' + cfg.check).forEach(function (cb) {
    cb.checked = sa.checked;
    var row = cb.closest('tr');
    if (row) row.classList.toggle('row-selected', cb.checked);
  });
  updateDeleteGen(linea);
}
function updateDeleteGen(linea) {
  var cfg = HIST[linea];
  var n = document.querySelectorAll('.' + cfg.check + ':checked').length;
  var btn = document.getElementById(cfg.btnDel), cnt = document.getElementById(cfg.cnt);
  if (!btn) return;
  btn.disabled = n === 0;
  if (cnt) cnt.textContent = n > 0 ? '(' + n + ')' : '';
}
// Nombres que usa Index.html
function toggleSelectAll()    { toggleSelectAllGen('gen'); }
function toggleSelectAllPan() { toggleSelectAllGen('pan'); }
function onCheckChange(cb)    { onCheckGen('gen', cb); }
function onCheckChangePan(cb) { onCheckGen('pan', cb); }
function updateDeleteBtn()    { updateDeleteGen('gen'); }
function updateDeleteBtnPan() { updateDeleteGen('pan'); }

function vistaDe(linea) { return linea === 'pan' ? vistaHistPan : vistaHist; }

function borrarRegistros(linea, registros, btn) {
  var cfg = HIST[linea];
  if (btn) btnCargando(btn, true, 'Borrando…');
  srv(cfg.borrar, registros, filtroHist(cfg))
    .then(function (r) {
      showToast(r.mensaje, cfg.toast);
      setLista(linea, r.lista);
      aplicarResumen(r.resumen);
    })
    .catch(function (e) { showToast(e.message, 'error'); })
    .then(function () { if (btn) { btnCargando(btn, false); updateDeleteGen(linea); } });
}

function borrarSeleccionadosGen(linea) {
  var cfg = HIST[linea], vista = vistaDe(linea);
  var checks = document.querySelectorAll('.' + cfg.check + ':checked');
  if (!checks.length) return;
  var registros = Array.prototype.map.call(checks, function (cb) { return huella(vista[parseInt(cb.dataset.idx, 10)]); });
  if (!confirm('¿Eliminar ' + registros.length + ' registro(s) seleccionado(s)?\nEsta acción no se puede deshacer.')) return;
  borrarRegistros(linea, registros, document.getElementById(cfg.btnDel));
}
function borrarSeleccionados()    { borrarSeleccionadosGen('gen'); }
function borrarSeleccionadosPan() { borrarSeleccionadosGen('pan'); }

function eliminarUnoGen(linea, idx) {
  var c = vistaDe(linea)[idx];
  if (!c || !confirm('¿Eliminar este registro?\n' + c.fechaDisplay + ' · ' + c.alimento + ' · ' + c.cantidad + ' ' + c.codigo)) return;
  borrarRegistros(linea, [huella(c)], null);
}

function asegurarOpcion(sel, valor) {
  if (!sel || !valor) return;
  var existe = Array.prototype.some.call(sel.options, function (o) { return o.value === valor; });
  if (!existe) { var o = document.createElement('option'); o.value = valor; o.textContent = valor + ' (fuera de catálogo)'; sel.appendChild(o); }
  sel.value = valor;
}

function abrirEditarGen(linea, idx) {
  var c = vistaDe(linea)[idx];
  if (!c) return;
  var pan = linea === 'pan', s = pan ? 'Pan' : '';
  if (pan) { editOriginalPan = huella(c); popularSelectAlimentoPan('editAlimentoPan', '— Selecciona —'); }
  else     { editOriginal    = huella(c); popularSelectAlimento('editAlimento', '— Selecciona —'); }
  document.getElementById('editFila' + s).value  = c.fila;
  document.getElementById('editFecha' + s).value = c.fecha;
  asegurarOpcion(document.getElementById('editAlimento' + s), c.alimento);
  if (pan) actualizarCodigosEditPan(); else actualizarCodigosEdit();
  asegurarOpcion(document.getElementById('editCodigo' + s), c.codigo);
  document.getElementById('editCantidad' + s).value = c.cantidad;
  abrirModal(pan ? 'modalEditarPanBg' : 'modalEditarBg');
}

function guardarEdicionGen(linea) {
  var cfg = HIST[linea], pan = linea === 'pan', s = pan ? 'Pan' : '';
  var datos = {
    fila    : parseInt(valorDe('editFila' + s), 10),
    fecha   : valorDe('editFecha' + s),
    alimento: valorDe('editAlimento' + s),
    codigo  : valorDe('editCodigo' + s),
    cantidad: parseFloat(valorDe('editCantidad' + s)),
    original: pan ? editOriginalPan : editOriginal
  };
  if (!datos.alimento || !datos.codigo) { showToast('Selecciona producto y unidad.', 'error'); return; }
  if (!(datos.cantidad > 0)) { showToast('Ingresa una cantidad mayor a 0.', 'error'); return; }
  srv(cfg.editar, datos, filtroHist(cfg))
    .then(function (r) {
      showToast(r.mensaje, cfg.toast);
      cerrarModal(pan ? 'modalEditarPanBg' : 'modalEditarBg');
      setLista(linea, r.lista);
      aplicarResumen(r.resumen);
    })
    .catch(function (e) { showToast(e.message, 'error'); });
}
function guardarEdicion()    { guardarEdicionGen('gen'); }
function guardarEdicionPan() { guardarEdicionGen('pan'); }

// ══════════════════════════════════════════════════════════════
//  PRECIOS GENERAL — tarjetas por categoría, edición en línea.
//  Se muestran al instante con los datos en memoria y se
//  sincronizan con la hoja en segundo plano.
// ══════════════════════════════════════════════════════════════
function precioEnFoco(contenedorId) {
  var a = document.activeElement;
  return !!(a && a.closest && a.closest('#' + contenedorId));
}

function cargarPrecios() {
  filtrarPrecios();
  srv('obtenerCatalogo').then(function (d) {
    var cambio = JSON.stringify(d.alimentos) !== JSON.stringify(allAlimentos) ||
                 JSON.stringify(d.categorias) !== JSON.stringify(categoriasGuardadas);
    if (!cambio) return;
    allAlimentos = d.alimentos; categoriasGuardadas = d.categorias;
    renderProductosGrid(valorDe('prodSearch'));
    popularSelectAlimento('editAlimento', '— Selecciona —');
    if (!precioEnFoco('preciosContenido')) filtrarPrecios();
  }).catch(function () {});
}

function filtrarPrecios() {
  var q = valorDe('precioSearch').toLowerCase();
  var filtrado = {};
  Object.keys(allAlimentos).forEach(function (a) { if (a.toLowerCase().includes(q)) filtrado[a] = allAlimentos[a]; });
  renderPrecios(filtrado);
}

function filaPrecio(a, cod, valor, uid, fnGuardar, clasePan) {
  return '<div class="pc-row">' +
    '<span class="pc-unit">' + escHtml(cod) + '</span>' +
    '<div class="pc-input"><span>$</span><input type="number" min="0" id="pi_' + uid + '" value="' + valor + '"' +
      ' onkeydown="if(event.key===\'Enter\'){' + fnGuardar + '(\'' + jsArg(a) + '\',\'' + jsArg(cod) + '\',\'' + uid + '\')}"></div>' +
    '<button class="btn-save-price' + clasePan + '" title="Guardar precio" onclick="' + fnGuardar + '(\'' + jsArg(a) + '\',\'' + jsArg(cod) + '\',\'' + uid + '\')"><i class="fa-solid fa-check"></i></button>' +
  '</div>';
}

function renderPrecios(datos) {
  var TODAS = CATEGORIAS.concat(['Otros']);
  var porCat = {};
  Object.keys(datos).sort(function (a, b) { return a.localeCompare(b, 'es'); }).forEach(function (a) {
    var c = getCategoria(a);
    (porCat[c] = porCat[c] || []).push(a);
  });

  var html = '';
  ['Otros'].concat(CATEGORIAS).forEach(function (cat) {
    if (!porCat[cat]) return;
    html += '<div class="precios-cat-title"><i class="fa-solid ' + (CAT_ICONOS[cat] || 'fa-tags') + '"></i> ' +
            (cat === 'Otros' ? 'Otros (sin clasificar)' : cat) +
            ' <span>' + porCat[cat].length + '</span></div><div class="precios-grid">';

    porCat[cat].forEach(function (a) {
      var opciones = TODAS.map(function (c) {
        return '<option value="' + c + '"' + (c === cat ? ' selected' : '') + '>' + c + '</option>';
      }).join('');
      html += '<div class="precio-card">' +
        '<div class="precio-card-head">' +
          '<span class="pc-emoji">' + getProductEmoji(a) + '</span>' +
          '<div class="pc-title">' +
            '<span class="pc-name">' + escHtml(a) + '</span>' +
            '<select class="pc-cat-sel' + (cat === 'Otros' ? ' sin-clasificar' : '') + '" title="Cambiar categoría" ' +
              'onchange="cambiarCategoria(\'' + jsArg(a) + '\', this.value)">' + opciones + '</select>' +
          '</div>' +
          '<button class="pc-edit" title="Cambiar nombre" onclick="abrirRenombrar(\'General\', \'' + jsArg(a) + '\')"><i class="fa-solid fa-pen"></i></button>' +
          '<button class="pc-del" title="Eliminar producto" onclick="eliminarProductoPrecio(\'' + jsArg(a) + '\')"><i class="fa-solid fa-trash"></i></button>' +
        '</div><div class="precio-card-body">';
      Object.keys(datos[a]).forEach(function (cod) {
        html += filaPrecio(a, cod, datos[a][cod], makeId(a + '_' + cod), 'guardarPrecioInline', '');
      });
      html += '</div></div>';
    });
    html += '</div>';
  });
  document.getElementById('preciosContenido').innerHTML = html || '<p class="muted-center">Sin productos.</p>';
}

function leerPrecio(uid) {
  var inp = document.getElementById('pi_' + uid);
  var p = parseFloat(inp ? inp.value : '');
  if (isNaN(p) || p < 0) { showToast('Ingresa un precio válido (0 o mayor).', 'error'); return null; }
  return p;
}

function guardarPrecioInline(alimento, codigo, uid) {
  var precio = leerPrecio(uid);
  if (precio === null) return;
  srv('actualizarPrecio', alimento, codigo, precio)
    .then(function (r) {
      showToast(r.mensaje);
      (allAlimentos[alimento] = allAlimentos[alimento] || {})[codigo] = precio;
      renderProductosGrid(valorDe('prodSearch'));
    })
    .catch(function (e) { showToast(e.message, 'error'); });
}

// Modal "Editar Precio" (existe en Index.html)
function guardarPrecio() {
  var a = valorDe('editPrecioAlimento'), c = valorDe('editPrecioCodigo');
  var p = parseFloat(valorDe('editPrecioVal'));
  if (isNaN(p) || p < 0) { showToast('Ingresa un precio válido.', 'error'); return; }
  srv('actualizarPrecio', a, c, p).then(function (r) {
    showToast(r.mensaje); cerrarModal('modalPrecioBg');
    (allAlimentos[a] = allAlimentos[a] || {})[c] = p;
    filtrarPrecios(); renderProductosGrid(valorDe('prodSearch'));
  }).catch(function (e) { showToast(e.message, 'error'); });
}

function cambiarCategoria(nombre, cat) {
  var clave = String(nombre).toLowerCase().trim();
  var anterior = categoriasGuardadas[clave];
  categoriasGuardadas[clave] = cat;
  filtrarPrecios();
  renderProductosGrid(valorDe('prodSearch'));
  srv('guardarCategoria', nombre, cat)
    .then(function (r) { showToast(r.mensaje); })
    .catch(function (e) {
      showToast(e.message, 'error');
      if (anterior) categoriasGuardadas[clave] = anterior; else delete categoriasGuardadas[clave];
      filtrarPrecios(); renderProductosGrid(valorDe('prodSearch'));
    });
}

function eliminarProductoPrecio(nombre) {
  if (!confirm('¿Eliminar "' + nombre + '" del catálogo?\n\nSe borrarán todas sus unidades y precios.\nLas compras ya registradas NO se borran.')) return;
  srv('eliminarProductoCompleto', nombre)
    .then(function (r) {
      showToast(r.mensaje);
      delete allAlimentos[nombre];
      filtrarPrecios();
      renderProductosGrid(valorDe('prodSearch'));
      popularSelectAlimento('editAlimento', '— Selecciona —');
      aplicarResumen(r.resumen);
    })
    .catch(function (e) { showToast(e.message, 'error'); });
}

function filaCodigoHtml(n, claseCod, clasePrecio) {
  return '<div class="fg"><label>Unidad/Código ' + n + '</label><input class="inp ' + claseCod + '" placeholder="' + (n === 1 ? 'Ej: Kg' : 'Ej: Unidad') + '"></div>' +
         '<div class="fg"><label>Precio</label><input class="inp ' + clasePrecio + '" type="number" min="0" placeholder="0"></div>' +
         '<button class="btn-icon-del" onclick="this.closest(\'.codigo-row\').remove()"><i class="fa-solid fa-trash"></i></button>';
}

function abrirModalNuevoProducto() {
  document.getElementById('npNombre').value = '';
  document.getElementById('npCategoria').value = '';
  document.getElementById('npCodigos').innerHTML = '<div class="codigo-row">' + filaCodigoHtml(1, 'np-cod', 'np-precio') + '</div>';
  abrirModal('modalNuevoProductoBg');
}
function addCodigoRow() {
  var cont = document.getElementById('npCodigos');
  var div = document.createElement('div'); div.className = 'codigo-row';
  div.innerHTML = filaCodigoHtml(cont.querySelectorAll('.codigo-row').length + 1, 'np-cod', 'np-precio');
  cont.appendChild(div);
}

function leerCodigos(contId, claseCod, clasePrecio) {
  var codigos = [];
  document.getElementById(contId).querySelectorAll('.codigo-row').forEach(function (f) {
    var cod = f.querySelector('.' + claseCod).value.trim();
    var precio = parseFloat(f.querySelector('.' + clasePrecio).value) || 0;
    if (cod) codigos.push({ codigo: cod, precio: precio });
  });
  return codigos;
}

function guardarNuevoProducto() {
  var nombre = valorDe('npNombre').trim();
  if (!nombre) { showToast('Escribe el nombre del producto.', 'error'); return; }
  var categoria = valorDe('npCategoria');
  if (!categoria) { showToast('Elige una categoría.', 'error'); return; }
  var codigos = leerCodigos('npCodigos', 'np-cod', 'np-precio');
  if (!codigos.length) { showToast('Agrega al menos un código.', 'error'); return; }
  srv('agregarNuevoProducto', nombre, codigos, categoria)
    .then(function (r) {
      showToast(r.mensaje);
      allAlimentos = r.alimentos; categoriasGuardadas = r.categorias;
      cerrarModal('modalNuevoProductoBg');
      filtrarPrecios();
      renderProductosGrid(valorDe('prodSearch'));
      popularSelectAlimento('editAlimento', '— Selecciona —');
    })
    .catch(function (e) { showToast(e.message, 'error'); });
}

// ══════════════════════════════════════════════════════════════
//  PRECIOS PAN
// ══════════════════════════════════════════════════════════════
function cargarPreciosPan() {
  filtrarPreciosPan();
  srv('obtenerCatalogoPan').then(function (d) {
    if (JSON.stringify(d.alimentos) === JSON.stringify(allAlimentosPan)) return;
    allAlimentosPan = d.alimentos;
    renderProductosGridPan(valorDe('prodSearchPan'));
    popularSelectAlimentoPan('editAlimentoPan', '— Selecciona —');
    if (!precioEnFoco('preciosContenidoPan')) filtrarPreciosPan();
  }).catch(function () {});
}

function filtrarPreciosPan() {
  var q = valorDe('precioSearchPan').toLowerCase();
  var filtrado = {};
  Object.keys(allAlimentosPan).forEach(function (a) { if (a.toLowerCase().includes(q)) filtrado[a] = allAlimentosPan[a]; });
  renderPreciosPan(filtrado);
}

function renderPreciosPan(datos) {
  var nombres = Object.keys(datos).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  var cont = document.getElementById('preciosContenidoPan');
  if (!nombres.length) { cont.innerHTML = '<p class="muted-center">Sin productos de Pan.</p>'; return; }
  cont.innerHTML = '<div class="precios-grid">' + nombres.map(function (a) {
    return '<div class="precio-card precio-card-pan">' +
      '<div class="precio-card-head">' +
        '<span class="pc-emoji">' + getProductEmoji(a) + '</span>' +
        '<span class="pc-name">' + escHtml(a) + '</span>' +
        '<button class="pc-edit" title="Cambiar nombre" onclick="abrirRenombrar(\'Pan\', \'' + jsArg(a) + '\')"><i class="fa-solid fa-pen"></i></button>' +
        '<button class="pc-del" title="Eliminar pan" onclick="eliminarProductoPrecioPan(\'' + jsArg(a) + '\')"><i class="fa-solid fa-trash"></i></button>' +
      '</div><div class="precio-card-body">' +
      Object.keys(datos[a]).map(function (cod) {
        return filaPrecio(a, cod, datos[a][cod], makeId('pan_' + a + '_' + cod), 'guardarPrecioInlinePan', ' btn-save-price-pan');
      }).join('') +
    '</div></div>';
  }).join('') + '</div>';
}

function guardarPrecioInlinePan(alimento, codigo, uid) {
  var precio = leerPrecio(uid);
  if (precio === null) return;
  srv('actualizarPrecioPan', alimento, codigo, precio)
    .then(function (r) {
      showToast(r.mensaje, 'pan');
      (allAlimentosPan[alimento] = allAlimentosPan[alimento] || {})[codigo] = precio;
      renderProductosGridPan(valorDe('prodSearchPan'));
    })
    .catch(function (e) { showToast(e.message, 'error'); });
}

function eliminarProductoPrecioPan(nombre) {
  if (!confirm('¿Eliminar "' + nombre + '" del catálogo Pan?\n\nSe borrarán todas sus unidades y precios.\nLas compras ya registradas NO se borran.')) return;
  srv('eliminarProductoCompletoPan', nombre)
    .then(function (r) {
      showToast(r.mensaje, 'pan');
      delete allAlimentosPan[nombre];
      filtrarPreciosPan();
      renderProductosGridPan(valorDe('prodSearchPan'));
      popularSelectAlimentoPan('editAlimentoPan', '— Selecciona —');
      aplicarResumen(r.resumen);
    })
    .catch(function (e) { showToast(e.message, 'error'); });
}

function abrirModalNuevoProductoPan() {
  document.getElementById('npNombrePan').value = '';
  document.getElementById('npCodigosPan').innerHTML = '<div class="codigo-row">' + filaCodigoHtml(1, 'np-cod-pan', 'np-precio-pan') + '</div>';
  abrirModal('modalNuevoProductoPanBg');
}
function addCodigoRowPan() {
  var cont = document.getElementById('npCodigosPan');
  var div = document.createElement('div'); div.className = 'codigo-row';
  div.innerHTML = filaCodigoHtml(cont.querySelectorAll('.codigo-row').length + 1, 'np-cod-pan', 'np-precio-pan');
  cont.appendChild(div);
}
function guardarNuevoProductoPan() {
  var nombre = valorDe('npNombrePan').trim();
  if (!nombre) { showToast('Escribe el nombre del pan.', 'error'); return; }
  var codigos = leerCodigos('npCodigosPan', 'np-cod-pan', 'np-precio-pan');
  if (!codigos.length) { showToast('Agrega al menos un código.', 'error'); return; }
  srv('agregarNuevoProductoPan', nombre, codigos)
    .then(function (r) {
      showToast(r.mensaje, 'pan');
      allAlimentosPan = r.alimentos;
      cerrarModal('modalNuevoProductoPanBg');
      filtrarPreciosPan();
      renderProductosGridPan(valorDe('prodSearchPan'));
      popularSelectAlimentoPan('editAlimentoPan', '— Selecciona —');
    })
    .catch(function (e) { showToast(e.message, 'error'); });
}

// ══════════════════════════════════════════════════════════════
//  REPORTE MENSUAL
// ══════════════════════════════════════════════════════════════
function verResumen() {
  var mes  = parseInt(valorDe('repMes'), 10);
  var anio = parseInt(valorDe('repAnio'), 10);
  var cont = document.getElementById('resumenContent');
  cont.innerHTML = '<p class="muted-center"><i class="fa-solid fa-spinner fa-spin"></i> Cargando…</p>';

  srv('obtenerCompras', mes, anio)
    .then(function (data) {
      if (!data.length) { cont.innerHTML = '<p class="muted-center">Sin compras para este período.</p>'; return; }
      var porSemana = {}, totalMes = 0;
      data.forEach(function (c) { (porSemana[c.semana] = porSemana[c.semana] || []).push(c); });
      var html = '';
      Object.keys(porSemana).sort(function (a, b) { return a - b; }).forEach(function (s) {
        var items = porSemana[s], totSem = items.reduce(function (x, c) { return x + c.monto; }, 0);
        totalMes += totSem;
        var cards = items.map(function (c) {
          return '<div class="resumen-item"><div class="ri-nombre">' + escHtml(c.alimento) + '</div><div class="ri-cod">' + escHtml(c.codigo) +
                 '</div><div class="ri-qty">' + c.cantidad + ' <small style="font-size:14px;color:var(--muted)">' + escHtml(c.codigo) +
                 '</small></div><div class="ri-total">$' + fmt(c.monto) + '</div></div>';
        }).join('');
        html += '<div class="resumen-semana-block"><div class="resumen-semana-title"><span>Semana ' + s + '</span><span>Total: $' + fmt(totSem) +
                '</span></div><div class="resumen-items-grid">' + cards + '</div></div>';
      });
      cont.innerHTML = '<div style="background:linear-gradient(135deg,#1d4ed8,#6366f1);color:#fff;padding:12px 20px;border-radius:12px;margin-bottom:18px;font-family:var(--ff-head);font-size:18px;font-weight:700;display:flex;justify-content:space-between;align-items:center"><span>' +
                       MESES[mes - 1] + ' ' + anio + '</span><span>TOTAL: $' + fmt(totalMes) + '</span></div>' + html;
    })
    .catch(function (e) { showToast(e.message, 'error'); cont.innerHTML = ''; });
}

function generarReporte() {
  var mes = parseInt(valorDe('repMes'), 10), anio = parseInt(valorDe('repAnio'), 10);
  srv('generarReporteMensual', mes, anio)
    .then(function (r) { showToast(r.mensaje); })
    .catch(function (e) { showToast(e.message, 'error'); });
}

// ══════════════════════════════════════════════════════════════
//  EXPORTAR PDF — General + Precios + Pan
// ══════════════════════════════════════════════════════════════
function periodoExport(tipo) {
  var pan = tipo === 'pan';
  return { mes: parseInt(valorDe(pan ? 'expMesPan' : 'expMes'), 10), anio: parseInt(valorDe(pan ? 'expAnioPan' : 'expAnio'), 10) };
}

function exportarPDF(tipo) {
  var p = periodoExport(tipo);
  showToast('Generando PDF… puede tardar unos segundos.', 'warn');
  var llamada = tipo === 'precios' ? srv('exportarListaPreciosPDF')
              : tipo === 'pan'     ? srv('exportarOrdenCompraPanPDF', p.mes, p.anio)
              :                      srv('exportarOrdenCompraPDF', p.mes, p.anio);
  llamada.then(onPDFReady).catch(function (e) { showToast('Error generando PDF: ' + e.message, 'error'); });
}

function onPDFReady(r) {
  showToast(r.mensaje);
  if (!r.url && !r.base64) return;
  pdfHistorial.unshift({ nombre: r.nombre, fecha: new Date().toLocaleString('es-CL'), url: r.url || '' });
  pdfHistorial = pdfHistorial.slice(0, 15);
  renderPDFHistorial();
  if (r.url) { window.open(r.url, '_blank'); return; }
  var bytes = atob(r.base64), arr = new Uint8Array(bytes.length);
  for (var i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  var url = URL.createObjectURL(new Blob([arr], { type: 'application/pdf' }));
  var a = document.createElement('a'); a.href = url; a.download = r.nombre; a.click();
  setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
}

function renderPDFHistorial() {
  if (!pdfHistorial.length) return;
  document.getElementById('pdfHistorial').innerHTML = pdfHistorial.map(function (p) {
    var link = p.url ? '<a class="btn btn-outline btn-icon pdf-item-link" href="' + escHtml(p.url) + '" target="_blank"><i class="fa-solid fa-external-link"></i> Abrir</a>' : '';
    return '<div class="pdf-item"><i class="fa-solid fa-file-pdf"></i><div><div class="pdf-item-name">' + escHtml(p.nombre) +
           '</div><div class="pdf-item-date">' + p.fecha + '</div></div>' + link + '</div>';
  }).join('');
}

// ══════════════════════════════════════════════════════════════
//  MODAL EMAIL — General + Precios + Pan
// ══════════════════════════════════════════════════════════════
// extra (opcional): { mes, anio } para usar otro período, o { id, referencia } para una cotización
function abrirModalEmail(tipo, extra) {
  extra = extra || {};
  var p = extra.mes ? { mes: extra.mes, anio: extra.anio } : periodoExport(tipo), nomMes = MESES[p.mes - 1];
  document.getElementById('emailTipo').value = tipo;
  document.getElementById('emailMes').value  = p.mes;
  document.getElementById('emailAnio').value = p.anio;
  document.getElementById('emailId').value   = extra.id || '';
  var asunto, cuerpo, adjunto;
  if (tipo === 'cotizacion') {
    asunto  = 'Cotización ' + extra.id + (extra.referencia ? ' — ' + extra.referencia : '');
    cuerpo  = 'Estimado(a),\n\nAdjunto la cotización ' + extra.id + (extra.referencia ? ' (' + extra.referencia + ')' : '') +
              '.\n\nQuedo atento a su confirmación.\n\nSaludos cordiales.';
    adjunto = 'Cotizacion_' + extra.id + '.pdf';
  } else if (tipo === 'orden') {
    asunto  = 'Orden de Compra — ' + nomMes + ' ' + p.anio;
    cuerpo  = 'Estimada Señora Cecilia,\n\nAdjunto encontrará la Orden de Compra correspondiente al mes de ' + nomMes + ' ' + p.anio + '.\n\nQuedo atento a su confirmación.\n\nSaludos cordiales.';
    adjunto = 'Orden_Compra_' + nomMes + '_' + p.anio + '.pdf';
  } else if (tipo === 'pan') {
    asunto  = '🍞 Orden de Compra Pan — ' + nomMes + ' ' + p.anio;
    cuerpo  = 'Estimado(a),\n\nAdjunto encontrará la Orden de Compra de Pan correspondiente al mes de ' + nomMes + ' ' + p.anio + '.\n\nQuedo atento a su confirmación.\n\nSaludos cordiales.';
    adjunto = 'Orden_Compra_Pan_' + nomMes + '_' + p.anio + '.pdf';
  } else {
    var hoy = new Date(), mesHoy = MESES[hoy.getMonth()];
    asunto  = 'Lista de Precios Actualizada — ' + mesHoy + ' ' + hoy.getFullYear();
    cuerpo  = 'Estimado(a),\n\nAdjunto la lista de precios actualizada para el mes de ' + mesHoy + ' ' + hoy.getFullYear() + '.\n\nSaludos cordiales.';
    adjunto = 'Lista_Precios_' + mesHoy + '_' + hoy.getFullYear() + '.pdf';
  }
  document.getElementById('emailAsunto').value = asunto;
  document.getElementById('emailCuerpo').value = cuerpo;
  document.getElementById('emailAttachNombre').textContent = adjunto;
  document.getElementById('emailPara').value = '';
  abrirModal('modalEmailBg');
}

function enviarEmail() {
  var para   = valorDe('emailPara').trim();
  var asunto = valorDe('emailAsunto').trim();
  var cuerpo = valorDe('emailCuerpo').trim();
  if (!para || !asunto) { showToast('El correo y el asunto son obligatorios.', 'error'); return; }
  var btn = document.getElementById('btnEnviarEmail');
  btnCargando(btn, true, 'Enviando…');
  showToast('Generando PDF y enviando correo…', 'warn');
  srv('enviarEmailConPDF', {
    para: para, asunto: asunto, cuerpo: cuerpo, tipo: valorDe('emailTipo'),
    mes: parseInt(valorDe('emailMes'), 10), anio: parseInt(valorDe('emailAnio'), 10), id: valorDe('emailId')
  })
    .then(function (r) {
      showToast(r.mensaje, r.ok ? '' : 'error');
      if (r.ok) cerrarModal('modalEmailBg');
    })
    .catch(function (e) { showToast('Error: ' + e.message, 'error'); })
    .then(function () { btnCargando(btn, false); });
}

// ══════════════════════════════════════════════════════════════
//  MODALES
// ══════════════════════════════════════════════════════════════
function abrirModal(id)  { document.getElementById(id).classList.add('open'); }
function cerrarModal(id) { document.getElementById(id).classList.remove('open'); }
document.querySelectorAll('.modal-bg').forEach(function (bg) {
  bg.addEventListener('click', function (e) { if (e.target === bg) bg.classList.remove('open'); });
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') document.querySelectorAll('.modal-bg.open').forEach(function (m) { m.classList.remove('open'); });
});

// ══════════════════════════════════════════════════════════════
//  TOAST
// ══════════════════════════════════════════════════════════════
function showToast(msg, type) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast ' + (type || 'success');
  t.style.display = 'block';
  clearTimeout(window._tt);
  window._tt = setTimeout(function () { t.style.display = 'none'; }, type === 'error' ? 6000 : 4000);
}

// ══════════════════════════════════════════════════════════════
//  UTILIDADES
// ══════════════════════════════════════════════════════════════
function fmt(n)  { return Number(n || 0).toLocaleString('es-CL'); }
function pad(n)  { return n < 10 ? '0' + n : n; }
function esc(s)  { return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
function escHtml(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// Texto seguro para usar como argumento '...' dentro de un onclick="..."
function jsArg(s) { return escHtml(esc(s)); }
function valorDe(id) { var el = document.getElementById(id); return el ? String(el.value) : ''; }
function setTexto(id, v) { var el = document.getElementById(id); if (el) el.textContent = v; }

function setDefaultDate() {
  var h = new Date();
  var val = h.getFullYear() + '-' + pad(h.getMonth() + 1) + '-' + pad(h.getDate());
  ['regFecha', 'regFechaPan'].forEach(function (id) { var el = document.getElementById(id); if (el) el.value = val; });
}
