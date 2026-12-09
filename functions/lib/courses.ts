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

export const IELTS_COURSES: ProgrammeCourse[] = [
  {
    id: "english-bridge-ielts",
    slug: "english-bridge-to-ielts",
    title: "English Bridge to IELTS: Skills Starter",
    levelRange: "CEFR A2 – early B1",
    targetBand: "Foundation → Band 5.5+",
    format: "16 interactive Socratic lessons + 4-skill readiness check",
    lessonCount: 16,
    summary:
      "Builds everyday listening, reading, connected writing, and two-minute speaking fluency before moving into Academic exam preparation.",
    units: [
      "Unit 1 - Start and learn effectively",
      "Unit 2 - Listening and clarification",
      "Unit 3 - Reading for meaning and evidence",
      "Unit 4 - Time, sequence and plans",
      "Unit 5 - Connected writing",
      "Unit 6 - Speaking and interaction",
      "Unit 7 - Comparison and explanation",
      "Unit 8 - Independent use and IELTS readiness",
    ],
  },
  {
    id: "ielts-academic-animation",
    slug: "ielts-academic-animation",
    title: "IELTS Academic (Animation)",
    levelRange: "CEFR B1+ – B2",
    targetBand: "Band 6.0 – 7.5",
    format: "Continuous pause-and-ask animated lessons + AI Socratic tutor + drills",
    lessonCount: 58,
    summary:
      "Full four-skill IELTS Academic preparation with pause-and-ask animated videos, T1–T8 topic vocabulary & Band 7+ grammar, writing workshops, and speaking conversation workshops.",
    units: [
      "Unit 1 - Start using English",
      "Unit 2 - Listening (Parts 1–4, prediction & traps)",
      "Unit 3 - Reading (skimming, TFNG, matching & banks)",
      "Unit 4 - Writing Task 1 (charts, maps, processes & overviews)",
      "Topic Vocabulary & Grammar (T1–T8 for Band 7+)",
      "Unit 5 - Writing Task 2 (opinion, discussion, problem-solution)",
      "Unit 6 - Speaking (Parts 1–3 & Conversation Workshop)",
      "Unit 8 - Exam Strategy & Integrated Practice",
    ],
  },
  {
    id: "ielts-academic-text",
    slug: "ielts-academic-text",
    title: "IELTS Academic (Text & Dialogue)",
    levelRange: "CEFR B1+ – B2",
    targetBand: "Band 6.0 – 7.5",
    format: "Low-bandwidth Socratic text dialogue + audio clips + drills",
    lessonCount: 58,
    summary:
      "Complete four-skill IELTS Academic syllabus in fast, low-bandwidth interactive Socratic dialogue — ideal for institutional labs and mobile access.",
    units: [
      "Unit 1 - Start using English",
      "Unit 2 - Listening",
      "Unit 3 - Reading",
      "Unit 4 - Writing Task 1",
      "Topic Vocabulary & Grammar (T1–T8)",
      "Unit 5 - Writing Task 2",
      "Unit 6 - Speaking",
      "Unit 8 - Exam Strategy & Practice",
    ],
  },
  {
    id: "ielts-academic-tests",
    slug: "ielts-academic-tests",
    title: "IELTS Academic (Diagnostic & Mock Tests)",
    levelRange: "Diagnostic + Post-practice",
    targetBand: "Mock A baseline → Mock B review",
    format: "Two full 4-skill practice papers + guided study-plan review",
    lessonCount: 9,
    summary:
      "Mock A diagnostic before starting and Mock B after targeted practice, paired with an interactive results-review lesson that generates a study plan.",
    units: [
      "Start here - Mock A diagnostic (L / R / W / S)",
      "Read your results - Make a plan from your mock result",
      "After practice - Mock B (L / R / W / S)",
    ],
  },
];

export const PATHWAY_COURSES: Record<
  "bridge_to_academic" | "academic_animation" | "academic_text",
  { label: string; courseIds: string[]; totalLessons: number; startUnit: string }
> = {
  bridge_to_academic: {
    label: "Bridge to IELTS → Academic (Animation) + Mocks",
    courseIds: ["english-bridge-ielts", "ielts-academic-animation", "ielts-academic-tests"],
    totalLessons: 83,
    startUnit: "Bridge Unit 1 - Start and learn effectively",
  },
  academic_animation: {
    label: "IELTS Academic (Animation) + Mocks A & B",
    courseIds: ["ielts-academic-animation", "ielts-academic-tests"],
    totalLessons: 67,
    startUnit: "Mock A Diagnostic / Unit 1 - Start using English",
  },
  academic_text: {
    label: "IELTS Academic (Text) + Mocks A & B",
    courseIds: ["ielts-academic-text", "ielts-academic-tests"],
    totalLessons: 67,
    startUnit: "Mock A Diagnostic / Unit 1 - Start using English",
  },
};

export const SPEAKING_ROOM_TEMPLATES = [
  {
    title: "Speaking Part 1: Study, Work & Daily Routines",
    topicTag: "Speaking Part 1",
    ieltsPart: "Part 1 — Familiar Topics",
    promptText:
      "Answer naturally in 2–4 sentences per question, adding a reason or concrete example. Prompt: What kind of study environment helps you concentrate best, and has that changed over the last few years?",
  },
  {
    title: "Speaking Part 2: Turn a Detail into a Two-Minute Story",
    topicTag: "Speaking Part 2",
    ieltsPart: "Part 2 — The Long Turn",
    promptText:
      "Describe a useful skill or course you learned outside a traditional classroom. Explain what it was, why you started, what part was difficult, and how it helps you now.",
  },
  {
    title: "Speaking Part 3: Technology, AI & Higher Education",
    topicTag: "T2 Technology & Education",
    ieltsPart: "Part 3 — Abstract Discussion",
    promptText:
      "Do universities rely too heavily on digital tools for assessment and tutoring? Weigh both benefits and limitations, and give a specific example to support your position.",
  },
  {
    title: "Writing Task 2 Debate: Public Funding & Environment",
    topicTag: "T3 Environment & T7 Policy",
    ieltsPart: "Task 2 / Part 3 Synthesis",
    promptText:
      "Some people argue governments should prioritise affordable public transport over subsidising electric cars. Discuss both views and test how far your main claim reaches.",
  },
  {
    title: "Co-Design & Learner Diary: What Helped or Felt Unfamiliar?",
    topicTag: "With, Not For Co-Design",
    ieltsPart: "Learner Diary & Co-Design",
    promptText:
      "Write or speak in English or any language you prefer: Which IELTS topic or AI tutor prompt helped you most this week, what felt culturally unfamiliar or frustrating, and what topic would you like to add or replace?",
  },
];
