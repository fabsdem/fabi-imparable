'use client';
/** Datos de ejemplo en memoria para ver el diseño sin Supabase (NEXT_PUBLIC_DEMO=1). */
import { addDays, localDate } from '@/lib/dates';
import type { UserSettings } from '@/lib/types';
import { urgenciaDe } from '@/lib/matrix';
import type { Cuenta, DashboardApi, DashboardData, DashTask, InboxItem, Project, ProjectOption, Template } from './types';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const today = localDate(tz);
const ago = (days: number, hours = 0) => new Date(Date.now() - days * 864e5 - hours * 36e5).toISOString();

const settings: UserSettings = {
  user_id: 'demo', display_name: 'Fabi', timezone: tz, morning_briefing_time: '07:30:00', briefing_activo: true,
  ultimo_briefing_fecha: today, tono_respuestas: 'cálido, breve y directo; sin formalidades innecesarias', firma: null,
  idioma_base: 'es', modo_baja_energia: false, modo_baja_energia_fecha: null, focus_minutos_default: 25,
  wa_provider: 'waha', wa_instance_name: 'default', wa_own_jid: '5215512345678@s.whatsapp.net', wa_own_lid: null,
  wa_estado: 'conectado', aprobar_por_whatsapp: true, detectar_promesas: true,
};

const cuentas: Cuenta[] = [
  { id: 'c1', nombre: 'Heineken', color: '#7dd3c0', notas: null, archivado: false, orden: 0, ultimo_movimiento_at: ago(0, 2) },
  { id: 'c2', nombre: 'Decathlon', color: '#93c5fd', notas: null, archivado: false, orden: 1, ultimo_movimiento_at: ago(3) },
  { id: 'c3', nombre: 'Mercado Libre', color: '#fcd34d', notas: null, archivado: false, orden: 2, ultimo_movimiento_at: ago(1) },
  { id: 'c4', nombre: 'Ecobbic (Alondra)', color: '#c4b5fd', notas: null, archivado: false, orden: 3, ultimo_movimiento_at: ago(9) },
  { id: 'c5', nombre: 'Lalur', color: '#fda4af', notas: null, archivado: false, orden: 4, ultimo_movimiento_at: ago(2) },
  { id: 'c6', nombre: 'Bruno', color: '#a1a1aa', notas: null, archivado: false, orden: 5, ultimo_movimiento_at: ago(5) },
];

