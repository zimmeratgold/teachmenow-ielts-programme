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

export const TEACHMENOW_API_ORIGIN = "http://ec2-16-61-48-69.eu-west-2.compute.amazonaws.com:8500";
export const IELTS_DASHBOARD_URL = "https://ielts.e-teach.uk";

const API_KEY_HELP =
  "Set the Cloudflare secret TEACHMENOW_API_KEY to the admin API key from teachmenow.ai (signed-in admin, API key). Live calls send it as the X-API-Key header. Without it, the lessons API answers 403 Admin privileges required.";

export const IELTS_CLASS_NAME = "IELTS With Us";
export const IELTS_LINKED_COURSE_TITLES = [
  "IELTS Academic (tests)",
  "IELTS With Us (Text)",
  "IELTS With Us (Video)",
] as const;

export function pickLinkedCourseIds(
  courses: Array<{ id?: unknown; title?: unknown }>
): { ids: number[]; missing: string[] } {
  const ids: number[] = [];
  const missing: string[] = [];
  for (const title of IELTS_LINKED_COURSE_TITLES) {
    const exact = courses.find((course) => String(course.title || "") === title);
    const loose = courses.find(
      (course) => String(course.title || "").trim().toLowerCase() === title.toLowerCase()
    );
    const match = exact || loose;
    const id = Number(match?.id);
    if (match && Number.isInteger(id) && id > 0) ids.push(id);
    else missing.push(title);
  }
  return { ids, missing };
}

/** The public site and api.teachmenow.ai are not this portal's lessons API. Live calls use the EC2 server. */
export function resolveTeachMeNowApiBase(configured?: string): string {
  const base = (configured || "").trim().replace(/\/+$/, "");
  const pointsAtOldHost =
    !base ||
    base === "https://teachmenow.ai" ||
    base === "http://teachmenow.ai" ||
    base === "https://api.teachmenow.ai" ||
    base === "http://api.teachmenow.ai" ||
    base === "https://teachmenow.ai/api" ||
    base.startsWith("https://teachmenow.ai/api/") ||
    base.startsWith("http://teachmenow.ai/api/");
  return pointsAtOldHost ? TEACHMENOW_API_ORIGIN : base;
}

export function extractLessonProgress(data: unknown): {
  lessonsCompleted: number;
  totalLessons: number;
  currentUnit: string;
} | null {
  const courses: Array<{ lessons_completed: number; lesson_count: number; title?: string }> = [];
  const completedTitles: string[] = [];
  const nextTitles: string[] = [];

  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const row = node as Record<string, unknown>;
    if (typeof row.lessons_completed === "number" && typeof row.lesson_count === "number") {
      courses.push({
        lessons_completed: row.lessons_completed,
        lesson_count: row.lesson_count,
        title: typeof row.title === "string" ? row.title : typeof row.name === "string" ? row.name : undefined,
      });
    }
    const title = [row.lesson_title, row.lessonTitle, row.title, row.name].find((value) => typeof value === "string") as
      | string
      | undefined;
    const completed =
      typeof row.completed_at === "string" ||
      row.has_user_completed === true ||
      row.status === "completed" ||
      row.status === "COMPLETED";
    const unfinished =
      row.has_user_completed === false ||
      row.status === "not-started" ||
      row.status === "in-progress" ||
      row.status === "IN_PROGRESS";
    if (title && completed) completedTitles.push(title);
    if (title && unfinished && !completed) nextTitles.push(title);
    for (const value of Object.values(row)) visit(value);
  };

  visit(data);

  if (courses.length > 0) {
    const lessonsCompleted = courses.reduce((sum, course) => sum + course.lessons_completed, 0);
    const totalLessons = courses.reduce((sum, course) => sum + course.lesson_count, 0);
    const current = courses.find((course) => course.lessons_completed < course.lesson_count);
    return {
      lessonsCompleted,
      totalLessons: Math.max(totalLessons, lessonsCompleted),
      currentUnit: nextTitles[0] || current?.title || completedTitles.at(-1) || "IELTS lessons",
    };
  }

  if (completedTitles.length > 0 || nextTitles.length > 0) {
    return {
      lessonsCompleted: completedTitles.length,
      totalLessons: completedTitles.length + nextTitles.length,
      currentUnit: nextTitles[0] || completedTitles.at(-1) || "IELTS lessons",
    };
  }

  return null;
}

