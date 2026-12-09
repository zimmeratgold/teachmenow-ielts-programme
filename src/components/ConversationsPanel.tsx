import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Download,
  MessageSquarePlus,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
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
  const [aiPartnerAutoReply, setAiPartnerAutoReply] = useState(true);
  const [readAloud, setReadAloud] = useState(false);
  const [sending, setSending] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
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
  const chatEndRef = useRef<HTMLDivElement | null>(null);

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
      setAiPartnerAutoReply(res.conversation.kind === "speaking_room");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversation.");
    }
  }

  useEffect(() => {
    if (activeId) {
      void loadDetail(activeId);
    }
  }, [activeId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [detail?.messages.length]);

  function speakText(text: string) {
    if (!readAloud || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "en-GB";
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore browser TTS restriction
    }
  }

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

  async function handleQuickStartAiRoom(template: SpeakingTemplate) {
    setError(null);
    setNotice(null);
    setAiThinking(true);
    try {
      const res = await apiFetch<{ conversation: ConversationItem }>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({
          kind: "speaking_room",
          title: template.title,
          learnerId: isStaff ? learners[0]?.id || null : user.learnerId || null,
          topicTag: template.topicTag,
          ieltsPart: template.ieltsPart,
          promptText: template.promptText,
        }),
      });
      await onRefreshConversations();
      setFilter("all");
      setActiveId(res.conversation.id);
      setNotice(
        `Started live AI Speaking Practice: "${res.conversation.title}". Reply by typing or using Voice Dictation.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start AI speaking room.");
    } finally {
      setAiThinking(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    setSending(true);
    if (aiPartnerAutoReply) setAiThinking(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        message: ConversationMessage;
        aiMessage: ConversationMessage | null;
      }>(`/api/conversations/${activeId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          body: draft.trim(),
          inputMode,
          requestAiReply: aiPartnerAutoReply,
        }),
      });
      setDraft("");
      setInputMode("text");
      await loadDetail(activeId);
      await onRefreshConversations();
      if (res.aiMessage?.body) {
        speakText(res.aiMessage.body);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setSending(false);
      setAiThinking(false);
    }
  }

  async function handleAskAiReply() {
    if (!activeId) return;
    setAiThinking(true);
    setError(null);
    try {
      const res = await apiFetch<{ aiMessage: ConversationMessage | null }>(
        `/api/conversations/${activeId}/ai-reply`,
        { method: "POST" }
      );
      await loadDetail(activeId);
      await onRefreshConversations();
      if (res.aiMessage?.body) {
        speakText(res.aiMessage.body);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI partner could not reply.");
    } finally {
      setAiThinking(false);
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
    setNewOpening("");
  }

  const latestSummary = detail?.summaries[0] || null;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Online Conversations — AI Practice, Mentor Check-ins &amp; Summaries</h1>
          <p>
            Practise live English with the <strong>TeachMeNow AI Speaking Partner</strong>{" "}
            (type or speak aloud), message coordinators, and review AI-generated summaries
            synced with <strong>teachmenow.ai</strong>.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowNewModal(true)}>
          <MessageSquarePlus size={16} /> New Custom Conversation
        </button>
      </div>

      {/* Plain-English Transparency Notice ("With, Not For") */}
      <div
        className="alert"
        style={{
          marginBottom: "0.85rem",
          background: "var(--surface)",
          fontSize: "0.82rem",
          color: "var(--muted)",
        }}
      >
        <strong style={{ color: "var(--ink)" }}>
          Ethics &amp; Transparency (&ldquo;With, Not For&rdquo;):
        </strong>{" "}
        Conversations, pastoral check-ins, and learner diary reflections (in any
        language) are logged and can be summarised by AI to support your IELTS
        progress, your tutor/charity coordinator, and the{" "}
        <em>With, Not For</em> pilot (E-TEACH, Goldsmiths &amp; TeachMeNow). You
        retain ownership of your diary content, can read or export transcripts
        anytime, and participation is never linked to immigration or benefits
        decisions.
      </div>

      {/* Quick-launch AI Speaking Practice bar */}
      {speakingTemplates.length > 0 && (
        <div
          className="card"
          style={{
            marginBottom: "1rem",
            padding: "0.95rem 1.15rem",
            background: "var(--primary-soft)",
            borderColor: "var(--primary-ring)",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.65rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Bot size={18} color="var(--primary-dark)" />
              <span style={{ fontSize: "0.86rem", fontWeight: 600, color: "var(--primary-dark)" }}>
                Start an instant live AI English Speaking session:
              </span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
              {speakingTemplates.map((t) => (
                <button
                  key={t.title}
                  className="btn btn-secondary btn-sm"
                  disabled={aiThinking}
                  onClick={() => handleQuickStartAiRoom(t)}
                >
                  <Sparkles size={13} /> {t.ieltsPart}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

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
          { id: "all", label: "All Conversations" },
          { id: "speaking_room", label: "AI Speaking & Co-Design" },
          { id: "mentor_thread", label: "Pastoral Check-ins & Tutors" },
          { id: "tutor_sync", label: "Synced from teachmenow.ai" },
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
        {/* Column 1: Conversation Threads */}
        <div>
          <div style={{ marginBottom: "0.45rem" }}>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--muted)" }}>
              1. Conversation Threads
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--muted-light)" }}>
              Pick an AI speaking room, mentor thread, or teachmenow.ai sync.
            </div>
          </div>
          <div className="conv-list">
            {filteredConversations.length === 0 ? (
              <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--muted)", fontSize: "0.88rem" }}>
                No conversations in this category yet. Start an AI Speaking session above!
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
                        ? "AI Speaking Practice"
                        : c.kind === "tutor_sync"
                          ? "teachmenow.ai Sync"
                          : "Mentor Check-in"}
                    </span>
                    <span style={{ fontSize: "0.73rem", color: "var(--muted-light)" }}>
                      {c.message_count} turn{c.message_count === 1 ? "" : "s"}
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
        </div>

        {/* Columns 2 & 3: Active Logged Transcript + AI Summary */}
        {detail ? (
          <div className="conv-detail-grid">
            {/* Column 2: Verbatim Logged Conversation */}
            <div>
              <div style={{ marginBottom: "0.45rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--muted)" }}>
                  2. Live Logged Conversation (Verbatim Transcript)
                </div>
                <div style={{ fontSize: "0.78rem", color: "var(--muted-light)" }}>
                  Every typed or voice-dictated turn and AI reply is permanently recorded here.
                </div>
              </div>
              <div className="chat-box">
                <div className="chat-head">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem" }}>
                    <div>
                      <h2 style={{ margin: "0 0 0.25rem", fontSize: "1.06rem" }}>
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
                      <strong>Topic Prompt:</strong> {detail.conversation.prompt_text}
                    </div>
                  )}
                </div>

                <div className="chat-messages">
                  {detail.messages.length === 0 ? (
                    <p style={{ color: "var(--muted)", fontSize: "0.88rem", textAlign: "center" }}>
                      No turns yet. Send a message below or click &ldquo;Ask AI Partner to reply&rdquo;.
                    </p>
                  ) : (
                    detail.messages.map((m) => (
                      <div key={m.id} className={`msg-bubble role-${m.sender_role}`}>
                        <div className="msg-meta">
                          <strong style={{ color: "var(--ink)" }}>{m.sender_name}</strong>
                          <span
                            className={`pill ${
                              m.sender_role === "teachmenow_tutor" ? "pill-teal" : ""
                            }`}
                          >
                            {m.sender_role === "teachmenow_tutor"
                              ? "AI Speaking Partner"
                              : m.sender_role.replace("_", " ")}
                          </span>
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
                  {aiThinking && (
                    <div className="msg-bubble role-teachmenow_tutor" style={{ opacity: 0.8 }}>
                      <div className="msg-meta">
                        <strong>TeachMeNow Speaking Partner (AI)</strong>
                        <span className="pill pill-teal">Thinking...</span>
                      </div>
                      <p className="msg-body">Preparing a natural follow-up response...</p>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form className="chat-composer" onSubmit={handleSendMessage}>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.5rem",
                      fontSize: "0.8rem",
                      color: "var(--muted)",
                    }}
                  >
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={aiPartnerAutoReply}
                        onChange={(e) => setAiPartnerAutoReply(e.target.checked)}
                      />
                      <Bot size={14} color="var(--primary-dark)" />
                      <span>
                        <strong>AI Speaking Partner replies automatically</strong>
                      </span>
                    </label>
                    <button
                      type="button"
                      className={`btn btn-sm ${readAloud ? "btn-soft" : "btn-ghost"}`}
                      onClick={() => setReadAloud((v) => !v)}
                      title="Speak AI partner replies aloud using browser audio"
                    >
                      {readAloud ? <Volume2 size={14} /> : <VolumeX size={14} />}
                      {readAloud ? "Audio Replies: ON" : "Audio Replies: OFF"}
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      aiPartnerAutoReply
                        ? "Type or dictate your English answer — the AI Speaking Partner will reply and ask a follow-up..."
                        : "Write a logged message for this thread..."
                    }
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
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.45rem" }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${isRecording ? "btn-danger" : "btn-secondary"}`}
                        onClick={toggleVoiceDictation}
                      >
                        {isRecording ? <MicOff size={14} /> : <Mic size={14} />}
                        {isRecording ? "Stop Dictation" : "Speak Answer"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={aiThinking || sending}
                        onClick={handleAskAiReply}
                      >
                        <Bot size={14} /> Ask AI to Reply
                      </button>
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={sending || aiThinking || !draft.trim()}
                    >
                      <Send size={14} />{" "}
                      {sending
                        ? aiPartnerAutoReply
                          ? "Logging & getting AI reply..."
                          : "Logging..."
                        : aiPartnerAutoReply
                          ? "Send & Get AI Reply"
                          : "Send & Log"}
                    </button>
                  </div>
                  {inputMode === "voice_transcript" && (
                    <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                      Captured as a voice transcript (useful for vocabulary &amp; structure; live audio review is still needed for pronunciation).
                    </div>
                  )}
                </form>
              </div>
            </div>

            {/* Column 3: AI Summary & Institutional Report */}
            <div>
              <div style={{ marginBottom: "0.45rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--muted)" }}>
                  3. AI Summary &amp; Next Steps
                </div>
                <div style={{ fontSize: "0.78rem", color: "var(--muted-light)" }}>
                  Distils the conversation into IELTS insights &amp; syncs back to teachmenow.ai.
                </div>
              </div>
              <div className="summary-panel">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    <Sparkles size={18} color="var(--primary-dark)" />
                    <h3 style={{ margin: 0, fontSize: "1.02rem" }}>Coordinator &amp; Tutor Digest</h3>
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
                      <div style={{ fontSize: "0.74rem", color: "var(--muted)", marginTop: "0.45rem", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.4rem" }}>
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
                    No summary generated yet. After a few turns, click{" "}
                    <strong>Summarise Conversation Now</strong> to produce an IELTS
                    overview using Cloudflare Workers AI.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="card">
            <p>Select a conversation on the left or start an instant AI Speaking session above.</p>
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
                  QUICK IELTS AI SPEAKING TEMPLATES:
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
                    <option value="speaking_room">AI Speaking Practice Room (Live AI partner)</option>
                    <option value="mentor_thread">Mentor Check-in Thread (Coordinator ↔ Learner)</option>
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
                  placeholder="Optional prompt pinned at the top of the room..."
                />
              </div>
              <div className="field">
                <label>Opening Message (leave blank to let AI Speaking Partner open)</label>
                <textarea
                  rows={2}
                  value={newOpening}
                  onChange={(e) => setNewOpening(e.target.value)}
                  placeholder="Optional manual opening note..."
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