const projects: Project[] = [
  {
    id: 'p4', nombre: 'Local para cafetería de Ana', color: '#7dd3c0', archivado: false, orden: -1,
    resumen: 'Local de unos 80 m2 en el centro de Cancún para la cafetería de Ana, hasta $25,000 al mes.',
    ficha: [{ campo: 'Zona', valor: 'Centro de Cancún' }, { campo: 'Tamaño', valor: 'Unos 80 m2' }, { campo: 'Presupuesto', valor: 'Hasta $25,000/mes' }, { campo: 'Para cuándo', valor: 'Enero' }],
    plantilla_nombre: 'Local', origen_texto: 'Hola Fabi! Ando buscando un local para mi cafetería, unos 80 m2 en el centro, que no pase de 25 mil al mes. Lo ocupo para enero 🙏',
    ultima_busqueda_at: new Date().toISOString(), area: 'trabajo', importancia: 'alta', ultimo_movimiento_at: ago(0, 2), cuenta_id: 'c5',
  },
  { id: 'p6', nombre: 'Bodega Norte 2,000 m2', color: '#7dd3c0', archivado: false, orden: 4, area: 'trabajo', importancia: 'alta', ultimo_movimiento_at: ago(0, 2), cuenta_id: 'c1', plantilla_nombre: 'Broker',
    resumen: 'Bodega de 2,000 m2 cerca del aeropuerto para centro de distribución.', ficha: [{ campo: 'Tamaño', valor: '2,000 m2' }, { campo: 'Zona', valor: 'Cerca del aeropuerto' }, { campo: 'Para cuándo', valor: 'Marzo' }] },
  { id: 'p7', nombre: 'Oficinas regionales', color: '#7dd3c0', archivado: false, orden: 5, area: 'trabajo', importancia: 'media', ultimo_movimiento_at: ago(2), cuenta_id: 'c1' },
  { id: 'p8', nombre: 'Tienda en Plaza Cancún', color: '#93c5fd', archivado: false, orden: 6, area: 'trabajo', importancia: 'alta', ultimo_movimiento_at: ago(3), cuenta_id: 'c2', plantilla_nombre: 'Broker' },
  { id: 'p9', nombre: 'Cross-dock Mérida', color: '#fcd34d', archivado: false, orden: 7, area: 'trabajo', importancia: 'media', ultimo_movimiento_at: ago(1), cuenta_id: 'c3', plantilla_nombre: 'Broker' },
  { id: 'p5', nombre: 'Propuesta Grupo Mar', color: '#93c5fd', archivado: false, orden: 3, area: 'trabajo', importancia: 'alta', ultimo_movimiento_at: ago(3) },
  { id: 'p2', nombre: 'Newsletter CREX', color: '#fcd34d', archivado: false, orden: 1, area: 'trabajo', importancia: 'media', ultimo_movimiento_at: ago(6) },
  { id: 'p3', nombre: 'Salud', color: '#c4b5fd', archivado: false, orden: 2, area: 'personal', importancia: 'alta', ultimo_movimiento_at: ago(1) },
  { id: 'p1', nombre: 'Casa', color: '#a1a1aa', archivado: false, orden: 0, area: 'personal', importancia: 'baja', ultimo_movimiento_at: ago(12) },
];

let n = 0;
function task(p: Partial<DashTask>): DashTask {
  return {
    id: `t${++n}`, user_id: 'demo', project_id: null, tipo: 'accion_propia', estado: 'backlog', titulo: '', primer_paso: null,
    urgencia: 'media', fecha_limite: null, es_micro: false, hoy_fecha: null, hoy_slot: null, contacto_nombre: null,
    contacto_jid: null, esperando_desde: null, recordatorio_borrador: null, recordatorios_enviados: 0, veces_pospuesta: 0,
    focus_minutos_total: 0, contacto_respondio_at: null, ultimo_recordatorio_at: null, completada_at: null, created_at: ago(n),
    ...p,
  };
}

