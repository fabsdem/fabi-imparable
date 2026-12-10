import type { IncomingMessage, Task, UserSettings } from '@/lib/types';

export interface Project {
  id: string;
  nombre: string;
  color: string;
  archivado: boolean;
  orden: number;
}

export type DashTask = Task & {
  focus_minutos_total: number;
  contacto_respondio_at: string | null;
  ultimo_recordatorio_at: string | null;
  completada_at: string | null;
  created_at: string;
  origen?: string;
  notas?: string | null;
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
}

export type InboxAction =
  | { action: 'approve'; incomingId: string }
  | { action: 'edit'; incomingId: string; text: string }
  | { action: 'discard'; incomingId: string }
  | { action: 'convert'; incomingId: string; task?: { tipo: 'accion_propia' | 'seguimiento'; titulo: string; primer_paso: string } };

export type SettingsPatch = Partial<Pick<UserSettings,
  'display_name' | 'timezone' | 'morning_briefing_time' | 'briefing_activo' | 'tono_respuestas' | 'firma'
  | 'focus_minutos_default' | 'wa_provider' | 'wa_instance_name' | 'aprobar_por_whatsapp' | 'detectar_promesas'
  | 'modo_baja_energia' | 'modo_baja_energia_fecha'>>;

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
  capture(text: string, image?: string): Promise<string>;
  updateSettings(patch: SettingsPatch): Promise<void>;
  createProject(nombre: string, color: string): Promise<void>;
  updateProject(id: string, patch: Partial<Pick<Project, 'nombre' | 'color' | 'archivado'>>): Promise<void>;
  getQr(): Promise<{ qrBase64: string } | { connected: true }>;
  /** Consulta el estado real de WhatsApp en el puente y lo guarda */
  syncWhatsApp(): Promise<{ estado: UserSettings['wa_estado']; motivo: string | null }>;
  /** Revisa el historial de WhatsApp (últimos 30 días) y crea pendientes no urgentes */
  scanHistory(): Promise<{ chatsRevisados: number; pendientesCreados: number }>;
  lastHistoryScan(): Promise<HistoryScan | null>;
  listTemplates(): Promise<Template[]>;
  saveTemplate(t: { id?: string; nombre: string; preguntas: string[] }): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
  signOut(): Promise<void>;
}

export class ApiError extends Error {}
