import type { Env, SummaryResult } from "./types";

export interface MessageForSummary {
  sender_name: string;
  sender_role: string;
  input_mode: string;
  body: string;
  word_count: number;
  created_at: string;
}

const LESSON_RECOMMENDATION_RULES: Array<{
  keywords: RegExp;
  lesson: string;
  topic: string;
  repair: string;
}> = [
  {
    keywords: /\b(true|false|not given|tfng|ynng|passage|skim|scan|reading|paraphrase)\b/i,
    lesson: "3.3: True/False/Not Given & 3.9: Find the Paraphrase",
    topic: "Academic Reading strategy",
    repair: "Distinguish explicit contradiction (False) from missing evidence (Not Given) using paraphrase checks.",
  },
  {
    keywords: /\b(listening|recording|distractor|map|route|number|price|code|spelling)\b/i,
    lesson: "2.4: Prediction and Note-Taking & 2.5: Details, Changes and Final Answers",
    topic: "Listening focus & distractors",
    repair: "Listen past self-corrections and distractors before committing to a final answer.",
  },
  {
    keywords: /\b(chart|graph|table|diagram|process|overview|percentage|trend|task 1)\b/i,
    lesson: "4.5: The Overview & 4.8: Group the Details in a Report",
    topic: "Writing Task 1 data reporting",
    repair: "Include a clear two-sentence overview of major trends before grouping supporting figures.",
  },
  {
    keywords: /\b(essay|opinion|agree|disagree|outweigh|solution|paragraph|task 2|argument|claim)\b/i,
    lesson: "5.7: Coherence and Cohesion & 5.9: Test the Reach of a Claim",
    topic: "Writing Task 2 argumentation",
    repair: "Qualify broad claims and develop each body paragraph with a concrete example and consequence.",
  },
  {
    keywords: /\b(speak|speaking|part 2|cue card|long turn|pronunciation|fluency|story|follow-up)\b/i,
    lesson: "6.3: Part 2 — The Long Turn & 6.8: Turn a Detail into a Story",
    topic: "Speaking fluency & development",
    repair: "Extend answers beyond one sentence by adding a reason, contrast, or specific personal example.",
  },
  {
    keywords: /\b(grammar|tense|clause|complex|vocabulary|collocation|band 7|education|technology|environment|policy)\b/i,
    lesson: "T8: Grammar for Band 7+ & Topic Vocabulary T1–T7",
    topic: "Academic vocabulary & Band 7+ grammar",
    repair: "Practise precise B2–C1 topic collocations and controlled complex sentences rather than memorised phrases.",
  },
];

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function asStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const cleaned = value
    .map((v) => String(v || "").trim())
    .filter((v) => v.length > 0)
    .slice(0, 6);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function buildHeuristicSummary(args: {
  title: string;
  kind: string;
  ieltsPart: string;
  messages: MessageForSummary[];
}): SummaryResult {
  const { title, kind, ieltsPart, messages } = args;
  const learnerMsgs = messages.filter((m) => m.sender_role === "learner");
  const staffMsgs = messages.filter(
    (m) => m.sender_role === "coordinator" || m.sender_role === "institution_admin" || m.sender_role === "teachmenow_tutor"
  );
  const voiceMsgs = messages.filter((m) => m.input_mode === "voice_transcript");

  const combinedText = messages.map((m) => m.body).join(" ");
  const learnerWords = learnerMsgs.reduce((acc, m) => acc + (m.word_count || m.body.split(/\s+/).length), 0);
  const avgLearnerWords = learnerMsgs.length > 0 ? Math.round(learnerWords / learnerMsgs.length) : 0;

  const matchedRules = LESSON_RECOMMENDATION_RULES.filter((r) => r.keywords.test(combinedText));

  const keyTopics = matchedRules.length
    ? matchedRules.map((r) => r.topic).slice(0, 4)
    : [ieltsPart || "IELTS Preparation", title];

  const strengths: string[] = [];
  if (learnerMsgs.length >= 2) {
    strengths.push(
      `Sustained active participation across ${learnerMsgs.length} learner turns (${learnerWords} words total).`
    );
  }
  if (avgLearnerWords >= 30) {
    strengths.push(
      `Extended responses averaging ${avgLearnerWords} words per turn, showing willingness to develop ideas.`
    );
  } else if (learnerMsgs.length > 0) {
    strengths.push("Clear, direct responses to prompts that keep the exchange moving.");
  }
  if (/\b(however|although|whereas|because|for example|for instance|consequently|on the other hand)\b/i.test(combinedText)) {
    strengths.push("Uses discourse connectors and reasoning markers (e.g., contrast or exemplification).");
  }
  if (voiceMsgs.length > 0) {
    strengths.push(
      `Captured ${voiceMsgs.length} spoken transcript turn(s); note that live audio review is still needed for pronunciation feedback.`
    );
  }
  if (strengths.length === 0) {
    strengths.push("Conversation thread initiated and logged cleanly for institutional oversight.");
  }

  const repairPriorities: string[] = matchedRules.map((r) => r.repair).slice(0, 3);
  if (learnerMsgs.length > 0 && avgLearnerWords < 22) {
    repairPriorities.unshift(
      `Learner turns averaged ${avgLearnerWords} words — encourage fuller 3–4 sentence development with reasons and examples.`
    );
  }
  if (repairPriorities.length === 0) {
    repairPriorities.push(
      "Follow up with a short independent transfer prompt to check retention without hints."
    );
  }

  const recommendedLessons = matchedRules.length
    ? matchedRules.map((r) => r.lesson).slice(0, 3)
    : [
        "6.7: Conversation Workshop",
        "T8: Grammar for Band 7+",
        "Mock A Diagnostic & Make a plan from your mock result",
      ];

  const actionItems: string[] = [];
  if (kind === "mentor_thread") {
    actionItems.push("Coordinator to confirm next study target and check Mock A / Mock B timing.");
  } else {
    actionItems.push("Learner to complete the recommended TeachMeNow IELTS lesson and attempt one timed follow-up.");
  }
  if (staffMsgs.length === 0 && learnerMsgs.length > 0) {
    actionItems.push("Coordinator or facilitator to leave brief diagnostic feedback on the latest learner turn.");
  } else {
    actionItems.push("Sync this summary to teachmenow.ai so the AI tutor builds directly on today's priorities.");
  }

  const participants = Array.from(new Set(messages.map((m) => m.sender_name))).join(", ");
  const summaryText =
    `Logged ${messages.length} message(s) in "${title}" (${ieltsPart}) involving ${participants || "programme participants"}. ` +
    (learnerMsgs.length > 0
      ? `Learners contributed ${learnerMsgs.length} turn(s) (${learnerWords} words, avg ${avgLearnerWords} words/turn). `
      : "") +
    `Main focus: ${keyTopics.join("; ")}. Primary next step: ${recommendedLessons[0]}.`;

  return {
    summaryText,
    keyTopics,
    strengths: strengths.slice(0, 4),
    repairPriorities: repairPriorities.slice(0, 4),
    recommendedLessons,
    actionItems,
    modelUsed: "structured-ielts-heuristic",
  };
}