function findNumericUserId(node: unknown, email: string): string | null {
  const wanted = email.trim().toLowerCase();
  let found: string | null = null;
  const visit = (value: unknown) => {
    if (found || !value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const row = value as Record<string, unknown>;
    const rowEmail = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
    const rawId = row.user_id ?? row.userId ?? row.id;
    if (rowEmail === wanted && (typeof rawId === "number" || (typeof rawId === "string" && /^\d+$/.test(rawId)))) {
      found = String(rawId);
      return;
    }
    for (const child of Object.values(row)) visit(child);
  };
  visit(node);
  return found;
}

function liveRequestFor(params: {
  eventType: string;
  endpoint: string;
  method: "POST" | "GET" | "PUT";
  payload: Record<string, unknown>;
}): { method: "POST" | "GET" | "PUT"; endpoint: string; body: Record<string, unknown> | null; error?: string; localResponse?: Record<string, unknown> } {
  const { eventType, payload } = params;
  if (eventType === "institution.sync") {
    const name = String(payload.name || "").trim();
    if (!name) return { method: "POST", endpoint: "/admin/organisations", body: null, error: "Institution name is required." };
    return {
      method: "POST",
      endpoint: "/admin/organisations",
      body: { name, allow_public_courses: false },
    };
  }

  if (eventType === "enrolment.create" || eventType === "enrolment.sync") {
    const orgId = String(payload.teachmenowOrgId || "");
    const email = String(payload.email || "").trim();
    if (!/^\d+$/.test(orgId)) {
      return {
        method: "POST",
        endpoint: "/organisations/{organisation_id}/users",
        body: null,
        error:
          "This charity has no numeric teachmenow organisation id yet. Register it again after TEACHMENOW_API_KEY is set, so the lessons API can create the organisation.",
      };
    }
    if (!email) return { method: "POST", endpoint: `/organisations/${orgId}/users`, body: null, error: "Learner email is required." };
    return {
      method: "POST",
      endpoint: `/organisations/${orgId}/users`,
      body: { emails: [email], organisation_role: "STUDENT", class_ids: [] },
    };
  }

  if (eventType === "staff.sync") {
    const orgId = String(payload.teachmenowOrgId || "");
    const email = String(payload.email || "").trim();
    if (!/^\d+$/.test(orgId)) {
      return {
        method: "POST",
        endpoint: "/organisations/{organisation_id}/users",
        body: null,
        error: "This charity has no numeric teachmenow organisation id yet.",
      };
    }
    if (!email) return { method: "POST", endpoint: `/organisations/${orgId}/users`, body: null, error: "Staff email is required." };
    return {
      method: "POST",
      endpoint: `/organisations/${orgId}/users`,
      body: { emails: [email], organisation_role: "TEACHER", class_ids: [] },
    };
  }

  if (eventType === "enrolment.pull_progress") {
    const userId = String(payload.teachmenowUserId || "");
    if (/^\d+$/.test(userId)) {
      return { method: "GET", endpoint: `/manage/users/${userId}`, body: null };
    }
    const orgId = String(payload.teachmenowOrgId || "");
    if (/^\d+$/.test(orgId) && payload.email) {
      return { method: "GET", endpoint: `/organisations/${orgId}/management`, body: null };
    }
    return {
      method: "GET",
      endpoint: "/manage/users/{user_id}",
      body: null,
      error:
        "This learner has no numeric teachmenow user id. Enrol them again once the charity exists on the lessons API, then pull progress.",
    };
  }

  if (eventType === "learner.launch_session") {
    const returnUrl = String(payload.returnUrl || IELTS_DASHBOARD_URL);
    return {
      method: "GET",
      endpoint: "/",
      body: null,
      localResponse: {
        launchUrl: `https://teachmenow.ai/?returnUrl=${encodeURIComponent(returnUrl)}`,
        returnUrl,
        note: "teachmenow.ai has no launch-session API. The portal opens the lessons site with returnUrl set to the IELTS dashboard. The Back to IELTS dashboard button still has to be added in the teachmenow.ai app.",
      },
    };
  }

  return {
    method: params.method,
    endpoint: params.endpoint,
    body: null,
    error: `teachmenow.ai has no endpoint for ${eventType}. The live API at ${TEACHMENOW_API_ORIGIN} does not accept ${params.endpoint}.`,
  };
}

async function finishLiveResponse(args: {
  eventType: string;
  payload: Record<string, unknown>;
  responseObj: Record<string, unknown>;
  apiKey: string;
  baseUrl: string;
}): Promise<Record<string, unknown>> {
  const { eventType, payload, responseObj, apiKey, baseUrl } = args;

  if (eventType === "institution.sync") {
    const org = responseObj.organisation as Record<string, unknown> | undefined;
    const id = org?.id ?? responseObj.id;
    if (typeof id !== "number" && !(typeof id === "string" && /^\d+$/.test(id))) {
      return { ...responseObj, error: "teachmenow.ai did not return a numeric organisation id." };
    }
    return { ...responseObj, teachmenowOrgId: String(id), status: "synced" };
  }

  if (eventType === "enrolment.create" || eventType === "enrolment.sync" || eventType === "staff.sync") {
    const results = Array.isArray(responseObj.results) ? (responseObj.results as Record<string, unknown>[]) : [];
    const row = results[0];
    const ok = row && ["created", "resent", "skipped"].includes(String(row.status));
    if (!ok) {
      return {
        ...responseObj,
        error: row
          ? `teachmenow.ai could not add this learner (${String(row.status)}).`
          : "teachmenow.ai did not return a user result.",
      };
    }
    const userId = row.user_id ?? row.userId ?? row.id;
    return {
      ...responseObj,
      ...(userId != null && String(userId) !== "" ? { teachmenowUserId: String(userId) } : {}),
      ...(typeof row.email === "string" ? { teachmenowEnrolmentId: `org-user:${row.email}` } : {}),
      status: "active",
    };
  }

  if (eventType === "enrolment.pull_progress") {
    let progressBody = responseObj;
    const userId = String(payload.teachmenowUserId || "");
    if (!/^\d+$/.test(userId)) {
      const found = findNumericUserId(responseObj, String(payload.email || ""));
      if (!found) {
        return {
          ...responseObj,
          error: "teachmenow.ai organisation management did not include this learner's numeric user id.",
        };
      }
      const res = await fetch(`${baseUrl}/manage/users/${found}`, {
        headers: { Accept: "application/json", "X-API-Key": apiKey },
      });
      const text = await res.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        parsed = { raw: text.slice(0, 500) };
      }
      if (!res.ok) {
        const detail = typeof parsed.detail === "string" ? parsed.detail : "";
        return {
          ...parsed,
          error: `teachmenow.ai returned HTTP ${res.status}${detail ? `: ${detail}` : ""} while reading learner progress.`,
        };
      }
      progressBody = { ...parsed, teachmenowUserId: found };
    }

    const extracted = extractLessonProgress(progressBody);
    if (!extracted) {
      return {
        ...progressBody,
        error: "teachmenow.ai replied, but the progress payload had no lesson counts. The raw response is in this audit entry.",
      };
    }
    return { ...progressBody, ...extracted };
  }

  return responseObj;
}