const tasks: DashTask[] = [
  task({ titulo: 'Revisar respuestas de brokers de la bodega', primer_paso: 'Abrir el proyecto y leer las 2 respuestas', project_id: 'p6', cuadrante: 'ui', etapa: 'busqueda' }),
  task({ titulo: 'Armar la presentación de bodegas', primer_paso: 'Abrir la plantilla de presentación de CREX', project_id: 'p6', cuadrante: 'in', etapa: 'presentacion' }),
  task({ tipo: 'seguimiento', estado: 'esperando', titulo: 'Esperar respuesta de Inmobiliaria Norte', contacto_nombre: 'Inmobiliaria Norte', contacto_jid: '1@c.us', esperando_desde: ago(4), recordatorio_borrador: 'Hola, ¿me confirmas si la bodega sigue disponible?', project_id: 'p6', etapa: 'busqueda' }),
  task({ titulo: 'Pedir planos de las oficinas', primer_paso: 'Escribirle a Luis por los planos', project_id: 'p7', cuadrante: 'in' }),
  task({ titulo: 'Elegir 3 locales para Decathlon', primer_paso: 'Abrir el proyecto y marcar 3 que interesan', project_id: 'p8', cuadrante: 'ui' }),
  task({ titulo: 'Mandar ficha de bodegas a Alondra', primer_paso: 'Abrir el chat de Alondra', cuenta_id: 'c4', cuadrante: 'in' }),
  task({ titulo: 'Agendar visita con Lalur', primer_paso: 'Escribir a Lalur 2 horarios', cuenta_id: 'c5', cuadrante: 'in' }),
  task({ titulo: 'Revisar las opciones de locales', primer_paso: 'Abrir el proyecto y marcar 2 opciones que te interesen', project_id: 'p4', origen: 'proyecto', cuadrante: 'ui' }),
  task({ titulo: 'Pagar el impuesto predial', primer_paso: 'Abrir la app del banco y buscar el recibo del predial', urgencia: 'alta', estado: 'hoy', hoy_fecha: today, hoy_slot: 1, project_id: 'p1', fecha_limite: addDays(today, 1), es_micro: true, cuadrante: 'ui' }),
  task({ titulo: 'Enviar la presentación a Mark', primer_paso: 'Abrir la carpeta Presentaciones y adjuntar el archivo al chat', estado: 'hecha', hoy_fecha: today, project_id: 'p5', completada_at: ago(0, 1), focus_minutos_total: 25 }),
  task({ titulo: 'Mandar propuesta a Grupo Mar', primer_paso: 'Abrir el borrador de la propuesta en Drive', estado: 'hoy', hoy_fecha: today, hoy_slot: 2, project_id: 'p5', urgencia: 'alta', cuadrante: 'ui' }),
  task({ tipo: 'seguimiento', estado: 'esperando', titulo: 'Recibir el contrato firmado', contacto_nombre: 'Lucía', contacto_jid: '57300@s.whatsapp.net', esperando_desde: ago(4), recordatorio_borrador: 'Hola Lucía, ¿cómo vas con el contrato? Si te ayuda, te lo reenvío para firmarlo hoy.', project_id: 'p5' }),
  task({ tipo: 'seguimiento', estado: 'esperando', titulo: 'Recibir la factura de noviembre', contacto_nombre: 'Contador', contacto_jid: '57301@s.whatsapp.net', esperando_desde: ago(1), recordatorio_borrador: 'Hola, ¿me compartes la factura de noviembre cuando puedas?', contacto_respondio_at: ago(0, 2) }),
  task({ tipo: 'seguimiento', estado: 'esperando', titulo: 'Confirmar fecha de la mudanza', contacto_nombre: 'Andrés', esperando_desde: ago(9), recordatorio_borrador: '¡Hola Andrés! ¿Ya tienes la fecha de la mudanza?', project_id: 'p1' }),
  task({ titulo: 'Comprar regalo para mamá', primer_paso: 'Anotar 3 ideas de regalo en el celular', urgencia: 'alta', fecha_limite: addDays(today, 2), cuadrante: 'ui' }),
  task({ titulo: 'Renovar el pasaporte', primer_paso: 'Abrir la página de citas y buscar la sección de pasaportes', fecha_limite: addDays(today, 20), cuadrante: 'in' }),
  task({ titulo: 'Escribir 3 temas para el primer número', primer_paso: 'Abrir una nota y anotar 3 temas', project_id: 'p2', cuadrante: 'in' }),
  task({ titulo: 'Agendar chequeo anual', primer_paso: 'Llamar al consultorio a las 9', project_id: 'p3', urgencia: 'media', cuadrante: 'in' }),
  task({ titulo: 'Pedir cita con la dermatóloga', primer_paso: 'Buscar el número de la clínica en tus contactos', project_id: 'p3', es_micro: true, cuadrante: 'in' }),
  task({ titulo: 'Llamar al contador por la factura', primer_paso: 'Abrir el chat del contador', urgencia: 'alta', cuadrante: 'un', es_micro: true }),
  task({ titulo: 'Ordenar fotos del viaje', primer_paso: 'Crear una carpeta llamada Viaje en el escritorio', urgencia: 'baja', es_micro: true, cuadrante: 'nn' }),
  task({ titulo: 'Ver la serie que me recomendaron', primer_paso: 'Agregar la serie a Mi lista', urgencia: 'baja', cuadrante: 'nn' }),
  task({ titulo: 'Comprar filtros para el agua', primer_paso: 'Buscar el modelo del filtro en la caja vieja', project_id: 'p1', urgencia: 'baja', cuadrante: 'nn' }),
];

