// Resortes y arrastre sin librerías. Todo se aplica como transform desde quien llama.
export const reducirMovimiento = matchMedia('(prefers-reduced-motion: reduce)');

// Resorte con los dos parámetros de Apple: respuesta (s) y amortiguación (1 = sin rebote).
// aplicar(x, v) recibe la posición y la velocidad (px/s) en cada cuadro.
// Interrumpible: ir() cambia la meta y conserva la posición y velocidad actuales.
export function resorte(aplicar, inicial = 0) {
  let x = inicial, v = 0, meta = inicial, raf = 0, prev = 0, k = 0, c = 0, fin;
  const paso = (t) => {
    const dt = Math.max(0, Math.min((t - prev) / 1000, 1 / 30));
    prev = t;
    for (let i = 0; i < 4; i++) {
      v += ((-k * (x - meta) - c * v) * dt) / 4;
      x += (v * dt) / 4;
    }
    if (Math.abs(x - meta) < 0.5 && Math.abs(v) < 5) {
      x = meta; v = 0; raf = 0; aplicar(x);
      const f = fin; fin = undefined; f?.();
      return;
    }
    aplicar(x, v);
    raf = requestAnimationFrame(paso);
  };
  return {
    get valor() { return x; },
    get meta() { return meta; },
    ir(nuevaMeta, { respuesta = 0.35, amortiguacion = 1, velocidad, alTerminar } = {}) {
      if (reducirMovimiento.matches) { this.fijar(nuevaMeta); alTerminar?.(); return; }
      meta = nuevaMeta; fin = alTerminar;
      if (velocidad !== undefined) v = velocidad;
      k = ((2 * Math.PI) / respuesta) ** 2;
      c = (4 * Math.PI * amortiguacion) / respuesta;
      if (!raf) { prev = performance.now(); raf = requestAnimationFrame(paso); }
    },
    fijar(valor) { this.detener(); x = meta = valor; v = 0; aplicar(x); },
    detener() { cancelAnimationFrame(raf); raf = 0; fin = undefined; return x; },
  };
}

// Dónde terminaría un lanzamiento (función de Apple, "Designing Fluid Interfaces").
export const proyectar = (velocidad, desaceleracion = 0.998) =>
  ((velocidad / 1000) * desaceleracion) / (1 - desaceleracion);

// Resistencia progresiva al pasarse de un borde.
export const liga = (exceso, dimension, constante = 0.55) =>
  (exceso * dimension * constante) / (dimension + constante * Math.abs(exceso));

// Arrastre en un eje: un solo dedo, 10 px de umbral, captura del puntero y velocidad al soltar.
// agarrar() se llama al tocar (para detener una animación a medio camino); soltar(v, huboArrastre) siempre la cierra.
export function arrastrar(el, { eje, puedeEmpezar, agarrar, mover, soltar }) {
  let id = null, x0 = 0, y0 = 0, activo = false, historial = [];
  el.addEventListener('pointerdown', (e) => {
    if (id !== null || !puedeEmpezar(e)) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY; activo = false; historial = [];
    agarrar();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const d = eje === 'y' ? e.clientY - y0 : e.clientX - x0;
    const otro = eje === 'y' ? e.clientX - x0 : e.clientY - y0;
    if (!activo) {
      if (Math.abs(otro) > 10 && Math.abs(otro) > Math.abs(d)) return terminar(e, false); // era el otro eje
      if (Math.abs(d) < 10) return;
      activo = true;
      try { el.setPointerCapture(id); } catch {} // si iOS ya soltó el puntero, seguimos sin captura
    }
    historial.push({ t: e.timeStamp, d });
    while (historial.length > 2 && e.timeStamp - historial[0].t > 100) historial.shift();
    mover(d);
  });
  const terminar = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    let v = 0;
    if (activo && e.type === 'pointerup' && historial.length > 1) {
      const a = historial[0], b = historial[historial.length - 1];
      // Si el dedo se quedó quieto antes de soltar, no hay lanzamiento.
      if (b.t > a.t && e.timeStamp - b.t < 80) v =((b.d - a.d) / (b.t - a.t)) * 1000;
    }
    const fue = activo;
    activo = false;
    soltar(v, fue);
  };
  el.addEventListener('pointerup', terminar);
  el.addEventListener('pointercancel', terminar);
}