async function teachmenowJson(
  apiKey: string,
  baseUrl: string,
  method: "GET" | "POST" | "PUT",
  endpoint: string,
  body?: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: {
      Accept: "application/json",
      "X-API-Key": apiKey,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { raw: text.slice(0, 500) };
  }
  return { ok: res.ok, status: res.status, data };
}

async function ensureIeltsCourseAccess(args: {
  apiKey: string;
  baseUrl: string;
  organisationId: string;
  learnerEmail?: string;
}): Promise<{ classId?: number; courseIds?: number[]; error?: string }> {
  const { apiKey, baseUrl, organisationId, learnerEmail } = args;
  if (!/^\d+$/.test(organisationId)) {
    return { error: "Cannot link IELTS courses until the organisation has a numeric teachmenow id." };
  }

  const coursesRes = await teachmenowJson(apiKey, baseUrl, "GET", "/admin/courses");
  if (!coursesRes.ok) {
    return { error: `Could not read teachmenow courses (HTTP ${coursesRes.status}).` };
  }
  const courses = Array.isArray(coursesRes.data.courses)
    ? (coursesRes.data.courses as Array<{ id?: unknown; title?: unknown }>)
    : [];
  const picked = pickLinkedCourseIds(courses);
  if (picked.missing.length > 0) {
    return { error: `teachmenow.ai is missing these courses: ${picked.missing.join(", ")}.` };
  }

  const managementRes = await teachmenowJson(
    apiKey,
    baseUrl,
    "GET",
    `/organisations/${organisationId}/management`
  );
  if (!managementRes.ok) {
    return { error: `Could not read the teachmenow organisation (HTTP ${managementRes.status}).` };
  }

  const classes = Array.isArray(managementRes.data.classes)
    ? (managementRes.data.classes as Array<Record<string, unknown>>)
    : [];
  let organisationClass = classes.find(
    (item) => String(item.name || "").trim().toLowerCase() === IELTS_CLASS_NAME.toLowerCase()
  );
  if (!organisationClass) {
    const created = await teachmenowJson(
      apiKey,
      baseUrl,
      "POST",
      `/admin/organisations/${organisationId}/classes`,
      { name: IELTS_CLASS_NAME }
    );
    if (!created.ok) {
      return { error: `Could not create the IELTS class (HTTP ${created.status}).` };
    }
    organisationClass = (created.data.class || created.data) as Record<string, unknown>;
  }

  const classId = Number(organisationClass.id);
  if (!Number.isInteger(classId) || classId <= 0) {
    return { error: "teachmenow.ai did not return a numeric class id." };
  }

  const assignedCourses = new Set(
    Array.isArray(organisationClass.course_ids) ? organisationClass.course_ids.map((id) => Number(id)) : []
  );
  for (const courseId of picked.ids) {
    if (assignedCourses.has(courseId)) continue;
    const granted = await teachmenowJson(
      apiKey,
      baseUrl,
      "PUT",
      `/admin/organisation-classes/${classId}/courses/${courseId}`
    );
    if (!granted.ok && granted.status !== 409) {
      return { error: `Could not link course ${courseId} (HTTP ${granted.status}).` };
    }
  }

  if (learnerEmail) {
    const members = Array.isArray(managementRes.data.members)
      ? (managementRes.data.members as Array<Record<string, unknown>>)
      : [];
    const wanted = learnerEmail.trim().toLowerCase();
    const member = members.find((item) => String(item.email || "").trim().toLowerCase() === wanted);
    const userId = Number(member?.id);
    if (!member || !Number.isInteger(userId) || userId <= 0) {
      const refreshed = await teachmenowJson(
        apiKey,
        baseUrl,
        "GET",
        `/organisations/${organisationId}/management`
      );
      const refreshedMembers = Array.isArray(refreshed.data.members)
        ? (refreshed.data.members as Array<Record<string, unknown>>)
        : [];
      const refreshedMember = refreshedMembers.find(
        (item) => String(item.email || "").trim().toLowerCase() === wanted
      );
      const refreshedId = Number(refreshedMember?.id);
      if (!refreshedMember || !Number.isInteger(refreshedId) || refreshedId <= 0) {
        return { error: "The learner was invited, but teachmenow.ai did not list them in the organisation." };
      }
      const added = await teachmenowJson(
        apiKey,
        baseUrl,
        "PUT",
        `/admin/organisation-classes/${classId}/users/${refreshedId}`
      );
      if (!added.ok && added.status !== 409) {
        return { error: `Could not add the learner to the IELTS class (HTTP ${added.status}).` };
      }
    } else {
      const added = await teachmenowJson(
        apiKey,
        baseUrl,
        "PUT",
        `/admin/organisation-classes/${classId}/users/${userId}`
      );
      if (!added.ok && added.status !== 409) {
        return { error: `Could not add the learner to the IELTS class (HTTP ${added.status}).` };
      }
    }
  }

  return { classId, courseIds: picked.ids };
}

