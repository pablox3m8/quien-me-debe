import * as L from './logica.js';
import * as db from './db.js';
import { resorte, arrastrar, proyectar, liga, reducirMovimiento } from './movimiento.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const ICONO = {
  chevron: '<svg class="chevron" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  mas: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  izq: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  der: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
  personas: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.5c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5"/><path d="M16 6.5h5.5M16 10h5.5M18 13.5h3.5"/></svg>',
  bolsa: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
  exportar: '<svg viewBox="0 0 24 24"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12"/></svg>',
  importar: '<svg viewBox="0 0 24 24"><path d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5"/><path d="M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15"/></svg>',
  datos: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="7" ry="2.8"/><path d="M5 6v6c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12v6c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-6"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24"><path d="M4.5 19.5 5.6 16A8 8 0 1 1 8.4 18.6z"/><path d="M9.2 8.6c.3-.6.9-.6 1.1-.1l.6 1.4c.1.3 0 .5-.2.7l-.4.4c.5 1.1 1.4 2 2.5 2.5l.4-.4c.2-.2.4-.3.7-.2l1.4.6c.5.2.5.8-.1 1.1-1 .6-2.3.5-3.6-.3a8 8 0 0 1-2.6-2.6c-.8-1.3-.9-2.6-.3-3.6z"/></svg>',
  usuario: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.9-3.6 3.9-5.5 7.5-5.5s6.6 1.9 7.5 5.5"/></svg>',
  escudo: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v5.5c0 4.3 3 7.7 7 9.5 4-1.8 7-5.2 7-9.5V6z"/><path d="m9 12 2 2 4-4"/></svg>',
};

// Paleta de avatares: cada persona conserva su color (sale de su id, no del nombre).
const PALETA = [
  ['#ff7a7a', '#e5487a'], ['#7b7bf0', '#5b4cd6'], ['#34d399', '#0d9488'], ['#f59e0b', '#ea580c'],
  ['#38bdf8', '#2563eb'], ['#c084fc', '#9333ea'], ['#f472b6', '#db2777'], ['#2dd4bf', '#0891b2'],
];
const colorDe = (id) => PALETA[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETA.length];
const degradado = ([a, b]) => `linear-gradient(135deg, ${a}, ${b})`;
const avatar = (p) => {
  const c = colorDe(p.id);
  return `<span class="avatar" style="background:${degradado(c)};--sombra-avatar:${c[1]}">${esc(p.nombre.trim()[0]?.toUpperCase() ?? '?')}</span>`;
};
// "$1,234.50" -> "$1,234" grande y ".50" chico, como Apple Cash.
const montoHTML = (c) => {
  const t = L.dinero(c);
  const i = t.lastIndexOf('.');
  return `${t.slice(0, i)}<small>${t.slice(i)}</small>`;
};

let datos = { personas: [], productos: [], abonos: [] };
let personaActual = null;
let pestanaActual = 'deudas';
let celebrar = null; // id del producto que acaba de quedar saldado
let recien = null; // id de lo recién agregado, para que aparezca en su lugar
let primeraVez = true;
let ultimoTotal = null;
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
  if (recien) {
    const el = document.querySelector(`.tarjeta[data-id="${recien}"]`);
    recien = null;
    if (el && !reducirMovimiento.matches) {
      el.animate({ transform: ['scale(0.92)', 'none'], opacity: [0, 1] }, { duration: 420, delay: 120, easing: EASE_OUT, fill: 'backwards' });
    }
  }
}

const seccion = (titulo, items, clase = '') =>
  items.length ? `<h3 class="seccion">${titulo}<small>${items.length}</small></h3><div class="lista ${clase}">${items.join('')}</div>` : '';

const vacio = (icono, titulo, texto) =>
  `<div class="vacio"><div class="vacio-icono">${icono}</div><strong>${titulo}</strong><span>${texto}</span></div>`;

/* ───────── Deudas ───────── */

