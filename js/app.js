import * as L from './logica.js';
import * as db from './db.js';
import { resorte, arrastrar, proyectar, liga, reducirMovimiento } from './movimiento.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const ICONO = {
  chevron: '<svg class="chevron" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
  check: '<svg class="check" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  izq: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  der: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
};

let datos = { personas: [], productos: [], abonos: [] };
let personaActual = null;
let pestanaActual = 'deudas';
let celebrar = null; // id del producto que acaba de quedar saldado
const ahora = L.hoy();
let mesVisto = { anio: +ahora.slice(0, 4), mes: +ahora.slice(5, 7) };
let diaVisto = ahora;

async function recargar() {
  datos = await db.leerTodo();
  pintar();
}

function pintar() {
  pintarDeudas();
  if (personaActual) pintarPersona();
  pintarCalendario();
  pintarAjustes();
  for (const h of [...hojas]) h.pintar?.(); // copia: pintar puede cerrar una hoja
}

const grupo = (titulo, filas, clase = '') =>
  filas.length ? `${titulo ? `<h3 class="grupo-titulo">${titulo}</h3>` : ''}<div class="grupo ${clase}">${filas.join('')}</div>` : '';

/* ───────── Deudas ───────── */

function pintarDeudas() {
  const texto = $('#buscar').value;
  const q = L.normalizar(texto);
  const res = datos.personas
    .map((p) => L.resumenPersona(datos, p))
    .filter((r) => L.normalizar(r.persona.nombre).includes(q))
    .sort((a, b) => a.persona.nombre.localeCompare(b.persona.nombre, 'es'));
  const conDeuda = res.filter((r) => r.total > 0);
  const deudores = datos.personas.filter((p) => L.resumenPersona(datos, p).total > 0).length;

  let html = '';
  if (!q && datos.personas.length) {
    html += `<div class="resumen"><span>Te deben en total</span><strong>${L.dinero(L.totalGeneral(datos))}</strong>
      <span>${deudores === 1 ? '1 persona' : `${deudores} personas`} con deuda</span></div>`;
  }
  if (!datos.personas.length) html += '<p class="vacio">Toca + para anotar a la primera persona que te debe.</p>';
  else if (!res.length) html += `<p class="vacio">No hay nadie que se llame “${esc(texto.trim())}”.</p>`;
  html += grupo('Te deben', conDeuda.map(filaPersona), 'grupo-personas');
  html += grupo('Sin deuda', res.filter((r) => r.total === 0).map(filaPersona), 'grupo-personas');
  $('#lista-deudas').innerHTML = html;
}

const filaPersona = (r) => `
  <button class="fila" data-accion="abrirPersona" data-id="${r.persona.id}">
    <span class="avatar">${esc(r.persona.nombre.trim()[0]?.toUpperCase() ?? '?')}</span>
    <span class="fila-texto">
      <span class="fila-titulo">${esc(r.persona.nombre)}</span>
      <span class="fila-sub">${r.desde ? `Desde el ${L.fechaCorta(r.desde)}` : 'Al corriente'}</span>
    </span>
    <span class="fila-monto">${r.total ? L.dinero(r.total) : ''}</span>${ICONO.chevron}
  </button>`;

/* ───────── Persona ───────── */

function pintarPersona() {
  const p = datos.personas.find((x) => x.id === personaActual);
  if (!p) return cerrarPersona();
  const r = L.resumenPersona(datos, p);
  $('#persona .titulo-chico').textContent = p.nombre;
  $('#contenido-persona').innerHTML = `
    <h1 class="titulo-grande">${esc(p.nombre)}</h1>
    <div class="resumen">
      <span>${r.total ? 'Te debe' : 'No te debe nada'}</span>
      <strong>${L.dinero(r.total)}</strong>
      ${r.desde ? `<span>Desde el ${L.fechaCorta(r.desde)}</span>` : ''}
    </div>
    <button class="boton-grande" data-accion="nuevoProducto">Anotar producto</button>
    ${r.pendientes.length + r.saldados.length ? '' : '<p class="vacio">Anota lo primero que se llevó fiado.</p>'}
    ${grupo('Pendientes', r.pendientes.map(filaProducto))}
    ${grupo('Saldados', r.saldados.map(filaProducto))}`;
}

