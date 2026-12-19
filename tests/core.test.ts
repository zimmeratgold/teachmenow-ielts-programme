import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPassword,
  signHmacHex,
  verifyHmacHex,
  verifyPassword,
  verifySessionToken,
} from "../functions/lib/crypto";
import { buildHeuristicSummary } from "../functions/lib/summariser";
import { extractLessonProgress, pickLinkedCourseIds, resolveTeachMeNowApiBase } from "../functions/lib/teachmenow";

describe("crypto helpers", () => {
  it("hashes and verifies passwords with PBKDF2", async () => {
    const { hash, salt } = await hashPassword("StrongPass123!");
    expect(await verifyPassword("StrongPass123!", hash, salt)).toBe(true);
    expect(await verifyPassword("WrongPass!", hash, salt)).toBe(false);
  });

  it("signs and verifies HMAC-SHA256 webhook payloads", async () => {
    const secret = "test-webhook-secret-12345";
    const body = '1765113600.{"eventType":"lesson.completed"}';
    const sig = await signHmacHex(secret, body);
    expect(await verifyHmacHex(secret, body, `sha256=${sig}`)).toBe(true);
    expect(await verifyHmacHex(secret, `${body}!`, `sha256=${sig}`)).toBe(false);
  });

  it("creates and verifies signed session tokens", async () => {
    const secret = "test-session-secret-32-characters-long";
    const token = await createSessionToken(
      {
        userId: "usr_1",
        institutionId: "inst_1",
        email: "coord@college.edu",
        fullName: "Coordinator",
        role: "institution_admin",
        learnerId: null,
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      secret
    );
    const decoded = await verifySessionToken(token, secret);
    expect(decoded?.userId).toBe("usr_1");
    expect(decoded?.role).toBe("institution_admin");
    expect(await verifySessionToken(token, "wrong-secret-0000000000000000")).toBeNull();
  });
});

describe("IELTS conversation summariser", () => {
  it("produces structured IELTS strengths, repairs, and lesson recommendations", () => {
    const summary = buildHeuristicSummary({
      title: "Speaking Part 3: AI & Education",
      kind: "speaking_room",
      ieltsPart: "Part 3 — Abstract Discussion",
      messages: [
        {
          sender_name: "Dr. Helen Carter",
          sender_role: "institution_admin",
          input_mode: "text",
          body: "How should universities balance AI writing tools and essay exams?",
          word_count: 10,
          created_at: new Date().toISOString(),
        },
        {
          sender_name: "Amina Hassan",
          sender_role: "learner",
          input_mode: "voice_transcript",
          body: "I believe AI feedback helps students improve essay structure and complex grammar, however universities must still test independent argumentation in timed exams. For example, practising Task 2 claims helped me organise my ideas clearly.",
          word_count: 35,
          created_at: new Date().toISOString(),
        },
      ],
    });

    expect(summary.summaryText).toContain("Speaking Part 3: AI & Education");
    expect(summary.recommendedLessons.length).toBeGreaterThan(0);
    expect(summary.strengths.some((s) => s.includes("voice") || s.includes("spoken"))).toBe(true);
    expect(summary.modelUsed).toBe("structured-ielts-heuristic");
  });
});

describe("teachmenow.ai live API mapping", () => {
  it("sends live calls to the EC2 lessons API instead of the public website", () => {
    const origin = "http://ec2-16-61-48-69.eu-west-2.compute.amazonaws.com:8500";
    expect(resolveTeachMeNowApiBase("https://teachmenow.ai/api/v1")).toBe(origin);
    expect(resolveTeachMeNowApiBase("https://teachmenow.ai")).toBe(origin);
    expect(resolveTeachMeNowApiBase("https://api.teachmenow.ai")).toBe(origin);
    expect(resolveTeachMeNowApiBase(`${origin}/`)).toBe(origin);
  });

  it("links the tests, text, and video IELTS courses by exact title", () => {
    const picked = pickLinkedCourseIds([
      { id: 213, title: "IELTS Academic (tests)" },
      { id: 216, title: "IELTS With Us (Text)" },
      { id: 219, title: "IELTS With US (video)" },
      { id: 217, title: "IELTS With Us (Video)" },
    ]);
    expect(picked).toEqual({ ids: [213, 216, 217], missing: [] });
  });

  it("reads lesson counts from a teachmenow progress payload", () => {
    const progress = extractLessonProgress({
      user: { id: 42 },
      courses: [
        { title: "IELTS Academic B1", lessons_completed: 4, lesson_count: 132 },
        { name: "Extra practice", lessons_completed: 1, lesson_count: 3 },
      ],
    });
    expect(progress).toEqual({
      lessonsCompleted: 5,
      totalLessons: 135,
      currentUnit: "IELTS Academic B1",
    });
  });
});