function pintarDeudas() {
  const texto = $('#buscar').value;
  const q = L.normalizar(texto);
  const todos = datos.personas.map((p) => L.resumenPersona(datos, p));
  const res = todos
    .filter((r) => L.normalizar(r.persona.nombre).includes(q) || (/\d{3}/.test(q) && (r.persona.telefono ?? '').replace(/\D/g, '').includes(q.replace(/\D/g, ''))))
    .sort((a, b) => a.persona.nombre.localeCompare(b.persona.nombre, 'es'));
  const deudores = todos.filter((r) => r.total > 0);
  const total = L.totalGeneral(datos);
  const masVieja = deudores.map((r) => r.desde).sort()[0];

  let html = '';
  if (!q && datos.personas.length) {
    html += `<div class="hero">
      <span class="hero-etiqueta">Te deben en total</span>
      <strong class="hero-monto">${montoHTML(total)}</strong>
      <div class="hero-pie">
        <span class="pastilla">${deudores.length === 1 ? '1 persona' : `${deudores.length} personas`}</span>
        ${masVieja ? `<span class="pastilla">La más antigua: ${L.fechaCorta(masVieja)}</span>` : ''}
      </div>
    </div>`;
  }
  if (!datos.personas.length) html += vacio(ICONO.personas, 'Nadie te debe… todavía', 'Toca + para anotar a la primera persona que se lleve algo fiado.');
  else if (!res.length) html += `<p class="vacio">No hay nadie que se llame “${esc(texto.trim())}”.</p>`;
  html += seccion('Te deben', res.filter((r) => r.total > 0).map(tarjetaPersona));
  html += seccion('Al corriente', res.filter((r) => r.total === 0).map(tarjetaPersona), 'sin-deuda');
  $('#lista-deudas').innerHTML = html;

  // El total cambia con un fundido difuminado: se lee como el mismo número transformándose.
  const monto = $('#lista-deudas .hero-monto');
  if (monto && ultimoTotal !== null && ultimoTotal !== total && !reducirMovimiento.matches) {
    monto.animate({ transform: ['translateY(10px)', 'none'], opacity: [0, 1], filter: ['blur(6px)', 'blur(0)'] }, { duration: 380, easing: EASE_OUT });
  }
  if (!q) ultimoTotal = total;

  if (primeraVez) {
    primeraVez = false;
    entradaEscalonada([$('#deudas .titulo-grande'), $('#deudas .buscador'), ...$('#lista-deudas').querySelectorAll('.hero, .vacio, .seccion, .tarjeta')]);
  }
}

// Solo al abrir la app: los elementos entran en cascada. No bloquea: todo se puede tocar desde el inicio.
function entradaEscalonada(els) {
  if (reducirMovimiento.matches) return;
  const retrasos = [0, 45, 85, 120, 150, 175, 195, 210];
  els.slice(0, 8).forEach((el, i) =>
    el.animate({ transform: ['translateY(16px)', 'none'], opacity: [0, 1] }, { duration: 480, delay: retrasos[i], easing: EASE_OUT, fill: 'backwards' }),
  );
}

const tarjetaPersona = (r) => {
  const n = r.pendientes.length;
  return `
  <button class="tarjeta" data-accion="abrirPersona" data-id="${r.persona.id}">
    ${avatar(r.persona)}
    <span class="t-texto">
      <span class="t-titulo">${esc(r.persona.nombre)}</span>
      <span class="t-sub">${r.desde ? `Desde el ${L.fechaCorta(r.desde)}${n > 1 ? ` · ${n} productos` : ''}` : 'Sin deudas'}</span>
    </span>
    ${r.total ? `<span class="t-monto">${L.dinero(r.total)}</span>` : ''}${ICONO.chevron}
  </button>`;
};

/* ───────── Persona ───────── */

function pintarPersona() {
  const p = datos.personas.find((x) => x.id === personaActual);
  if (!p) return cerrarPersona();
  const r = L.resumenPersona(datos, p);
  const c = colorDe(p.id);
  $('#persona .titulo-chico').textContent = p.nombre;
  $('#contenido-persona').innerHTML = `
    <div class="perfil">${avatar(p)}<h1>${esc(p.nombre)}</h1></div>
    <div class="hero persona-hero" style="background:${degradado(c)};box-shadow:0 22px 40px -18px ${c[1]}, inset 0 1px 0 rgba(255,255,255,.35)">
      <span class="hero-etiqueta">${r.total ? 'Te debe' : 'No te debe nada'}</span>
      <strong class="hero-monto">${montoHTML(r.total)}</strong>
      ${r.desde ? `<div class="hero-pie"><span class="pastilla">Desde el ${L.fechaCorta(r.desde)}</span></div>` : ''}
    </div>
    ${r.total
      ? `<div class="botones persona-botones">
          <button class="boton-grande" data-accion="nuevoProducto">${ICONO.mas}Producto</button>
          <button class="boton-grande tenue" data-accion="abonoGeneral">Abonar</button>
        </div>`
      : `<button class="boton-grande" data-accion="nuevoProducto">${ICONO.mas}Anotar producto</button>`}
    ${r.pendientes.length + r.saldados.length ? '' : vacio(ICONO.bolsa, 'Sin productos', 'Anota lo primero que se llevó fiado.')}
    ${seccion('Pendientes', r.pendientes.map(tarjetaProducto))}
    ${seccion('Saldados', r.saldados.map(tarjetaProducto), 'sin-deuda')}
    ${r.total ? `<a class="boton-grande whatsapp" href="${esc(L.enlaceWhatsApp(r, miNombre()))}" target="_blank" rel="noopener">${ICONO.whatsapp}Enviar saldo por WhatsApp</a>
      <p class="nota" style="text-align:center">${p.telefono ? `Se abre el chat con ${esc(p.telefono)}.` : 'Sin teléfono: WhatsApp te deja elegir el contacto. Agrégalo en Editar.'}</p>` : ''}`;
}

