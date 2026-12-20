import React, { useMemo, useState } from "react";
import {
  Copy,
  DownloadCloud,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import {
  apiFetch,
  formatShortDate,
  type LearnerRecord,
  type UserSession,
} from "../lib/api";

interface LearnersPanelProps {
  user: UserSession;
  learners: LearnerRecord[];
  stats: { total: number; active: number; synced: number; avgProgress: number };
  conversationCount: number;
  onRefresh: () => Promise<void>;
  onOpenConversations: () => void;
}

const PATHWAY_LABELS: Record<LearnerRecord["pathway"], string> = {
  bridge_to_academic: "Bridge → Academic (Animation)",
  academic_animation: "IELTS Academic (Animation)",
  academic_text: "IELTS Academic (Text)",
};

export const LearnersPanel: React.FC<LearnersPanelProps> = ({
  user,
  learners,
  stats,
  conversationCount,
  onRefresh,
  onOpenConversations,
}) => {
  const isStaff = user.role === "institution_admin" || user.role === "coordinator";
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [selectedLearner, setSelectedLearner] = useState<LearnerRecord | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add learner form
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [studentRef, setStudentRef] = useState("");
  const [cohort, setCohort] = useState("Widening Access Autumn 2026");
  const [cefrLevel, setCefrLevel] = useState("B1");
  const [targetBand, setTargetBand] = useState("6.5");
  const [pathway, setPathway] = useState<LearnerRecord["pathway"]>("academic_animation");
  const [notes, setNotes] = useState("");
  const [autoSync, setAutoSync] = useState(true);

  // Bulk CSV form
  const [csvText, setCsvText] = useState(
    "fullName,email,studentRef,cohort,cefrLevel,targetBand,pathway\n" +
      "Mei Lin,mei.lin@example.edu,STU-101,Autumn 2026,B1,6.5,academic_animation\n" +
      "Omar Farooq,omar.farooq@example.edu,STU-102,Autumn 2026,A2,6.0,bridge_to_academic"
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return learners;
    return learners.filter(
      (l) =>
        l.full_name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.cohort.toLowerCase().includes(q) ||
        (l.student_ref || "").toLowerCase().includes(q)
    );
  }, [learners, search]);

  async function handleAddLearner(e: React.FormEvent) {
    e.preventDefault();
    setActionErr(null);
    setActionMsg(null);
    setBusyId("add");
    try {
      await apiFetch("/api/learners", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          email,
          studentRef,
          cohort,
          cefrLevel,
          targetBand,
          pathway,
          notes,
          autoSync,
        }),
      });
      setShowAddModal(false);
      setFullName("");
      setEmail("");
      setStudentRef("");
      setNotes("");
      setActionMsg(
        `Enrolled ${fullName} and ${autoSync ? "synced to teachmenow.ai" : "queued for sync"}. An invite email is sent when email is configured; otherwise copy the invite code.`
      );
      await onRefresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not enrol learner.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    setActionErr(null);
    setActionMsg(null);
    setBusyId("bulk");
    try {
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const startIdx = lines[0]?.toLowerCase().includes("email") ? 1 : 0;
      const rows = lines.slice(startIdx).map((line) => {
        const cols = line.split(",").map((c) => c.trim());
        const rawPathway = cols[6] as LearnerRecord["pathway"] | undefined;
        return {
          fullName: cols[0] || "",
          email: cols[1] || "",
          studentRef: cols[2] || "",
          cohort: cols[3] || "Autumn 2026",
          cefrLevel: cols[4] || "B1",
          targetBand: cols[5] || "6.5",
          pathway:
            rawPathway === "bridge_to_academic" ||
            rawPathway === "academic_animation" ||
            rawPathway === "academic_text"
              ? rawPathway
              : undefined,
        };
      });

      const res = await apiFetch<{ createdCount: number; skippedCount: number }>(
        "/api/learners/bulk",
        {
          method: "POST",
          body: JSON.stringify({ rows, autoSync: true }),
        }
      );
      setShowBulkModal(false);
      setActionMsg(
        `Bulk enrolment complete: ${res.createdCount} learner(s) enrolled & synced, ${res.skippedCount} skipped.`
      );
      await onRefresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Bulk import failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleResendInvite(learner: LearnerRecord) {
    setBusyId(`invite-${learner.id}`);
    setActionErr(null);
    setActionMsg(null);
    try {
      await apiFetch(`/api/learners/${learner.id}/resend-invite`, { method: "POST" });
      setActionMsg(`Invitation resent to ${learner.email}.`);
      await onRefresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not resend the invitation.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSyncLearner(learner: LearnerRecord) {
    setBusyId(learner.id);
    setActionErr(null);
    setActionMsg(null);
    try {
      await apiFetch(`/api/learners/${learner.id}/sync`, { method: "POST" });
      setActionMsg(`Synced ${learner.full_name} to teachmenow.ai.`);
      await onRefresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handlePullProgress(learner: LearnerRecord) {
    setBusyId(`pull-${learner.id}`);
    setActionErr(null);
    setActionMsg(null);
    try {
      await apiFetch(`/api/learners/${learner.id}/pull-progress`, { method: "POST" });
      setActionMsg(`Pulled latest lesson progress for ${learner.full_name} from teachmenow.ai.`);
      await onRefresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Pull failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleLaunchTeachMeNow(learner: LearnerRecord, courseId?: string) {
    setBusyId(`launch-${learner.id}`);
    setActionErr(null);
    try {
      const res = await apiFetch<{ launchUrl: string; mode: string }>(
        `/api/learners/${learner.id}/launch`,
        {
          method: "POST",
          body: JSON.stringify({ courseId }),
        }
      );
      setActionMsg(
        `Generated signed teachmenow.ai launch URL (${res.mode} mode): ${res.launchUrl}`
      );
      window.open(res.launchUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not launch session.");
    } finally {
      setBusyId(null);
    }
  }

  // Learner personal dashboard
  if (!isStaff) {
    const me = learners[0];
    return (
      <div>
        <div className="page-head">
          <div>
            <h1>Welcome back, {user.fullName}</h1>
            <p>Your personal TeachMeNow IELTS pathway, mock progress, and launchpad.</p>
          </div>
          {me && (
            <button
              className="btn btn-primary"
              disabled={busyId === `launch-${me.id}`}
              onClick={() => handleLaunchTeachMeNow(me)}
            >
              Continue on teachmenow.ai
              <ExternalLink size={15} />
            </button>
          )}
        </div>

        {actionMsg && (
          <div className="alert alert-success" style={{ marginBottom: "1rem" }}>
            {actionMsg}
          </div>
        )}
        {actionErr && (
          <div className="alert alert-error" style={{ marginBottom: "1rem" }}>
            {actionErr}
          </div>
        )}

        {me ? (
          <>
            <div className="kpi-grid">
              <div className="kpi-card">
                <div className="kpi-label">Target Band</div>
                <div className="kpi-value">Band {me.target_band}</div>
                <div className="kpi-sub">Starting level: CEFR {me.cefr_level}</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Course Progress</div>
                <div className="kpi-value">{me.progress_pct}%</div>
                <div className="kpi-sub">
                  {me.lessons_completed} of {me.total_lessons} lessons completed
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Cohort</div>
                <div className="kpi-value" style={{ fontSize: "1.1rem" }}>
                  {me.cohort}
                </div>
                <div className="kpi-sub">{PATHWAY_LABELS[me.pathway]}</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Online Conversations</div>
                <div className="kpi-value">{conversationCount}</div>
                <div className="kpi-sub">
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ padding: 0, color: "var(--primary-dark)" }}
                    onClick={onOpenConversations}
                  >
                    Open mentor &amp; speaking rooms →
                  </button>
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <h3>Current TeachMeNow Focus</h3>
                <p style={{ marginBottom: "0.9rem" }}>{me.current_unit}</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginBottom: "1rem" }}>
                  {me.assigned_courses.map((cid) => (
                    <button
                      key={cid}
                      className="btn btn-soft btn-sm"
                      onClick={() => handleLaunchTeachMeNow(me, cid)}
                    >
                      Launch {cid} <ExternalLink size={13} />
                    </button>
                  ))}
                </div>
                <p style={{ fontSize: "0.82rem" }}>
                  teachmenow.ai ID: <code>{me.teachmenow_user_id || "Pending sync"}</code> · Last
                  synced: {formatShortDate(me.last_synced_at)}
                </p>
              </div>

              <div className="card">
                <h3>Diagnostic &amp; Practice Mocks (A &amp; B)</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem", marginTop: "0.6rem" }}>
                  <div className="alert">
                    <strong>Mock A Diagnostic:</strong>{" "}
                    {me.mock_a ? (
                      <span>
                        Est. {me.mock_a.overallEstimate || "Recorded"} · L: {me.mock_a.listening || "—"} ·
                        R: {me.mock_a.reading || "—"}
                        {me.mock_a.focusSkill ? ` · Focus: ${me.mock_a.focusSkill}` : ""}
                      </span>
                    ) : (
                      "Not taken yet — start Mock A in IELTS Academic (Tests)."
                    )}
                  </div>
                  <div className="alert">
                    <strong>Mock B Post-Practice:</strong>{" "}
                    {me.mock_b ? (
                      <span>
                        Est. {me.mock_b.overallEstimate || "Recorded"} · L: {me.mock_b.listening || "—"} ·
                        R: {me.mock_b.reading || "—"}
                        {me.mock_b.focusSkill ? ` · Focus: ${me.mock_b.focusSkill}` : ""}
                      </span>
                    ) : (
                      "Save Mock B until after working on your priority skill."
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="card">
            <p>Your institutional learner profile is being prepared.</p>
          </div>
        )}
      </div>
    );
  }

  // Coordinator / Institution Admin view
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Institutional Learners &amp; Enrolments</h1>
          <p>
            Sign up individuals or cohorts, sync enrolments two-way with{" "}
            <strong>teachmenow.ai</strong>, and monitor IELTS progress.
          </p>
        </div>
        <div className="cta-row">
          <button className="btn btn-secondary" onClick={() => setShowBulkModal(true)}>
            <Upload size={15} /> Bulk CSV Sign-up
          </button>
          <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
            <UserPlus size={15} /> Enrol Individual
          </button>
        </div>
      </div>

      {actionMsg && (
        <div className="alert alert-success" style={{ marginBottom: "1rem" }}>
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div className="alert alert-error" style={{ marginBottom: "1rem" }}>
          {actionErr}
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Enrolled Learners</div>
          <div className="kpi-value">{stats.total}</div>
          <div className="kpi-sub">{stats.active} active on TeachMeNow</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Synced to teachmenow.ai</div>
          <div className="kpi-value">
            {stats.synced}/{stats.total}
          </div>
          <div className="kpi-sub">Two-way REST + webhook linked</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Average Progress</div>
          <div className="kpi-value">{stats.avgProgress}%</div>
          <div className="kpi-sub">Across assigned IELTS pathways</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Logged Conversations</div>
          <div className="kpi-value">{conversationCount}</div>
          <div className="kpi-sub">Mentor threads, rooms &amp; tutor syncs</div>
        </div>
      </div>

      {/* Search Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "0.75rem",
          marginBottom: "0.85rem",
        }}
      >
        <div style={{ position: "relative", flex: "1 1 18rem", maxWidth: "26rem" }}>
          <Search
            size={15}
            style={{
              position: "absolute",
              left: "0.75rem",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--muted-light)",
            }}
          />
          <input
            type="text"
            placeholder="Search by learner name, email, cohort, or ref..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem 0.5rem 2.15rem",
              border: "1px solid var(--border-strong)",
              borderRadius: "var(--radius-sm)",
              background: "var(--surface)",
            }}
          />
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onRefresh}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Table */}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Learner</th>
              <th>Cohort &amp; Pathway</th>
              <th>teachmenow.ai Status</th>
              <th>Progress &amp; Mocks</th>
              <th>Invite Code</th>
              <th style={{ textAlign: "right" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: "2rem" }}>
                  No learners match your filter yet. Click &ldquo;Enrol Individual&rdquo; to add one.
                </td>
              </tr>
            ) : (
              filtered.map((l) => (
                <tr key={l.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{l.full_name}</div>
                    <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                      {l.email} {l.student_ref ? `· ${l.student_ref}` : ""}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: "0.84rem", fontWeight: 600 }}>{l.cohort}</div>
                    <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                      {PATHWAY_LABELS[l.pathway]} · CEFR {l.cefr_level} → Band {l.target_band}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`pill ${
                        l.status === "active"
                          ? "pill-teal"
                          : l.status === "pending_sync"
                            ? "pill-amber"
                            : ""
                      }`}
                    >
                      {l.status === "active" ? "Synced & Active" : l.status.replace("_", " ")}
                    </span>
                    <div style={{ fontSize: "0.74rem", color: "var(--muted)", marginTop: "0.2rem" }}>
                      {l.teachmenow_user_id ? (
                        <code>{l.teachmenow_user_id}</code>
                      ) : (
                        "Not yet pushed"
                      )}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${l.progress_pct}%` }} />
                      </div>
                      <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>{l.progress_pct}%</span>
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--muted)", marginTop: "0.2rem" }}>
                      {l.lessons_completed}/{l.total_lessons} ·{" "}
                      {l.mock_b
                        ? `Mock B: ${l.mock_b.overallEstimate || "Done"}`
                        : l.mock_a
                          ? `Mock A: ${l.mock_a.overallEstimate || "Done"}`
                          : "No mock yet"}
                    </div>
                  </td>
                  <td>
                    <button
                      className="btn btn-ghost btn-sm"
                      title="Copy learner invite code"
                      onClick={() => {
                        navigator.clipboard?.writeText(l.invite_code);
                        setActionMsg(`Copied invite code ${l.invite_code} for ${l.full_name}.`);
                      }}
                    >
                      <code>{l.invite_code}</code> <Copy size={12} />
                    </button>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: "0.35rem", flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <button
                        className="btn btn-soft btn-sm"
                        disabled={busyId === l.id}
                        onClick={() => handleSyncLearner(l)}
                        title="Sync enrolment to teachmenow.ai"
                      >
                        <RefreshCw size={13} /> Sync
                      </button>
                      {!l.user_id && (
                        <button
                          className="btn btn-soft btn-sm"
                          disabled={busyId === `invite-${l.id}`}
                          onClick={() => void handleResendInvite(l)}
                          title="Resend the IELTS invite email"
                        >
                          Resend invite
                        </button>
                      )}
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={busyId === `pull-${l.id}`}
                        onClick={() => handlePullProgress(l)}
                        title="Pull latest progress from teachmenow.ai"
                      >
                        <DownloadCloud size={13} /> Pull
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={busyId === `launch-${l.id}`}
                        onClick={() => handleLaunchTeachMeNow(l)}
                        title="Generate SSO launch link into teachmenow.ai"
                      >
                        <ExternalLink size={13} /> Launch
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => setSelectedLearner(l)}
                      >
                        Details
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Individual Learner Modal */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => setShowAddModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Enrol Individual Learner</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowAddModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form className="form-stack" onSubmit={handleAddLearner}>
              <div className="form-row">
                <div className="field">
                  <label>Full Name</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                  />
                </div>
                <div className="field">
                  <label>Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="priya.sharma@college.edu"
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label>Institution Student Reference (optional)</label>
                  <input
                    value={studentRef}
                    onChange={(e) => setStudentRef(e.target.value)}
                    placeholder="STU-2026-099"
                  />
                </div>
                <div className="field">
                  <label>Cohort / Group</label>
                  <input
                    required
                    value={cohort}
                    onChange={(e) => setCohort(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label>Current CEFR Estimate</label>
                  <select value={cefrLevel} onChange={(e) => setCefrLevel(e.target.value)}>
                    <option value="A2">A2 (Elementary — recommend Bridge)</option>
                    <option value="B1">B1 (Intermediate)</option>
                    <option value="B1+">B1+ (Upper-Intermediate entry)</option>
                    <option value="B2">B2 (Upper-Intermediate)</option>
                    <option value="C1">C1 (Advanced refinement)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Target IELTS Band</label>
                  <select value={targetBand} onChange={(e) => setTargetBand(e.target.value)}>
                    <option value="5.5">Band 5.5</option>
                    <option value="6.0">Band 6.0</option>
                    <option value="6.5">Band 6.5</option>
                    <option value="7.0">Band 7.0</option>
                    <option value="7.5">Band 7.5</option>
                    <option value="8.0">Band 8.0</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label>TeachMeNow IELTS Pathway</label>
                <select
                  value={pathway}
                  onChange={(e) => setPathway(e.target.value as LearnerRecord["pathway"])}
                >
                  <option value="academic_animation">
                    IELTS Academic (Animation) + Mocks A &amp; B (B1+–B2)
                  </option>
                  <option value="bridge_to_academic">
                    English Bridge to IELTS → Academic (Animation) + Mocks (A2–B1)
                  </option>
                  <option value="academic_text">
                    IELTS Academic (Low-Bandwidth Text) + Mocks A &amp; B
                  </option>
                </select>
              </div>
              <div className="field">
                <label>Coordinator Notes (optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Degree offer deadline, priority skill, accommodations..."
                />
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.86rem" }}>
                <input
                  type="checkbox"
                  checked={autoSync}
                  onChange={(e) => setAutoSync(e.target.checked)}
                />
                Automatically push enrolment to <strong>teachmenow.ai</strong> right away
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem", marginTop: "0.5rem" }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busyId === "add"}>
                  <Plus size={15} /> {busyId === "add" ? "Enrolling..." : "Enrol Learner"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {showBulkModal && (
        <div className="modal-backdrop" onClick={() => setShowBulkModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.85rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Bulk CSV Learner Sign-up</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowBulkModal(false)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: "0 0 0.9rem", fontSize: "0.86rem", color: "var(--muted)" }}>
              Paste CSV rows (columns: <code>fullName,email,studentRef,cohort,cefrLevel,targetBand,pathway</code>).
              Each learner is enrolled, given an invite code, opened a mentor thread, and synced to{" "}
              <code>teachmenow.ai</code>.
            </p>
            <form className="form-stack" onSubmit={handleBulkImport}>
              <div className="field">
                <label>CSV Rows</label>
                <textarea
                  rows={8}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  style={{ fontFamily: "ui-monospace, monospace", fontSize: "0.8rem" }}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowBulkModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busyId === "bulk"}>
                  <Upload size={15} /> {busyId === "bulk" ? "Importing..." : "Enrol & Sync All"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Learner Details Modal */}
      {selectedLearner && (
        <div className="modal-backdrop" onClick={() => setSelectedLearner(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.9rem" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.25rem" }}>{selectedLearner.full_name}</h2>
                <div style={{ fontSize: "0.84rem", color: "var(--muted)" }}>
                  {selectedLearner.email} · {selectedLearner.cohort}
                </div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelectedLearner(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="form-stack">
              <div className="alert">
                <strong>Current Unit:</strong> {selectedLearner.current_unit}
                <br />
                <strong>teachmenow.ai User ID:</strong>{" "}
                <code>{selectedLearner.teachmenow_user_id || "Pending"}</code> ·{" "}
                <strong>Invite Code:</strong> <code>{selectedLearner.invite_code}</code>
              </div>

              <div className="card" style={{ padding: "1rem" }}>
                <h3 style={{ fontSize: "0.95rem" }}>Mock A Diagnostic</h3>
                {selectedLearner.mock_a ? (
                  <p style={{ fontSize: "0.85rem" }}>
                    Overall: <strong>{selectedLearner.mock_a.overallEstimate || "—"}</strong> ·
                    Listening: {selectedLearner.mock_a.listening || "—"} · Reading:{" "}
                    {selectedLearner.mock_a.reading || "—"}
                    <br />
                    Writing: {selectedLearner.mock_a.writing || "—"}
                    <br />
                    Speaking: {selectedLearner.mock_a.speaking || "—"}
                    <br />
                    Focus: {selectedLearner.mock_a.focusSkill || "—"}
                  </p>
                ) : (
                  <p style={{ fontSize: "0.85rem" }}>No Mock A record received yet.</p>
                )}
              </div>

              <div className="card" style={{ padding: "1rem" }}>
                <h3 style={{ fontSize: "0.95rem" }}>Mock B Post-Practice</h3>
                {selectedLearner.mock_b ? (
                  <p style={{ fontSize: "0.85rem" }}>
                    Overall: <strong>{selectedLearner.mock_b.overallEstimate || "—"}</strong> ·
                    Listening: {selectedLearner.mock_b.listening || "—"} · Reading:{" "}
                    {selectedLearner.mock_b.reading || "—"}
                    <br />
                    Writing: {selectedLearner.mock_b.writing || "—"}
                    <br />
                    Speaking: {selectedLearner.mock_b.speaking || "—"}
                  </p>
                ) : (
                  <p style={{ fontSize: "0.85rem" }}>No Mock B record received yet.</p>
                )}
              </div>

              {selectedLearner.notes && (
                <div className="alert">
                  <strong>Coordinator Notes:</strong> {selectedLearner.notes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
