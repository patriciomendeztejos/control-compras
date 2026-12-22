// ============================================================
//  js/api.js — Conecta la página web con tu Apps Script
//
//  La app fue escrita para Apps Script, donde el navegador habla
//  con el servidor usando google.script.run. Aquí no existe, así
//  que este archivo crea un "google.script.run" equivalente que
//  envía cada llamada por internet (fetch) a la API (Api.gs).
// ============================================================
(function () {
  var CLAVE = 'controlCompras.conexion';
  var conexion = leerConexion();
  var enEspera = [];               // llamadas que esperan a que conectes

  function leerConexion() {
    try { return JSON.parse(localStorage.getItem(CLAVE)) || null; } catch (e) { return null; }
  }
  function guardarConexion(c) {
    try { if (c) localStorage.setItem(CLAVE, JSON.stringify(c)); else localStorage.removeItem(CLAVE); } catch (e) {}
  }

  // ── Envía { token, fn, args } a la API y devuelve la respuesta ──
  function pedir(url, token, fn, args) {
    return fetch(url, {
      method: 'POST',
      // text/plain evita el "preflight" CORS que Apps Script no responde
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: token, fn: fn, args: args || [] })
    }).then(function (r) { return r.text(); }, function () {
      throw new Error('No se pudo conectar con la API. Revisa tu internet y la URL.');
    }).then(function (texto) {
      try { return JSON.parse(texto); }
      catch (e) { throw new Error('La API no respondió como se esperaba. Revisa que la implementación tenga acceso "Cualquier usuario".'); }
    });
  }

  function ejecutar(item) {
    pedir(conexion.url, conexion.token, item.fn, item.args).then(function (r) {
      if (r.ok) item.ok(r.data);
      else if (r.codigo === 401) { enEspera.push(item); mostrarConexion(r.error); }
      else item.fail(new Error(r.error || 'Error desconocido'));
    }).catch(function (e) { item.fail(e); });
  }

  function llamarApi(fn, args) {
    return new Promise(function (ok, fail) {
      var item = { fn: fn, args: args, ok: ok, fail: fail };
      if (!conexion) { enEspera.push(item); mostrarConexion(); }
      else ejecutar(item);
    });
  }

  // ── Reemplazo de google.script.run ──
  function crearRun(ok, fail) {
    return new Proxy({}, {
      get: function (_, nombre) {
        if (nombre === 'withSuccessHandler') return function (h) { return crearRun(h, fail); };
        if (nombre === 'withFailureHandler') return function (h) { return crearRun(ok, h); };
        return function () {
          var args = Array.prototype.slice.call(arguments);
          llamarApi(nombre, args).then(ok || function () {}, fail || function (e) { console.error(e); });
        };
      }
    });
  }
  window.google = { script: { run: crearRun() } };

  // ══════════════════════════════════════════════════════════
  //  Pantalla "Conectar" (URL de la API + token)
  // ══════════════════════════════════════════════════════════
  var URL_VALIDA = /^https:\/\/script\.google\.com\/(a\/[^\/]+\/)?macros\/s\/[\w-]+\/exec\/?$/;

  function mostrarConexion(error) {
    var bg = document.getElementById('cxBg');
    if (!bg) {
      bg = document.createElement('div');
      bg.id = 'cxBg';
      bg.className = 'cx-bg';
      bg.innerHTML =
        '<div class="cx-card">' +
          '<div class="cx-logo"><i class="fa-solid fa-cart-shopping"></i></div>' +
          '<h2>Conectar con tu planilla</h2>' +
          '<p>Pega la URL de la implementación de Apps Script (termina en <b>/exec</b>) y el token que aparece en el menú ' +
          '<b>Control de Compras → Versión web (GitHub) → Mostrar token</b>.</p>' +
          '<label for="cxUrl">URL de la API</label>' +
          '<input id="cxUrl" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec">' +
          '<label for="cxToken">Token</label>' +
          '<input id="cxToken" type="password" autocomplete="off">' +
          '<div class="cx-error" id="cxError"></div>' +
          '<button id="cxBtn" type="button"><i class="fa-solid fa-plug"></i> Conectar</button>' +
          '<small>Se guarda solo en este navegador. Nunca subas el token a GitHub.</small>' +
        '</div>';
      document.body.appendChild(bg);
      document.getElementById('cxBtn').addEventListener('click', conectar);
      document.getElementById('cxToken').addEventListener('keydown', function (e) { if (e.key === 'Enter') conectar(); });
    }
    var c = conexion || leerConexion() || {};
    document.getElementById('cxUrl').value = c.url || '';
    document.getElementById('cxToken').value = '';
    document.getElementById('cxError').textContent = error || '';
    bg.style.display = 'flex';
  }

  function conectar() {
    var url = document.getElementById('cxUrl').value.trim();
    var token = document.getElementById('cxToken').value.trim();
    var err = document.getElementById('cxError'), btn = document.getElementById('cxBtn');
    if (!URL_VALIDA.test(url)) { err.textContent = 'La URL debe ser de script.google.com y terminar en /exec.'; return; }
    if (!token) { err.textContent = 'Pega el token.'; return; }
    btn.disabled = true; err.textContent = 'Probando conexión…';
    pedir(url, token, 'ping', []).then(function (r) {
      btn.disabled = false;
      if (!r.ok) { err.textContent = r.error || 'No se pudo conectar.'; return; }
      conexion = { url: url, token: token };
      guardarConexion(conexion);
      document.getElementById('cxBg').style.display = 'none';
      var cola = enEspera; enEspera = [];
      cola.forEach(ejecutar);
    }).catch(function (e) { btn.disabled = false; err.textContent = e.message; });
  }

  // Disponibles para el botón "Conexión" del menú lateral
  window.mostrarConexion = mostrarConexion;
  window.desconectarApi = function () {
    if (!confirm('¿Olvidar la conexión guardada en este navegador?')) return;
    conexion = null; guardarConexion(null); location.reload();
  };
})();
