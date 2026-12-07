import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  MessageSquarePlus,
  Mic,
  MicOff,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  apiFetch,
  formatShortDate,
  type ConversationItem,
  type ConversationMessage,
  type ConversationSummary,
  type LearnerRecord,
  type SpeakingTemplate,
  type UserSession,
} from "../lib/api";

interface ConversationsPanelProps {
  user: UserSession;
  learners: LearnerRecord[];
  conversations: ConversationItem[];
  speakingTemplates: SpeakingTemplate[];
  onRefreshConversations: () => Promise<void>;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export const ConversationsPanel: React.FC<ConversationsPanelProps> = ({
  user,
  learners,
  conversations,
  speakingTemplates,
  onRefreshConversations,
}) => {
  const isStaff = user.role === "institution_admin" || user.role === "coordinator";
  const [filter, setFilter] = useState<"all" | "speaking_room" | "mentor_thread" | "tutor_sync">("all");
  const [activeId, setActiveId] = useState<string | null>(conversations[0]?.id || null);
  const [detail, setDetail] = useState<{
    conversation: ConversationItem;
    messages: ConversationMessage[];
    summaries: ConversationSummary[];
  } | null>(null);

  const [draft, setDraft] = useState("");
  const [inputMode, setInputMode] = useState<"text" | "voice_transcript">("text");
  const [isRecording, setIsRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [summarising, setSummarising] = useState(false);
  const [syncSummaryToTmn, setSyncSummaryToTmn] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create conversation modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [newKind, setNewKind] = useState<"speaking_room" | "mentor_thread">("speaking_room");
  const [newTitle, setNewTitle] = useState("");
  const [newLearnerId, setNewLearnerId] = useState<string>("");
  const [newTopic, setNewTopic] = useState("Speaking Practice");
  const [newPart, setNewPart] = useState("Part 3 — Abstract Discussion");
  const [newPrompt, setNewPrompt] = useState("");
  const [newOpening, setNewOpening] = useState("");

  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);

  const filteredConversations = conversations.filter((c) =>
    filter === "all" ? true : c.kind === filter
  );

  useEffect(() => {
    if (!activeId && filteredConversations.length > 0) {
      setActiveId(filteredConversations[0].id);
    }
  }, [activeId, filteredConversations]);

  async function loadDetail(id: string) {
    try {
      const res = await apiFetch<{
        conversation: ConversationItem;
        messages: ConversationMessage[];
        summaries: ConversationSummary[];
      }>(`/api/conversations/${id}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversation.");
    }
  }

  useEffect(() => {
    if (activeId) {
      void loadDetail(activeId);
    }
  }, [activeId]);

  function toggleVoiceDictation() {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Voice dictation is not supported in this browser; please type your response.");
      return;
    }

    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }

    setError(null);
    const rec = new SpeechRec();
    rec.lang = "en-GB";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event) => {
      let appended = "";
      for (let i = 0; i < event.results.length; i++) {
        appended += event.results[i][0].transcript + " ";
      }
      setDraft((prev) => `${prev ? prev.trim() + " " : ""}${appended.trim()}`);
      setInputMode("voice_transcript");
    };
    rec.onend = () => setIsRecording(false);
    rec.onerror = () => setIsRecording(false);

    recognitionRef.current = rec;
    rec.start();
    setIsRecording(true);
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/conversations/${activeId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: draft.trim(), inputMode }),
      });
      setDraft("");
      setInputMode("text");
      await loadDetail(activeId);
      await onRefreshConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setSending(false);
    }
  }

  async function handleSummarise() {
    if (!activeId) return;
    setSummarising(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        summary: ConversationSummary;
      }>(`/api/conversations/${activeId}/summarise`, {
        method: "POST",
        body: JSON.stringify({ syncToTeachMeNow: syncSummaryToTmn }),
      });
      setNotice(
        `Summary generated (${res.summary.model_used})${
          res.summary.synced_to_teachmenow ? " and synced to teachmenow.ai." : "."
        }`
      );
      await loadDetail(activeId);
      await onRefreshConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Summarisation failed.");
    } finally {
      setSummarising(false);
    }
  }

  async function handleCreateConversation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ conversation: ConversationItem }>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({
          kind: newKind,
          title: newTitle,
          learnerId: newLearnerId || null,
          topicTag: newTopic,
          ieltsPart: newPart,
          promptText: newPrompt,
          openingMessage: newOpening,
        }),
      });
      setShowNewModal(false);
      setNewTitle("");
      setNewPrompt("");
      setNewOpening("");
      await onRefreshConversations();
      setActiveId(res.conversation.id);
      setNotice(`Created "${res.conversation.title}". All turns will be logged automatically.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create conversation.");
    }
  }

  function applyTemplate(t: SpeakingTemplate) {
    setNewKind("speaking_room");
    setNewTitle(t.title);
    setNewTopic(t.topicTag);
    setNewPart(t.ieltsPart);
    setNewPrompt(t.promptText);
    setNewOpening(`Discussion prompt: ${t.promptText}`);
  }

  const latestSummary = detail?.summaries[0] || null;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Online Conversations — Logged &amp; Summarised</h1>
          <p>
            Run IELTS speaking &amp; discussion rooms and coordinator mentor threads.
            Every message is persistently logged, summarised on demand, and synced with{" "}
            <strong>teachmenow.ai</strong>.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowNewModal(true)}>
          <MessageSquarePlus size={16} /> New Conversation
        </button>
      </div>

      {notice && (
        <div className="alert alert-success" style={{ marginBottom: "1rem" }}>
          {notice}
        </div>
      )}
      {error && (
        <div className="alert alert-error" style={{ marginBottom: "1rem" }}>
          {error}
        </div>
      )}

      {/* Filter pills */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginBottom: "1rem" }}>
        {[
          { id: "all", label: "All Logged Threads" },
          { id: "speaking_room", label: "Speaking & Discussion Rooms" },
          { id: "mentor_thread", label: "Mentor Check-ins" },
          { id: "tutor_sync", label: "teachmenow.ai Tutor Syncs" },
        ].map((f) => (
          <button
            key={f.id}
            className={`btn btn-sm ${filter === f.id ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setFilter(f.id as typeof filter)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="conv-grid">
        {/* Thread list */}
        <div className="conv-list">
          {filteredConversations.length === 0 ? (
            <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--muted)", fontSize: "0.88rem" }}>
              No conversations in this category yet.
            </div>
          ) : (
            filteredConversations.map((c) => (
              <button
                key={c.id}
                className={`conv-item ${activeId === c.id ? "active" : ""}`}
                onClick={() => setActiveId(c.id)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem" }}>
                  <span
                    className={`pill ${
                      c.kind === "speaking_room"
                        ? "pill-teal"
                        : c.kind === "tutor_sync"
                          ? "pill-blue"
                          : "pill-amber"
                    }`}
                  >
                    {c.kind === "speaking_room"
                      ? "Speaking Room"
                      : c.kind === "tutor_sync"
                        ? "TMN AI Sync"
                        : "Mentor Thread"}
                  </span>
                  <span style={{ fontSize: "0.73rem", color: "var(--muted-light)" }}>
                    {c.message_count} msg{c.message_count === 1 ? "" : "s"}
                  </span>
                </div>
                <div style={{ fontWeight: 600, fontSize: "0.9rem", color: "var(--ink)" }}>
                  {c.title}
                </div>
                {c.learner_name && (
                  <div style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
                    Learner: {c.learner_name}
                  </div>
                )}
                <div style={{ fontSize: "0.74rem", color: "var(--muted-light)" }}>
                  Updated {formatShortDate(c.last_message_at)}
                  {c.latest_summary_at ? " · Summarised" : ""}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Active Conversation + Summary */}
        {detail ? (
          <div className="conv-detail-grid">
            {/* Verbatim Logged Transcript */}
            <div className="chat-box">
              <div className="chat-head">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem" }}>
                  <div>
                    <h2 style={{ margin: "0 0 0.25rem", fontSize: "1.08rem" }}>
                      {detail.conversation.title}
                    </h2>
                    <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                      {detail.conversation.ielts_part} · {detail.conversation.topic_tag} ·{" "}
                      <strong>{detail.messages.length} logged turn(s)</strong>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "0.35rem" }}>
                    <a
                      className="btn btn-secondary btn-sm"
                      href={`/api/conversations/${detail.conversation.id}/export?format=markdown`}
                    >
                      <Download size={13} /> .md
                    </a>
                    <a
                      className="btn btn-secondary btn-sm"
                      href={`/api/conversations/${detail.conversation.id}/export?format=json`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      JSON
                    </a>
                  </div>
                </div>
                {detail.conversation.prompt_text && (
                  <div
                    className="alert"
                    style={{ marginTop: "0.7rem", background: "var(--surface)", fontSize: "0.83rem" }}
                  >
                    <strong>Prompt / Focus:</strong> {detail.conversation.prompt_text}
                  </div>
                )}
              </div>

              <div className="chat-messages">
                {detail.messages.length === 0 ? (
                  <p style={{ color: "var(--muted)", fontSize: "0.88rem", textAlign: "center" }}>
                    No messages yet. Post the opening turn below.
                  </p>
                ) : (
                  detail.messages.map((m) => (
                    <div key={m.id} className={`msg-bubble role-${m.sender_role}`}>
                      <div className="msg-meta">
                        <strong style={{ color: "var(--ink)" }}>{m.sender_name}</strong>
                        <span className="pill">{m.sender_role.replace("_", " ")}</span>
                        {m.input_mode === "voice_transcript" && (
                          <span className="pill pill-amber">Voice transcript</span>
                        )}
                        {m.input_mode === "webhook" && (
                          <span className="pill pill-blue">From teachmenow.ai</span>
                        )}
                        <span style={{ marginLeft: "auto" }}>
                          {m.word_count} words · {formatShortDate(m.created_at)}
                        </span>
                      </div>
                      <p className="msg-body">{m.body}</p>
                    </div>
                  ))
                )}
              </div>

              <form className="chat-composer" onSubmit={handleSendMessage}>
                <textarea
                  rows={3}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write a message or use Voice Dictation for spoken IELTS practice (every turn is logged)..."
                  style={{
                    width: "100%",
                    padding: "0.6rem 0.75rem",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "var(--radius-sm)",
                    resize: "vertical",
                  }}
                />
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.5rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${isRecording ? "btn-danger" : "btn-secondary"}`}
                      onClick={toggleVoiceDictation}
                    >
                      {isRecording ? <MicOff size={14} /> : <Mic size={14} />}
                      {isRecording ? "Stop Dictation" : "Dictate Spoken Answer"}
                    </button>
                    {inputMode === "voice_transcript" && (
                      <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                        Logged as transcript (audio review required for pronunciation).
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={sending || !draft.trim()}
                  >
                    <Send size={14} /> {sending ? "Logging..." : "Send & Log"}
                  </button>
                </div>
              </form>
            </div>

            {/* AI Summarisation Panel */}
            <div className="summary-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <Sparkles size={18} color="var(--primary-dark)" />
                  <h3 style={{ margin: 0, fontSize: "1.02rem" }}>Conversation Summary</h3>
                </div>
                {latestSummary && (
                  <span className="pill pill-teal">{latestSummary.model_used}</span>
                )}
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: "0.45rem", fontSize: "0.82rem", color: "var(--muted)" }}>
                <input
                  type="checkbox"
                  checked={syncSummaryToTmn}
                  onChange={(e) => setSyncSummaryToTmn(e.target.checked)}
                />
                Push summary back to <strong>teachmenow.ai</strong> tutor context
              </label>

              <button
                className="btn btn-soft"
                disabled={summarising || detail.messages.length === 0}
                onClick={handleSummarise}
              >
                <Sparkles size={15} />
                {summarising
                  ? "Summarising conversation..."
                  : latestSummary
                    ? "Refresh AI Summary"
                    : "Summarise Conversation Now"}
              </button>

              {latestSummary ? (
                <>
                  <div className="alert" style={{ background: "var(--surface-subtle)" }}>
                    <div style={{ fontSize: "0.88rem", color: "var(--ink)" }}>
                      {latestSummary.summary_text}
                    </div>
                    <div style={{ fontSize: "0.74rem", color: "var(--muted)", marginTop: "0.45rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                      Covered {latestSummary.message_count_covered} turn(s) ·{" "}
                      {formatShortDate(latestSummary.created_at)}
                      {latestSummary.synced_to_teachmenow ? (
                        <span className="pill pill-teal">
                          <CheckCircle2 size={11} /> Synced to teachmenow.ai
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    <strong style={{ fontSize: "0.82rem" }}>Key Topics</strong>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", marginTop: "0.35rem" }}>
                      {latestSummary.key_topics.map((t) => (
                        <span key={t} className="pill">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <strong style={{ fontSize: "0.82rem" }}>Observed Strengths</strong>
                    <ul className="summary-list">
                      {latestSummary.strengths.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <strong style={{ fontSize: "0.82rem" }}>Repair Priorities</strong>
                    <ul className="summary-list">
                      {latestSummary.repair_priorities.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <strong style={{ fontSize: "0.82rem" }}>Recommended TeachMeNow Lessons</strong>
                    <ul className="summary-list">
                      {latestSummary.recommended_lessons.map((l) => (
                        <li key={l}>
                          <strong>{l}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <strong style={{ fontSize: "0.82rem" }}>Action Items</strong>
                    <ul className="summary-list">
                      {latestSummary.action_items.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <p style={{ fontSize: "0.86rem", color: "var(--muted)", margin: 0 }}>
                  No summary generated for this thread yet. Click{" "}
                  <strong>Summarise Conversation Now</strong> to produce a structured
                  IELTS overview using Cloudflare Workers AI.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="card">
            <p>Select a conversation on the left or start a new one.</p>
          </div>
        )}
      </div>

      {/* New Conversation Modal */}
      {showNewModal && (
        <div className="modal-backdrop" onClick={() => setShowNewModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.9rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Start a Logged Online Conversation</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowNewModal(false)}>
                <X size={16} />
              </button>
            </div>

            {speakingTemplates.length > 0 && (
              <div style={{ marginBottom: "1rem" }}>
                <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--muted)", marginBottom: "0.4rem" }}>
                  QUICK IELTS SPEAKING / DEBATE TEMPLATES:
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                  {speakingTemplates.map((t) => (
                    <button
                      key={t.title}
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => applyTemplate(t)}
                    >
                      {t.ieltsPart}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form className="form-stack" onSubmit={handleCreateConversation}>
              <div className="form-row">
                <div className="field">
                  <label>Conversation Type</label>
                  <select
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as "speaking_room" | "mentor_thread")}
                  >
                    <option value="speaking_room">IELTS Speaking / Discussion Room</option>
                    <option value="mentor_thread">Coordinator ↔ Learner Mentor Thread</option>
                  </select>
                </div>
                {isStaff && (
                  <div className="field">
                    <label>Link to Learner (optional for rooms)</label>
                    <select value={newLearnerId} onChange={(e) => setNewLearnerId(e.target.value)}>
                      <option value="">All learners / Cohort room</option>
                      {learners.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.full_name} ({l.cohort})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="field">
                <label>Conversation Title</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Speaking Part 2: Describing a Useful Skill"
                />
              </div>
              <div className="form-row">
                <div className="field">
                  <label>Topic Tag</label>
                  <input value={newTopic} onChange={(e) => setNewTopic(e.target.value)} />
                </div>
                <div className="field">
                  <label>IELTS Component / Part</label>
                  <input value={newPart} onChange={(e) => setNewPart(e.target.value)} />
                </div>
              </div>
              <div className="field">
                <label>Discussion Prompt / Goal</label>
                <textarea
                  rows={2}
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                  placeholder="Optional prompt shown pinned at the top of the conversation..."
                />
              </div>
              <div className="field">
                <label>Opening Message (optional)</label>
                <textarea
                  rows={2}
                  value={newOpening}
                  onChange={(e) => setNewOpening(e.target.value)}
                  placeholder="Write the first question or welcome note..."
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowNewModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Create &amp; Start Logging
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
