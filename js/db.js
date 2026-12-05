// IndexedDB: tres tiendas. Los datos viven solo en este teléfono.
const TIENDAS = ['personas', 'productos', 'abonos'];
let db;

export function abrir(nombre = 'quien-me-debe') {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(nombre, 1);
    // Solo crea lo que falta: una actualización de la app nunca borra tiendas ni datos.
    r.onupgradeneeded = () => {
      for (const t of TIENDAS) if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t, { keyPath: 'id' });
    };
    r.onsuccess = () => ok((db = r.result));
    r.onerror = () => mal(r.error);
  });
}

const tx = (modo, hacer) =>
  new Promise((ok, mal) => {
    const t = db.transaction(TIENDAS, modo);
    hacer(t);
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => mal(t.error);
  });

export async function leerTodo() {
  const datos = {};
  await tx('readonly', (t) => {
    for (const n of TIENDAS) t.objectStore(n).getAll().onsuccess = (e) => (datos[n] = e.target.result);
  });
  return datos;
}

// Varios objetos se guardan en una sola transacción: o todos o ninguno.
export const guardar = (tienda, ...objs) =>
  tx('readwrite', (t) => {
    for (const o of objs) t.objectStore(tienda).put(o);
  });

// Borra varias cosas a la vez, en una sola transacción: { personas: [ids], productos: [ids], abonos: [ids] }
export const borrar = (ids) =>
  tx('readwrite', (t) => {
    for (const [tienda, lista] of Object.entries(ids)) for (const id of lista) t.objectStore(tienda).delete(id);
  });

// Importar: todo o nada en una transacción.
export const reemplazar = (datos) =>
  tx('readwrite', (t) => {
    for (const n of TIENDAS) {
      const s = t.objectStore(n);
      s.clear();
      for (const x of datos[n]) s.put(x);
    }
  });