export async function summariseConversation(args: {
  env: Env;
  title: string;
  kind: string;
  ieltsPart: string;
  messages: MessageForSummary[];
}): Promise<SummaryResult> {
  const { env, title, kind, ieltsPart, messages } = args;
  const fallback = buildHeuristicSummary({ title, kind, ieltsPart, messages });

  if (messages.length === 0) {
    return fallback;
  }

  const transcript = messages
    .slice(-40)
    .map(
      (m, i) =>
        `${i + 1}. [${m.sender_role}${m.input_mode === "voice_transcript" ? " / voice transcript" : ""}] ${m.sender_name}: ${m.body}`
    )
    .join("\n");

  const systemPrompt =
    "You are an IELTS Academic programme coordinator assistant for TeachMeNow. " +
    "Summarise the logged conversation concisely and accurately. Do NOT invent scores or claim pronunciation accuracy from text transcripts. " +
    "Respond ONLY with valid JSON matching this schema: " +
    '{"summaryText": string, "keyTopics": string[], "strengths": string[], "repairPriorities": string[], "recommendedLessons": string[], "actionItems": string[]}. ' +
    "Keep each array to 2-4 concise bullet strings referencing TeachMeNow IELTS Academic / Bridge units where helpful.";

  const userPrompt = `Conversation title: ${title}\nType: ${kind}\nIELTS area: ${ieltsPart}\n\nTranscript:\n${transcript}`;

  // 1. Try Cloudflare Workers AI
  if (env.AI) {
    try {
      const model = env.SUMMARY_MODEL || "@cf/meta/llama-3.1-8b-instruct";
      const aiRes = await env.AI.run(model, {
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        max_tokens: 550,
        temperature: 0.2,
      });

      const rawText =
        typeof (aiRes as { response?: unknown }).response === "string"
          ? ((aiRes as { response: string }).response)
          : JSON.stringify(aiRes);

      const parsed = extractJsonObject(rawText);
      if (parsed && typeof parsed.summaryText === "string" && parsed.summaryText.trim().length > 15) {
        return {
          summaryText: parsed.summaryText.trim(),
          keyTopics: asStringArray(parsed.keyTopics, fallback.keyTopics),
          strengths: asStringArray(parsed.strengths, fallback.strengths),
          repairPriorities: asStringArray(parsed.repairPriorities, fallback.repairPriorities),
          recommendedLessons: asStringArray(parsed.recommendedLessons, fallback.recommendedLessons),
          actionItems: asStringArray(parsed.actionItems, fallback.actionItems),
          modelUsed: model,
        };
      }
    } catch {
      // Fall through cleanly to OpenAI or heuristic
    }
  }

  // 2. Optional OpenAI fallback if configured
  if (env.OPENAI_API_KEY) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        const parsed = content ? extractJsonObject(content) : null;
        if (parsed && typeof parsed.summaryText === "string") {
          return {
            summaryText: parsed.summaryText.trim(),
            keyTopics: asStringArray(parsed.keyTopics, fallback.keyTopics),
            strengths: asStringArray(parsed.strengths, fallback.strengths),
            repairPriorities: asStringArray(parsed.repairPriorities, fallback.repairPriorities),
            recommendedLessons: asStringArray(parsed.recommendedLessons, fallback.recommendedLessons),
            actionItems: asStringArray(parsed.actionItems, fallback.actionItems),
            modelUsed: "openai:gpt-4o-mini",
          };
        }
      }
    } catch {
      // Fall back to deterministic IELTS summary
    }
  }

  return fallback;
}
