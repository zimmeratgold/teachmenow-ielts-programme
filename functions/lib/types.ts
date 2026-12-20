export interface AiBinding {
  run(
    model: string,
    input: {
      messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
      max_tokens?: number;
      temperature?: number;
    }
  ): Promise<{ response?: string } | Record<string, unknown>>;
}

export interface Env {
  DB: D1Database;
  AI?: AiBinding;
  ASSETS?: Fetcher;
  APP_NAME?: string;
  TEACHMENOW_PUBLIC_URL?: string;
  TEACHMENOW_MODE?: "sandbox" | "live";
  TEACHMENOW_API_BASE_URL?: string;
  TEACHMENOW_API_KEY?: string;
  TEACHMENOW_WEBHOOK_SECRET?: string;
  SESSION_SECRET?: string;
  SUMMARY_MODEL?: string;
  OPENAI_API_KEY?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  SITE_URL?: string;
}

export type UserRole = "institution_admin" | "coordinator" | "learner";

export interface SessionPayload {
  userId: string;
  institutionId: string;
  email: string;
  fullName: string;
  role: UserRole;
  learnerId?: string | null;
  exp: number;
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

export interface SummaryResult {
  summaryText: string;
  keyTopics: string[];
  strengths: string[];
  repairPriorities: string[];
  recommendedLessons: string[];
  actionItems: string[];
  modelUsed: string;
}