const inbox: InboxItem[] = [
  {
    id: 'i1', user_id: 'demo', provider: 'evolution', wa_message_id: 'W1', chat_jid: '1@s.whatsapp.net', sender_jid: '1@s.whatsapp.net',
    sender_nombre: 'Mark', texto_original: 'Hi Fabi! Are we still on for the call tomorrow at 10? Also could you send me the deck?',
    transcripcion: null, borrador: 'Hi Mark! Yes, tomorrow at 10 works for me. I\'ll send you the deck [today/tonight].',
    texto_final: null, estado: 'pendiente', prioridad: 'alta', codigo_wa: 'A', motivo_ia: 'Confirma una llamada y pide un archivo', idioma: 'en',
    recibido_at: ago(0, 1), error_detalle: null,
    sugerencia_tarea: { tipo: 'accion_propia', titulo: 'Enviar la presentación a Mark', primer_paso: 'Abrir la carpeta y adjuntar el archivo' },
  },
  {
    id: 'i2', user_id: 'demo', provider: 'evolution', wa_message_id: 'W2', chat_jid: '2@s.whatsapp.net', sender_jid: '2@s.whatsapp.net',
    sender_nombre: 'Mamá', texto_original: null, transcripcion: 'Hija, ¿vienes el domingo a almorzar? Voy a hacer ajiaco.',
    borrador: '¡Sí, mamá! El domingo llego a almorzar. ¿Llevo algo?', texto_final: null, estado: 'pendiente', prioridad: 'normal',
    codigo_wa: null, motivo_ia: 'Invitación que espera confirmación', idioma: 'es', recibido_at: ago(0, 5), error_detalle: null, sugerencia_tarea: null,
  },
  {
    id: 'i3', user_id: 'demo', provider: 'waha', wa_message_id: 'contacto-W3', chat_jid: '529981234567@c.us', sender_jid: '529981234567@c.us',
    sender_nombre: 'Inmobiliaria Sol · +52 998 123 4567', texto_original: null, transcripcion: null, tipo_buzon: 'contacto_nuevo',
    borrador: 'Hola, soy Fabi. Vi su anuncio del local en renta en Av. Kabah y me interesa.\n• ¿Sigue disponible?\n• ¿Qué uso de suelo tiene?\n• ¿Me confirmas el precio de la renta?\n• ¿Comparten comisión?\n¡Gracias!',
    texto_final: null, estado: 'pendiente', prioridad: 'normal', codigo_wa: 'B', motivo_ia: 'Local en renta en Av. Kabah, letrero de Inmobiliaria Sol',
    idioma: 'es', recibido_at: ago(0, 0.2), error_detalle: null, plantilla_preguntas: ['¿Sigue disponible?', '¿Qué uso de suelo tiene?', '¿Me confirmas el precio de la renta?', '¿Comparten comisión?'],
    sugerencia_tarea: { tipo: 'seguimiento', titulo: 'Esperar respuesta del local de Av. Kabah', primer_paso: 'Abrir el chat y ver si ya respondió' },
  },
];