const filaProducto = (p) => `
  <button class="fila" data-accion="abrirProducto" data-id="${p.id}">
    <span class="fila-texto">
      <span class="fila-titulo">${esc(p.descripcion)}</span>
      <span class="fila-sub">${L.fechaCorta(p.fecha)} · ${p.saldado ? `Precio ${L.dinero(p.precio)}` : `${L.dinero(p.abonado)} de ${L.dinero(p.precio)}`}</span>
      ${p.saldado ? '' : `<span class="progreso"><i style="transform:scaleX(${p.abonado / p.precio})"></i></span>`}
    </span>
    <span class="fila-monto columna">${p.saldado ? ICONO.check : `${L.dinero(p.resta)}<small>resta</small>`}</span>${ICONO.chevron}
  </button>`;

// Con "Reducir movimiento", salir con un fundido corto en vez de desaparecer de golpe.
const desvanecer = (els, listo) =>
  Promise.all(els.map((e) => e.animate({ opacity: [1, 0] }, { duration: 150, easing: 'ease', fill: 'forwards' }).finished))
    .then(listo, () => {});
// Un lanzamiento de más de 0.11 px/ms basta para cerrar, aunque no haya llegado a la mitad.
const LANZAMIENTO = 110; // px/s

const pPersona = $('#persona');
const pDeudas = $('#deudas');
const sPersona = resorte((x) => {
  pPersona.style.transform = `translateX(${x}px)`;
  pDeudas.style.transform = x >= innerWidth ? '' : `translateX(${(x - innerWidth) * 0.3}px)`;
}, innerWidth);

function abrirPersona(id) {
  personaActual = id;
  pintarPersona();
  const sc = $('.scroll', pPersona);
  sc.scrollTop = 0;
  sc.dispatchEvent(new Event('scroll'));
  pPersona.getAnimations().forEach((a) => a.cancel());
  pPersona.hidden = false;
  sPersona.ir(0, { respuesta: 0.35 });
  if (reducirMovimiento.matches) pPersona.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease' });
}

function cerrarPersona(velocidad = 0) {
  const listo = () => { pPersona.hidden = true; personaActual = null; };
  if (reducirMovimiento.matches) {
    return desvanecer([pPersona], () => { listo(); pPersona.getAnimations().forEach((a) => a.cancel()); sPersona.fijar(innerWidth); });
  }
  sPersona.ir(innerWidth, { respuesta: 0.3, velocidad, alTerminar: listo }); // salir más rápido que entrar
}

// Deslizar desde el borde izquierdo para volver, como en iOS.
{
  let base = 0;
  arrastrar(pPersona, {
    eje: 'x',
    puedeEmpezar: (e) => e.clientX < 28,
    agarrar: () => (base = sPersona.detener()),
    mover: (d) => sPersona.fijar(Math.max(0, base + d)),
    soltar: (v) => {
      if (v > LANZAMIENTO || sPersona.valor + proyectar(v) > innerWidth / 2) cerrarPersona(v);
      else sPersona.ir(0, { velocidad: v, respuesta: 0.35 });
    },
  });
}

/* ───────── Pestañas ───────── */

const indicador = $('.pestana-indicador');
const sPestana = resorte((x) => (indicador.style.transform = `translateX(${x}px)`));
const botonPestana = (n) => $(`[data-pestana="${n}"]`);

function irAPestana(nombre) {
  if (nombre === pestanaActual) {
    if (nombre === 'deudas' && personaActual && sPersona.meta === 0) cerrarPersona();
    return;
  }
  pestanaActual = nombre;
  for (const n of ['deudas', 'calendario', 'ajustes']) {
    $(`#${n}`).hidden = n !== nombre;
    botonPestana(n).toggleAttribute('aria-current', n === nombre);
    if (n === nombre) botonPestana(n).setAttribute('aria-current', 'page');
  }
  pPersona.hidden = nombre !== 'deudas' || !personaActual;
  sPestana.ir(botonPestana(nombre).offsetLeft - 4, { respuesta: 0.3 });
}