const tarjetaProducto = (p) => `
  <button class="tarjeta" data-accion="abrirProducto" data-id="${p.id}">
    <span class="t-texto">
      <span class="t-titulo">${esc(p.descripcion)}</span>
      <span class="t-sub">${L.fechaCorta(p.fecha)} · ${p.saldado ? `Precio ${L.dinero(p.precio)}` : `${L.dinero(p.abonado)} de ${L.dinero(p.precio)}`}</span>
      ${p.saldado ? '' : `<span class="barra-progreso"><i style="transform:scaleX(${p.abonado / p.precio})"></i></span>`}
    </span>
    ${p.saldado ? `<span class="insignia">${ICONO.check}</span>` : `<span class="t-monto">${L.dinero(p.resta)}<small>resta</small></span>`}
  </button>`;

// Con "Reducir movimiento", salir con un fundido corto en vez de desaparecer de golpe.
const desvanecer = (els, listo) =>
  Promise.all(els.map((e) => e.animate({ opacity: [1, 0] }, { duration: 150, easing: 'ease', fill: 'forwards' }).finished))
    .then(listo, () => {});
// Un lanzamiento de más de 0.11 px/ms basta para cerrar, aunque no haya llegado a la mitad.
const LANZAMIENTO = 110; // px/s

const escenario = $('#escenario');
const telon = $('#telon');
const pPersona = $('#persona');
const pDeudas = $('#deudas');
const ancho = () => escenario.clientWidth;
const sPersona = resorte((x) => {
  pPersona.style.transform = `translateX(${x}px)`;
  pDeudas.style.transform = x >= ancho() ? '' : `translateX(${(x - ancho()) * 0.3}px)`;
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
    return desvanecer([pPersona], () => { listo(); pPersona.getAnimations().forEach((a) => a.cancel()); sPersona.fijar(ancho()); });
  }
  sPersona.ir(ancho(), { respuesta: 0.3, velocidad, alTerminar: listo }); // salir más rápido que entrar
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
      if (v > LANZAMIENTO || sPersona.valor + proyectar(v) > ancho() / 2) cerrarPersona(v);
      else sPersona.ir(0, { velocidad: v, respuesta: 0.35 });
    },
  });
}

/* ───────── Pestañas ───────── */

// El indicador es una gota de vidrio: se estira con la velocidad y recupera su forma al llegar.
const indicador = $('.pestana-indicador');
const sPestana = resorte((x, v = 0) => {
  const k = Math.min(Math.abs(v) / 2600, 0.22);
  indicador.style.transform = `translateX(${x}px) scale(${1 + k}, ${1 - k * 0.45})`;
});
const botonPestana = (n) => $(`[data-pestana="${n}"]`);

function irAPestana(nombre) {
  if (nombre === pestanaActual) {
    if (nombre === 'deudas' && personaActual && sPersona.meta === 0) cerrarPersona();
    return;
  }
  pestanaActual = nombre;
  for (const n of ['deudas', 'calendario', 'ajustes']) {
    $(`#${n}`).hidden = n !== nombre;
    if (n === nombre) botonPestana(n).setAttribute('aria-current', 'page');
    else botonPestana(n).removeAttribute('aria-current');
  }
  pPersona.hidden = nombre !== 'deudas' || !personaActual;
  sPestana.ir(botonPestana(nombre).offsetLeft - 5, { respuesta: 0.38, amortiguacion: 0.78 });
}

// Arrastrar sobre la barra mueve la gota con el dedo; al soltar se queda en la pestaña más cercana.
let finArrastrePestana = 0;
{
  const nav = $('.pestanas');
  const nombres = ['deudas', 'calendario', 'ajustes'];
  const posicion = (n) => botonPestana(n).offsetLeft - 5;
  let base = 0;
  arrastrar(nav, {
    eje: 'x',
    puedeEmpezar: () => !hojas.length,
    agarrar: () => (base = sPestana.valor),
    mover: (d) => {
      const max = posicion('ajustes');
      const x = base + d;
      sPestana.fijar(x < 0 ? liga(x, 94) : x > max ? max + liga(x - max, 94) : x);
      indicador.classList.add('levantado');
      const cerca = nombres.reduce((a, n) => (Math.abs(posicion(n) - x) < Math.abs(posicion(a) - x) ? n : a));
      for (const n of nombres) botonPestana(n).classList.toggle('bajo-gota', n === cerca);
    },
    soltar: (v, fue) => {
      if (!fue) return;
      finArrastrePestana = performance.now();
      indicador.classList.remove('levantado');
      for (const n of nombres) botonPestana(n).classList.remove('bajo-gota');
      const x = sPestana.valor + proyectar(v, 0.99);
      const n = nombres.reduce((a, b) => (Math.abs(posicion(b) - x) < Math.abs(posicion(a) - x) ? b : a));
      if (n !== pestanaActual) irAPestana(n);
      sPestana.ir(posicion(n), { velocidad: v, respuesta: 0.38, amortiguacion: 0.78 });
    },
  });
}