async function findOrganisationMemberId(
  apiKey: string,
  baseUrl: string,
  organisationId: string,
  email: string
): Promise<number | null> {
  const management = await teachmenowJson(apiKey, baseUrl, "GET", `/organisations/${organisationId}/management`);
  const members = Array.isArray(management.data.members)
    ? (management.data.members as Array<Record<string, unknown>>)
    : [];
  const wanted = email.trim().toLowerCase();
  const member = members.find((item) => String(item.email || "").trim().toLowerCase() === wanted);
  const userId = Number(member?.id);
  return Number.isInteger(userId) && userId > 0 ? userId : null;
}

async function promoteOrganisationAdmin(args: {
  apiKey: string;
  baseUrl: string;
  organisationId: string;
  email: string;
}): Promise<{ userId?: number; error?: string }> {
  const userId = await findOrganisationMemberId(args.apiKey, args.baseUrl, args.organisationId, args.email);
  if (!userId) return { error: "teachmenow.ai did not list this staff member in the organisation." };
  const updated = await teachmenowJson(args.apiKey, args.baseUrl, "PUT", `/admin/users/${userId}/organisation`, {
    organisation_id: Number(args.organisationId),
    organisation_role: "ADMIN",
  });
  if (!updated.ok) {
    return { error: `Could not make this person an organisation admin (HTTP ${updated.status}).` };
  }
  return { userId };
}

