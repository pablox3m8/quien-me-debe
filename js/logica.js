// Cuentas y reglas puras (sin DOM ni IndexedDB) para poder probarlas.
// Dinero siempre en centavos enteros. Fechas siempre como texto local 'AAAA-MM-DD'.

const dos = (n) => String(n).padStart(2, '0');

// Fecha local de hoy; nunca toISOString(), que la pasaría a UTC.
export const hoy = (d = new Date()) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const dinero = (centavos) => MXN.format(centavos / 100);

// Para rellenar un campo al editar: 123450 -> "1234.50"
export const montoATexto = (c) => `${Math.floor(c / 100)}.${dos(c % 100)}`;

// "1,234.50", "$99.9", "12,5" -> centavos; null si no es un monto válido.
export function leerMonto(texto) {
  let s = String(texto ?? '').replace(/[\s$]/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  const m = /^(\d+)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const c = Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
  return Number.isSafeInteger(c) ? c : null;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function fechaCorta(f, ref = hoy()) {
  const [a, m, d] = f.split('-').map(Number);
  return `${d} ${MESES[m - 1]}` + (String(a) === ref.slice(0, 4) ? '' : ` ${a}`);
}

export const normalizar = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const suma = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const porFecha = (a, b) => a.fecha.localeCompare(b.fecha) || (a.creado || 0) - (b.creado || 0);

export const abonosDe = (datos, productoId) =>
  datos.abonos.filter((a) => a.productoId === productoId).sort((a, b) => porFecha(b, a));

export function estadoProducto(datos, p) {
  const abonado = suma(abonosDe(datos, p.id), (a) => a.monto);
  return { abonado, resta: p.precio - abonado, saldado: abonado >= p.precio };
}

export function resumenPersona(datos, persona) {
  const productos = datos.productos
    .filter((p) => p.personaId === persona.id)
    .map((p) => ({ ...p, ...estadoProducto(datos, p) }));
  const pendientes = productos.filter((p) => !p.saldado).sort(porFecha);
  const saldados = productos.filter((p) => p.saldado).sort((a, b) => porFecha(b, a));
  return { persona, pendientes, saldados, total: suma(pendientes, (p) => p.resta), desde: pendientes[0]?.fecha ?? null };
}

// Abono general a una persona: se reparte entre sus pendientes, del más antiguo al más nuevo.
export function repartirAbono(pendientes, monto) {
  const partes = [];
  for (const p of pendientes) {
    if (monto <= 0) break;
    const parte = Math.min(monto, p.resta);
    partes.push({ productoId: p.id, monto: parte });
    monto -= parte;
  }
  return partes;
}

// Saludo según la hora local.
export const saludo = (h) => (h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches');

// Teléfono para wa.me: solo dígitos; 10 dígitos se toman como celular de México (+52).
export function telefonoWhatsApp(tel = '') {
  const d = tel.replace(/\D/g, '');
  if (d.length < 10) return '';
  return d.length === 10 ? `52${d}` : d;
}

export function mensajeSaldo(resumen, miNombre = '') {
  const lineas = resumen.pendientes.map((p) => `• ${p.descripcion} (${fechaCorta(p.fecha)}): ${dinero(p.resta)}`);
  return [
    `Hola ${resumen.persona.nombre.trim()}${miNombre ? `, soy ${miNombre}` : ''}. Te comparto tu saldo pendiente:`,
    '',
    ...lineas,
    '',
    `Total: ${dinero(resumen.total)}`,
    '¡Gracias!',
  ].join('\n');
}

// Sin teléfono, WhatsApp deja elegir el contacto.
export const enlaceWhatsApp = (resumen, miNombre) =>
  `https://wa.me/${telefonoWhatsApp(resumen.persona.telefono)}?text=${encodeURIComponent(mensajeSaldo(resumen, miNombre))}`;

export const totalGeneral = (datos) => suma(datos.productos, (p) => estadoProducto(datos, p).resta);

// Validaciones: devuelven el mensaje de error o null.
export function errorAbono(monto, resta) {
  if (monto == null || monto <= 0) return 'Escribe un monto mayor a $0.';
  if (monto > resta) return `No puede ser mayor a lo que resta (${dinero(resta)}).`;
  return null;
}

export function errorPrecio(precio, abonado = 0) {
  if (precio == null || precio <= 0) return 'Escribe un precio mayor a $0.';
  if (precio < abonado) return `No puede ser menor a lo ya abonado (${dinero(abonado)}).`;
  return null;
}

// Calendario: { día: { fiado, abono } } para un mes (1-12).
export function marcasDelMes(datos, anio, mes) {
  const pref = `${anio}-${dos(mes)}-`;
  const marcas = {};
  for (const p of datos.productos) if (p.fecha.startsWith(pref)) (marcas[+p.fecha.slice(8)] ??= {}).fiado = true;
  for (const a of datos.abonos) if (a.fecha.startsWith(pref)) (marcas[+a.fecha.slice(8)] ??= {}).abono = true;
  return marcas;
}

export function delDia(datos, fecha) {
  const nombre = (id) => datos.personas.find((p) => p.id === id)?.nombre ?? '—';
  const fiados = datos.productos
    .filter((p) => p.fecha === fecha)
    .map((p) => ({ persona: nombre(p.personaId), producto: p, ...estadoProducto(datos, p) }));
  const abonos = datos.abonos
    .filter((a) => a.fecha === fecha)
    .map((a) => {
      const p = datos.productos.find((x) => x.id === a.productoId);
      return { persona: nombre(p.personaId), producto: p, abono: a, ...estadoProducto(datos, p) };
    });
  return { fiados, abonos };
}

// Respaldo
export const APP = 'quien-me-debe';

export const crearRespaldo = (datos, ahora = new Date()) => ({
  app: APP, version: 1, exportado: ahora.toISOString(),
  personas: datos.personas, productos: datos.productos, abonos: datos.abonos,
});

// Valida todo antes de reemplazar: un archivo roto nunca debe pisar datos buenos.
export function leerRespaldo(obj) {
  const falla = (msg) => { throw new Error(msg); };
  if (!obj || obj.app !== APP) falla('Este archivo no es un respaldo de Quién me debe.');
  if (obj.version !== 1) falla('Este respaldo es de una versión que esta app no conoce.');
  const { personas, productos, abonos } = obj;
  if (![personas, productos, abonos].every(Array.isArray)) falla('El respaldo está incompleto.');

  const esId = (x) => typeof x === 'string' && x.length > 0;
  const esFecha = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const esMonto = (x) => Number.isSafeInteger(x) && x > 0;
  const unicos = (xs) => new Set(xs.map((x) => x.id)).size === xs.length;

  if (!personas.every((p) => esId(p.id) && typeof p.nombre === 'string' && p.nombre.trim() && (p.telefono === undefined || typeof p.telefono === 'string')) || !unicos(personas))
    falla('Hay una persona con datos inválidos.');
  const personaIds = new Set(personas.map((p) => p.id));
  if (!productos.every((p) => esId(p.id) && personaIds.has(p.personaId) && typeof p.descripcion === 'string' && esMonto(p.precio) && esFecha(p.fecha)) || !unicos(productos))
    falla('Hay un producto con datos inválidos.');
  const precio = new Map(productos.map((p) => [p.id, p.precio]));
  if (!abonos.every((a) => esId(a.id) && precio.has(a.productoId) && esMonto(a.monto) && esFecha(a.fecha)) || !unicos(abonos))
    falla('Hay un abono con datos inválidos.');
  const pagado = new Map();
  for (const a of abonos) pagado.set(a.productoId, (pagado.get(a.productoId) || 0) + a.monto);
  for (const [id, total] of pagado) if (total > precio.get(id)) falla('Un producto tiene abonos mayores a su precio.');

  return { personas, productos, abonos };
}
