import path from "node:path";
import { describe, expect, it } from "vitest";
import { createApiApp } from "../functions/lib/app";
import { signHmacHex } from "../functions/lib/crypto";
import type { Env } from "../functions/lib/types";
import { createSqliteD1 } from "../scripts/d1-sqlite-adapter";

function createTestEnv(): Env {
  const db = createSqliteD1(":memory:", path.resolve(process.cwd(), "migrations"));
  return {
    DB: db,
    APP_NAME: "TeachMeNow IELTS Programme Test",
    TEACHMENOW_PUBLIC_URL: "https://teachmenow.ai",
    TEACHMENOW_MODE: "sandbox",
    TEACHMENOW_API_BASE_URL: "http://ec2-16-61-48-69.eu-west-2.compute.amazonaws.com:8500",
    TEACHMENOW_WEBHOOK_SECRET: "unit-test-webhook-secret-999",
    SESSION_SECRET: "unit-test-session-secret-32-chars-min",
  };
}

function extractCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") || "";
  return raw.split(";")[0];
}

describe("TeachMeNow IELTS Programme API end-to-end", () => {
  it("supports institution registration, individual learner enrolment, two-way webhooks, and logged/summarised conversations", async () => {
    const app = createApiApp();
    const env = createTestEnv();

    // 1. Register institution
    const regRes = await app.fetch(
      new Request("http://localhost/api/auth/register-institution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionName: "Oxford Language Academy",
          orgType: "Language School",
          country: "United Kingdom",
          fullName: "Dr. Claire Evans",
          email: "claire@oxfordlang.ac.uk",
          password: "SecurePassword2026!",
          seatLimit: 80,
        }),
      }),
      env
    );
    expect(regRes.status).toBe(201);
    const adminCookie = extractCookie(regRes);
    expect(adminCookie).toContain("tmn_ielts_session=");

    // 2. Institution signs up an individual learner (auto-synced outbound to teachmenow.ai)
    const enrolRes = await app.fetch(
      new Request("http://localhost/api/learners", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
        },
        body: JSON.stringify({
          fullName: "Lukas Novak",
          email: "lukas@oxfordlang.ac.uk",
          studentRef: "OLA-044",
          cohort: "Spring 2027",
          cefrLevel: "B1+",
          targetBand: "7.0",
          pathway: "academic_animation",
          autoSync: true,
        }),
      }),
      env
    );
    expect(enrolRes.status).toBe(201);
    const enrolData = (await enrolRes.json()) as {
      learner: { id: string; invite_code: string; teachmenow_user_id: string };
      mentorConversationId: string;
    };
    expect(enrolData.learner.teachmenow_user_id).toMatch(/^tmn_u_/);

    // 3. Learner activates account using invite code
    const claimRes = await app.fetch(
      new Request("http://localhost/api/auth/claim-learner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "lukas@oxfordlang.ac.uk",
          inviteCode: enrolData.learner.invite_code,
          password: "LearnerPassword2026!",
        }),
      }),
      env
    );
    expect(claimRes.status).toBe(201);
    const learnerCookie = extractCookie(claimRes);

    // 4. Learner starts a live AI Speaking Room and gets an automatic AI partner reply
    const roomRes = await app.fetch(
      new Request("http://localhost/api/conversations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: learnerCookie,
        },
        body: JSON.stringify({
          kind: "speaking_room",
          title: "Speaking Part 3: AI & Universities",
          topicTag: "T2 Technology",
          ieltsPart: "Part 3 — Abstract Discussion",
          promptText: "Do universities rely too heavily on digital tools?",
        }),
      }),
      env
    );
    expect(roomRes.status).toBe(201);
    const roomData = (await roomRes.json()) as { conversation: { id: string } };

    const msgRes = await app.fetch(
      new Request(`http://localhost/api/conversations/${roomData.conversation.id}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: learnerCookie,
        },
        body: JSON.stringify({
          inputMode: "voice_transcript",
          requestAiReply: true,
          body: "I practised Writing Task 2 opinion essays today. However, I still struggle to test how far a broad claim reaches and to use natural academic collocations under time pressure.",
        }),
      }),
      env
    );
    expect(msgRes.status).toBe(201);
    const msgData = (await msgRes.json()) as {
      message: { id: string };
      aiMessage: { id: string; sender_role: string; body: string } | null;
    };
    expect(msgData.aiMessage?.sender_role).toBe("teachmenow_tutor");
    expect(msgData.aiMessage?.body.length).toBeGreaterThan(20);

    // 5. Coordinator summarises the logged conversation and syncs summary outbound to teachmenow.ai
    const sumRes = await app.fetch(
      new Request(`http://localhost/api/conversations/${roomData.conversation.id}/summarise`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
        },
        body: JSON.stringify({ syncToTeachMeNow: true }),
      }),
      env
    );
    expect(sumRes.status).toBe(201);
    const sumData = (await sumRes.json()) as {
      summary: { summary_text: string; synced_to_teachmenow: number; recommended_lessons: string[] };
    };
    expect(sumData.summary.synced_to_teachmenow).toBe(1);
    expect(sumData.summary.recommended_lessons.length).toBeGreaterThan(0);

    // 6. Export Markdown conversation report
    const exportRes = await app.fetch(
      new Request(`http://localhost/api/conversations/${roomData.conversation.id}/export?format=markdown`, {
        headers: { Cookie: adminCookie },
      }),
      env
    );
    expect(exportRes.status).toBe(200);
    const md = await exportRes.text();
    expect(md).toContain("Verbatim Conversation Log");
    expect(md).toContain("Lukas Novak");

    // 7. Reject unsigned inbound webhook from teachmenow.ai
    const badWebhookRes = await app.fetch(
      new Request("http://localhost/api/webhooks/teachmenow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType: "lesson.completed", data: {} }),
      }),
      env
    );
    expect(badWebhookRes.status).toBe(401);

    // 8. Accept properly HMAC-SHA256 signed inbound webhook from teachmenow.ai
    const webhookBody = JSON.stringify({
      eventId: "tmn_in_test_001",
      eventType: "mock.completed",
      teachmenowUserId: enrolData.learner.teachmenow_user_id,
      data: {
        paper: "mock_a",
        listening: "32/40 (≈7.0)",
        reading: "30/40 (≈6.5)",
        overallEstimate: "6.5",
        focusSkill: "Writing Task 2",
      },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await signHmacHex(env.TEACHMENOW_WEBHOOK_SECRET!, `${ts}.${webhookBody}`);

    const goodWebhookRes = await app.fetch(
      new Request("http://localhost/api/webhooks/teachmenow", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-TMN-Timestamp": ts,
          "X-TMN-Signature": `sha256=${sig}`,
        },
        body: webhookBody,
      }),
      env
    );
    expect(goodWebhookRes.status).toBe(200);

    // Verify learner record now has Mock A saved and integration log shows both directions
    const statusRes = await app.fetch(
      new Request("http://localhost/api/integration/status", {
        headers: { Cookie: adminCookie },
      }),
      env
    );
    expect(statusRes.status).toBe(200);
    const statusData = (await statusRes.json()) as {
      counts: { outbound: number; inbound: number };
    };
    expect(statusData.counts.outbound).toBeGreaterThanOrEqual(3);
    expect(statusData.counts.inbound).toBe(1);
  });

  it("invites a tutor and lets them activate with the emailed invite code", async () => {
    const app = createApiApp();
    const env = createTestEnv();

    const regRes = await app.fetch(
      new Request("http://localhost/api/auth/register-institution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institutionName: "Tutor Test Charity",
          fullName: "Lead Coordinator",
          email: "lead@tutor-test.example",
          password: "SecurePassword2026!",
        }),
      }),
      env
    );
    expect(regRes.status).toBe(201);
    const adminCookie = extractCookie(regRes);

    const inviteRes = await app.fetch(
      new Request("http://localhost/api/tutors", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ fullName: "Sam Tutor", email: "sam.tutor@tutor-test.example" }),
      }),
      env
    );
    expect(inviteRes.status).toBe(201);
    const inviteData = (await inviteRes.json()) as {
      tutor: { invite_code: string; invite_email_status: string };
      inviteEmail: { sent: boolean; skipped?: boolean };
    };
    expect(inviteData.tutor.invite_code).toMatch(/^TUT-/);
    expect(inviteData.inviteEmail.skipped).toBe(true);

    const claimRes = await app.fetch(
      new Request("http://localhost/api/auth/claim-learner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "sam.tutor@tutor-test.example",
          inviteCode: inviteData.tutor.invite_code,
          password: "TutorPassword2026!",
        }),
      }),
      env
    );
    expect(claimRes.status).toBe(201);
    const claimData = (await claimRes.json()) as { user: { role: string } };
    expect(claimData.user.role).toBe("coordinator");
  });
});