const op = (p: Partial<ProjectOption>): ProjectOption => ({
  id: `o${p.numero}`, project_id: 'p4', numero: 1, titulo: '', resumen: null, precio: null, url: null, telefono: null,
  contacto_nombre: null, fuente: 'busqueda', estado: 'por_contactar', incoming_message_id: null, respondio_at: null, disponible: 'sin_confirmar', ...p,
});
const opciones: ProjectOption[] = [
  op({ id: 'b1', project_id: 'p6', numero: 1, titulo: 'Bodega 2,100 m2 en Parque Industrial', resumen: 'Andenes de carga, 9 m de altura.', precio: '$95/m2', telefono: '9981110000', contacto_nombre: 'Inmobiliaria Norte', estado: 'esperando', incoming_message_id: 'x', task_id: 't3' }),
  op({ id: 'b2', project_id: 'p6', numero: 2, titulo: 'Nave en Av. Kabah km 3', resumen: '1,900 m2, oficinas incluidas.', precio: '$88/m2', telefono: '9982220000', contacto_nombre: 'Broker Sol', estado: 'interesa', respondio_at: ago(0, 3), disponible: 'si', ultima_respuesta: 'Sí sigue disponible, te mando fotos' }),
  op({ id: 'b3', project_id: 'p6', numero: 3, titulo: 'Bodega junto al aeropuerto', resumen: '2,000 m2, entrega en marzo.', precio: '$102/m2', telefono: '9983330000', contacto_nombre: 'CBRE', estado: 'esperando', respondio_at: ago(0, 1), disponible: 'sin_confirmar', disponible_sugerido: 'si', ultima_respuesta: 'Hola! Aún está disponible, ¿cuándo quieres verla?' }),
  op({ id: 'b4', project_id: 'p6', numero: 4, titulo: 'Nave en Puerto Morelos', resumen: '2,500 m2, un poco lejos.', telefono: '9984440000', contacto_nombre: 'Re/Max', estado: 'por_contactar' }),
  op({ id: 'd1', project_id: 'p8', numero: 1, titulo: 'Local ancla 1,200 m2', estado: 'esperando', contacto_nombre: 'Plaza Cancún', telefono: '9985550000' }),
  op({ id: 'd2', project_id: 'p8', numero: 2, titulo: 'Local 900 m2 planta baja', estado: 'interesa', disponible: 'si', respondio_at: ago(1), contacto_nombre: 'Broker Mar' }),
  op({ id: 'm1', project_id: 'p9', numero: 1, titulo: 'Cross-dock en Periférico', estado: 'por_contactar' }),
  op({ numero: 1, titulo: 'Local 85 m2 en Av. Tulum, SM 3', resumen: 'Planta baja a pie de calle, con baño y bodega.', precio: '$24,000/mes', url: 'https://ejemplo.com/1', telefono: '9981234567', contacto_nombre: 'Inmobiliaria Sol', estado: 'esperando', incoming_message_id: 'x', respondio_at: ago(0, 1) }),
  op({ numero: 2, titulo: 'Local esquina en Av. Uxmal', resumen: '90 m2, ideal para cafetería, estacionamiento.', precio: '$27,000/mes', url: 'https://ejemplo.com/2', telefono: '9987654321' }),
  op({ numero: 3, titulo: 'Plaza Las Palmas, local 4', resumen: '70 m2 en plaza con flujo peatonal.', precio: null, url: 'https://ejemplo.com/3' }),
  op({ numero: 4, titulo: 'Local en SM 22 junto al parque', resumen: '80 m2, requiere adecuaciones.', precio: '$18,000/mes', url: 'https://ejemplo.com/4', estado: 'descartado' }),
];

let plantillas: Template[] = [
  { id: 'pl1', nombre: 'Local', preguntas: ['¿Sigue disponible?', '¿Qué uso de suelo tiene?', '¿Me confirmas el precio de la renta?', '¿Comparten comisión?'] },
];

const data: DashboardData = { settings, projects, tasks, inbox, hechasPorProyecto: { p4: 2, p5: 3, p2: 0, p3: 1, p1: 1, p6: 3, p8: 1 }, cuentas, opciones };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const find = (id: string) => data.tasks.find((t) => t.id === id)!;