/* ───────── Calendario ───────── */

function pintarCalendario() {
  const { anio, mes } = mesVisto;
  const marcas = L.marcasDelMes(datos, anio, mes);
  const vacios = new Date(anio, mes - 1, 1).getDay();
  const dias = new Date(anio, mes, 0).getDate();
  let celdas = '<span></span>'.repeat(vacios);
  for (let d = 1; d <= dias; d++) {
    const f = `${anio}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const m = marcas[d] || {};
    const etiqueta = [m.fiado && 'fiado', m.abono && 'abono'].filter(Boolean).join(' y ');
    celdas += `<button class="dia${f === L.hoy() ? ' hoy' : ''}" data-accion="verDia" data-fecha="${f}" aria-pressed="${f === diaVisto}"
      aria-label="${d}${etiqueta ? `, hubo ${etiqueta}` : ''}"><b>${d}</b>
      <span class="marcas">${m.fiado ? '<i class="m-fiado"></i>' : ''}${m.abono ? '<i class="m-abono"></i>' : ''}</span></button>`;
  }

  const [a, m, d] = diaVisto.split('-').map(Number);
  const titulo = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(a, m - 1, d));
  const { fiados, abonos } = L.delDia(datos, diaVisto);
  const estado = (x) => `<span class="chip${x.saldado ? ' saldado' : ''}">${x.saldado ? 'Saldado' : 'Pendiente'}</span>`;
  const filaDia = (x, monto) => `
    <button class="fila" data-accion="abrirProducto" data-id="${x.producto.id}">
      <span class="fila-texto"><span class="fila-titulo">${esc(x.persona)}</span><span class="fila-sub">${esc(x.producto.descripcion)}</span></span>
      <span class="fila-monto columna">${monto}${estado(x)}</span>
    </button>`;

  $('#contenido-calendario').innerHTML = `
    <div class="mes">
      <div class="mes-cabecera">
        <button data-accion="cambiarMes" data-delta="-1" aria-label="Mes anterior">${ICONO.izq}</button>
        <h3>${L.MESES_LARGOS[mes - 1][0].toUpperCase() + L.MESES_LARGOS[mes - 1].slice(1)} ${anio}</h3>
        <button data-accion="cambiarMes" data-delta="1" aria-label="Mes siguiente">${ICONO.der}</button>
      </div>
      <div class="semana" aria-hidden="true"><span>D</span><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span></div>
      <div class="dias">${celdas}</div>
      <div class="leyenda"><span><i class="m-fiado"></i>Fiado</span><span><i class="m-abono"></i>Abono</span></div>
    </div>
    <h2 class="dia-titulo">${titulo}</h2>
    ${fiados.length + abonos.length ? '' : '<p class="vacio">No hubo movimientos este día.</p>'}
    ${grupo('Se llevaron fiado', fiados.map((x) => filaDia(x, L.dinero(x.producto.precio))))}
    ${grupo('Abonaron', abonos.map((x) => filaDia(x, L.dinero(x.abono.monto))))}`;
}

/* ───────── Ajustes ───────── */

let persistente = null;
function pintarAjustes() {
  const n = (k, uno, varios) => `${datos[k].length} ${datos[k].length === 1 ? uno : varios}`;
  $('#contenido-ajustes').innerHTML = `
    ${grupo('Respaldo', [
      '<button class="fila azul" data-accion="exportar">Exportar respaldo</button>',
      '<button class="fila azul" data-accion="importar">Importar respaldo</button>',
    ])}
    <p class="nota">El respaldo es un archivo que puedes guardar en Archivos o iCloud Drive. Importar uno reemplaza todo lo que hay en la app.</p>
    ${grupo('En este iPhone', [
      `<div class="fila"><span class="fila-texto">Datos</span><span class="fila-sub">${n('personas', 'persona', 'personas')} · ${n('productos', 'producto', 'productos')} · ${n('abonos', 'abono', 'abonos')}</span></div>`,
      `<div class="fila"><span class="fila-texto">Protegidos contra borrado</span><span class="fila-sub">${persistente === null ? '…' : persistente ? 'Sí' : 'No'}</span></div>`,
    ])}
    <p class="nota">Tus datos se guardan solo en este teléfono, sin cuentas ni internet.${persistente === false ? ' Para que iOS no los borre, agrega la app a tu pantalla de inicio y haz respaldos de vez en cuando.' : ''}</p>`;
}

/* ───────── Hojas modales ───────── */

const hojas = [];

function abrirHoja({ html, accion = false, alCerrar }) {
  const velo = document.createElement('div');
  velo.className = 'velo';
  const el = document.createElement('section');
  el.className = `hoja${accion ? ' accion' : ''}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = html;
  $('#hojas').append(velo, el);

  const alto = () => innerHeight - el.offsetTop;
  const s = resorte((y) => {
    el.style.transform = `translateY(${y}px)`;
    velo.style.opacity = Math.min(1, Math.max(0, 1 - y / alto()));
  }, alto());

  const h = {
    el,
    cerrado: false,
    actualizar(nuevo) {
      const top = $('.hoja-cuerpo', el)?.scrollTop ?? 0;
      el.innerHTML = nuevo;
      const c = $('.hoja-cuerpo', el);
      if (c) c.scrollTop = top;
    },
    cerrar(velocidad = 0) {
      if (h.cerrado) return;
      h.cerrado = true;
      hojas.splice(hojas.indexOf(h), 1);
      document.activeElement?.blur();
      velo.style.pointerEvents = el.style.pointerEvents = 'none';
      const quitar = () => { velo.remove(); el.remove(); };
      if (reducirMovimiento.matches) desvanecer([el, velo], quitar);
      else s.ir(alto(), { velocidad, respuesta: 0.3, alTerminar: quitar }); // salir más rápido que entrar
      alCerrar?.();
    },
  };
  hojas.push(h);
  velo.onclick = () => h.cerrar();

  let base = 0;
  arrastrar(el, {
    eje: 'y',
    puedeEmpezar: (e) => !h.cerrado && !!e.target.closest('.hoja-cabecera, .accion-cuerpo') && !e.target.closest('input'),
    agarrar: () => (base = s.detener()),
    mover: (d) => {
      const y = base + d;
      s.fijar(y < 0 ? -liga(-y, alto()) : y); // hacia arriba, resistencia
    },
    soltar: (v) => {
      if ((v > LANZAMIENTO && s.valor > 0) || s.valor + proyectar(v) > alto() / 2) h.cerrar(v);
      else s.ir(0, { velocidad: v, amortiguacion: v ? 0.8 : 1, respuesta: 0.3 });
    },
  });

  s.ir(0, { respuesta: 0.35 });
  if (reducirMovimiento.matches) el.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease' });
  return h;
}

function confirmar({ titulo, mensaje, boton, peligro = true }) {
  return new Promise((ok) => {
    const h = abrirHoja({
      accion: true,
      alCerrar: () => ok(false),
      html: `<div class="accion-cuerpo"><p class="accion-titulo">${titulo}</p><p class="accion-mensaje">${mensaje}</p></div>
        <div class="accion-botones">
          ${boton ? `<button class="boton-grande${peligro ? ' rojo' : ''}" data-si>${boton}</button>` : ''}
          <button class="boton-grande gris" data-cerrar>${boton ? 'Cancelar' : 'Entendido'}</button>
        </div>`,
    });
    const si = $('[data-si]', h.el);
    if (si) si.onclick = () => { ok(true); h.cerrar(); };
  });
}
const avisar = (titulo, mensaje) => confirmar({ titulo, mensaje });

// campos: [{ n, etiqueta, tipo: 'texto'|'dinero'|'fecha', valor, placeholder, validar }]
function hojaFormulario({ titulo, boton = 'Guardar', campos, nota = '', enfocar = false, guardar, borrar }) {
  const entrada = (c) => {
    const comun = `name="${c.n}" aria-label="${c.etiqueta}" placeholder="${esc(c.placeholder ?? '')}"`;
    if (c.tipo === 'fecha') return `<input type="date" ${comun} value="${c.valor}" required>`;
    if (c.tipo === 'dinero') return `<input type="text" inputmode="decimal" enterkeyhint="done" ${comun} value="${c.valor}" autocomplete="off">`;
    return `<input type="text" autocapitalize="sentences" enterkeyhint="done" ${comun} value="${esc(c.valor)}" autocomplete="off">`;
  };
  const h = abrirHoja({
    html: `<form class="formulario" novalidate>
      <header class="hoja-cabecera">
        <button type="button" data-cerrar>Cancelar</button>
        <h2>${titulo}</h2>
        <button type="submit" class="fuerte">${boton}</button>
      </header>
      <div class="hoja-cuerpo">
        ${grupo('', campos.map((c) => `<label class="fila campo"><span>${c.etiqueta}</span>${entrada(c)}</label>`))}
        <p class="error" role="alert"></p>
        ${nota ? `<p class="nota">${nota}</p>` : ''}
        ${borrar ? `<div class="grupo" style="margin-top:28px"><button type="button" class="fila rojo" data-borrar>${borrar.texto}</button></div>` : ''}
      </div>
    </form>`,
  });
  const form = $('form', h.el);
  const enviar = $('[type=submit]', h.el);
  const error = $('.error', h.el);
  const leer = () =>
    Object.fromEntries(campos.map((c) => {
      const v = form.elements[c.n].value;
      return [c.n, c.tipo === 'dinero' ? L.leerMonto(v) : c.tipo === 'texto' ? v.trim() : v];
    }));
  const revisar = (mostrar) => {
    const v = leer();
    const mal = campos.map((c) => c.validar?.(v[c.n], v)).find(Boolean);
    enviar.disabled = !!mal;
    if (mostrar) error.textContent = mal ?? '';
    return !mal;
  };
  form.addEventListener('input', (e) => revisar(e.target.value !== ''));
  revisar(false);

  let enviando = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (enviando || !revisar(true)) return;
    enviando = true;
    try {
      await guardar(leer());
      h.cerrar();
    } catch (err) {
      error.textContent = `No se pudo guardar: ${err.message}`;
      enviando = false;
    }
  });
  if (borrar) $('[data-borrar]', h.el).onclick = async () => { if (await borrar.hacer()) h.cerrar(); };
  // Enfocar en el mismo toque para que iOS abra el teclado de inmediato.
  if (enfocar) form.elements[campos[0].n].focus({ preventScroll: true });
  return h;
}

