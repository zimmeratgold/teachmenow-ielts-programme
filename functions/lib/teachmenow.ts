import { generateId, getWebhookSecret, signHmacHex, verifyHmacHex } from "./crypto";
import type { Env, MockScore } from "./types";

export interface OutboundCallParams {
  env: Env;
  institutionId: string;
  learnerId?: string | null;
  eventType: string;
  endpoint: string;
  method?: "POST" | "GET" | "PUT";
  payload: Record<string, unknown>;
  sandboxResponseBuilder: () => Record<string, unknown>;
}

export interface OutboundCallResult {
  eventId: string;
  mode: "live" | "sandbox";
  status: "delivered" | "simulated" | "failed";
  httpStatus: number;
  response: Record<string, unknown>;
  errorMessage?: string;
}

export async function sendToTeachMeNow(params: OutboundCallParams): Promise<OutboundCallResult> {
  const {
    env,
    institutionId,
    learnerId = null,
    eventType,
    endpoint,
    method = "POST",
    payload,
    sandboxResponseBuilder,
  } = params;

  const now = new Date().toISOString();
  const eventId = generateId("evt");
  const mode = env.TEACHMENOW_MODE === "live" && env.TEACHMENOW_API_BASE_URL ? "live" : "sandbox";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const bodyStr = JSON.stringify(payload);
  const secret = getWebhookSecret(env.TEACHMENOW_WEBHOOK_SECRET);
  const signature = await signHmacHex(secret, `${timestamp}.${bodyStr}`);

  let status: "delivered" | "simulated" | "failed" = "simulated";
  let httpStatus = 200;
  let responseObj: Record<string, unknown> = {};
  let errorMessage: string | undefined;

  if (mode === "live") {
    const baseUrl = (env.TEACHMENOW_API_BASE_URL || "https://teachmenow.ai/api/v1").replace(/\/+$/, "");
    const targetUrl = `${baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-TMN-Event-Id": eventId,
        "X-TMN-Event-Type": eventType,
        "X-TMN-Timestamp": timestamp,
        "X-TMN-Signature": `sha256=${signature}`,
      };
      if (env.TEACHMENOW_API_KEY) {
        headers["Authorization"] = `Bearer ${env.TEACHMENOW_API_KEY}`;
      }

      const res = await fetch(targetUrl, {
        method,
        headers,
        body: method === "GET" ? undefined : bodyStr,
      });

      httpStatus = res.status;
      const text = await res.text();
      try {
        responseObj = text ? (JSON.parse(text) as Record<string, unknown>) : { ok: res.ok };
      } catch {
        responseObj = { raw: text.slice(0, 500) };
      }

      if (res.ok) {
        status = "delivered";
      } else {
        status = "failed";
        errorMessage = `teachmenow.ai returned HTTP ${res.status}`;
      }
    } catch (err) {
      status = "failed";
      httpStatus = 502;
      errorMessage = err instanceof Error ? err.message : "Network error contacting teachmenow.ai";
      responseObj = { error: errorMessage };
    }
  } else {
    status = "simulated";
    httpStatus = 200;
    responseObj = {
      sandbox: true,
      note: "Simulated teachmenow.ai response (set TEACHMENOW_MODE=live and secrets in Cloudflare to call live API)",
      signatureHeaderSent: `sha256=${signature.slice(0, 16)}...`,
      ...sandboxResponseBuilder(),
    };
  }

  await env.DB.prepare(
    `INSERT INTO sync_events (
      id, institution_id, learner_id, direction, event_type, endpoint,
      external_event_id, status, http_status, signature_verified,
      payload_json, response_json, error_message, created_at
    ) VALUES (?, ?, ?, 'outbound', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
  )
    .bind(
      eventId,
      institutionId,
      learnerId,
      eventType,
      endpoint,
      eventId,
      status,
      httpStatus,
      bodyStr,
      JSON.stringify(responseObj),
      errorMessage ?? null,
      now
    )
    .run();

  return {
    eventId,
    mode,
    status,
    httpStatus,
    response: responseObj,
    errorMessage,
  };
}

export interface InboundWebhookPayload {
  eventId?: string;
  eventType:
    | "enrolment.confirmed"
    | "lesson.completed"
    | "mock.completed"
    | "tutor.session_summary"
    | "learner.alert";
  institutionId?: string;
  teachmenowOrgId?: string;
  learnerId?: string;
  learnerEmail?: string;
  teachmenowUserId?: string;
  data: Record<string, unknown>;
}

export async function processInboundWebhook(args: {
  env: Env;
  rawBody: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  allowUnsignedInSandbox?: boolean;
}): Promise<{ ok: boolean; status: number; result: Record<string, unknown> }> {
  const { env, rawBody, signatureHeader, timestampHeader, allowUnsignedInSandbox = false } = args;
  const secret = getWebhookSecret(env.TEACHMENOW_WEBHOOK_SECRET);
  const now = new Date().toISOString();

  let signatureVerified = false;
  if (signatureHeader) {
    const signedPayload = timestampHeader ? `${timestampHeader}.${rawBody}` : rawBody;
    signatureVerified =
      (await verifyHmacHex(secret, signedPayload, signatureHeader)) ||
      (await verifyHmacHex(secret, rawBody, signatureHeader));
  }

  if (!signatureVerified && !allowUnsignedInSandbox) {
    return {
      ok: false,
      status: 401,
      result: {
        error: "Invalid or missing X-TMN-Signature header",
        hint: "Sign `${timestamp}.${rawBody}` with HMAC-SHA256 using TEACHMENOW_WEBHOOK_SECRET.",
      },
    };
  }

  let payload: InboundWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as InboundWebhookPayload;
  } catch {
    return { ok: false, status: 400, result: { error: "Invalid JSON payload" } };
  }

  if (!payload.eventType || !payload.data) {
    return { ok: false, status: 400, result: { error: "eventType and data are required" } };
  }

  const externalEventId = payload.eventId || generateId("tmn_in");

  // Idempotency check
  const existingEvt = await env.DB.prepare(
    "SELECT id FROM sync_events WHERE external_event_id = ?"
  )
    .bind(externalEventId)
    .first<{ id: string }>();

  if (existingEvt) {
    return {
      ok: true,
      status: 200,
      result: { duplicate: true, eventId: existingEvt.id, message: "Event already processed" },
    };
  }

  // Locate institution & learner
  let learnerRow: {
    id: string;
    institution_id: string;
    full_name: string;
    email: string;
    lessons_completed: number;
    total_lessons: number;
    teachmenow_user_id: string | null;
  } | null = null;

  if (payload.learnerId) {
    learnerRow = await env.DB.prepare(
      "SELECT id, institution_id, full_name, email, lessons_completed, total_lessons, teachmenow_user_id FROM learners WHERE id = ?"
    )
      .bind(payload.learnerId)
      .first();
  } else if (payload.teachmenowUserId) {
    learnerRow = await env.DB.prepare(
      "SELECT id, institution_id, full_name, email, lessons_completed, total_lessons, teachmenow_user_id FROM learners WHERE teachmenow_user_id = ?"
    )
      .bind(payload.teachmenowUserId)
      .first();
  } else if (payload.learnerEmail) {
    learnerRow = await env.DB.prepare(
      "SELECT id, institution_id, full_name, email, lessons_completed, total_lessons, teachmenow_user_id FROM learners WHERE LOWER(email) = LOWER(?)"
    )
      .bind(payload.learnerEmail)
      .first();
  }

  let institutionId = learnerRow?.institution_id || payload.institutionId || null;
  if (!institutionId && payload.teachmenowOrgId) {
    const inst = await env.DB.prepare("SELECT id FROM institutions WHERE teachmenow_org_id = ?")
      .bind(payload.teachmenowOrgId)
      .first<{ id: string }>();
    institutionId = inst?.id ?? null;
  }

  if (!institutionId) {
    return {
      ok: false,
      status: 404,
      result: { error: "Could not resolve target institution or learner from webhook payload" },
    };
  }

  const actionsTaken: string[] = [];

  if (learnerRow) {
    switch (payload.eventType) {
      case "enrolment.confirmed": {
        const tmnUserId = String(payload.data.teachmenowUserId || payload.teachmenowUserId || generateId("tmn_u"));
        const tmnEnrolId = String(payload.data.teachmenowEnrolmentId || generateId("tmn_enr"));
        await env.DB.prepare(
          `UPDATE learners
           SET status = 'active', teachmenow_user_id = ?, teachmenow_enrolment_id = ?, last_synced_at = ?, updated_at = ?
           WHERE id = ?`
        )
          .bind(tmnUserId, tmnEnrolId, now, now, learnerRow.id)
          .run();
        actionsTaken.push(`Activated learner ${learnerRow.full_name} (${tmnUserId})`);
        break;
      }

      case "lesson.completed": {
        const newCompleted =
          typeof payload.data.lessonsCompleted === "number"
            ? payload.data.lessonsCompleted
            : learnerRow.lessons_completed + 1;
        const pct = Math.min(100, Math.round((newCompleted / Math.max(1, learnerRow.total_lessons)) * 100));
        const unit = String(payload.data.unitTitle || payload.data.lessonTitle || "IELTS Academic Study");
        await env.DB.prepare(
          `UPDATE learners
           SET status = CASE WHEN status = 'pending_sync' THEN 'active' ELSE status END,
               lessons_completed = ?, progress_pct = ?, current_unit = ?, last_synced_at = ?, updated_at = ?
           WHERE id = ?`
        )
          .bind(newCompleted, pct, unit, now, now, learnerRow.id)
          .run();
        actionsTaken.push(`Updated progress to ${newCompleted}/${learnerRow.total_lessons} (${pct}%) — ${unit}`);
        break;
      }

      case "mock.completed": {
        const paper = String(payload.data.paper || "mock_a").toLowerCase();
        const mockData: MockScore = {
          takenAt: String(payload.data.takenAt || now),
          listening: payload.data.listening ? String(payload.data.listening) : undefined,
          reading: payload.data.reading ? String(payload.data.reading) : undefined,
          writing: payload.data.writing ? String(payload.data.writing) : undefined,
          speaking: payload.data.speaking ? String(payload.data.speaking) : undefined,
          overallEstimate: payload.data.overallEstimate ? String(payload.data.overallEstimate) : undefined,
          focusSkill: payload.data.focusSkill ? String(payload.data.focusSkill) : undefined,
          feedback: payload.data.feedback ? String(payload.data.feedback) : undefined,
        };
        const col = paper.includes("b") ? "mock_b_json" : "mock_a_json";
        await env.DB.prepare(
          `UPDATE learners SET ${col} = ?, last_synced_at = ?, updated_at = ? WHERE id = ?`
        )
          .bind(JSON.stringify(mockData), now, now, learnerRow.id)
          .run();
        actionsTaken.push(`Recorded ${paper.toUpperCase()} score snapshot (${mockData.overallEstimate || "details saved"})`);
        break;
      }

      case "tutor.session_summary": {
        const convId = generateId("conv");
        const lessonTitle = String(payload.data.lessonTitle || "TeachMeNow AI Tutor Session");
        const summaryText = String(
          payload.data.summary ||
            "Learner completed a Socratic tutoring session on teachmenow.ai."
        );
        const transcriptExcerpt = String(
          payload.data.transcriptExcerpt ||
            `Synced summary from teachmenow.ai for ${lessonTitle}: ${summaryText}`
        );

        await env.DB.prepare(
          `INSERT INTO conversations (
            id, institution_id, learner_id, kind, title, topic_tag, ielts_part,
            prompt_text, status, message_count, last_message_at, last_summarised_at, created_at
          ) VALUES (?, ?, ?, 'tutor_sync', ?, ?, 'teachmenow.ai Sync', ?, 'open', 1, ?, ?, ?)`
        )
          .bind(
            convId,
            institutionId,
            learnerRow.id,
            `AI Tutor Sync: ${lessonTitle}`,
            String(payload.data.skill || "AI Tutor"),
            `Inbound session summary received from teachmenow.ai`,
            now,
            now,
            now
          )
          .run();

        await env.DB.prepare(
          `INSERT INTO conversation_messages (
            id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
          ) VALUES (?, ?, NULL, 'TeachMeNow AI Tutor', 'teachmenow_tutor', 'webhook', ?, ?, ?)`
        )
          .bind(
            generateId("msg"),
            convId,
            transcriptExcerpt,
            transcriptExcerpt.trim().split(/\s+/).length,
            now
          )
          .run();

        await env.DB.prepare(
          `INSERT INTO conversation_summaries (
            id, conversation_id, message_count_covered, summary_text,
            key_topics_json, strengths_json, repair_priorities_json,
            recommended_lessons_json, action_items_json, model_used,
            synced_to_teachmenow, synced_at, created_at
          ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, 'teachmenow.ai-inbound', 1, ?, ?)`
        )
          .bind(
            generateId("sum"),
            convId,
            summaryText,
            JSON.stringify(Array.isArray(payload.data.keyTopics) ? payload.data.keyTopics : [lessonTitle]),
            JSON.stringify(Array.isArray(payload.data.strengths) ? payload.data.strengths : ["Active Socratic engagement"]),
            JSON.stringify(Array.isArray(payload.data.repairPriorities) ? payload.data.repairPriorities : []),
            JSON.stringify(Array.isArray(payload.data.recommendedLessons) ? payload.data.recommendedLessons : []),
            JSON.stringify(Array.isArray(payload.data.actionItems) ? payload.data.actionItems : []),
            now,
            now
          )
          .run();

        actionsTaken.push(`Logged teachmenow.ai AI tutor summary into conversation ${convId}`);
        break;
      }

      case "learner.alert": {
        const alertMsg = String(
          payload.data.message || "Learner may benefit from a coordinator check-in."
        );
        // Find or create mentor thread for this learner
        let thread = await env.DB.prepare(
          "SELECT id, message_count FROM conversations WHERE institution_id = ? AND learner_id = ? AND kind = 'mentor_thread' ORDER BY created_at DESC LIMIT 1"
        )
          .bind(institutionId, learnerRow.id)
          .first<{ id: string; message_count: number }>();

        let threadId = thread?.id;
        if (!threadId) {
          threadId = generateId("conv");
          await env.DB.prepare(
            `INSERT INTO conversations (
              id, institution_id, learner_id, kind, title, topic_tag, ielts_part,
              prompt_text, status, message_count, last_message_at, created_at
            ) VALUES (?, ?, ?, 'mentor_thread', ?, 'Support Check-in', 'Mentor Check-in', 'Direct programme support thread', 'open', 0, ?, ?)`
          )
            .bind(threadId, institutionId, learnerRow.id, `Mentor Support: ${learnerRow.full_name}`, now, now)
            .run();
        }

        await env.DB.prepare(
          `INSERT INTO conversation_messages (
            id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
          ) VALUES (?, ?, NULL, 'TeachMeNow Platform Alert', 'system', 'webhook', ?, ?, ?)`
        )
          .bind(
            generateId("msg"),
            threadId,
            `[teachmenow.ai alert] ${alertMsg}`,
            alertMsg.trim().split(/\s+/).length,
            now
          )
          .run();

        await env.DB.prepare(
          "UPDATE conversations SET message_count = message_count + 1, last_message_at = ? WHERE id = ?"
        )
          .bind(now, threadId)
          .run();

        actionsTaken.push(`Posted platform alert to mentor thread ${threadId}`);
        break;
      }
    }
  }

  const logId = generateId("evt");
  const responseObj = {
    accepted: true,
    eventType: payload.eventType,
    actionsTaken,
  };

  await env.DB.prepare(
    `INSERT INTO sync_events (
      id, institution_id, learner_id, direction, event_type, endpoint,
      external_event_id, status, http_status, signature_verified,
      payload_json, response_json, created_at
    ) VALUES (?, ?, ?, 'inbound', ?, '/api/webhooks/teachmenow', ?, 'received', 200, ?, ?, ?, ?)`
  )
    .bind(
      logId,
      institutionId,
      learnerRow?.id ?? null,
      payload.eventType,
      externalEventId,
      signatureVerified ? 1 : 0,
      rawBody,
      JSON.stringify(responseObj),
      now
    )
    .run();

  return { ok: true, status: 200, result: { eventId: logId, ...responseObj } };
}
