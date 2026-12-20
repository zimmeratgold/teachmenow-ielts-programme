export interface UserSession {
  userId: string;
  institutionId: string;
  email: string;
  fullName: string;
  role: "institution_admin" | "coordinator" | "learner";
  learnerId?: string | null;
}

export interface InstitutionInfo {
  id: string;
  name: string;
  slug: string;
  org_type: string;
  country: string;
  contact_email: string;
  seat_limit: number;
  join_code: string;
  teachmenow_org_id: string | null;
  sync_status: string;
}

export interface MockScore {
  takenAt: string;
  listening?: string;
  reading?: string;
  writing?: string;
  speaking?: string;
  overallEstimate?: string;
  focusSkill?: string;
  feedback?: string;
}

export interface LearnerRecord {
  id: string;
  institution_id: string;
  user_id: string | null;
  full_name: string;
  email: string;
  student_ref: string;
  cohort: string;
  cefr_level: string;
  target_band: string;
  pathway: "bridge_to_academic" | "academic_animation" | "academic_text";
  assigned_courses: string[];
  status: "pending_sync" | "active" | "paused" | "completed";
  teachmenow_user_id: string | null;
  teachmenow_enrolment_id: string | null;
  last_synced_at: string | null;
  lessons_completed: number;
  total_lessons: number;
  progress_pct: number;
  current_unit: string;
  mock_a: MockScore | null;
  mock_b: MockScore | null;
  notes: string;
  invite_code: string;
  invite_email_status?: string | null;
  invite_email_error?: string | null;
  created_at: string;
}

export interface TutorRecord {
  id: string;
  full_name: string;
  email: string;
  invite_code: string;
  status: string;
  user_id: string | null;
  teachmenow_user_id: string | null;
  invite_email_status: string | null;
  invite_email_error: string | null;
  created_at: string;
}

export interface ConversationItem {
  id: string;
  institution_id: string;
  learner_id: string | null;
  learner_name?: string | null;
  kind: "mentor_thread" | "speaking_room" | "tutor_sync";
  title: string;
  topic_tag: string;
  ielts_part: string;
  prompt_text: string;
  status: string;
  message_count: number;
  last_message_at: string;
  last_summarised_at: string | null;
  latest_summary?: string | null;
  latest_summary_at?: string | null;
}

export interface ConversationMessage {
  id: string;
  conversation_id: string;
  sender_user_id: string | null;
  sender_name: string;
  sender_role: "institution_admin" | "coordinator" | "learner" | "teachmenow_tutor" | "system";
  input_mode: "text" | "voice_transcript" | "webhook";
  body: string;
  word_count: number;
  created_at: string;
}

export interface ConversationSummary {
  id: string;
  conversation_id: string;
  message_count_covered: number;
  summary_text: string;
  key_topics: string[];
  strengths: string[];
  repair_priorities: string[];
  recommended_lessons: string[];
  action_items: string[];
  model_used: string;
  synced_to_teachmenow: number;
  synced_at: string | null;
  created_at: string;
}

export interface SyncEvent {
  id: string;
  institution_id: string;
  learner_id: string | null;
  learner_name?: string | null;
  direction: "outbound" | "inbound";
  event_type: string;
  endpoint: string;
  external_event_id: string | null;
  status: "delivered" | "simulated" | "received" | "failed";
  http_status: number | null;
  signature_verified: number;
  payload: Record<string, unknown>;
  response: Record<string, unknown> | null;
  error_message: string | null;
  created_at: string;
}

export interface ProgrammeCourse {
  id: string;
  slug: string;
  title: string;
  levelRange: string;
  targetBand: string;
  format: string;
  lessonCount: number;
  summary: string;
  units: string[];
}

export interface SpeakingTemplate {
  title: string;
  topicTag: string;
  ieltsPart: string;
  promptText: string;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