function hojaProducto(id) {
  const h = abrirHoja({ html: '' });
  h.pintar = () => {
    const p = datos.productos.find((x) => x.id === id);
    if (!p) return h.cerrar();
    const e = L.estadoProducto(datos, p);
    const persona = datos.personas.find((x) => x.id === p.personaId);
    const abonos = L.abonosDe(datos, id).map((a) => `
      <button class="fila" data-accion="editarAbono" data-id="${a.id}">
        <span class="fila-texto"><span class="fila-titulo">${L.dinero(a.monto)}</span></span>
        <span class="fila-sub">${L.fechaCorta(a.fecha)}</span>${ICONO.chevron}
      </button>`);
    h.actualizar(`
      <header class="hoja-cabecera">
        <button type="button" data-accion="editarProducto" data-id="${id}">Editar</button>
        <span></span>
        <button type="button" class="fuerte" data-cerrar>Listo</button>
      </header>
      <div class="hoja-cuerpo">
        <h2 class="detalle-titulo">${esc(p.descripcion)}</h2>
        <p class="detalle-sub">${esc(persona?.nombre ?? '')} · ${L.fechaCorta(p.fecha)}</p>
        <div class="grupo cifras">
          <div><span>Precio</span><strong>${L.dinero(p.precio)}</strong></div>
          <div><span>Abonado</span><strong>${L.dinero(e.abonado)}</strong></div>
          <div class="${e.saldado ? '' : 'resta'}"><span>Resta</span><strong>${L.dinero(e.resta)}</strong></div>
        </div>
        ${e.saldado
          ? `<div class="saldado-sello"><div class="sello"><span class="onda"></span><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></div><p class="sello-texto">Saldado</p></div>`
          : `<div class="botones">
              <button class="boton-grande" data-accion="nuevoAbono" data-id="${id}">Abonar</button>
              <button class="boton-grande tenue" data-accion="saldar" data-id="${id}">Saldar ${L.dinero(e.resta)}</button>
            </div>`}
        ${abonos.length ? grupo('Abonos', abonos) : '<p class="nota" style="margin-top:20px">Todavía no hay abonos.</p>'}
      </div>`);
    if (celebrar === id && e.saldado) {
      celebrar = null;
      animarSaldado($('.saldado-sello', h.el));
    }
  };
  h.pintar();
}

