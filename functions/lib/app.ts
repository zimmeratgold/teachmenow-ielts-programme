import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  createSessionToken,
  generateCode,
  generateId,
  getSessionSecret,
  getWebhookSecret,
  hashPassword,
  signHmacHex,
  slugify,
  verifyPassword,
  verifySessionToken,
} from "./crypto";
import { IELTS_COURSES, PATHWAY_COURSES, SPEAKING_ROOM_TEMPLATES } from "./courses";
import {
  DEMO_ADMIN_EMAIL,
  DEMO_LEARNER_EMAIL,
  ensureDemoData,
} from "./seed";
import {
  generateConversationPartnerReply,
  type PartnerTurn,
} from "./conversationPartner";
import { summariseConversation, type MessageForSummary } from "./summariser";
import { sendInviteEmail } from "./email";
import { IELTS_DASHBOARD_URL, processInboundWebhook, resolveTeachMeNowApiBase, sendToTeachMeNow } from "./teachmenow";
import type { Env, SessionPayload } from "./types";

const SESSION_COOKIE = "tmn_ielts_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

type Variables = {
  session: SessionPayload | null;
};

export function createApiApp() {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>().basePath("/api");

  // Attach session if present
  app.use("*", async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token) {
      const session = await verifySessionToken(token, getSessionSecret(c.env.SESSION_SECRET));
      c.set("session", session);
    } else {
      c.set("session", null);
    }
    await next();
  });

  function requireSession(c: { get: (k: "session") => SessionPayload | null }): SessionPayload | null {
    return c.get("session");
  }

  function isStaff(session: SessionPayload): boolean {
    return session.role === "institution_admin" || session.role === "coordinator";
  }

  async function issueSessionCookie(
    c: Context<{ Bindings: Env; Variables: Variables }>,
    payload: Omit<SessionPayload, "exp">
  ) {
    const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
    const token = await createSessionToken({ ...payload, exp }, getSessionSecret(c.env.SESSION_SECRET));
    const isHttps = c.req.url.startsWith("https://");
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "Lax",
      secure: isHttps,
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });
  }

  // ---------- Health & Catalogue ----------

  app.get("/health", async (c) => {
    let dbOk = false;
    try {
      await c.env.DB.prepare("SELECT 1").first();
      dbOk = true;
    } catch {
      dbOk = false;
    }

    return c.json({
      ok: dbOk,
      appName: c.env.APP_NAME || "IELTS With Us",
      teachmenowMode: c.env.TEACHMENOW_MODE === "live" ? "live" : "sandbox",
      teachmenowUrl: c.env.TEACHMENOW_PUBLIC_URL || "https://teachmenow.ai",
      workersAiBound: Boolean(c.env.AI),
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/catalogue", (c) => {
    return c.json({
      courses: IELTS_COURSES,
      pathways: PATHWAY_COURSES,
      speakingTemplates: SPEAKING_ROOM_TEMPLATES,
      teachmenowPublicUrl: c.env.TEACHMENOW_PUBLIC_URL || "https://teachmenow.ai",
    });
  });

  // ---------- Authentication ----------

  app.post("/auth/register-institution", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      institutionName?: string;
      orgType?: string;
      country?: string;
      fullName?: string;
      email?: string;
      password?: string;
      seatLimit?: number;
    } | null;

    if (!body?.institutionName?.trim() || !body?.fullName?.trim() || !body?.email?.trim() || !body?.password) {
      return c.json({ error: "Institution name, coordinator name, email, and password are required." }, 400);
    }
    if (body.password.length < 8) {
      return c.json({ error: "Password must be at least 8 characters." }, 400);
    }

    const email = body.email.trim().toLowerCase();
    const existing = await c.env.DB.prepare("SELECT id FROM users WHERE LOWER(email) = ?").bind(email).first();
    if (existing) {
      return c.json({ error: "An account with this email already exists. Please sign in instead." }, 409);
    }

    const now = new Date().toISOString();
    const institutionId = generateId("inst");
    const userId = generateId("usr");
    const joinCode = generateCode("INST");
    const baseSlug = slugify(body.institutionName);
    const slug = `${baseSlug}-${institutionId.slice(-4)}`;
    const seatLimit = Math.max(5, Math.min(10000, Number(body.seatLimit) || 100));
    const { hash, salt } = await hashPassword(body.password);

    await c.env.DB.prepare(
      `INSERT INTO institutions (
        id, name, slug, org_type, country, contact_email, seat_limit, join_code, sync_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
      .bind(
        institutionId,
        body.institutionName.trim(),
        slug,
        (body.orgType || "Registered Charity / Educational Trust").trim(),
        (body.country || "United Kingdom").trim(),
        email,
        seatLimit,
        joinCode,
        now,
        now
      )
      .run();

    await c.env.DB.prepare(
      `INSERT INTO users (id, institution_id, email, full_name, role, password_hash, password_salt, created_at)
       VALUES (?, ?, ?, ?, 'institution_admin', ?, ?, ?)`
    )
      .bind(userId, institutionId, email, body.fullName.trim(), hash, salt, now)
      .run();

    // Sync institution registration outbound to teachmenow.ai
    const syncRes = await sendToTeachMeNow({
      env: c.env,
      institutionId,
      eventType: "institution.sync",
      endpoint: "/institutions/sync",
      payload: {
        institutionId,
        name: body.institutionName.trim(),
        orgType: body.orgType || "Registered Charity / Educational Trust",
        country: body.country || "United Kingdom",
        contactEmail: email,
        seatLimit,
        programme: "teachmenow-ielts",
      },
      sandboxResponseBuilder: () => ({
        teachmenowOrgId: `tmn_org_${institutionId.slice(-8)}`,
        status: "synced",
      }),
    });

    const tmnOrgId =
      typeof syncRes.response.teachmenowOrgId === "string"
        ? syncRes.response.teachmenowOrgId
        : syncRes.status === "failed"
          ? null
          : `tmn_org_${institutionId.slice(-8)}`;

    await c.env.DB.prepare(
      "UPDATE institutions SET teachmenow_org_id = ?, sync_status = ?, updated_at = ? WHERE id = ?"
    )
      .bind(tmnOrgId, syncRes.status === "failed" ? "pending" : "synced", now, institutionId)
      .run();

    await issueSessionCookie(c, {
      userId,
      institutionId,
      email,
      fullName: body.fullName.trim(),
      role: "institution_admin",
      learnerId: null,
    });

    return c.json(
      {
        ok: true,
        institution: {
          id: institutionId,
          name: body.institutionName.trim(),
          joinCode,
          teachmenowOrgId: tmnOrgId,
          syncStatus: syncRes.status === "failed" ? "pending" : "synced",
        },
        user: {
          id: userId,
          email,
          fullName: body.fullName.trim(),
          role: "institution_admin",
        },
      },
      201
    );
  });

  app.post("/auth/claim-learner", async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      email?: string;
      inviteCode?: string;
      password?: string;
    } | null;

    if (!body?.email?.trim() || !body?.inviteCode?.trim() || !body?.password) {
      return c.json({ error: "Email, learner invite code, and a new password are required." }, 400);
    }
    if (body.password.length < 8) {
      return c.json({ error: "Password must be at least 8 characters." }, 400);
    }

    const email = body.email.trim().toLowerCase();
    const inviteCode = body.inviteCode.trim().toUpperCase();

    const learner = await c.env.DB.prepare(
      "SELECT id, institution_id, user_id, full_name, email FROM learners WHERE LOWER(email) = ? AND UPPER(invite_code) = ?"
    )
      .bind(email, inviteCode)
      .first<{
        id: string;
        institution_id: string;
        user_id: string | null;
        full_name: string;
        email: string;
      }>();

    const tutor = learner
      ? null
      : await c.env.DB.prepare(
          "SELECT id, institution_id, user_id, full_name, email FROM tutors WHERE LOWER(email) = ? AND UPPER(invite_code) = ?"
        )
          .bind(email, inviteCode)
          .first<{
            id: string;
            institution_id: string;
            user_id: string | null;
            full_name: string;
            email: string;
          }>();

    const invitee = learner || tutor;
    if (!invitee) {
      return c.json({ error: "We could not match that email and invite code." }, 404);
    }
    if (invitee.user_id) {
      return c.json({ error: "This account has already been activated. Please sign in." }, 409);
    }

    const existingUser = await c.env.DB.prepare("SELECT id FROM users WHERE LOWER(email) = ?").bind(email).first();
    if (existingUser) {
      return c.json({ error: "An account with this email already exists. Please sign in instead." }, 409);
    }

    const now = new Date().toISOString();
    const userId = generateId("usr");
    const { hash, salt } = await hashPassword(body.password);
    const role = learner ? "learner" : "coordinator";

    await c.env.DB.prepare(
      `INSERT INTO users (id, institution_id, email, full_name, role, password_hash, password_salt, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(userId, invitee.institution_id, email, invitee.full_name, role, hash, salt, now)
      .run();

    if (learner) {
      await c.env.DB.prepare("UPDATE learners SET user_id = ?, updated_at = ? WHERE id = ?")
        .bind(userId, now, learner.id)
        .run();
    } else if (tutor) {
      await c.env.DB.prepare("UPDATE tutors SET user_id = ?, status = 'active', updated_at = ? WHERE id = ?")
        .bind(userId, now, tutor.id)
        .run();
    }

    await issueSessionCookie(c, {
      userId,
      institutionId: invitee.institution_id,
      email,
      fullName: invitee.full_name,
      role,
      learnerId: learner?.id ?? null,
    });

    return c.json({ ok: true, user: { id: userId, email, fullName: invitee.full_name, role } }, 201);
  });

  app.post("/auth/login", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { email?: string; password?: string } | null;
    if (!body?.email?.trim() || !body?.password) {
      return c.json({ error: "Email and password are required." }, 400);
    }

    const email = body.email.trim().toLowerCase();
    const user = await c.env.DB.prepare(
      "SELECT id, institution_id, email, full_name, role, password_hash, password_salt FROM users WHERE LOWER(email) = ?"
    )
      .bind(email)
      .first<{
        id: string;
        institution_id: string;
        email: string;
        full_name: string;
        role: "institution_admin" | "coordinator" | "learner";
        password_hash: string;
        password_salt: string;
      }>();

    if (!user) {
      return c.json({ error: "Invalid email or password." }, 401);
    }

    const valid = await verifyPassword(body.password, user.password_hash, user.password_salt);
    if (!valid) {
      return c.json({ error: "Invalid email or password." }, 401);
    }

    let learnerId: string | null = null;
    if (user.role === "learner") {
      const lrn = await c.env.DB.prepare("SELECT id FROM learners WHERE user_id = ? OR LOWER(email) = ?")
        .bind(user.id, email)
        .first<{ id: string }>();
      learnerId = lrn?.id ?? null;
    }

    await issueSessionCookie(c, {
      userId: user.id,
      institutionId: user.institution_id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      learnerId,
    });

    return c.json({
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        institutionId: user.institution_id,
        learnerId,
      },
    });
  });

  app.post("/auth/demo-login", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { role?: "admin" | "learner" };
    await ensureDemoData(c.env);

    const targetEmail = body.role === "learner" ? DEMO_LEARNER_EMAIL : DEMO_ADMIN_EMAIL;
    const user = await c.env.DB.prepare(
      "SELECT id, institution_id, email, full_name, role FROM users WHERE LOWER(email) = LOWER(?)"
    )
      .bind(targetEmail)
      .first<{
        id: string;
        institution_id: string;
        email: string;
        full_name: string;
        role: "institution_admin" | "coordinator" | "learner";
      }>();

    if (!user) {
      return c.json({ error: "Demo account could not be initialized." }, 500);
    }

    let learnerId: string | null = null;
    if (user.role === "learner") {
      const lrn = await c.env.DB.prepare("SELECT id FROM learners WHERE user_id = ?").bind(user.id).first<{ id: string }>();
      learnerId = lrn?.id ?? null;
    }

    await issueSessionCookie(c, {
      userId: user.id,
      institutionId: user.institution_id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      learnerId,
    });

    return c.json({ ok: true, user: { ...user, learnerId } });
  });

  app.post("/auth/logout", (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  app.get("/auth/me", async (c) => {
    const session = requireSession(c);
    if (!session) {
      return c.json({ authenticated: false, user: null, institution: null, learner: null });
    }

    const institution = await c.env.DB.prepare(
      "SELECT id, name, slug, org_type, country, contact_email, seat_limit, join_code, teachmenow_org_id, sync_status FROM institutions WHERE id = ?"
    )
      .bind(session.institutionId)
      .first();

    let learner = null;
    if (session.learnerId) {
      learner = await c.env.DB.prepare("SELECT * FROM learners WHERE id = ?")
        .bind(session.learnerId)
        .first();
    }

    return c.json({
      authenticated: true,
      user: session,
      institution,
      learner,
    });
  });

  // ---------- Learners (Institutional Sign-up & Sync) ----------

  app.get("/learners", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    if (isStaff(session)) {
      const rows = await c.env.DB.prepare(
        "SELECT * FROM learners WHERE institution_id = ? ORDER BY created_at DESC"
      )
        .bind(session.institutionId)
        .all();

      const learners = (rows.results || []).map((r: Record<string, unknown>) => ({
        ...r,
        assigned_courses: JSON.parse(String(r.assigned_courses_json || "[]")),
        mock_a: r.mock_a_json ? JSON.parse(String(r.mock_a_json)) : null,
        mock_b: r.mock_b_json ? JSON.parse(String(r.mock_b_json)) : null,
      }));

      const total = learners.length;
      const active = learners.filter((l: Record<string, unknown>) => l.status === "active").length;
      const synced = learners.filter((l: Record<string, unknown>) => Boolean(l.teachmenow_user_id)).length;
      const avgProgress =
        total > 0
          ? Math.round(
              learners.reduce((acc: number, l: Record<string, unknown>) => acc + Number(l.progress_pct || 0), 0) / total
            )
          : 0;

      return c.json({
        learners,
        stats: { total, active, synced, avgProgress },
      });
    }

    // Learner sees only their own record
    if (!session.learnerId) {
      return c.json({ learners: [], stats: { total: 0, active: 0, synced: 0, avgProgress: 0 } });
    }
    const row = await c.env.DB.prepare("SELECT * FROM learners WHERE id = ?")
      .bind(session.learnerId)
      .first<Record<string, unknown>>();

    if (!row) return c.json({ learners: [], stats: { total: 0, active: 0, synced: 0, avgProgress: 0 } });

    const learner: Record<string, unknown> = {
      ...row,
      assigned_courses: JSON.parse(String(row.assigned_courses_json || "[]")),
      mock_a: row.mock_a_json ? JSON.parse(String(row.mock_a_json)) : null,
      mock_b: row.mock_b_json ? JSON.parse(String(row.mock_b_json)) : null,
    };

    return c.json({
      learners: [learner],
      stats: {
        total: 1,
        active: learner.status === "active" ? 1 : 0,
        synced: learner.teachmenow_user_id ? 1 : 0,
        avgProgress: Number(learner.progress_pct || 0),
      },
    });
  });

  async function createSingleLearner(
    env: Env,
    institutionId: string,
    createdByUserId: string,
    input: {
      fullName: string;
      email: string;
      studentRef?: string;
      cohort?: string;
      cefrLevel?: string;
      targetBand?: string;
      pathway?: "bridge_to_academic" | "academic_animation" | "academic_text";
      notes?: string;
      autoSync?: boolean;
    }
  ) {
    const now = new Date().toISOString();
    const learnerId = generateId("lrn");
    const inviteCode = generateCode("LRN");
    const pathwayKey =
      input.pathway && input.pathway in PATHWAY_COURSES
        ? input.pathway
        : input.cefrLevel === "A2"
          ? "bridge_to_academic"
          : "academic_animation";
    const pathway = PATHWAY_COURSES[pathwayKey];
    const cleanEmail = input.email.trim().toLowerCase();

    await env.DB.prepare(
      `INSERT INTO learners (
        id, institution_id, full_name, email, student_ref, cohort, cefr_level,
        target_band, pathway, assigned_courses_json, status, lessons_completed,
        total_lessons, progress_pct, current_unit, notes, invite_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_sync', 0, ?, 0, ?, ?, ?, ?, ?)`
    )
      .bind(
        learnerId,
        institutionId,
        input.fullName.trim(),
        cleanEmail,
        (input.studentRef || "").trim(),
        (input.cohort || "Autumn 2026").trim(),
        (input.cefrLevel || "B1").trim(),
        (input.targetBand || "6.5").trim(),
        pathwayKey,
        JSON.stringify(pathway.courseIds),
        pathway.totalLessons,
        pathway.startUnit,
        (input.notes || "").trim(),
        inviteCode,
        now,
        now
      )
      .run();

    // Open a default mentor support thread for this learner
    const convId = generateId("conv");
    await env.DB.prepare(
      `INSERT INTO conversations (
        id, institution_id, learner_id, kind, title, topic_tag, ielts_part,
        prompt_text, status, created_by_user_id, message_count, last_message_at, created_at
      ) VALUES (?, ?, ?, 'mentor_thread', ?, 'Onboarding', 'Mentor Check-in', ?, 'open', ?, 1, ?, ?)`
    )
      .bind(
        convId,
        institutionId,
        learnerId,
        `Mentor Support: ${input.fullName.trim()}`,
        "Logged check-in thread between the learner, institution coordinator, and TeachMeNow programme.",
        createdByUserId,
        now,
        now
      )
      .run();

    const welcomeBody = `Welcome to IELTS With Us (powered by TeachMeNow), ${input.fullName.trim()}! You have been enrolled on "${pathway.label}" targeting Band ${input.targetBand || "6.5"}. Use this thread for check-ins, Mock A/B reviews, and study questions — all turns are logged transparently for your progress, your charity coordinator, and the "With, Not For" research programme.`;
    await env.DB.prepare(
      `INSERT INTO conversation_messages (
        id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
      ) VALUES (?, ?, NULL, 'Programme System', 'system', 'text', ?, ?, ?)`
    )
      .bind(generateId("msg"), convId, welcomeBody, welcomeBody.split(/\s+/).length, now)
      .run();

    let syncResult = null;
    if (input.autoSync !== false) {
      const institution = await env.DB.prepare(
        "SELECT teachmenow_org_id FROM institutions WHERE id = ?"
      )
        .bind(institutionId)
        .first<{ teachmenow_org_id: string | null }>();
      syncResult = await sendToTeachMeNow({
        env,
        institutionId,
        learnerId,
        eventType: "enrolment.create",
        endpoint: "/enrolments",
        payload: {
          institutionId,
          teachmenowOrgId: institution?.teachmenow_org_id || "",
          learnerId,
          fullName: input.fullName.trim(),
          email: cleanEmail,
          studentRef: input.studentRef || "",
          cohort: input.cohort || "Autumn 2026",
          cefrLevel: input.cefrLevel || "B1",
          targetBand: input.targetBand || "6.5",
          pathway: pathwayKey,
          courseIds: pathway.courseIds,
        },
        sandboxResponseBuilder: () => ({
          teachmenowUserId: `tmn_u_${learnerId.slice(-8)}`,
          teachmenowEnrolmentId: `tmn_enr_${learnerId.slice(-8)}`,
          status: "active",
          coursesProvisioned: pathway.courseIds,
        }),
      });

      if (syncResult.status !== "failed") {
        const tmnUserId = syncResult.response.teachmenowUserId
          ? String(syncResult.response.teachmenowUserId)
          : syncResult.mode === "sandbox"
            ? `tmn_u_${learnerId.slice(-8)}`
            : null;
        const tmnEnrolId = syncResult.response.teachmenowEnrolmentId
          ? String(syncResult.response.teachmenowEnrolmentId)
          : syncResult.mode === "sandbox"
            ? `tmn_enr_${learnerId.slice(-8)}`
            : null;
        await env.DB.prepare(
          `UPDATE learners
           SET status = 'active', teachmenow_user_id = COALESCE(?, teachmenow_user_id), teachmenow_enrolment_id = COALESCE(?, teachmenow_enrolment_id), last_synced_at = ?, updated_at = ?
           WHERE id = ?`
        )
          .bind(tmnUserId, tmnEnrolId, now, now, learnerId)
          .run();
      }
    }

    const institution = await env.DB.prepare("SELECT name FROM institutions WHERE id = ?")
      .bind(institutionId)
      .first<{ name: string }>();
    const emailResult = await sendInviteEmail(env, {
      to: cleanEmail,
      fullName: input.fullName.trim(),
      institutionName: institution?.name || "Your institution",
      inviteCode,
      role: "learner",
    });
    await env.DB.prepare(
      "UPDATE learners SET invite_email_status = ?, invite_email_error = ?, updated_at = ? WHERE id = ?"
    )
      .bind(emailResult.sent ? "sent" : emailResult.skipped ? "not_configured" : "failed", emailResult.error || null, now, learnerId)
      .run();

    const created = await env.DB.prepare("SELECT * FROM learners WHERE id = ?").bind(learnerId).first();
    return { learner: created, syncResult, mentorConversationId: convId, inviteEmail: emailResult };
  }

  app.post("/learners", async (c) => {
    const session = requireSession(c);
    if (!session || !isStaff(session)) return c.json({ error: "Coordinator access required." }, 403);

    const body = (await c.req.json().catch(() => null)) as {
      fullName?: string;
      email?: string;
      studentRef?: string;
      cohort?: string;
      cefrLevel?: string;
      targetBand?: string;
      pathway?: "bridge_to_academic" | "academic_animation" | "academic_text";
      notes?: string;
      autoSync?: boolean;
    } | null;

    if (!body?.fullName?.trim() || !body?.email?.trim()) {
      return c.json({ error: "Learner full name and email are required." }, 400);
    }

    const dup = await c.env.DB.prepare(
      "SELECT id FROM learners WHERE institution_id = ? AND LOWER(email) = LOWER(?)"
    )
      .bind(session.institutionId, body.email.trim())
      .first();

    if (dup) {
      return c.json({ error: "A learner with that email is already enrolled in your institution." }, 409);
    }

    const result = await createSingleLearner(c.env, session.institutionId, session.userId, {
      fullName: body.fullName,
      email: body.email,
      studentRef: body.studentRef,
      cohort: body.cohort,
      cefrLevel: body.cefrLevel,
      targetBand: body.targetBand,
      pathway: body.pathway,
      notes: body.notes,
      autoSync: body.autoSync,
    });

    return c.json({ ok: true, ...result }, 201);
  });

  app.post("/learners/bulk", async (c) => {
    const session = requireSession(c);
    if (!session || !isStaff(session)) return c.json({ error: "Coordinator access required." }, 403);

    const body = (await c.req.json().catch(() => null)) as {
      rows?: Array<{
        fullName: string;
        email: string;
        studentRef?: string;
        cohort?: string;
        cefrLevel?: string;
        targetBand?: string;
        pathway?: "bridge_to_academic" | "academic_animation" | "academic_text";
      }>;
      autoSync?: boolean;
    } | null;

    if (!Array.isArray(body?.rows) || body.rows.length === 0) {
      return c.json({ error: "Provide at least one learner row to import." }, 400);
    }
    if (body.rows.length > 100) {
      return c.json({ error: "Bulk import supports up to 100 learners per batch." }, 400);
    }

    const created: unknown[] = [];
    const skipped: Array<{ email: string; reason: string }> = [];

    for (const row of body.rows) {
      if (!row.fullName?.trim() || !row.email?.trim() || !row.email.includes("@")) {
        skipped.push({ email: row.email || "(missing)", reason: "Missing valid full name or email" });
        continue;
      }
      const dup = await c.env.DB.prepare(
        "SELECT id FROM learners WHERE institution_id = ? AND LOWER(email) = LOWER(?)"
      )
        .bind(session.institutionId, row.email.trim())
        .first();
      if (dup) {
        skipped.push({ email: row.email, reason: "Already enrolled" });
        continue;
      }

      const res = await createSingleLearner(c.env, session.institutionId, session.userId, {
        ...row,
        autoSync: body.autoSync !== false,
      });
      created.push(res.learner);
    }

    return c.json({ ok: true, createdCount: created.length, skippedCount: skipped.length, skipped }, 201);
  });

  app.post("/learners/:id/resend-invite", async (c) => {
    const session = requireSession(c);
    if (!session || !isStaff(session)) return c.json({ error: "Coordinator access required." }, 403);
    const learner = await c.env.DB.prepare(
      "SELECT id, full_name, email, invite_code, user_id FROM learners WHERE id = ? AND institution_id = ?"
    )
      .bind(c.req.param("id"), session.institutionId)
      .first<{ id: string; full_name: string; email: string; invite_code: string; user_id: string | null }>();
    if (!learner) return c.json({ error: "Learner not found." }, 404);
    if (learner.user_id) return c.json({ error: "This learner has already activated their account." }, 409);

    const institution = await c.env.DB.prepare("SELECT name FROM institutions WHERE id = ?")
      .bind(session.institutionId)
      .first<{ name: string }>();
    const emailResult = await sendInviteEmail(c.env, {
      to: learner.email,
      fullName: learner.full_name,
      institutionName: institution?.name || "Your institution",
      inviteCode: learner.invite_code,
      role: "learner",
    });
    await c.env.DB.prepare(
      "UPDATE learners SET invite_email_status = ?, invite_email_error = ?, updated_at = ? WHERE id = ?"
    )
      .bind(
        emailResult.sent ? "sent" : emailResult.skipped ? "not_configured" : "failed",
        emailResult.error || null,
        new Date().toISOString(),
        learner.id
      )
      .run();
    if (!emailResult.sent) return c.json({ error: emailResult.error || "Invite email was not sent.", inviteEmail: emailResult }, 502);
    return c.json({ ok: true, inviteEmail: emailResult });
  });

  app.get("/tutors", async (c) => {
    const session = requireSession(c);
    if (!session || !isStaff(session)) return c.json({ error: "Coordinator access required." }, 403);
    const rows = await c.env.DB.prepare(
      "SELECT id, full_name, email, invite_code, status, user_id, teachmenow_user_id, invite_email_status, invite_email_error, created_at FROM tutors WHERE institution_id = ? ORDER BY created_at DESC"
    )
      .bind(session.institutionId)
      .all();
    return c.json({ tutors: rows.results || [] });
  });

  app.post("/tutors", async (c) => {
    const session = requireSession(c);
    if (!session || session.role !== "institution_admin") {
      return c.json({ error: "Only the institution coordinator can invite tutors." }, 403);
    }
    const body = (await c.req.json().catch(() => null)) as { fullName?: string; email?: string } | null;
    if (!body?.fullName?.trim() || !body?.email?.trim()) {
      return c.json({ error: "Tutor name and email are required." }, 400);
    }
    const email = body.email.trim().toLowerCase();
    const existingUser = await c.env.DB.prepare("SELECT id FROM users WHERE LOWER(email) = ?").bind(email).first();
    if (existingUser) return c.json({ error: "An account with this email already exists." }, 409);
    const existingTutor = await c.env.DB.prepare(
      "SELECT id FROM tutors WHERE institution_id = ? AND LOWER(email) = ?"
    )
      .bind(session.institutionId, email)
      .first();
    if (existingTutor) return c.json({ error: "This tutor has already been invited." }, 409);

    const now = new Date().toISOString();
    const tutorId = generateId("tut");
    const inviteCode = generateCode("TUT");
    await c.env.DB.prepare(
      `INSERT INTO tutors (id, institution_id, full_name, email, invite_code, status, invite_email_status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'invited', 'pending', ?, ?)`
    )
      .bind(tutorId, session.institutionId, body.fullName.trim(), email, inviteCode, now, now)
      .run();

    const institution = await c.env.DB.prepare("SELECT name, teachmenow_org_id FROM institutions WHERE id = ?")
      .bind(session.institutionId)
      .first<{ name: string; teachmenow_org_id: string | null }>();
    const emailResult = await sendInviteEmail(c.env, {
      to: email,
      fullName: body.fullName.trim(),
      institutionName: institution?.name || "Your institution",
      inviteCode,
      role: "tutor",
    });
    const syncResult = await sendToTeachMeNow({
      env: c.env,
      institutionId: session.institutionId,
      eventType: "staff.sync",
      endpoint: "/staff",
      payload: {
        teachmenowOrgId: institution?.teachmenow_org_id || "",
        email,
        fullName: body.fullName.trim(),
        teachmenowRole: "TEACHER",
      },
      sandboxResponseBuilder: () => ({
        teachmenowUserId: `tmn_u_${tutorId.slice(-8)}`,
        status: "active",
      }),
    });
    await c.env.DB.prepare(
      `UPDATE tutors SET invite_email_status = ?, invite_email_error = ?, teachmenow_user_id = COALESCE(?, teachmenow_user_id),
       status = ?, updated_at = ? WHERE id = ?`
    )
      .bind(
        emailResult.sent ? "sent" : emailResult.skipped ? "not_configured" : "failed",
        emailResult.error || null,
        syncResult.response.teachmenowUserId ? String(syncResult.response.teachmenowUserId) : null,
        syncResult.status === "failed" ? "pending_sync" : "invited",
        now,
        tutorId
      )
      .run();

    const tutor = await c.env.DB.prepare("SELECT * FROM tutors WHERE id = ?").bind(tutorId).first();
    return c.json({ ok: true, tutor, inviteEmail: emailResult, syncResult }, 201);
  });

  app.post("/tutors/:id/resend-invite", async (c) => {
    const session = requireSession(c);
    if (!session || session.role !== "institution_admin") {
      return c.json({ error: "Only the institution coordinator can resend tutor invitations." }, 403);
    }
    const tutor = await c.env.DB.prepare(
      "SELECT id, full_name, email, invite_code, user_id FROM tutors WHERE id = ? AND institution_id = ?"
    )
      .bind(c.req.param("id"), session.institutionId)
      .first<{ id: string; full_name: string; email: string; invite_code: string; user_id: string | null }>();
    if (!tutor) return c.json({ error: "Tutor not found." }, 404);
    if (tutor.user_id) return c.json({ error: "This tutor has already activated their account." }, 409);
    const institution = await c.env.DB.prepare("SELECT name FROM institutions WHERE id = ?")
      .bind(session.institutionId)
      .first<{ name: string }>();
    const emailResult = await sendInviteEmail(c.env, {
      to: tutor.email,
      fullName: tutor.full_name,
      institutionName: institution?.name || "Your institution",
      inviteCode: tutor.invite_code,
      role: "tutor",
    });
    await c.env.DB.prepare(
      "UPDATE tutors SET invite_email_status = ?, invite_email_error = ?, updated_at = ? WHERE id = ?"
    )
      .bind(
        emailResult.sent ? "sent" : emailResult.skipped ? "not_configured" : "failed",
        emailResult.error || null,
        new Date().toISOString(),
        tutor.id
      )
      .run();
    if (!emailResult.sent) return c.json({ error: emailResult.error || "Invite email was not sent.", inviteEmail: emailResult }, 502);
    return c.json({ ok: true, inviteEmail: emailResult });
  });

  app.post("/staff/sync-admin", async (c) => {
    const session = requireSession(c);
    if (!session || session.role !== "institution_admin") {
      return c.json({ error: "Only the institution coordinator can sync the admin account." }, 403);
    }
    const institution = await c.env.DB.prepare("SELECT teachmenow_org_id FROM institutions WHERE id = ?")
      .bind(session.institutionId)
      .first<{ teachmenow_org_id: string | null }>();
    const syncResult = await sendToTeachMeNow({
      env: c.env,
      institutionId: session.institutionId,
      eventType: "staff.sync",
      endpoint: "/staff",
      payload: {
        teachmenowOrgId: institution?.teachmenow_org_id || "",
        email: session.email,
        fullName: session.fullName,
        teachmenowRole: "ADMIN",
      },
      sandboxResponseBuilder: () => ({ status: "active", teachmenowRole: "ADMIN" }),
    });
    return c.json({ ok: syncResult.status !== "failed", syncResult });
  });

  app.post("/learners/:id/sync", async (c) => {
    const session = requireSession(c);
    if (!session || !isStaff(session)) return c.json({ error: "Coordinator access required." }, 403);

    const learnerId = c.req.param("id");
    const learner = await c.env.DB.prepare(
      "SELECT * FROM learners WHERE id = ? AND institution_id = ?"
    )
      .bind(learnerId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!learner) return c.json({ error: "Learner not found." }, 404);

    const now = new Date().toISOString();
    const institution = await c.env.DB.prepare(
      "SELECT teachmenow_org_id FROM institutions WHERE id = ?"
    )
      .bind(session.institutionId)
      .first<{ teachmenow_org_id: string | null }>();
    const syncResult = await sendToTeachMeNow({
      env: c.env,
      institutionId: session.institutionId,
      learnerId,
      eventType: "enrolment.sync",
      endpoint: "/enrolments",
      payload: {
        institutionId: session.institutionId,
        teachmenowOrgId: institution?.teachmenow_org_id || "",
        learnerId,
        fullName: learner.full_name,
        email: learner.email,
        pathway: learner.pathway,
        courseIds: JSON.parse(String(learner.assigned_courses_json || "[]")),
        targetBand: learner.target_band,
        cohort: learner.cohort,
      },
      sandboxResponseBuilder: () => ({
        teachmenowUserId: learner.teachmenow_user_id || `tmn_u_${learnerId.slice(-8)}`,
        teachmenowEnrolmentId: learner.teachmenow_enrolment_id || `tmn_enr_${learnerId.slice(-8)}`,
        status: "active",
      }),
    });

    if (syncResult.status !== "failed") {
      const tmnUserId = syncResult.response.teachmenowUserId
        ? String(syncResult.response.teachmenowUserId)
        : syncResult.mode === "sandbox"
          ? String(learner.teachmenow_user_id || `tmn_u_${learnerId.slice(-8)}`)
          : null;
      const tmnEnrolId = syncResult.response.teachmenowEnrolmentId
        ? String(syncResult.response.teachmenowEnrolmentId)
        : syncResult.mode === "sandbox"
          ? String(learner.teachmenow_enrolment_id || `tmn_enr_${learnerId.slice(-8)}`)
          : null;
      await c.env.DB.prepare(
        `UPDATE learners
         SET status = 'active',
             teachmenow_user_id = COALESCE(?, teachmenow_user_id),
             teachmenow_enrolment_id = COALESCE(?, teachmenow_enrolment_id),
             last_synced_at = ?,
             updated_at = ?
         WHERE id = ?`
      )
        .bind(tmnUserId, tmnEnrolId, now, now, learnerId)
        .run();
    }

    return c.json({ ok: syncResult.status !== "failed", syncResult });
  });

  app.post("/learners/:id/launch", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    const learnerId = c.req.param("id");
    if (!isStaff(session) && session.learnerId !== learnerId) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const learner = await c.env.DB.prepare(
      "SELECT * FROM learners WHERE id = ? AND institution_id = ?"
    )
      .bind(learnerId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!learner) return c.json({ error: "Learner not found." }, 404);

    const reqBody = (await c.req.json().catch(() => ({}))) as { courseId?: string };
    const courses = JSON.parse(String(learner.assigned_courses_json || "[]")) as string[];
    const courseId = reqBody.courseId || courses[0] || "ielts-academic-animation";
    const tmnUserId = String(learner.teachmenow_user_id || `tmn_u_${learnerId.slice(-8)}`);
    const publicBase = (c.env.TEACHMENOW_PUBLIC_URL || "https://teachmenow.ai").replace(/\/+$/, "");

    const launchToken = generateId("sso");
    const syncResult = await sendToTeachMeNow({
      env: c.env,
      institutionId: session.institutionId,
      learnerId,
      eventType: "learner.launch_session",
      endpoint: `/learners/${tmnUserId}/launch-session`,
      payload: {
        institutionId: session.institutionId,
        learnerId,
        teachmenowUserId: tmnUserId,
        courseId,
        returnUrl: IELTS_DASHBOARD_URL,
      },
      sandboxResponseBuilder: () => ({
        launchUrl: `${publicBase}/?returnUrl=${encodeURIComponent(IELTS_DASHBOARD_URL)}&programme=ielts&course=${encodeURIComponent(courseId)}&partner_token=${launchToken}`,
        returnUrl: IELTS_DASHBOARD_URL,
        expiresInSeconds: 300,
      }),
    });

    const launchUrl = String(
      syncResult.response.launchUrl ||
        `${publicBase}/?returnUrl=${encodeURIComponent(IELTS_DASHBOARD_URL)}`
    );

    return c.json({ ok: true, launchUrl, mode: syncResult.mode, syncResult });
  });

  app.post("/learners/:id/pull-progress", async (c) => {
    const session = requireSession(c);
    if (!session || !isStaff(session)) return c.json({ error: "Coordinator access required." }, 403);

    const learnerId = c.req.param("id");
    const learner = await c.env.DB.prepare(
      "SELECT * FROM learners WHERE id = ? AND institution_id = ?"
    )
      .bind(learnerId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!learner) return c.json({ error: "Learner not found." }, 404);

    const now = new Date().toISOString();
    const enrolId = String(learner.teachmenow_enrolment_id || `tmn_enr_${learnerId.slice(-8)}`);
    const currentCompleted = Number(learner.lessons_completed || 0);
    const totalLessons = Number(learner.total_lessons || 58);
    const institution = await c.env.DB.prepare(
      "SELECT teachmenow_org_id FROM institutions WHERE id = ?"
    )
      .bind(session.institutionId)
      .first<{ teachmenow_org_id: string | null }>();

    const syncResult = await sendToTeachMeNow({
      env: c.env,
      institutionId: session.institutionId,
      learnerId,
      eventType: "enrolment.pull_progress",
      endpoint: `/enrolments/${enrolId}/progress`,
      method: "GET",
      payload: {
        learnerId,
        email: learner.email,
        teachmenowUserId: learner.teachmenow_user_id || "",
        teachmenowOrgId: institution?.teachmenow_org_id || "",
        teachmenowEnrolmentId: enrolId,
      },
      sandboxResponseBuilder: () => {
        const nextCompleted = Math.min(totalLessons, currentCompleted + 2);
        return {
          lessonsCompleted: nextCompleted,
          totalLessons,
          currentUnit:
            nextCompleted < 12
              ? "Unit 2 - Listening (2.5 Distractors & Traps)"
              : nextCompleted < 26
                ? "Unit 3 - Reading (3.3 True/False/Not Given)"
                : nextCompleted < 40
                  ? "Unit 5 - Writing Task 2 (5.9 Test the Reach of a Claim)"
                  : "Unit 6 - Speaking (6.7 Conversation Workshop)",
        };
      },
    });

    if (syncResult.status !== "failed") {
      const completed = Number(syncResult.response.lessonsCompleted ?? currentCompleted);
      const reportedTotal = Number(syncResult.response.totalLessons || totalLessons);
      const pct = Math.min(100, Math.round((completed / Math.max(1, reportedTotal)) * 100));
      const unit = String(syncResult.response.currentUnit || learner.current_unit);
      const foundUserId = syncResult.response.teachmenowUserId
        ? String(syncResult.response.teachmenowUserId)
        : null;
      await c.env.DB.prepare(
        `UPDATE learners
         SET lessons_completed = ?, total_lessons = ?, progress_pct = ?, current_unit = ?,
             teachmenow_user_id = COALESCE(?, teachmenow_user_id), last_synced_at = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(completed, reportedTotal, pct, unit, foundUserId, now, now, learnerId)
        .run();
    }

    return c.json({ ok: syncResult.status !== "failed", syncResult });
  });

  // ---------- Online Conversations (Logged & AI-Summarised) ----------

  app.get("/conversations", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    let rows;
    if (isStaff(session)) {
      rows = await c.env.DB.prepare(
        `SELECT c.*, l.full_name AS learner_name,
          (SELECT s.summary_text FROM conversation_summaries s WHERE s.conversation_id = c.id ORDER BY s.created_at DESC LIMIT 1) AS latest_summary,
          (SELECT s.created_at FROM conversation_summaries s WHERE s.conversation_id = c.id ORDER BY s.created_at DESC LIMIT 1) AS latest_summary_at
         FROM conversations c
         LEFT JOIN learners l ON l.id = c.learner_id
         WHERE c.institution_id = ?
         ORDER BY c.last_message_at DESC`
      )
        .bind(session.institutionId)
        .all();
    } else {
      rows = await c.env.DB.prepare(
        `SELECT c.*, l.full_name AS learner_name,
          (SELECT s.summary_text FROM conversation_summaries s WHERE s.conversation_id = c.id ORDER BY s.created_at DESC LIMIT 1) AS latest_summary,
          (SELECT s.created_at FROM conversation_summaries s WHERE s.conversation_id = c.id ORDER BY s.created_at DESC LIMIT 1) AS latest_summary_at
         FROM conversations c
         LEFT JOIN learners l ON l.id = c.learner_id
         WHERE c.institution_id = ? AND (c.kind = 'speaking_room' OR c.learner_id = ?)
         ORDER BY c.last_message_at DESC`
      )
        .bind(session.institutionId, session.learnerId || "")
        .all();
    }

    return c.json({ conversations: rows.results || [] });
  });

  app.post("/conversations", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    const body = (await c.req.json().catch(() => null)) as {
      kind?: "mentor_thread" | "speaking_room";
      title?: string;
      learnerId?: string | null;
      topicTag?: string;
      ieltsPart?: string;
      promptText?: string;
      openingMessage?: string;
    } | null;

    if (!body?.title?.trim()) {
      return c.json({ error: "Conversation title is required." }, 400);
    }

    const kind = body.kind === "speaking_room" ? "speaking_room" : "mentor_thread";
    const targetLearnerId = isStaff(session) ? body.learnerId || null : session.learnerId || null;
    const now = new Date().toISOString();
    const convId = generateId("conv");

    const hasOpening = Boolean(body.openingMessage?.trim());

    await c.env.DB.prepare(
      `INSERT INTO conversations (
        id, institution_id, learner_id, kind, title, topic_tag, ielts_part,
        prompt_text, status, created_by_user_id, message_count, last_message_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`
    )
      .bind(
        convId,
        session.institutionId,
        targetLearnerId,
        kind,
        body.title.trim(),
        (body.topicTag || (kind === "speaking_room" ? "Speaking Practice" : "Mentor Support")).trim(),
        (body.ieltsPart || (kind === "speaking_room" ? "Speaking Workshop" : "Mentor Check-in")).trim(),
        (body.promptText || "").trim(),
        session.userId,
        hasOpening ? 1 : 0,
        now,
        now
      )
      .run();

    if (hasOpening && body.openingMessage) {
      const text = body.openingMessage.trim();
      await c.env.DB.prepare(
        `INSERT INTO conversation_messages (
          id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
        ) VALUES (?, ?, ?, ?, ?, 'text', ?, ?, ?)`
      )
        .bind(
          generateId("msg"),
          convId,
          session.userId,
          session.fullName,
          session.role,
          text,
          text.split(/\s+/).length,
          now
        )
        .run();
    } else if (kind === "speaking_room") {
      // Have the AI Speaking Partner greet and ask the opening question
      const aiOpening = await generateConversationPartnerReply({
        env: c.env,
        title: body.title.trim(),
        ieltsPart: (body.ieltsPart || "Speaking Workshop").trim(),
        topicTag: (body.topicTag || "Speaking Practice").trim(),
        promptText: (body.promptText || "").trim(),
        learnerName: session.fullName,
        history: [],
      });
      const aiNow = new Date().toISOString();
      await c.env.DB.prepare(
        `INSERT INTO conversation_messages (
          id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
        ) VALUES (?, ?, NULL, 'TeachMeNow Speaking Partner (AI)', 'teachmenow_tutor', 'text', ?, ?, ?)`
      )
        .bind(
          generateId("msg"),
          convId,
          aiOpening.replyText,
          aiOpening.replyText.split(/\s+/).filter(Boolean).length,
          aiNow
        )
        .run();
      await c.env.DB.prepare(
        "UPDATE conversations SET message_count = message_count + 1, last_message_at = ? WHERE id = ?"
      )
        .bind(aiNow, convId)
        .run();
    }

    const created = await c.env.DB.prepare("SELECT * FROM conversations WHERE id = ?").bind(convId).first();
    return c.json({ ok: true, conversation: created }, 201);
  });

  app.get("/conversations/:id", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    const convId = c.req.param("id");
    const conv = await c.env.DB.prepare(
      `SELECT c.*, l.full_name AS learner_name, l.email AS learner_email, l.teachmenow_user_id
       FROM conversations c
       LEFT JOIN learners l ON l.id = c.learner_id
       WHERE c.id = ? AND c.institution_id = ?`
    )
      .bind(convId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!conv) return c.json({ error: "Conversation not found." }, 404);
    if (!isStaff(session) && conv.kind !== "speaking_room" && conv.learner_id !== session.learnerId) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const messagesRes = await c.env.DB.prepare(
      "SELECT * FROM conversation_messages WHERE conversation_id = ? ORDER BY created_at ASC"
    )
      .bind(convId)
      .all();

    const summariesRes = await c.env.DB.prepare(
      "SELECT * FROM conversation_summaries WHERE conversation_id = ? ORDER BY created_at DESC"
    )
      .bind(convId)
      .all();

    const summaries = (summariesRes.results || []).map((s: Record<string, unknown>) => ({
      ...s,
      key_topics: JSON.parse(String(s.key_topics_json || "[]")),
      strengths: JSON.parse(String(s.strengths_json || "[]")),
      repair_priorities: JSON.parse(String(s.repair_priorities_json || "[]")),
      recommended_lessons: JSON.parse(String(s.recommended_lessons_json || "[]")),
      action_items: JSON.parse(String(s.action_items_json || "[]")),
    }));

    return c.json({
      conversation: conv,
      messages: messagesRes.results || [],
      summaries,
    });
  });

  async function appendAiPartnerReply(
    env: Env,
    conv: Record<string, unknown>,
    convId: string,
    fallbackName: string
  ) {
    let learnerName = fallbackName;
    let cefrLevel = "B1–B2";
    let targetBand = "6.5–7.0";

    if (conv.learner_id) {
      const lrn = await env.DB.prepare(
        "SELECT full_name, cefr_level, target_band FROM learners WHERE id = ?"
      )
        .bind(conv.learner_id)
        .first<{ full_name: string; cefr_level: string; target_band: string }>();
      if (lrn) {
        learnerName = lrn.full_name;
        cefrLevel = lrn.cefr_level;
        targetBand = lrn.target_band;
      }
    }

    const histRes = await env.DB.prepare(
      "SELECT sender_name, sender_role, input_mode, body FROM conversation_messages WHERE conversation_id = ? ORDER BY created_at ASC"
    )
      .bind(convId)
      .all<PartnerTurn>();

    const reply = await generateConversationPartnerReply({
      env,
      title: String(conv.title || "IELTS Speaking Practice"),
      ieltsPart: String(conv.ielts_part || "Speaking Workshop"),
      topicTag: String(conv.topic_tag || "Speaking Practice"),
      promptText: String(conv.prompt_text || ""),
      learnerName,
      cefrLevel,
      targetBand,
      history: histRes.results || [],
    });

    const aiNow = new Date(Date.now() + 5).toISOString();
    const aiMsgId = generateId("msg");
    const aiWords = reply.replyText.split(/\s+/).filter(Boolean).length;

    await env.DB.prepare(
      `INSERT INTO conversation_messages (
        id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
      ) VALUES (?, ?, NULL, 'TeachMeNow Speaking Partner (AI)', 'teachmenow_tutor', 'text', ?, ?, ?)`
    )
      .bind(aiMsgId, convId, reply.replyText, aiWords, aiNow)
      .run();

    await env.DB.prepare(
      "UPDATE conversations SET message_count = message_count + 1, last_message_at = ? WHERE id = ?"
    )
      .bind(aiNow, convId)
      .run();

    const aiMessage = await env.DB.prepare("SELECT * FROM conversation_messages WHERE id = ?")
      .bind(aiMsgId)
      .first();

    return { aiMessage, aiModelUsed: reply.modelUsed };
  }

  app.post("/conversations/:id/messages", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    const convId = c.req.param("id");
    const conv = await c.env.DB.prepare(
      "SELECT * FROM conversations WHERE id = ? AND institution_id = ?"
    )
      .bind(convId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!conv) return c.json({ error: "Conversation not found." }, 404);
    if (!isStaff(session) && conv.kind !== "speaking_room" && conv.learner_id !== session.learnerId) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const body = (await c.req.json().catch(() => null)) as {
      body?: string;
      inputMode?: "text" | "voice_transcript";
      requestAiReply?: boolean;
    } | null;

    if (!body?.body?.trim()) {
      return c.json({ error: "Message text cannot be empty." }, 400);
    }

    const text = body.body.trim();
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const inputMode = body.inputMode === "voice_transcript" ? "voice_transcript" : "text";
    const now = new Date().toISOString();
    const msgId = generateId("msg");

    await c.env.DB.prepare(
      `INSERT INTO conversation_messages (
        id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(msgId, convId, session.userId, session.fullName, session.role, inputMode, text, wordCount, now)
      .run();

    await c.env.DB.prepare(
      "UPDATE conversations SET message_count = message_count + 1, last_message_at = ? WHERE id = ?"
    )
      .bind(now, convId)
      .run();

    const created = await c.env.DB.prepare("SELECT * FROM conversation_messages WHERE id = ?")
      .bind(msgId)
      .first();

    const shouldReplyWithAi =
      typeof body.requestAiReply === "boolean"
        ? body.requestAiReply
        : conv.kind === "speaking_room";

    let aiMessage = null;
    let aiModelUsed: string | null = null;
    if (shouldReplyWithAi) {
      const aiRes = await appendAiPartnerReply(c.env, conv, convId, session.fullName);
      aiMessage = aiRes.aiMessage;
      aiModelUsed = aiRes.aiModelUsed;
    }

    return c.json({ ok: true, message: created, aiMessage, aiModelUsed }, 201);
  });

  app.post("/conversations/:id/ai-reply", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    const convId = c.req.param("id");
    const conv = await c.env.DB.prepare(
      "SELECT * FROM conversations WHERE id = ? AND institution_id = ?"
    )
      .bind(convId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!conv) return c.json({ error: "Conversation not found." }, 404);
    if (!isStaff(session) && conv.kind !== "speaking_room" && conv.learner_id !== session.learnerId) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const aiRes = await appendAiPartnerReply(c.env, conv, convId, session.fullName);
    return c.json({ ok: true, ...aiRes }, 201);
  });

  app.post("/conversations/:id/summarise", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    const convId = c.req.param("id");
    const conv = await c.env.DB.prepare(
      `SELECT c.*, l.teachmenow_user_id
       FROM conversations c
       LEFT JOIN learners l ON l.id = c.learner_id
       WHERE c.id = ? AND c.institution_id = ?`
    )
      .bind(convId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!conv) return c.json({ error: "Conversation not found." }, 404);
    if (!isStaff(session) && conv.kind !== "speaking_room" && conv.learner_id !== session.learnerId) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const reqBody = (await c.req.json().catch(() => ({}))) as { syncToTeachMeNow?: boolean };

    const msgRes = await c.env.DB.prepare(
      "SELECT sender_name, sender_role, input_mode, body, word_count, created_at FROM conversation_messages WHERE conversation_id = ? ORDER BY created_at ASC"
    )
      .bind(convId)
      .all<MessageForSummary>();

    const messages = msgRes.results || [];
    if (messages.length === 0) {
      return c.json({ error: "Add at least one message before summarising." }, 400);
    }

    const summary = await summariseConversation({
      env: c.env,
      title: String(conv.title),
      kind: String(conv.kind),
      ieltsPart: String(conv.ielts_part),
      messages,
    });

    const now = new Date().toISOString();
    const summaryId = generateId("sum");

    let syncedToTmn = 0;
    let syncResult = null;

    if (reqBody.syncToTeachMeNow !== false) {
      syncResult = await sendToTeachMeNow({
        env: c.env,
        institutionId: session.institutionId,
        learnerId: conv.learner_id ? String(conv.learner_id) : null,
        eventType: "conversation.summary_push",
        endpoint: "/conversations/summaries",
        payload: {
          institutionId: session.institutionId,
          conversationId: convId,
          learnerId: conv.learner_id || null,
          teachmenowUserId: conv.teachmenow_user_id || null,
          title: conv.title,
          ieltsPart: conv.ielts_part,
          messageCount: messages.length,
          summary,
        },
        sandboxResponseBuilder: () => ({
          accepted: true,
          tutorContextUpdated: true,
          summaryId,
        }),
      });
      if (syncResult.status !== "failed") {
        syncedToTmn = 1;
      }
    }

    await c.env.DB.prepare(
      `INSERT INTO conversation_summaries (
        id, conversation_id, message_count_covered, summary_text,
        key_topics_json, strengths_json, repair_priorities_json,
        recommended_lessons_json, action_items_json, model_used,
        synced_to_teachmenow, synced_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        summaryId,
        convId,
        messages.length,
        summary.summaryText,
        JSON.stringify(summary.keyTopics),
        JSON.stringify(summary.strengths),
        JSON.stringify(summary.repairPriorities),
        JSON.stringify(summary.recommendedLessons),
        JSON.stringify(summary.actionItems),
        summary.modelUsed,
        syncedToTmn,
        syncedToTmn ? now : null,
        now
      )
      .run();

    await c.env.DB.prepare("UPDATE conversations SET last_summarised_at = ? WHERE id = ?")
      .bind(now, convId)
      .run();

    return c.json(
      {
        ok: true,
        summary: {
          id: summaryId,
          conversation_id: convId,
          message_count_covered: messages.length,
          summary_text: summary.summaryText,
          key_topics: summary.keyTopics,
          strengths: summary.strengths,
          repair_priorities: summary.repairPriorities,
          recommended_lessons: summary.recommendedLessons,
          action_items: summary.actionItems,
          model_used: summary.modelUsed,
          synced_to_teachmenow: syncedToTmn,
          synced_at: syncedToTmn ? now : null,
          created_at: now,
        },
        syncResult,
      },
      201
    );
  });

  app.get("/conversations/:id/export", async (c) => {
    const session = requireSession(c);
    if (!session) return c.json({ error: "Unauthorized" }, 401);

    const convId = c.req.param("id");
    const format = c.req.query("format") || "markdown";

    const conv = await c.env.DB.prepare(
      "SELECT * FROM conversations WHERE id = ? AND institution_id = ?"
    )
      .bind(convId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!conv) return c.json({ error: "Conversation not found." }, 404);
    if (!isStaff(session) && conv.kind !== "speaking_room" && conv.learner_id !== session.learnerId) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const messages = (
      await c.env.DB.prepare(
        "SELECT * FROM conversation_messages WHERE conversation_id = ? ORDER BY created_at ASC"
      )
        .bind(convId)
        .all()
    ).results as Array<Record<string, unknown>>;

    const latestSummary = await c.env.DB.prepare(
      "SELECT * FROM conversation_summaries WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1"
    )
      .bind(convId)
      .first<Record<string, unknown>>();

    if (format === "json") {
      return c.json({ conversation: conv, latestSummary, messages });
    }

    const lines: string[] = [
      `# ${String(conv.title)}`,
      ``,
      `- **Type:** ${String(conv.kind)}`,
      `- **IELTS Focus:** ${String(conv.ielts_part)} (${String(conv.topic_tag)})`,
      `- **Logged messages:** ${messages.length}`,
      `- **Exported:** ${new Date().toISOString()}`,
      ``,
    ];

    if (latestSummary) {
      lines.push("## Latest Summary", "", String(latestSummary.summary_text), "");
      const rec = JSON.parse(String(latestSummary.recommended_lessons_json || "[]")) as string[];
      if (rec.length) {
        lines.push("**Recommended TeachMeNow lessons:**", ...rec.map((r) => `- ${r}`), "");
      }
    }

    lines.push("## Verbatim Conversation Log", "");
    for (const m of messages) {
      lines.push(
        `### ${String(m.sender_name)} (${String(m.sender_role)} · ${String(m.input_mode)} · ${String(m.created_at)})`,
        "",
        String(m.body),
        ""
      );
    }

    return new Response(lines.join("\n"), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="conversation-${convId}.md"`,
      },
    });
  });

  // ---------- Two-Way teachmenow.ai Webhooks & Integration Hub ----------

  app.post("/webhooks/teachmenow", async (c) => {
    const rawBody = await c.req.text();
    const signatureHeader = c.req.header("X-TMN-Signature") || c.req.header("x-tmn-signature") || null;
    const timestampHeader = c.req.header("X-TMN-Timestamp") || c.req.header("x-tmn-timestamp") || null;

    const outcome = await processInboundWebhook({
      env: c.env,
      rawBody,
      signatureHeader,
      timestampHeader,
      allowUnsignedInSandbox: false,
    });

    return c.json(outcome.result, outcome.status as 200 | 400 | 401 | 404);
  });

  app.get("/integration/status", async (c) => {
    const session = requireSession(c);
    if (!session || !isStaff(session)) return c.json({ error: "Coordinator access required." }, 403);

    const institution = await c.env.DB.prepare(
      "SELECT id, name, teachmenow_org_id, sync_status FROM institutions WHERE id = ?"
    )
      .bind(session.institutionId)
      .first();

    const eventsRes = await c.env.DB.prepare(
      `SELECT e.*, l.full_name AS learner_name
       FROM sync_events e
       LEFT JOIN learners l ON l.id = e.learner_id
       WHERE e.institution_id = ?
       ORDER BY e.created_at DESC
       LIMIT 40`
    )
      .bind(session.institutionId)
      .all();

    const events = (eventsRes.results || []).map((e: Record<string, unknown>) => ({
      ...e,
      payload: JSON.parse(String(e.payload_json || "{}")),
      response: e.response_json ? JSON.parse(String(e.response_json)) : null,
    }));

    const outboundCount = events.filter((e: Record<string, unknown>) => e.direction === "outbound").length;
    const inboundCount = events.filter((e: Record<string, unknown>) => e.direction === "inbound").length;

    const origin = new URL(c.req.url).origin;
    return c.json({
      mode: c.env.TEACHMENOW_MODE === "live" ? "live" : "sandbox",
      teachmenowApiBaseUrl: resolveTeachMeNowApiBase(c.env.TEACHMENOW_API_BASE_URL),
      teachmenowPublicUrl: c.env.TEACHMENOW_PUBLIC_URL || "https://teachmenow.ai",
      inboundWebhookUrl: `${origin}/api/webhooks/teachmenow`,
      workersAiBound: Boolean(c.env.AI),
      institution,
      counts: { outbound: outboundCount, inbound: inboundCount, total: events.length },
      events,
    });
  });

  app.post("/integration/simulate-inbound", async (c) => {
    const session = requireSession(c);
    if (!session || !isStaff(session)) return c.json({ error: "Coordinator access required." }, 403);

    const body = (await c.req.json().catch(() => null)) as {
      eventType?:
        | "enrolment.confirmed"
        | "lesson.completed"
        | "mock.completed"
        | "tutor.session_summary"
        | "learner.alert";
      learnerId?: string;
    } | null;

    if (!body?.eventType || !body?.learnerId) {
      return c.json({ error: "eventType and learnerId are required." }, 400);
    }

    const learner = await c.env.DB.prepare(
      "SELECT * FROM learners WHERE id = ? AND institution_id = ?"
    )
      .bind(body.learnerId, session.institutionId)
      .first<Record<string, unknown>>();

    if (!learner) return c.json({ error: "Learner not found." }, 404);

    const eventId = generateId("tmn_sim");
    const dataMap: Record<string, Record<string, unknown>> = {
      "enrolment.confirmed": {
        teachmenowUserId: learner.teachmenow_user_id || `tmn_u_${String(learner.id).slice(-8)}`,
        teachmenowEnrolmentId: learner.teachmenow_enrolment_id || `tmn_enr_${String(learner.id).slice(-8)}`,
      },
      "lesson.completed": {
        lessonId: "ielts-academic-animation-59-writing-task-2-testing-a-claim",
        lessonTitle: "5.9: Test the Reach of a Claim",
        unitTitle: "Unit 5 - Writing Task 2 (5.9 Test the Reach of a Claim)",
        lessonsCompleted: Number(learner.lessons_completed || 0) + 1,
      },
      "mock.completed": {
        paper: learner.mock_a_json ? "mock_b" : "mock_a",
        listening: "33/40 (≈7.0)",
        reading: "31/40 (≈6.5)",
        writing: "Clear Task 1 overview; Task 2 body paragraphs well developed",
        speaking: "Natural examples in Parts 1–3",
        overallEstimate: "6.5 – 7.0",
        focusSkill: "Reading Passage 3 timing & Academic collocations",
      },
      "tutor.session_summary": {
        lessonTitle: "6.7: Conversation Workshop — Education & Policy",
        skill: "Speaking & Vocabulary",
        summary: `${String(learner.full_name)} completed a 14-minute Socratic conversation workshop on teachmenow.ai, sustaining balanced Part 3 answers and self-correcting two verb-tense slips after hints.`,
        transcriptExcerpt:
          "Tutor asked whether free university tuition widens access. Learner argued that grants targeted at living costs matter as much as tuition fees, citing a local student housing example.",
        keyTopics: ["T1 Education & Learning", "T7 Public Policy", "Speaking Part 3"],
        strengths: ["Self-corrected tense accuracy after a gentle hint", "Used concrete policy example"],
        repairPriorities: ["Practise stronger hedging language ('tends to', 'in many cases')"],
        recommendedLessons: ["T8: Grammar for Band 7+", "6.9: Develop an Answer to a Follow-Up"],
        actionItems: ["Coordinator to encourage a live Speaking room turn this week"],
      },
      "learner.alert": {
        severity: "gentle_check_in",
        message: `${String(learner.full_name)} paused twice during Reading Bank 3 (True/False/Not Given). A brief coordinator check-in or Lesson 3.3 review is recommended.`,
      },
    };

    const webhookPayload = {
      eventId,
      eventType: body.eventType,
      institutionId: session.institutionId,
      learnerId: String(learner.id),
      learnerEmail: String(learner.email),
      teachmenowUserId: learner.teachmenow_user_id || undefined,
      data: dataMap[body.eventType],
    };

    const rawBody = JSON.stringify(webhookPayload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const secret = getWebhookSecret(c.env.TEACHMENOW_WEBHOOK_SECRET);
    const sig = await signHmacHex(secret, `${timestamp}.${rawBody}`);

    const outcome = await processInboundWebhook({
      env: c.env,
      rawBody,
      signatureHeader: `sha256=${sig}`,
      timestampHeader: timestamp,
    });

    return c.json({ ok: outcome.ok, signedWith: `sha256=${sig.slice(0, 16)}...`, ...outcome.result }, outcome.status as 200 | 400 | 401 | 404);
  });

  return app;
}

export const apiApp = createApiApp();
