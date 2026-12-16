import type { Cuadrante, IncomingMessage, Linea, Task, UserSettings } from '@/lib/types';
import type { Disponible } from '@/lib/cuentas';

/** Una cuenta = un cliente (Heineken, Decathlon…). Migración 0009. */
export interface Cuenta {
  id: string;
  nombre: string;
  color: string;
  notas: string | null;
  archivado: boolean;
  orden: number;
  ultimo_movimiento_at: string;
}

export type Etapa = 'busqueda' | 'presentacion' | 'general';

export type Area = 'trabajo' | 'personal';
export type Importancia = 'alta' | 'media' | 'baja';

export interface Project {
  id: string;
  nombre: string;
  color: string;
  archivado: boolean;
  orden: number;
  // Migración 0007: proyectos desde un mensaje
  resumen?: string | null;
  ficha?: { campo: string; valor: string }[];
  plantilla_nombre?: string | null;
  origen_texto?: string | null;
  ultima_busqueda_at?: string | null;
  // Migración 0008: Trabajo (CREX) o Personal, importancia y último movimiento
  area?: Area;
  importancia?: Importancia;
  ultimo_movimiento_at?: string;
  cuenta_id?: string | null;
}

export type OpcionEstado = 'por_contactar' | 'esperando' | 'interesa' | 'descartado';

export interface ProjectOption {
  id: string;
  project_id: string;
  numero: number;
  titulo: string;
  resumen: string | null;
  precio: string | null;
  url: string | null;
  telefono: string | null;
  contacto_nombre: string | null;
  fuente: 'busqueda' | 'foto' | 'manual';
  estado: OpcionEstado;
  incoming_message_id: string | null;
  respondio_at: string | null;
  // Migración 0009: disponibilidad que confirma el broker
  disponible?: Disponible;
  disponible_sugerido?: 'si' | 'no' | null;
  ultima_respuesta?: string | null;
  task_id?: string | null;
}

export interface ProjectDetail {
  project: Project;
  opciones: ProjectOption[];
  /** Tareas del proyecto: abiertas (Hoy, Backlog y Esperando) y las últimas hechas */
  tasks: DashTask[];
  cuentas?: Cuenta[];
}

export type DashTask = Task & {
  focus_minutos_total: number;
  contacto_respondio_at: string | null;
  ultimo_recordatorio_at: string | null;
  completada_at: string | null;
  created_at: string;
  origen?: string;
  notas?: string | null;
  cuenta_id?: string | null;
  etapa?: Etapa;
  wa_linea?: Linea;
};

export interface HistoryScan {
  id: string;
  estado: 'en_curso' | 'terminado' | 'error';
  chats_revisados: number;
  chats_con_pendientes: number;
  pendientes_creados: number;
  error: string | null;
  iniciado_at: string;
  terminado_at: string | null;
}

export type InboxItem = IncomingMessage & {
  motivo_ia: string | null;
  idioma: string | null;
  recibido_at: string;
  error_detalle: string | null;
};

export interface DashboardData {
  settings: UserSettings;
  projects: Project[];
  tasks: DashTask[];
  inbox: InboxItem[];
  /** Cuántas tareas hechas tiene cada proyecto (para la barra de avance) */
  hechasPorProyecto: Record<string, number>;
  cuentas: Cuenta[];
  /** Espacios de todos los proyectos (menos los descartados), para los resúmenes de cada cuenta */
  opciones: ProjectOption[];
}

/** Cambios de una tarea desde la matriz o la tabla del proyecto */
export interface TaskPatch {
  project_id?: string | null;
  cuadrante?: Cuadrante;
  fecha_limite?: string | null;
  etapa?: Etapa;
  /** 'backlog' = por hacer · 'esperando' = depende de otra persona. Para Musts y Hecha usa promoteTask / completeTask. */
  estado?: 'backlog' | 'esperando';
}

export interface CaptureOptions { projectId?: string | null; brainDrop?: boolean }

