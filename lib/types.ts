export type WaProviderName = 'evolution' | 'waha';
export type TaskTipo = 'accion_propia' | 'seguimiento' | 'backlog';
export type TaskEstado = 'backlog' | 'hoy' | 'esperando' | 'hecha' | 'descartada';
export type Urgencia = 'baja' | 'media' | 'alta';
/** Por qué WhatsApp: el personal (notas) o el de la empresa (brokers). Migración 0009. */
export type Linea = 'personal' | 'empresa';

export interface UserSettings {
  user_id: string;
  /** Migración 0007: "búscalo" se aplica a la nota anterior */
  ultima_nota_texto?: string | null;
  ultima_nota_message_id?: string | null;
  ultima_nota_at?: string | null;
  ultimo_proyecto_id?: string | null;
  ultima_tarea_id?: string | null;
  display_name: string | null;
  timezone: string;
  morning_briefing_time: string;
  briefing_activo: boolean;
  ultimo_briefing_fecha: string | null;
  tono_respuestas: string;
  firma: string | null;
  idioma_base: string;
  modo_baja_energia: boolean;
  modo_baja_energia_fecha: string | null;
  focus_minutos_default: number;
  wa_provider: WaProviderName;
  wa_instance_name: string | null;
  wa_own_jid: string | null;
  wa_own_lid: string | null;
  wa_estado: 'desconectado' | 'esperando_qr' | 'conectado';
  // Migración 0009: WhatsApp de la empresa (segundo servicio WAHA)
  wa_empresa_instance?: string | null;
  /** Dirección del segundo puente WAHA (https://xxxx.up.railway.app), guardada desde Ajustes */
  wa_empresa_url?: string | null;
  wa_empresa_estado?: 'desconectado' | 'esperando_qr' | 'conectado';
  wa_empresa_own_jid?: string | null;
  wa_empresa_own_lid?: string | null;
  aprobar_por_whatsapp: boolean;
  detectar_promesas: boolean;
}

export interface Task {
  id: string;
  user_id: string;
  project_id: string | null;
  tipo: TaskTipo;
  estado: TaskEstado;
  titulo: string;
  primer_paso: string | null;
  urgencia: Urgencia;
  fecha_limite: string | null;
  es_micro: boolean;
  hoy_fecha: string | null;
  hoy_slot: number | null;
  contacto_nombre: string | null;
  contacto_jid: string | null;
  esperando_desde: string | null;
  recordatorio_borrador: string | null;
  recordatorios_enviados: number;
  veces_pospuesta: number;
  /** Migración 0008: matriz urgente/importante */
  cuadrante?: Cuadrante | null;
}

/** ui = urgente e importante · in = importante, poco urgente · un = urgente, poco importante · nn = ninguno */
export type Cuadrante = 'ui' | 'in' | 'un' | 'nn';

export interface IncomingMessage {
  id: string;
  user_id: string;
  provider: WaProviderName;
  wa_message_id: string;
  chat_jid: string;
  sender_jid: string;
  sender_nombre: string | null;
  texto_original: string | null;
  transcripcion: string | null;
  borrador: string | null;
  texto_final: string | null;
  estado: 'pendiente' | 'enviado' | 'descartado' | 'convertido' | 'ignorado' | 'error';
  prioridad: 'normal' | 'alta';
  codigo_wa: string | null;
  sugerencia_tarea: { tipo: 'accion_propia' | 'seguimiento'; titulo: string; primer_paso: string } | null;
  motivo_ia?: string | null;
  /** 'contacto_nuevo' = primer mensaje a un número nuevo (migración 0006) */
  tipo_buzon?: 'respuesta' | 'contacto_nuevo';
  plantilla_preguntas?: string[] | null;
  project_opcion_id?: string | null;
  wa_linea?: Linea;
}

/** Contexto de una usuaria durante el procesamiento de un evento. */
export interface UserCtx {
  userId: string;
  settings: UserSettings;
  /** Fecha local de la usuaria (YYYY-MM-DD) */
  today: string;
  /** WhatsApp por el que llegó el evento que se está procesando (por defecto, el personal) */
  linea?: Linea;
}