// Momento corto al saldar (~600 ms). No bloquea nada: todo sigue tocable.
function animarSaldado(el) {
  if (reducirMovimiento.matches) return el.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease' });
  const op = { easing: EASE_OUT, fill: 'backwards' };
  $('.sello', el).animate(
    [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.55 }, { transform: 'scale(1)', opacity: 1 }],
    { ...op, duration: 500 },
  );
  $('.sello svg', el).animate({ clipPath: ['inset(0 100% 0 0)', 'inset(0 0 0 0)'] }, { ...op, duration: 260, delay: 160 });
  $('.onda', el).animate({ transform: ['scale(1)', 'scale(1.9)'], opacity: [0.6, 0] }, { ...op, duration: 600, delay: 120 });
  $('.sello-texto', el).animate({ transform: ['translateY(6px)', 'none'], opacity: [0, 1] }, { ...op, duration: 300, delay: 200 });
}

/* ───────── Acciones ───────── */

const nuevoId = () => crypto.randomUUID();
const productoDe = (id) => datos.productos.find((p) => p.id === id);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const acciones = {
  abrirPersona: ({ id }) => abrirPersona(id),
  atras: () => cerrarPersona(),
  abrirProducto: ({ id }) => hojaProducto(id),

  nuevaPersona: () =>
    hojaFormulario({
      titulo: 'Nueva persona', boton: 'Agregar', enfocar: true,
      campos: [{ n: 'nombre', etiqueta: 'Nombre', tipo: 'texto', valor: '', placeholder: 'Nombre', validar: (v) => (v ? null : 'Escribe un nombre.') }],
      guardar: async ({ nombre }) => {
        const id = nuevoId();
        await db.guardar('personas', { id, nombre, creado: Date.now() });
        await recargar();
        abrirPersona(id);
      },
    }),

  editarPersona: () => {
    const p = datos.personas.find((x) => x.id === personaActual);
    if (!p) return;
    hojaFormulario({
      titulo: 'Editar persona',
      campos: [{ n: 'nombre', etiqueta: 'Nombre', tipo: 'texto', valor: p.nombre, validar: (v) => (v ? null : 'Escribe un nombre.') }],
      guardar: async ({ nombre }) => { await db.guardar('personas', { ...p, nombre }); await recargar(); },
      borrar: {
        texto: 'Borrar persona',
        hacer: async () => {
          const productos = datos.productos.filter((x) => x.personaId === p.id).map((x) => x.id);
          const abonos = datos.abonos.filter((a) => productos.includes(a.productoId)).map((a) => a.id);
          const ok = await confirmar({
            titulo: `¿Borrar a ${esc(p.nombre)}?`,
            mensaje: `${productos.length ? `También se borran ${plural(productos.length, 'producto', 'productos')} y ${plural(abonos.length, 'abono', 'abonos')}. ` : ''}No se puede deshacer.`,
            boton: 'Borrar persona',
          });
          if (!ok) return false;
          await db.borrar({ personas: [p.id], productos, abonos });
          cerrarPersona();
          await recargar();
          return true;
        },
      },
    });
  },

  nuevoProducto: () =>
    hojaFormulario({
      titulo: 'Nuevo producto', boton: 'Anotar', enfocar: true,
      campos: [
        { n: 'descripcion', etiqueta: 'Producto', tipo: 'texto', valor: '', placeholder: 'Ej. blusa roja', validar: (v) => (v ? null : 'Escribe qué se llevó.') },
        { n: 'precio', etiqueta: 'Precio', tipo: 'dinero', valor: '', placeholder: '$0.00', validar: (v) => L.errorPrecio(v) },
        { n: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valor: L.hoy(), validar: (v) => (v ? null : 'Elige una fecha.') },
      ],
      guardar: async ({ descripcion, precio, fecha }) => {
        await db.guardar('productos', { id: nuevoId(), personaId: personaActual, descripcion, precio, fecha, creado: Date.now() });
        await recargar();
      },
    }),

  editarProducto: ({ id }) => {
    const p = productoDe(id);
    const { abonado } = L.estadoProducto(datos, p);
    const abonos = L.abonosDe(datos, id).map((a) => a.id);
    hojaFormulario({
      titulo: 'Editar producto',
      campos: [
        { n: 'descripcion', etiqueta: 'Producto', tipo: 'texto', valor: p.descripcion, validar: (v) => (v ? null : 'Escribe qué se llevó.') },
        { n: 'precio', etiqueta: 'Precio', tipo: 'dinero', valor: L.montoATexto(p.precio), validar: (v) => L.errorPrecio(v, abonado) },
        { n: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valor: p.fecha, validar: (v) => (v ? null : 'Elige una fecha.') },
      ],
      nota: abonado ? `Ya abonaron ${L.dinero(abonado)}; el precio no puede ser menor.` : '',
      guardar: async (v) => { await db.guardar('productos', { ...p, ...v }); await recargar(); },
      borrar: {
        texto: 'Borrar producto',
        hacer: async () => {
          const ok = await confirmar({
            titulo: `¿Borrar «${esc(p.descripcion)}»?`,
            mensaje: `${abonos.length ? `También se borran sus ${plural(abonos.length, 'abono', 'abonos')}. ` : ''}No se puede deshacer.`,
            boton: 'Borrar producto',
          });
          if (!ok) return false;
          await db.borrar({ productos: [id], abonos });
          await recargar();
          return true;
        },
      },
    });
  },

  nuevoAbono: ({ id }) => {
    const { resta } = L.estadoProducto(datos, productoDe(id));
    hojaFormulario({
      titulo: 'Abono', boton: 'Anotar', enfocar: true,
      campos: [
        { n: 'monto', etiqueta: 'Monto', tipo: 'dinero', valor: '', placeholder: '$0.00', validar: (v) => L.errorAbono(v, resta) },
        { n: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valor: L.hoy(), validar: (v) => (v ? null : 'Elige una fecha.') },
      ],
      nota: `Resta ${L.dinero(resta)}.`,
      guardar: async ({ monto, fecha }) => {
        if (monto === resta) celebrar = id;
        await db.guardar('abonos', { id: nuevoId(), productoId: id, monto, fecha, creado: Date.now() });
        await recargar();
      },
    });
  },

  saldar: async ({ id }) => {
    const { resta } = L.estadoProducto(datos, productoDe(id));
    if (resta <= 0) return;
    celebrar = id;
    await db.guardar('abonos', { id: nuevoId(), productoId: id, monto: resta, fecha: L.hoy(), creado: Date.now() });
    await recargar();
  },

  editarAbono: ({ id }) => {
    const a = datos.abonos.find((x) => x.id === id);
    const { resta } = L.estadoProducto(datos, productoDe(a.productoId));
    const maximo = resta + a.monto;
    hojaFormulario({
      titulo: 'Editar abono',
      campos: [
        { n: 'monto', etiqueta: 'Monto', tipo: 'dinero', valor: L.montoATexto(a.monto), validar: (v) => L.errorAbono(v, maximo) },
        { n: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valor: a.fecha, validar: (v) => (v ? null : 'Elige una fecha.') },
      ],
      nota: `Máximo ${L.dinero(maximo)}.`,
      guardar: async (v) => {
        if (v.monto === maximo && resta > 0) celebrar = a.productoId;
        await db.guardar('abonos', { ...a, ...v });
        await recargar();
      },
      borrar: {
        texto: 'Borrar abono',
        hacer: async () => {
          const ok = await confirmar({ titulo: `¿Borrar el abono de ${L.dinero(a.monto)}?`, mensaje: 'No se puede deshacer.', boton: 'Borrar abono' });
          if (!ok) return false;
          await db.borrar({ abonos: [id] });
          await recargar();
          return true;
        },
      },
    });
  },

  cambiarMes: ({ delta }) => {
    const d = new Date(mesVisto.anio, mesVisto.mes - 1 + Number(delta), 1);
    mesVisto = { anio: d.getFullYear(), mes: d.getMonth() + 1 };
    pintarCalendario();
  },
  verDia: ({ fecha }) => { diaVisto = fecha; pintarCalendario(); },

  exportar: async () => {
    const nombre = `quien-me-debe-${L.hoy()}.json`;
    const archivo = new File([JSON.stringify(L.crearRespaldo(datos), null, 2)], nombre, { type: 'application/json' });
    if (navigator.canShare?.({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo] }); }
      catch (e) { if (e.name !== 'AbortError') avisar('No se pudo exportar', esc(e.message)); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(archivo);
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  importar: () => $('#archivo').click(),
};

$('#archivo').addEventListener('change', async (e) => {
  const archivo = e.target.files[0];
  e.target.value = '';
  if (!archivo) return;
  let nuevo;
  try {
    nuevo = L.leerRespaldo(JSON.parse(await archivo.text()));
  } catch (err) {
    return avisar('No se puede importar', esc(err instanceof SyntaxError ? 'El archivo está dañado o no es un respaldo.' : err.message));
  }
  const ok = await confirmar({
    titulo: '¿Reemplazar tus datos?',
    mensaje: `El respaldo tiene ${plural(nuevo.personas.length, 'persona', 'personas')}, ${plural(nuevo.productos.length, 'producto', 'productos')} y ${plural(nuevo.abonos.length, 'abono', 'abonos')}. Lo que hay ahora en la app (${plural(datos.personas.length, 'persona', 'personas')}) se borrará.`,
    boton: 'Reemplazar',
  });
  if (!ok) return;
  await db.reemplazar(nuevo);
  if (personaActual) cerrarPersona();
  await recargar();
  avisar('Respaldo importado', 'Tus datos se reemplazaron con los del archivo.');
});

/* ───────── Eventos ───────── */

document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('[data-cerrar]')) return hojas.find((h) => h.el.contains(t))?.cerrar();
  const p = t.closest('[data-pestana]');
  if (p) return irAPestana(p.dataset.pestana);
  const a = t.closest('[data-accion]');
  if (a) acciones[a.dataset.accion](a.dataset);
});

$('#buscar').addEventListener('input', pintarDeudas);

// Títulos grandes: al pasar bajo la barra aparece el título chico y el vidrio.
for (const p of document.querySelectorAll('.pantalla')) {
  const sc = $('.scroll', p);
  const fondo = $('.barra-fondo', p);
  const chico = $('.titulo-chico', p);
  sc.addEventListener('scroll', () => {
    const t = Math.min(1, Math.max(0, (sc.scrollTop - 24) / 20));
    fondo.style.opacity = chico.style.opacity = t;
  }, { passive: true });
}

addEventListener('resize', () => {
  sPestana.fijar(botonPestana(pestanaActual).offsetLeft - 4);
  sPersona.fijar(personaActual ? 0 : innerWidth);
});

document.addEventListener('touchstart', () => {}, { passive: true }); // activa :active en Safari de iOS

/* ───────── Arranque ───────── */

pPersona.style.transform = `translateX(${innerWidth}px)`;
await db.abrir();
await recargar();
navigator.storage?.persist?.().then((p) => { persistente = p; pintarAjustes(); }).catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