export type InboxAction =
  | { action: 'approve'; incomingId: string }
  | { action: 'edit'; incomingId: string; text: string }
  | { action: 'discard'; incomingId: string }
  | { action: 'convert'; incomingId: string; task?: { tipo: 'accion_propia' | 'seguimiento'; titulo: string; primer_paso: string } };

export type SettingsPatch = Partial<Pick<UserSettings,
  'display_name' | 'timezone' | 'morning_briefing_time' | 'briefing_activo' | 'tono_respuestas' | 'firma'
  | 'focus_minutos_default' | 'wa_provider' | 'wa_instance_name' | 'aprobar_por_whatsapp' | 'detectar_promesas'
  | 'modo_baja_energia' | 'modo_baja_energia_fecha' | 'wa_empresa_instance'>>;

/** Plantilla de preguntas para contactos nuevos (ej. "Local") */
export interface Template { id: string; nombre: string; preguntas: string[] }

/** Todo lo que la interfaz puede hacer. Hay una versión real (Supabase) y una demo. */
export interface DashboardApi {
  load(): Promise<DashboardData>;
  subscribe(onChange: () => void): () => void;
  completeTask(id: string): Promise<void>;
  postponeTask(id: string): Promise<void>;
  /** Devuelve el lugar asignado o null si Hoy ya tiene 3 */
  promoteTask(id: string): Promise<number | null>;
  discardTask(id: string): Promise<void>;
  addFocusMinutes(id: string, minutes: number): Promise<void>;
  closeFollowup(id: string): Promise<void>;
  remind(taskId: string, text: string): Promise<void>;
  inbox(action: InboxAction): Promise<void>;
  /** image: data URL (jpeg) ya reducida en el navegador */
  capture(text: string, image?: string, opts?: CaptureOptions): Promise<string>;
  updateTask(id: string, patch: TaskPatch): Promise<void>;
  updateSettings(patch: SettingsPatch): Promise<void>;
  createProject(nombre: string, color: string, area?: Area, cuentaId?: string | null): Promise<string>;
  updateProject(id: string, patch: Partial<Pick<Project, 'nombre' | 'color' | 'archivado' | 'area' | 'importancia' | 'cuenta_id'>>): Promise<void>;
  createCuenta(nombre: string): Promise<string>;
  updateCuenta(id: string, patch: Partial<Pick<Cuenta, 'nombre' | 'color' | 'archivado' | 'notas'>>): Promise<void>;
  addCuentaTask(cuentaId: string, titulo: string): Promise<void>;
  setOptionDisponible(id: string, disponible: Disponible): Promise<void>;
  getQr(): Promise<{ qrBase64: string } | { connected: true }>;
  /** Consulta el estado real de WhatsApp en el puente y lo guarda */
  syncWhatsApp(linea?: Linea): Promise<{ estado: UserSettings['wa_estado']; motivo: string | null }>;
  getQrLinea(linea: Linea): Promise<{ qrBase64: string } | { connected: true }>;
  /** Guarda la dirección del puente de la empresa y prepara su sesión */
  conectarEmpresa(url: string): Promise<void>;
  /** Revisa el historial de WhatsApp (últimos 30 días) y crea pendientes no urgentes */
  scanHistory(): Promise<{ chatsRevisados: number; pendientesCreados: number }>;
  lastHistoryScan(): Promise<HistoryScan | null>;
  // Proyectos desde un mensaje
  createProjectFromText(texto: string, buscar: boolean, cuentaId?: string | null): Promise<{ projectId: string; mensaje: string }>;
  loadProject(id: string): Promise<ProjectDetail>;
  searchProject(id: string): Promise<string>;
  contactProjectOptions(id: string, numeros: number[]): Promise<string>;
  setOptionState(id: string, estado: OpcionEstado): Promise<void>;
  addProjectStep(projectId: string, titulo: string, etapa?: Etapa): Promise<void>;
  listTemplates(): Promise<Template[]>;
  saveTemplate(t: { id?: string; nombre: string; preguntas: string[] }): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
  signOut(): Promise<void>;
}

export class ApiError extends Error {}