/* ───────── Saludo ───────── */

const miNombre = () => localStorage.getItem('qmd-nombre') ?? '';

// Al abrir la app el saludo se escribe letra por letra, con un cursor que parpadea y se va al terminar.
function escribirSaludo() {
  const el = $('#saludo');
  const texto = `${L.saludo(new Date().getHours())}${miNombre() ? `, ${miNombre()}` : ''}`;
  el.setAttribute('aria-label', texto);
  if (reducirMovimiento.matches) return void (el.textContent = texto);
  clearInterval(escribirSaludo.t);
  const letras = [...texto];
  let i = 0;
  el.innerHTML = '<span class="cursor"></span>';
  escribirSaludo.t = setInterval(() => {
    i++;
    el.innerHTML = `${esc(letras.slice(0, i).join(''))}<span class="cursor"></span>`;
    if (i >= letras.length) {
      clearInterval(escribirSaludo.t);
      setTimeout(() => $('.cursor', el)?.classList.add('fuera'), 900);
    }
  }, 55);
}

function pedirNombre({ bienvenida = false } = {}) {
  hojaFormulario({
    titulo: bienvenida ? 'Empecemos' : 'Tu nombre', boton: 'Listo', enfocar: true,
    intro: bienvenida ? `<div class="bienvenida"><img src="iconos/icono-180.png" alt=""><h3>¡Hola!</h3><p>¿Cómo quieres que te llame?</p></div>` : '',
    nota: 'Lo uso para saludarte al abrir la app y para firmar los mensajes de WhatsApp.',
    campos: [{ n: 'nombre', etiqueta: 'Nombre', tipo: 'texto', valor: miNombre(), placeholder: 'Tu nombre', validar: (v) => (v ? null : 'Escribe tu nombre.') }],
    guardar: async ({ nombre }) => {
      localStorage.setItem('qmd-nombre', nombre);
      escribirSaludo();
      pintar();
    },
  });
}

/* ───────── Calendario ───────── */

