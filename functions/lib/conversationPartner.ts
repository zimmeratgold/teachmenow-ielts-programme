import type { Env } from "./types";

export interface PartnerTurn {
  sender_name: string;
  sender_role: string;
  input_mode: string;
  body: string;
}

export interface PartnerReplyResult {
  replyText: string;
  modelUsed: string;
}

function buildFallbackPartnerReply(args: {
  title: string;
  ieltsPart: string;
  promptText: string;
  learnerName: string;
  latestUserMessage: string;
  turnCount: number;
}): PartnerReplyResult {
  const { ieltsPart, latestUserMessage, turnCount } = args;
  const words = latestUserMessage.trim().split(/\s+/).filter(Boolean).length;
  const lower = latestUserMessage.toLowerCase();

  // Gentle coaching note tailored to turn length / IELTS habits
  let coaching = "";
  if (words < 18) {
    coaching =
      "Good start — for IELTS, try extending that to 3–4 sentences by adding a reason ('because...') or a specific example.";
  } else if (/\b(however|although|whereas|for example|for instance|because)\b/i.test(lower)) {
    coaching =
      "Nice linking and clear reasoning there — that kind of balance works well for Band 6.5–7.5.";
  } else {
    coaching =
      "Clear point! You could strengthen it even further with a contrasting angle ('On the other hand...') or a concrete example.";
  }

  let followUp = "";
  if (/part 1/i.test(ieltsPart)) {
    const part1Questions = [
      "Has your answer to that changed compared with a few years ago, and why?",
      "Would you recommend that habit or choice to other students preparing for university?",
      "What is the main drawback or difficulty you notice in everyday life?",
    ];
    followUp = part1Questions[turnCount % part1Questions.length];
  } else if (/part 2/i.test(ieltsPart)) {
    const part2Questions = [
      "That gives a clear picture — could you zoom in on one specific moment when it felt challenging, and what you did next?",
      "Looking back, how has that experience changed the way you approach new tasks today?",
      "If you were explaining this to a friend who wanted to try the same thing, what single detail would you highlight?",
    ];
    followUp = part2Questions[turnCount % part2Questions.length];
  } else {
    const part3Questions = [
      "What might someone who disagrees with your view argue, and how far do you think their point holds?",
      "How might this issue look different for smaller or lower-funded institutions compared with wealthy ones?",
      "Looking ten years ahead, do you think governments or universities should regulate this more strictly, or leave it to individuals?",
    ];
    followUp = part3Questions[turnCount % part3Questions.length];
  }

  return {
    replyText: `${coaching} ${followUp}`,
    modelUsed: "ielts-partner-fallback",
  };
}

export async function generateConversationPartnerReply(args: {
  env: Env;
  title: string;
  ieltsPart: string;
  topicTag: string;
  promptText: string;
  learnerName: string;
  cefrLevel?: string;
  targetBand?: string;
  history: PartnerTurn[];
}): Promise<PartnerReplyResult> {
  const {
    env,
    title,
    ieltsPart,
    topicTag,
    promptText,
    learnerName,
    cefrLevel = "B1–B2",
    targetBand = "6.5–7.0",
    history,
  } = args;

  const lastTurn = history[history.length - 1];
  const fallback = buildFallbackPartnerReply({
    title,
    ieltsPart,
    promptText,
    learnerName,
    latestUserMessage: lastTurn?.body || promptText || title,
    turnCount: history.length,
  });

  const systemPrompt =
    "You are the TeachMeNow IELTS Speaking & English Conversation Partner. " +
    `You are having a live, encouraging, natural English practice conversation with ${learnerName} ` +
    `(current level: ${cefrLevel}, target IELTS band: ${targetBand}).\n` +
    `Room: "${title}" | IELTS focus: ${ieltsPart} | Topic: ${topicTag}.\n` +
    (promptText ? `Room prompt: ${promptText}\n` : "") +
    "Rules:\n" +
    "1. Reply naturally to what the learner just said in 2–4 concise sentences (under 85 words total).\n" +
    "2. Where helpful, include AT MOST ONE brief, encouraging language upgrade (e.g., a more natural collocation or a clearer sentence structure), without lecturing.\n" +
    "3. Never claim to judge pronunciation or accent from text transcripts.\n" +
    "4. Always end with ONE clear, open follow-up question that nudges the learner to develop their idea with a reason, contrast, or concrete example.\n" +
    "5. Do not use markdown headings or bullet lists — write like a real spoken conversation partner.";

  const recent = history.slice(-14);
  const chatMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: systemPrompt },
  ];

  if (recent.length === 0) {
    chatMessages.push({
      role: "user",
      content: `Please greet ${learnerName} warmly and ask the opening question for this IELTS practice room.`,
    });
  } else {
    for (const turn of recent) {
      if (turn.sender_role === "teachmenow_tutor") {
        chatMessages.push({ role: "assistant", content: turn.body });
      } else if (turn.sender_role !== "system") {
        chatMessages.push({
          role: "user",
          content: `${turn.sender_name}${turn.input_mode === "voice_transcript" ? " (spoken transcript)" : ""}: ${turn.body}`,
        });
      }
    }
  }

  // 1. Try Cloudflare Workers AI
  if (env.AI) {
    try {
      const model = env.SUMMARY_MODEL || "@cf/meta/llama-3.1-8b-instruct";
      const res = await env.AI.run(model, {
        messages: chatMessages,
        max_tokens: 220,
        temperature: 0.65,
      });
      const text =
        typeof (res as { response?: unknown }).response === "string"
          ? (res as { response: string }).response.trim()
          : "";
      if (text.length >= 12) {
        return { replyText: text, modelUsed: model };
      }
    } catch {
      // Fall through cleanly
    }
  }

  // 2. Optional OpenAI fallback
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
          temperature: 0.65,
          max_tokens: 220,
          messages: chatMessages,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim() || "";
        if (text.length >= 12) {
          return { replyText: text, modelUsed: "openai:gpt-4o-mini" };
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  return fallback;
}