export function demoApi(): DashboardApi {
  return {
    async load() { return structuredClone({ ...data, opciones: opciones.filter((o) => o.estado !== 'descartado') }); },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    async completeTask(id) { Object.assign(find(id), { estado: 'hecha', hoy_slot: null, completada_at: new Date().toISOString() }); emit(); },
    async postponeTask(id) { const t = find(id); Object.assign(t, { estado: 'backlog', hoy_fecha: null, hoy_slot: null, veces_pospuesta: t.veces_pospuesta + 1 }); emit(); },
    async promoteTask(id) {
      const used = new Set(data.tasks.filter((t) => t.hoy_fecha === today && t.estado === 'hoy').map((t) => t.hoy_slot));
      const slot = [1, 2, 3].find((s) => !used.has(s));
      if (!slot) return null;
      Object.assign(find(id), { estado: 'hoy', hoy_fecha: today, hoy_slot: slot }); emit(); return slot;
    },
    async discardTask(id) { data.tasks = data.tasks.filter((t) => t.id !== id); emit(); },
    async addFocusMinutes(id, m) { find(id).focus_minutos_total += m; emit(); },
    async closeFollowup(id) { Object.assign(find(id), { estado: 'hecha' }); data.tasks = data.tasks.filter((t) => t.id !== id); emit(); },
    async remind(id, text) { await wait(); Object.assign(find(id), { recordatorio_borrador: text, recordatorios_enviados: find(id).recordatorios_enviados + 1, ultimo_recordatorio_at: new Date().toISOString() }); emit(); },
    async inbox(a) {
      await wait();
      const msg = data.inbox.find((m) => m.id === a.incomingId)!;
      if (a.action === 'convert') {
        const s = a.task ?? msg.sugerencia_tarea!;
        data.tasks.unshift(task({ tipo: s.tipo, titulo: s.titulo, primer_paso: s.primer_paso, estado: s.tipo === 'seguimiento' ? 'esperando' : 'backlog', contacto_nombre: msg.sender_nombre, esperando_desde: s.tipo === 'seguimiento' ? new Date().toISOString() : null }));
      }
      data.inbox = data.inbox.filter((m) => m.id !== a.incomingId); emit();
    },
    async createProjectFromText(texto) {
      await wait(1200);
      return { projectId: 'p4', mensaje: `📁 Proyecto: *Local para cafetería de Ana*\nEncontré 4 opciones.` + (texto ? '' : '') };
    },
    async loadProject(id) {
      await wait();
      const project = data.projects.find((p) => p.id === id);
      if (!project) throw new Error('No encontré ese proyecto.');
      return { project: { ...project }, opciones: opciones.filter((o) => o.project_id === id).map((o) => ({ ...o })), tasks: data.tasks.filter((t) => t.project_id === id).map((t) => ({ ...t })), cuentas: data.cuentas };
    },
    async searchProject() { await wait(1500); return 'Busqué otra vez y no encontré opciones nuevas.'; },
    async contactProjectOptions(_id, numeros) {
      await wait(800);
      numeros.forEach((n) => { const o = opciones.find((x) => x.numero === n); if (o) o.incoming_message_id = 'demo'; });
      emit();
      return `Listo: preparé ${numeros.length === 1 ? 'el mensaje' : 'los mensajes'}. Están en tu Buzón y no se envían hasta que los apruebes.`;
    },
    async setOptionState(id, estado) { const o = opciones.find((x) => x.id === id); if (o) o.estado = estado; emit(); },
    async addProjectStep(projectId, titulo, etapa) { data.tasks.push(task({ titulo, primer_paso: titulo, project_id: projectId, cuadrante: 'in', etapa: etapa ?? 'general' })); emit(); },
    async updateTask(id, patch) {
      const t = find(id);
      Object.assign(t, patch);
      if (patch.cuadrante) t.urgencia = urgenciaDe(patch.cuadrante, patch.cuadrante === 'in' ? 'media' : 'baja');
      if (patch.estado) Object.assign(t, { hoy_fecha: null, hoy_slot: null, esperando_desde: patch.estado === 'esperando' ? new Date().toISOString() : t.esperando_desde });
      if (t.project_id) { const p = data.projects.find((x) => x.id === t.project_id); if (p) p.ultimo_movimiento_at = new Date().toISOString(); }
      emit();
    },
    async listTemplates() { return plantillas.map((p) => ({ ...p })); },
    async saveTemplate(t) {
      if (t.id) plantillas = plantillas.map((p) => (p.id === t.id ? { ...p, ...t, id: p.id } : p));
      else plantillas.push({ id: `pl${Date.now()}`, nombre: t.nombre, preguntas: t.preguntas });
    },
    async deleteTemplate(id) { plantillas = plantillas.filter((p) => p.id !== id); },
    async capture(text, image, opts) {
      await wait(600);
      if (image) {
        data.inbox.unshift({ ...data.inbox.find((m) => m.id === 'i3')!, id: `i${Date.now()}`, codigo_wa: null, recibido_at: new Date().toISOString() });
        emit();
        return 'Listo: preparé el mensaje para Inmobiliaria Sol con tus preguntas de *Local*. Está en tu Buzón y no se envía hasta que lo apruebes.';
      }
      const lineas = text.split('\n').map((l) => l.trim()).filter((l) => l.length >= 2).slice(0, 15);
      const cuad = ['in', 'ui', 'nn', 'un'] as const;
      lineas.forEach((l, i) => {
        const titulo = l.replace(/#\S+/g, '').trim();
        data.tasks.unshift(task({ titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1, 60), primer_paso: 'Abrir lo necesario y empezar por lo más fácil', cuadrante: cuad[i % 4], project_id: opts?.projectId ?? null }));
      });
      emit();
      return lineas.length > 1
        ? `🧠 Brain Drop: acomodé ${lineas.length} pendientes. Todo está en la matriz. Nada se pierde.`
        : `Guardado: ${text.slice(0, 60)} | Paso 1: Abrir lo necesario y empezar por lo más fácil`;
    },
    async updateSettings(p) { Object.assign(data.settings, p); emit(); },
    async createProject(nombre, color, area, cuentaId) {
      const id = `p${Date.now()}`;
      data.projects.push({ id, nombre, color, archivado: false, orden: data.projects.length, area: cuentaId ? 'trabajo' : area ?? 'personal', importancia: 'media', ultimo_movimiento_at: new Date().toISOString(), cuenta_id: cuentaId ?? null });
      emit(); return id;
    },
    async createCuenta(nombre) { const id = `c${Date.now()}`; data.cuentas.push({ id, nombre, color: '#7dd3c0', notas: null, archivado: false, orden: data.cuentas.length, ultimo_movimiento_at: new Date().toISOString() }); emit(); return id; },
    async updateCuenta(id, p) { Object.assign(data.cuentas.find((c) => c.id === id)!, p); emit(); },
    async addCuentaTask(cuentaId, titulo) { data.tasks.push(task({ titulo, primer_paso: titulo, cuenta_id: cuentaId, cuadrante: 'in' })); emit(); },
    async setOptionDisponible(id, disponible) { const o = opciones.find((x) => x.id === id); if (o) Object.assign(o, { disponible, disponible_sugerido: null }); emit(); },
    async conectarEmpresa(url) { await wait(); Object.assign(data.settings, { wa_empresa_url: `https://${url.replace(/^https?:\/\//, '').split('/')[0]}`, wa_empresa_instance: 'default', wa_empresa_estado: 'esperando_qr' }); emit(); },
    async getQrLinea() { await wait(); return { connected: true as const }; },
    async updateProject(id, p) { Object.assign(data.projects.find((x) => x.id === id)!, p); emit(); },
    async getQr() { await wait(); return { connected: true as const }; },
    async syncWhatsApp() { return { estado: data.settings.wa_estado, motivo: null }; },
    async scanHistory() {
      await wait(1500);
      data.tasks.push(task({ titulo: 'Responder a Carolina sobre el viaje', primer_paso: 'Abrir el chat de Carolina y leer su último mensaje', urgencia: 'baja', origen: 'historial', contacto_nombre: 'Carolina' }));
      emit();
      return { chatsRevisados: 23, pendientesCreados: 1 };
    },
    async lastHistoryScan() { return null; },
    async signOut() { /* demo */ },
  };
}