function pintarCalendario() {
  const { anio, mes } = mesVisto;
  const marcas = L.marcasDelMes(datos, anio, mes);
  const vacios = new Date(anio, mes - 1, 1).getDay();
  const dias = new Date(anio, mes, 0).getDate();
  const hoy = L.hoy();
  let celdas = '<span></span>'.repeat(vacios);
  for (let d = 1; d <= dias; d++) {
    const f = `${anio}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const m = marcas[d] || {};
    const etiqueta = [m.fiado && 'fiado', m.abono && 'abono'].filter(Boolean).join(' y ');
    celdas += `<button class="dia${f === hoy ? ' hoy' : ''}" data-accion="verDia" data-fecha="${f}" aria-pressed="${f === diaVisto}"
      aria-label="${d}${etiqueta ? `, hubo ${etiqueta}` : ''}"><b>${d}</b>
      <span class="marcas">${m.fiado ? '<i class="m-fiado"></i>' : ''}${m.abono ? '<i class="m-abono"></i>' : ''}</span></button>`;
  }

  const [a, m, d] = diaVisto.split('-').map(Number);
  const titulo = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(a, m - 1, d));
  const { fiados, abonos } = L.delDia(datos, diaVisto);
  const estado = (x) => `<span class="chip${x.saldado ? ' saldado' : ''}">${x.saldado ? 'Saldado' : 'Pendiente'}</span>`;
  const tarjetaDia = (x, monto) => {
    const persona = datos.personas.find((p) => p.id === x.producto.personaId);
    return `
    <button class="tarjeta" data-accion="abrirProducto" data-id="${x.producto.id}">
      ${persona ? avatar(persona) : ''}
      <span class="t-texto"><span class="t-titulo">${esc(x.persona)}</span><span class="t-sub">${esc(x.producto.descripcion)}</span></span>
      <span class="t-monto">${monto}<small>${estado(x)}</small></span>
    </button>`;
  };

  const nombreMes = L.MESES_LARGOS[mes - 1];
  $('#contenido-calendario').innerHTML = `
    <div class="mes">
      <div class="mes-cabecera">
        <button data-accion="cambiarMes" data-delta="-1" aria-label="Mes anterior">${ICONO.izq}</button>
        <h3>${nombreMes[0].toUpperCase() + nombreMes.slice(1)} ${anio}</h3>
        <button data-accion="cambiarMes" data-delta="1" aria-label="Mes siguiente">${ICONO.der}</button>
      </div>
      <div class="semana" aria-hidden="true"><span>D</span><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span></div>
      <div class="dias">${celdas}</div>
      <div class="leyenda"><span><i class="m-fiado"></i>Fiado</span><span><i class="m-abono"></i>Abono</span></div>
    </div>
    <h2 class="dia-titulo">${titulo}</h2>
    ${fiados.length + abonos.length ? '' : '<p class="vacio">No hubo movimientos este día.</p>'}
    ${seccion('Se llevaron fiado', fiados.map((x) => tarjetaDia(x, L.dinero(x.producto.precio))))}
    ${seccion('Abonaron', abonos.map((x) => tarjetaDia(x, `+${L.dinero(x.abono.monto)}`)))}`;
}

/* ───────── Ajustes ───────── */

let persistente = null;
function pintarAjustes() {
  const n = (k, uno, varios) => `${datos[k].length} ${datos[k].length === 1 ? uno : varios}`;
  const icono = (svg, fondo) => `<span class="ajuste-icono" style="background:${fondo}">${svg}</span>`;
  $('#contenido-ajustes').innerHTML = `
    <h3 class="seccion">Tú</h3>
    <div class="grupo">
      <button class="ajuste" data-accion="cambiarNombre">${icono(ICONO.usuario, 'linear-gradient(135deg,#f472b6,#db2777)')}<span class="t-titulo">Tu nombre</span><span class="t-sub">${esc(miNombre() || 'Sin nombre')}</span>${ICONO.chevron}</button>
    </div>
    <h3 class="seccion">Respaldo</h3>
    <div class="grupo">
      <button class="ajuste" data-accion="exportar">${icono(ICONO.exportar, 'linear-gradient(135deg,#60a5fa,#2563eb)')}<span class="t-titulo">Exportar respaldo</span>${ICONO.chevron}</button>
      <button class="ajuste" data-accion="importar">${icono(ICONO.importar, 'linear-gradient(135deg,#34d399,#0d9488)')}<span class="t-titulo">Importar respaldo</span>${ICONO.chevron}</button>
    </div>
    <p class="nota">El respaldo es un archivo que puedes guardar en Archivos o iCloud Drive. Importar uno reemplaza todo lo que hay en la app.</p>
    <h3 class="seccion">En este iPhone</h3>
    <div class="grupo">
      <div class="ajuste">${icono(ICONO.datos, 'linear-gradient(135deg,#c084fc,#7c3aed)')}<span class="t-titulo">Datos</span><span class="t-sub">${n('personas', 'persona', 'personas')} · ${n('productos', 'producto', 'productos')}</span></div>
      <div class="ajuste">${icono(ICONO.escudo, 'linear-gradient(135deg,#fbbf24,#f97316)')}<span class="t-titulo">Protegidos contra borrado</span><span class="t-sub">${persistente === null ? '…' : persistente ? 'Sí' : 'No'}</span></div>
    </div>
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

  // La primera hoja empuja la app hacia atrás, como una tarjeta (iOS).
  const esBase = hojas.length === 0;
  const alto = () => el.parentElement.clientHeight - el.offsetTop;
  const s = resorte((y) => {
    el.style.transform = `translateY(${y}px)`;
    const p = Math.min(1, Math.max(0, 1 - y / alto()));
    velo.style.opacity = p;
    if (esBase) {
      escenario.style.transform = p ? `translateY(${p * 10}px) scale(${1 - 0.07 * p})` : '';
      telon.style.opacity = p ? 1 : 0;
    }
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
      const quitar = () => { velo.remove(); el.remove(); if (esBase) escenario.style.transform = telon.style.opacity = ''; };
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

// campos: [{ n, etiqueta, tipo: 'texto'|'tel'|'dinero'|'fecha', valor, placeholder, validar, grande, nota, atajos }]
function hojaFormulario({ titulo, boton = 'Guardar', campos, nota = '', intro = '', enfocar = false, guardar, borrar }) {
  const entrada = (c) => {
    const comun = `name="${c.n}" aria-label="${c.etiqueta}" placeholder="${esc(c.placeholder ?? '')}"`;
    if (c.tipo === 'fecha') return `<input type="date" ${comun} value="${c.valor}" required>`;
    if (c.tipo === 'dinero') return `<input type="text" inputmode="decimal" enterkeyhint="done" ${comun} value="${c.valor}" autocomplete="off">`;
    if (c.tipo === 'tel') return `<input type="tel" inputmode="tel" enterkeyhint="done" ${comun} value="${esc(c.valor)}" autocomplete="off">`;
    return `<input type="text" autocapitalize="sentences" enterkeyhint="done" ${comun} value="${esc(c.valor)}" autocomplete="off">`;
  };
  // Un monto "grande" va arriba y centrado, como en Apple Cash; los demás campos van en filas.
  const grande = campos.find((c) => c.grande);
  const filas = campos.filter((c) => !c.grande);
  const h = abrirHoja({
    html: `<form class="formulario" novalidate>
      <header class="hoja-cabecera">
        <button type="button" data-cerrar>Cancelar</button>
        <h2>${titulo}</h2>
        <button type="submit" class="fuerte">${boton}</button>
      </header>
      <div class="hoja-cuerpo">
        ${intro}
        ${grande ? `<div class="monto-grande">
          <label><span>$</span>${entrada(grande)}</label>
          ${grande.nota ? `<p>${grande.nota}</p>` : ''}
          ${grande.atajos ? `<div class="atajos">${grande.atajos.map((a) => `<button type="button" data-atajo="${a.valor}">${a.texto}</button>`).join('')}</div>` : ''}
        </div>` : ''}
        <div class="campos">${filas.map((c) => `<label class="campo"><span>${c.etiqueta}</span>${entrada(c)}</label>`).join('')}</div>
        <p class="error" role="alert"></p>
        ${nota ? `<p class="nota">${nota}</p>` : ''}
        ${borrar ? `<button type="button" class="borrar" data-borrar>${borrar.texto}</button>` : ''}
      </div>
    </form>`,
  });
  const form = $('form', h.el);
  const enviar = $('[type=submit]', h.el);
  const error = $('.error', h.el);
  const leer = () =>
    Object.fromEntries(campos.map((c) => {
      const v = form.elements[c.n].value;
      return [c.n, c.tipo === 'dinero' ? L.leerMonto(v) : c.tipo === 'texto' || c.tipo === 'tel' ? v.trim() : v];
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

  for (const b of h.el.querySelectorAll('[data-atajo]')) {
    b.onclick = () => {
      const input = form.elements[grande.n];
      input.value = b.dataset.atajo;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
  }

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
  if (enfocar) form.elements[(grande ?? campos[0]).n].focus({ preventScroll: true });
  return h;
}

const RADIO = 84;
const VUELTA = 2 * Math.PI * RADIO;

function hojaProducto(id) {
  const h = abrirHoja({ html: '' });
  let progresoAnterior = 0;
  h.pintar = () => {
    const p = datos.productos.find((x) => x.id === id);
    if (!p) return h.cerrar();
    const e = L.estadoProducto(datos, p);
    const persona = datos.personas.find((x) => x.id === p.personaId);
    const progreso = e.abonado / p.precio;
    const abonos = L.abonosDe(datos, id).map((a) => `
      <button class="abono" data-accion="editarAbono" data-id="${a.id}">
        <i></i><strong>+${L.dinero(a.monto)}</strong><span>${L.fechaCorta(a.fecha)}</span>${ICONO.chevron}
      </button>`);
    h.actualizar(`
      <header class="hoja-cabecera">
        <button type="button" data-accion="editarProducto" data-id="${id}">Editar</button>
        <span></span>
        <button type="button" class="fuerte" data-cerrar>Listo</button>
      </header>
      <div class="hoja-cuerpo">
        <div class="detalle">
          <h2>${esc(p.descripcion)}</h2>
          <p>${esc(persona?.nombre ?? '')} · ${L.fechaCorta(p.fecha)}</p>
          <div class="anillo">
            <svg viewBox="0 0 196 196" aria-hidden="true">
              <defs><linearGradient id="degradado-exito" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#0ea5a4"/></linearGradient></defs>
              <circle class="pista" cx="98" cy="98" r="${RADIO}"/>
              <circle class="arco" cx="98" cy="98" r="${RADIO}" stroke-dasharray="${VUELTA}" stroke-dashoffset="${VUELTA * (1 - progreso)}"/>
            </svg>
            <div class="anillo-centro">${e.saldado
              ? `<svg class="check-grande" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`
              : `<span>Resta</span><strong>${L.dinero(e.resta)}</strong>`}
            </div>
            <div class="confeti"></div>
          </div>
          ${e.saldado ? '<p class="saldado-texto">¡Saldado!</p>' : ''}
          <div class="cifras">
            <div><span>Precio</span><strong>${L.dinero(p.precio)}</strong></div>
            <div><span>Abonado</span><strong>${L.dinero(e.abonado)}</strong></div>
          </div>
        </div>
        ${e.saldado ? '' : `<div class="botones">
          <button class="boton-grande" data-accion="nuevoAbono" data-id="${id}">${ICONO.mas}Abonar</button>
          <button class="boton-grande tenue" data-accion="saldar" data-id="${id}">Saldar</button>
        </div>`}
        ${abonos.length ? seccion('Abonos', abonos, 'linea-tiempo') : '<p class="nota" style="text-align:center;margin-top:22px">Todavía no hay abonos.</p>'}
      </div>`);

    // El anillo se llena desde donde estaba: al abrir desde 0, después de un abono desde el valor anterior.
    if (progreso !== progresoAnterior && !reducirMovimiento.matches) {
      $('.arco', h.el).animate(
        { strokeDashoffset: [VUELTA * (1 - progresoAnterior), VUELTA * (1 - progreso)] },
        { duration: 700, easing: EASE_OUT },
      );
    }
    progresoAnterior = progreso;
    if (celebrar === id && e.saldado) {
      celebrar = null;
      animarSaldado(h.el);
    }
  };
  h.pintar();
}

// Momento corto al saldar (~900 ms). No bloquea nada: todo sigue tocable.
function animarSaldado(el) {
  const check = $('.check-grande', el);
  const texto = $('.saldado-texto', el);
  if (reducirMovimiento.matches) {
    for (const x of [check, texto]) x.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease' });
    return;
  }
  const op = { easing: EASE_OUT, fill: 'backwards' };
  check.animate(
    [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.55 }, { transform: 'scale(1)', opacity: 1 }],
    { ...op, duration: 520, delay: 380 },
  );
  check.animate({ clipPath: ['inset(0 100% 0 0)', 'inset(0 0 0 0)'] }, { ...op, duration: 280, delay: 480 });
  texto.animate({ transform: ['translateY(8px)', 'none'], opacity: [0, 1] }, { ...op, duration: 360, delay: 520 });

  const colores = ['#34d399', '#7c3aed', '#f472b6', '#fbbf24', '#38bdf8', '#fb7185'];
  const confeti = $('.confeti', el);
  for (let i = 0; i < 18; i++) {
    const pieza = document.createElement('i');
    pieza.style.background = colores[i % colores.length];
    confeti.append(pieza);
    const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 100 + Math.random() * 60;
    const [x, y] = [Math.cos(ang) * dist, Math.sin(ang) * dist];
    const giro = (Math.random() - 0.5) * 540;
    pieza.animate(
      [
        { transform: 'translate(0,0) rotate(0) scale(0.6)', opacity: 1 },
        { transform: `translate(${x}px,${y}px) rotate(${giro}deg) scale(1)`, opacity: 1, offset: 0.7 },
        { transform: `translate(${x * 1.08}px,${y * 1.08 + 24}px) rotate(${giro * 1.2}deg) scale(0.9)`, opacity: 0 },
      ],
      { duration: 900, delay: 420, easing: EASE_OUT, fill: 'backwards' },
    ).finished.then(() => pieza.remove(), () => {});
  }
}

/* ───────── Acciones ───────── */

const nuevoId = () => crypto.randomUUID();
const productoDe = (id) => datos.productos.find((p) => p.id === id);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const campoPersona = (p = { nombre: '', telefono: '' }) => [
  { n: 'nombre', etiqueta: 'Nombre', tipo: 'texto', valor: p.nombre, placeholder: 'Nombre', validar: (v) => (v ? null : 'Escribe un nombre.') },
  { n: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', valor: p.telefono ?? '', placeholder: 'Opcional',
    validar: (v) => (!v || L.telefonoWhatsApp(v) ? null : 'El teléfono necesita al menos 10 dígitos.') },
];

const acciones = {
  cambiarNombre: () => pedirNombre(),
  abrirPersona: ({ id }) => abrirPersona(id),
  atras: () => cerrarPersona(),
  abrirProducto: ({ id }) => hojaProducto(id),

  nuevaPersona: () =>
    hojaFormulario({
      titulo: 'Nueva persona', boton: 'Agregar', enfocar: true,
      campos: campoPersona(),
      guardar: async ({ nombre, telefono }) => {
        const id = nuevoId();
        await db.guardar('personas', { id, nombre, telefono, creado: Date.now() });
        await recargar();
        abrirPersona(id);
      },
    }),

  editarPersona: () => {
    const p = datos.personas.find((x) => x.id === personaActual);
    if (!p) return;
    hojaFormulario({
      titulo: 'Editar persona',
      campos: campoPersona(p),
      guardar: async ({ nombre, telefono }) => { await db.guardar('personas', { ...p, nombre, telefono }); await recargar(); },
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
        recien = nuevoId();
        await db.guardar('productos', { id: recien, personaId: personaActual, descripcion, precio, fecha, creado: Date.now() });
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
    const atajos = [{ texto: 'La mitad', valor: L.montoATexto(Math.floor(resta / 2)) }, { texto: 'Todo', valor: L.montoATexto(resta) }];
    hojaFormulario({
      titulo: 'Abono', boton: 'Anotar', enfocar: true,
      campos: [
        { n: 'monto', etiqueta: 'Monto', tipo: 'dinero', grande: true, valor: '', placeholder: '0', nota: `Resta ${L.dinero(resta)}`, atajos: resta > 1 ? atajos : atajos.slice(1), validar: (v) => L.errorAbono(v, resta) },
        { n: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valor: L.hoy(), validar: (v) => (v ? null : 'Elige una fecha.') },
      ],
      guardar: async ({ monto, fecha }) => {
        if (monto === resta) celebrar = id;
        await db.guardar('abonos', { id: nuevoId(), productoId: id, monto, fecha, creado: Date.now() });
        await recargar();
      },
    });
  },

  // Abono a la persona: se reparte entre sus productos pendientes, del más antiguo al más nuevo.
  abonoGeneral: () => {
    const { pendientes, total } = L.resumenPersona(datos, datos.personas.find((x) => x.id === personaActual));
    const atajos = [{ texto: 'La mitad', valor: L.montoATexto(Math.floor(total / 2)) }, { texto: 'Todo', valor: L.montoATexto(total) }];
    hojaFormulario({
      titulo: 'Abono general', boton: 'Anotar', enfocar: true,
      campos: [
        { n: 'monto', etiqueta: 'Monto', tipo: 'dinero', grande: true, valor: '', placeholder: '0', nota: `Debe ${L.dinero(total)} · se abona primero a lo más antiguo`, atajos: total > 1 ? atajos : atajos.slice(1), validar: (v) => L.errorAbono(v, total) },
        { n: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valor: L.hoy(), validar: (v) => (v ? null : 'Elige una fecha.') },
      ],
      guardar: async ({ monto, fecha }) => {
        const creado = Date.now();
        const abonos = L.repartirAbono(pendientes, monto).map((x) => ({ id: nuevoId(), ...x, fecha, creado }));
        await db.guardar('abonos', ...abonos);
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
        { n: 'monto', etiqueta: 'Monto', tipo: 'dinero', grande: true, valor: L.montoATexto(a.monto), nota: `Máximo ${L.dinero(maximo)}`, validar: (v) => L.errorAbono(v, maximo) },
        { n: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valor: a.fecha, validar: (v) => (v ? null : 'Elige una fecha.') },
      ],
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
  verDia: ({ fecha }) => {
    diaVisto = fecha;
    pintarCalendario();
    // El día elegido aparece desde un poco más chico: confirma el toque sin hacer esperar.
    const b = $(`.dia[data-fecha="${fecha}"] b`);
    if (b && !reducirMovimiento.matches) b.animate({ transform: ['scale(0.85)', 'none'], opacity: [0.5, 1] }, { duration: 220, easing: EASE_OUT });
  },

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
  if (p) return performance.now() - finArrastrePestana < 400 ? undefined : irAPestana(p.dataset.pestana);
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
  sPestana.fijar(botonPestana(pestanaActual).offsetLeft - 5);
  sPersona.fijar(personaActual ? 0 : ancho());
});

// iOS 26 en app instalada: al cerrar el teclado a veces la ventana se queda encogida y deja una franja.
// Si pasa, forzamos que la app se vuelva a medir, conservando dónde estaba cada lista.
let altoMaximo = innerHeight;
addEventListener('resize', () => (altoMaximo = Math.max(altoMaximo, innerHeight)));
document.addEventListener('focusout', () => {
  setTimeout(() => {
    if (document.activeElement?.matches?.('input') || innerHeight >= altoMaximo - 4) return;
    const raiz = $('#raiz');
    const scrolls = [...document.querySelectorAll('.scroll, .hoja-cuerpo')].map((el) => [el, el.scrollTop]);
    raiz.style.display = 'none';
    void raiz.offsetHeight;
    raiz.style.display = '';
    for (const [el, top] of scrolls) el.scrollTop = top;
    scrollTo(0, 0);
  }, 150);
});

document.addEventListener('touchstart', () => {}, { passive: true }); // activa :active en Safari de iOS

/* ───────── Arranque ───────── */

pPersona.style.transform = `translateX(${innerWidth}px)`;
await db.abrir();
await recargar();
escribirSaludo();
if (!localStorage.getItem('qmd-nombre')) setTimeout(() => pedirNombre({ bienvenida: true }), 500);
navigator.storage?.persist?.().then((p) => { persistente = p; pintarAjustes(); }).catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
