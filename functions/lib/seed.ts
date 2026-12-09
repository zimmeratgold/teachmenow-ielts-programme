import { hashPassword } from "./crypto";
import { PATHWAY_COURSES } from "./courses";
import type { Env } from "./types";

export const DEMO_INSTITUTION_ID = "inst_demo_thames";
export const DEMO_ADMIN_EMAIL = "coordinator@thamescollege.edu.uk";
export const DEMO_ADMIN_PASSWORD = "DemoPassword2026!";
export const DEMO_LEARNER_EMAIL = "amina.hassan@thamescollege.edu.uk";
export const DEMO_LEARNER_PASSWORD = "DemoPassword2026!";

export async function ensureDemoData(env: Env): Promise<{ seeded: boolean }> {
  const existing = await env.DB.prepare("SELECT id, name FROM institutions WHERE id = ?")
    .bind(DEMO_INSTITUTION_ID)
    .first<{ id: string; name: string }>();

  if (existing) {
    if (
      existing.name === "Thames Valley International College" ||
      existing.name === "Bridgeway Educational Trust"
    ) {
      const now = new Date().toISOString();
      await env.DB.prepare(
        "UPDATE institutions SET name = ?, org_type = ?, updated_at = ? WHERE id = ?"
      )
        .bind(
          "E-TEACH (With, Not For Pilot)",
          "Educational Charity · e-teach.uk & Goldsmiths",
          now,
          DEMO_INSTITUTION_ID
        )
        .run();
      await env.DB.prepare(
        "UPDATE learners SET cohort = 'Migrant Futures Pilot — Group A' WHERE institution_id = ? AND cohort IN ('Pre-Sessional Autumn 2026', 'Refugee & Widening Access Autumn 2026')"
      )
        .bind(DEMO_INSTITUTION_ID)
        .run();
      await env.DB.prepare(
        "UPDATE learners SET cohort = 'Migrant Futures Pilot — Group B' WHERE institution_id = ? AND cohort IN ('Nursing IELTS Cohort', 'Refugee Healthcare IELTS Cohort')"
      )
        .bind(DEMO_INSTITUTION_ID)
        .run();
    }
    return { seeded: false };
  }

  const now = new Date().toISOString();
  const earlier1 = new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString();
  const earlier2 = new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString();
  const earlier3 = new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString();

  await env.DB.prepare(
    `INSERT INTO institutions (
      id, name, slug, org_type, country, contact_email, seat_limit,
      join_code, teachmenow_org_id, sync_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      DEMO_INSTITUTION_ID,
      "E-TEACH (With, Not For Pilot)",
      "e-teach-with-not-for-pilot",
      "Educational Charity · e-teach.uk & Goldsmiths",
      "United Kingdom",
      DEMO_ADMIN_EMAIL,
      25,
      "INST-ETEACH",
      "tmn_org_eteach_01",
      "synced",
      earlier1,
      now
    )
    .run();

  const adminPw = await hashPassword(DEMO_ADMIN_PASSWORD);
  const learnerPw = await hashPassword(DEMO_LEARNER_PASSWORD);

  await env.DB.prepare(
    `INSERT INTO users (id, institution_id, email, full_name, role, password_hash, password_salt, created_at)
     VALUES (?, ?, ?, ?, 'institution_admin', ?, ?, ?)`
  )
    .bind(
      "usr_demo_admin",
      DEMO_INSTITUTION_ID,
      DEMO_ADMIN_EMAIL,
      "Dr. Helen Carter",
      adminPw.hash,
      adminPw.salt,
      earlier1
    )
    .run();

  await env.DB.prepare(
    `INSERT INTO users (id, institution_id, email, full_name, role, password_hash, password_salt, created_at)
     VALUES (?, ?, ?, ?, 'learner', ?, ?, ?)`
  )
    .bind(
      "usr_demo_amina",
      DEMO_INSTITUTION_ID,
      DEMO_LEARNER_EMAIL,
      "Amina Hassan",
      learnerPw.hash,
      learnerPw.salt,
      earlier1
    )
    .run();

  const demoLearners = [
    {
      id: "lrn_demo_amina",
      userId: "usr_demo_amina",
      fullName: "Amina Hassan",
      email: DEMO_LEARNER_EMAIL,
      studentRef: "TVIC-2026-014",
      cohort: "Refugee & Widening Access Autumn 2026",
      cefr: "B2",
      targetBand: "7.0",
      pathway: "academic_animation" as const,
      status: "active",
      tmnUserId: "tmn_u_amina88",
      tmnEnrolId: "tmn_enr_amina88",
      completed: 29,
      unit: "Unit 5 - Writing Task 2 (5.7 Coherence & Cohesion)",
      mockA: JSON.stringify({
        takenAt: earlier1,
        listening: "31/40 (≈6.5)",
        reading: "28/40 (≈6.0)",
        writing: "Task 1 clear overview; Task 2 claims too broad",
        speaking: "Fluent Part 1–2; needs deeper Part 3 reasons",
        overallEstimate: "6.0 – 6.5",
        focusSkill: "Writing Task 2 & Reading TFNG",
      }),
      mockB: JSON.stringify({
        takenAt: earlier2,
        listening: "35/40 (≈7.5)",
        reading: "33/40 (≈7.0)",
        writing: "Stronger paragraphing and qualified thesis",
        speaking: "Confident examples in Part 3",
        overallEstimate: "7.0",
        focusSkill: "Timing across Reading Passage 3",
      }),
      inviteCode: "LRN-AMINA1",
      notes: "Applying for MSc Public Health; steady upward trajectory.",
    },
    {
      id: "lrn_demo_kenji",
      userId: null,
      fullName: "Kenji Takahashi",
      email: "kenji.takahashi@thamescollege.edu.uk",
      studentRef: "TVIC-2026-021",
      cohort: "Refugee & Widening Access Autumn 2026",
      cefr: "B1",
      targetBand: "6.5",
      pathway: "bridge_to_academic" as const,
      status: "active",
      tmnUserId: "tmn_u_kenji21",
      tmnEnrolId: "tmn_enr_kenji21",
      completed: 14,
      unit: "Bridge Unit 7 - Comparison and explanation",
      mockA: JSON.stringify({
        takenAt: earlier1,
        listening: "24/40 (≈5.5)",
        reading: "23/40 (≈5.5)",
        writing: "Short body paragraphs; needs stronger linking",
        speaking: "Accurate vocabulary; pauses on abstract questions",
        overallEstimate: "5.5",
        focusSkill: "Bridge Units 5–8 before Academic Reading",
      }),
      mockB: null,
      inviteCode: "LRN-KENJI2",
      notes: "Making good progress in Skills Starter; ready for Bridge readiness check next week.",
    },
    {
      id: "lrn_demo_sofia",
      userId: null,
      fullName: "Sofia Morales",
      email: "sofia.morales@thamescollege.edu.uk",
      studentRef: "TVIC-2026-037",
      cohort: "Refugee Healthcare IELTS Cohort",
      cefr: "B2",
      targetBand: "7.0",
      pathway: "academic_text" as const,
      status: "active",
      tmnUserId: "tmn_u_sofia37",
      tmnEnrolId: "tmn_enr_sofia37",
      completed: 41,
      unit: "Unit 6 - Speaking (6.8 Turn a Detail into a Story)",
      mockA: JSON.stringify({
        takenAt: earlier1,
        listening: "33/40 (≈7.0)",
        reading: "32/40 (≈7.0)",
        writing: "Needs stronger Writing Task 1 data grouping",
        speaking: "Warm delivery; working on Part 2 two-minute pacing",
        overallEstimate: "6.5",
        focusSkill: "Writing Task 1 & Speaking Part 2",
      }),
      mockB: null,
      inviteCode: "LRN-SOFIA3",
      notes: "NMC registration candidate; prefers low-bandwidth Text mode on shifts.",
    },
    {
      id: "lrn_demo_david",
      userId: null,
      fullName: "David Okafor",
      email: "david.okafor@thamescollege.edu.uk",
      studentRef: "TVIC-2026-042",
      cohort: "Refugee & Widening Access Autumn 2026",
      cefr: "B1+",
      targetBand: "6.5",
      pathway: "academic_animation" as const,
      status: "pending_sync",
      tmnUserId: null,
      tmnEnrolId: null,
      completed: 0,
      unit: "Mock A Diagnostic / Unit 1 - Start using English",
      mockA: null,
      mockB: null,
      inviteCode: "LRN-DAVID4",
      notes: "Newly signed up today — awaiting push to teachmenow.ai.",
    },
  ];

  for (const l of demoLearners) {
    const pw = PATHWAY_COURSES[l.pathway];
    const pct = Math.min(100, Math.round((l.completed / pw.totalLessons) * 100));
    await env.DB.prepare(
      `INSERT INTO learners (
        id, institution_id, user_id, full_name, email, student_ref, cohort,
        cefr_level, target_band, pathway, assigned_courses_json, status,
        teachmenow_user_id, teachmenow_enrolment_id, last_synced_at,
        lessons_completed, total_lessons, progress_pct, current_unit,
        mock_a_json, mock_b_json, notes, invite_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        l.id,
        DEMO_INSTITUTION_ID,
        l.userId,
        l.fullName,
        l.email,
        l.studentRef,
        l.cohort,
        l.cefr,
        l.targetBand,
        l.pathway,
        JSON.stringify(pw.courseIds),
        l.status,
        l.tmnUserId,
        l.tmnEnrolId,
        l.tmnUserId ? earlier2 : null,
        l.completed,
        pw.totalLessons,
        pct,
        l.unit,
        l.mockA,
        l.mockB,
        l.notes,
        l.inviteCode,
        earlier1,
        now
      )
      .run();
  }

  // Demo Conversation 1: Speaking Part 3 Room
  await env.DB.prepare(
    `INSERT INTO conversations (
      id, institution_id, learner_id, kind, title, topic_tag, ielts_part,
      prompt_text, status, created_by_user_id, message_count, last_message_at, last_summarised_at, created_at
    ) VALUES (?, ?, ?, 'speaking_room', ?, ?, ?, ?, 'open', 'usr_demo_admin', 3, ?, ?, ?)`
  )
    .bind(
      "conv_demo_speaking_1",
      DEMO_INSTITUTION_ID,
      "lrn_demo_amina",
      "Speaking Part 3: AI Tutors & University Study",
      "T2 Technology & Education",
      "Part 3 — Abstract Discussion",
      "Do universities rely too heavily on digital tools for tutoring and assessment? Weigh benefits and limitations with a concrete example.",
      earlier3,
      earlier3,
      earlier2
    )
    .run();

  const speakingMsgs = [
    {
      id: "msg_demo_1",
      userId: "usr_demo_admin",
      name: "Dr. Helen Carter",
      role: "institution_admin",
      mode: "text",
      body: "Welcome everyone! Let's practise IELTS Speaking Part 3 development. Remember to state a clear view, qualify it, and give a specific example: Do universities rely too heavily on digital tools for tutoring?",
      at: earlier2,
    },
    {
      id: "msg_demo_2",
      userId: "usr_demo_amina",
      name: "Amina Hassan",
      role: "learner",
      mode: "voice_transcript",
      body: "I think digital tutoring tools are genuinely helpful for regular practice, especially when students hesitate to ask basic questions in a large lecture hall. However, they cannot completely replace seminar discussions because learning to defend an argument live with peers requires spontaneous listening and body language. For instance, using TeachMeNow helped me fix my Writing Task 2 essay structure before my seminar, which made my live discussion much stronger.",
      at: earlier3,
    },
    {
      id: "msg_demo_3",
      userId: "usr_demo_admin",
      name: "Dr. Helen Carter",
      role: "institution_admin",
      mode: "text",
      body: "Strong Part 3 structure, Amina — great balanced contrast ('However') and a specific personal example. Follow-up question: Should universities allow AI feedback on drafts before a final written exam?",
      at: earlier3,
    },
  ];

  for (const m of speakingMsgs) {
    await env.DB.prepare(
      `INSERT INTO conversation_messages (
        id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        m.id,
        "conv_demo_speaking_1",
        m.userId,
        m.name,
        m.role,
        m.mode,
        m.body,
        m.body.trim().split(/\s+/).length,
        m.at
      )
      .run();
  }

  await env.DB.prepare(
    `INSERT INTO conversation_summaries (
      id, conversation_id, message_count_covered, summary_text,
      key_topics_json, strengths_json, repair_priorities_json,
      recommended_lessons_json, action_items_json, model_used,
      synced_to_teachmenow, synced_at, created_at
    ) VALUES (?, ?, 3, ?, ?, ?, ?, ?, ?, 'structured-ielts-heuristic', 1, ?, ?)`
  )
    .bind(
      "sum_demo_1",
      "conv_demo_speaking_1",
      "Amina delivered a well-balanced 68-word Part 3 response weighing AI tutoring benefits against live seminar interaction, supported by a concrete example. Dr. Carter prompted a follow-up on AI draft feedback before written exams.",
      JSON.stringify(["T2 Technology & Education", "Part 3 balanced argumentation", "Academic support tools"]),
      JSON.stringify([
        "Balanced contrast using 'However' and clear concession before counter-argument.",
        "Specific, relevant example linking independent AI practice to live seminar confidence.",
      ]),
      JSON.stringify([
        "Extend abstract reasoning to institutional policy level in the follow-up turn.",
        "Note: spoken transcript confirms lexical range; live audio check needed for pronunciation.",
      ]),
      JSON.stringify(["6.4: Part 3 — Abstract Discussion", "6.9: Develop an Answer to a Follow-Up"]),
      JSON.stringify([
        "Amina to answer the follow-up question on AI draft feedback in 4–5 sentences.",
        "Summary synced to teachmenow.ai tutor context.",
      ]),
      earlier3,
      earlier3
    )
    .run();

  // Demo Conversation 2: Mentor Check-in Thread
  await env.DB.prepare(
    `INSERT INTO conversations (
      id, institution_id, learner_id, kind, title, topic_tag, ielts_part,
      prompt_text, status, created_by_user_id, message_count, last_message_at, created_at
    ) VALUES (?, ?, ?, 'mentor_thread', ?, 'Study Plan', 'Mentor Check-in', ?, 'open', 'usr_demo_admin', 2, ?, ?)`
  )
    .bind(
      "conv_demo_mentor_1",
      DEMO_INSTITUTION_ID,
      "lrn_demo_amina",
      "Mentor Check-in: Amina Hassan",
      "Weekly progress check and Mock B review between coordinator and learner.",
      earlier3,
      earlier2
    )
    .run();

  await env.DB.prepare(
    `INSERT INTO conversation_messages (
      id, conversation_id, sender_user_id, sender_name, sender_role, input_mode, body, word_count, created_at
    ) VALUES
      ('msg_demo_m1', 'conv_demo_mentor_1', 'usr_demo_amina', 'Amina Hassan', 'learner', 'text', 'Hi Dr. Carter, I finished Mock B Listening and Reading on teachmenow.ai yesterday! Reading Passage 3 took me 24 minutes so I felt rushed on the last four True/False/Not Given questions.', 32, ?),
      ('msg_demo_m2', 'conv_demo_mentor_1', 'usr_demo_admin', 'Dr. Helen Carter', 'institution_admin', 'text', 'Well done on reaching 33/40 in Mock B Reading, Amina — up five marks from Mock A! Let us focus on Lesson 3.7 (Reading Under Pressure) and Reading Bank 4 this week so Passage 3 stays within 20 minutes.', 38, ?)`
  )
    .bind(earlier2, earlier3)
    .run();

  // Demo Sync Events (both outbound & inbound)
  await env.DB.prepare(
    `INSERT INTO sync_events (
      id, institution_id, learner_id, direction, event_type, endpoint,
      external_event_id, status, http_status, signature_verified,
      payload_json, response_json, created_at
    ) VALUES
      ('evt_demo_out_1', ?, 'lrn_demo_amina', 'outbound', 'enrolment.create', '/enrolments', 'evt_demo_out_1', 'simulated', 200, 1, ?, ?, ?),
      ('evt_demo_in_1', ?, 'lrn_demo_amina', 'inbound', 'mock.completed', '/api/webhooks/teachmenow', 'tmn_ext_mock_b_01', 'received', 200, 1, ?, ?, ?),
      ('evt_demo_out_2', ?, 'lrn_demo_amina', 'outbound', 'conversation.summary_push', '/conversations/summaries', 'evt_demo_out_2', 'simulated', 200, 1, ?, ?, ?)`
  )
    .bind(
      DEMO_INSTITUTION_ID,
      JSON.stringify({
        institutionId: DEMO_INSTITUTION_ID,
        learnerEmail: DEMO_LEARNER_EMAIL,
        pathway: "academic_animation",
        courses: ["ielts-academic-animation", "ielts-academic-tests"],
      }),
      JSON.stringify({ teachmenowUserId: "tmn_u_amina88", teachmenowEnrolmentId: "tmn_enr_amina88", status: "active" }),
      earlier1,
      DEMO_INSTITUTION_ID,
      JSON.stringify({
        eventId: "tmn_ext_mock_b_01",
        eventType: "mock.completed",
        teachmenowUserId: "tmn_u_amina88",
        data: { paper: "mock_b", listening: "35/40 (≈7.5)", reading: "33/40 (≈7.0)", overallEstimate: "7.0" },
      }),
      JSON.stringify({ accepted: true, actionsTaken: ["Recorded MOCK_B score snapshot (7.0)"] }),
      earlier2,
      DEMO_INSTITUTION_ID,
      JSON.stringify({
        conversationId: "conv_demo_speaking_1",
        teachmenowUserId: "tmn_u_amina88",
        summaryId: "sum_demo_1",
        recommendedLessons: ["6.4: Part 3 — Abstract Discussion", "6.9: Develop an Answer to a Follow-Up"],
      }),
      JSON.stringify({ accepted: true, tutorContextUpdated: true }),
      earlier3
    )
    .run();

  return { seeded: true };
}