async function syncStaffMember(args: {
  apiKey: string;
  baseUrl: string;
  organisationId: string;
  email: string;
  role: "ADMIN" | "TEACHER";
}): Promise<{ userId?: number; error?: string }> {
  const invited = await teachmenowJson(args.apiKey, args.baseUrl, "POST", `/organisations/${args.organisationId}/users`, {
    emails: [args.email],
    organisation_role: "TEACHER",
    class_ids: [],
  });
  const results = Array.isArray(invited.data.results) ? (invited.data.results as Array<Record<string, unknown>>) : [];
  const row = results[0];
  if (!invited.ok || !row || !["created", "resent", "skipped"].includes(String(row.status))) {
    return { error: `Could not invite ${args.email} to teachmenow.ai.` };
  }
  const access = await ensureIeltsCourseAccess({
    apiKey: args.apiKey,
    baseUrl: args.baseUrl,
    organisationId: args.organisationId,
    learnerEmail: args.email,
  });
  if (access.error) return { error: access.error };
  if (args.role === "ADMIN") {
    return promoteOrganisationAdmin(args);
  }
  const userId = await findOrganisationMemberId(args.apiKey, args.baseUrl, args.organisationId, args.email);
  return userId ? { userId } : { error: "teachmenow.ai did not list this teacher in the organisation." };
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
  const mode = env.TEACHMENOW_MODE === "live" ? "live" : "sandbox";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const secret = getWebhookSecret(env.TEACHMENOW_WEBHOOK_SECRET);
  const signature = await signHmacHex(secret, `${timestamp}.${JSON.stringify(payload)}`);

  let status: "delivered" | "simulated" | "failed" = "simulated";
  let httpStatus = 200;
  let responseObj: Record<string, unknown> = {};
  let errorMessage: string | undefined;
  let loggedPayload = payload;

  if (mode === "live") {
    const adapted = liveRequestFor({ eventType, endpoint, method, payload });
    loggedPayload = {
      portalEvent: eventType,
      apiBase: resolveTeachMeNowApiBase(env.TEACHMENOW_API_BASE_URL),
      request: adapted.body,
      portal: payload,
    };

    if (adapted.localResponse) {
      status = "delivered";
      httpStatus = 200;
      responseObj = adapted.localResponse;
    } else if (adapted.error) {
      status = "failed";
      httpStatus = 0;
      errorMessage = adapted.error;
      responseObj = { error: adapted.error };
    } else if (!env.TEACHMENOW_API_KEY) {
      status = "failed";
      httpStatus = 0;
      errorMessage = API_KEY_HELP;
      responseObj = { error: API_KEY_HELP };
    } else {
      const baseUrl = resolveTeachMeNowApiBase(env.TEACHMENOW_API_BASE_URL);
      const targetUrl = `${baseUrl}${adapted.endpoint.startsWith("/") ? adapted.endpoint : `/${adapted.endpoint}`}`;
      const outboundBody = adapted.body ? JSON.stringify(adapted.body) : "";

      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
          "X-API-Key": env.TEACHMENOW_API_KEY,
          "X-TMN-Event-Id": eventId,
          "X-TMN-Event-Type": eventType,
          "X-TMN-Timestamp": timestamp,
          "X-TMN-Signature": `sha256=${signature}`,
        };
        if (adapted.method !== "GET") headers["Content-Type"] = "application/json";

        const res = await fetch(targetUrl, {
          method: adapted.method,
          headers,
          body: adapted.method === "GET" ? undefined : outboundBody,
        });

        httpStatus = res.status;
        const text = await res.text();
        try {
          responseObj = text ? (JSON.parse(text) as Record<string, unknown>) : { ok: res.ok };
        } catch {
          responseObj = { raw: text.slice(0, 500) };
        }

        if (res.ok) {
          responseObj = await finishLiveResponse({
            eventType,
            payload,
            responseObj,
            apiKey: env.TEACHMENOW_API_KEY,
            baseUrl,
          });
          if (typeof responseObj.error === "string") {
            status = "failed";
            errorMessage = responseObj.error;
          } else {
            status = "delivered";
            if (
              eventType === "institution.sync" ||
              eventType === "enrolment.create" ||
              eventType === "enrolment.sync" ||
              eventType === "staff.sync"
            ) {
              const organisationId = String(
                responseObj.teachmenowOrgId || payload.teachmenowOrgId || ""
              );
              const memberEmail =
                eventType === "enrolment.create" || eventType === "enrolment.sync" || eventType === "staff.sync"
                  ? String(payload.email || "")
                  : undefined;
              const access = await ensureIeltsCourseAccess({
                apiKey: env.TEACHMENOW_API_KEY,
                baseUrl,
                organisationId,
                learnerEmail: memberEmail,
              });
              responseObj = { ...responseObj, courseAccess: access };
              if (access.error) {
                status = "failed";
                errorMessage = access.error;
              } else if (eventType === "institution.sync" && payload.contactEmail) {
                const staff = await syncStaffMember({
                  apiKey: env.TEACHMENOW_API_KEY,
                  baseUrl,
                  organisationId,
                  email: String(payload.contactEmail),
                  role: "ADMIN",
                });
                responseObj = { ...responseObj, staffAccess: staff };
                if (staff.error) {
                  status = "failed";
                  errorMessage = staff.error;
                }
              } else if (eventType === "staff.sync" && payload.teachmenowRole === "ADMIN") {
                const staff = await promoteOrganisationAdmin({
                  apiKey: env.TEACHMENOW_API_KEY,
                  baseUrl,
                  organisationId,
                  email: String(payload.email || ""),
                });
                responseObj = { ...responseObj, staffAccess: staff };
                if (staff.error) {
                  status = "failed";
                  errorMessage = staff.error;
                }
              }
            }
          }
        } else {
          status = "failed";
          const detail = typeof responseObj.detail === "string" ? responseObj.detail : "";
          errorMessage = `teachmenow.ai returned HTTP ${res.status}${detail ? `: ${detail}` : ""}. ${API_KEY_HELP}`;
        }
      } catch (err) {
        status = "failed";
        httpStatus = 502;
        errorMessage = err instanceof Error ? err.message : "Network error contacting teachmenow.ai";
        responseObj = { error: errorMessage };
      }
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
      JSON.stringify(loggedPayload),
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
