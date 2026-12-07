import React, { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Play,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  apiFetch,
  formatShortDate,
  type LearnerRecord,
  type SyncEvent,
} from "../lib/api";

interface IntegrationStatusResponse {
  mode: "sandbox" | "live";
  teachmenowApiBaseUrl: string;
  teachmenowPublicUrl: string;
  inboundWebhookUrl: string;
  workersAiBound: boolean;
  counts: { outbound: number; inbound: number; total: number };
  events: SyncEvent[];
}

interface IntegrationPanelProps {
  learners: LearnerRecord[];
  onDataMutated: () => Promise<void>;
}

export const IntegrationPanel: React.FC<IntegrationPanelProps> = ({
  learners,
  onDataMutated,
}) => {
  const [status, setStatus] = useState<IntegrationStatusResponse | null>(null);
  const [simLearnerId, setSimLearnerId] = useState(learners[0]?.id || "");
  const [simEventType, setSimEventType] = useState<
    "enrolment.confirmed" | "lesson.completed" | "mock.completed" | "tutor.session_summary" | "learner.alert"
  >("lesson.completed");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  async function loadStatus() {
    try {
      const res = await apiFetch<IntegrationStatusResponse>("/api/integration/status");
      setStatus(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load integration status.");
    }
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  useEffect(() => {
    if (!simLearnerId && learners.length > 0) {
      setSimLearnerId(learners[0].id);
    }
  }, [simLearnerId, learners]);

  async function handleSimulateInbound(e: React.FormEvent) {
    e.preventDefault();
    if (!simLearnerId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        actionsTaken?: string[];
        signedWith?: string;
      }>("/api/integration/simulate-inbound", {
        method: "POST",
        body: JSON.stringify({ learnerId: simLearnerId, eventType: simEventType }),
      });
      setNotice(
        `Inbound webhook "${simEventType}" verified (${res.signedWith}). ${
          res.actionsTaken?.join(" · ") || "Processed."
        }`
      );
      await loadStatus();
      await onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Webhook simulation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Two-Way Integration with teachmenow.ai</h1>
          <p>
            Inspect signed outbound API calls, receive inbound webhooks from{" "}
            <strong>teachmenow.ai</strong>, and test end-to-end synchronisation.
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={loadStatus}>
          <RefreshCw size={14} /> Refresh Log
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

      {status && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Integration Mode</div>
              <div className="kpi-value" style={{ fontSize: "1.25rem", textTransform: "capitalize" }}>
                {status.mode} Mode
              </div>
              <div className="kpi-sub">
                {status.mode === "live"
                  ? "Sending live HTTPS calls"
                  : "Set TEACHMENOW_MODE=live in Cloudflare"}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Outbound Events</div>
              <div className="kpi-value">{status.counts.outbound}</div>
              <div className="kpi-sub">Programme → teachmenow.ai</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Inbound Webhooks</div>
              <div className="kpi-value">{status.counts.inbound}</div>
              <div className="kpi-sub">teachmenow.ai → Programme</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Workers AI Summariser</div>
              <div className="kpi-value" style={{ fontSize: "1.15rem" }}>
                {status.workersAiBound ? "Bound" : "Fallback Active"}
              </div>
              <div className="kpi-sub">Zero-key Cloudflare AI binding</div>
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: "1.4rem" }}>
            {/* Connection endpoints */}
            <div className="card">
              <h3 style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                <ShieldCheck size={18} color="var(--primary-dark)" />
                Two-Way Endpoint Configuration
              </h3>
              <div className="form-stack" style={{ marginTop: "0.75rem" }}>
                <div>
                  <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--muted)" }}>
                    OUTBOUND TARGET (THIS PORTAL → TEACHMENOW.AI)
                  </div>
                  <code style={{ fontSize: "0.84rem" }}>{status.teachmenowApiBaseUrl}</code>
                </div>
                <div>
                  <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--muted)" }}>
                    INBOUND WEBHOOK URL (REGISTER ON TEACHMENOW.AI)
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginTop: "0.2rem" }}>
                    <code style={{ fontSize: "0.84rem", wordBreak: "break-all" }}>
                      {status.inboundWebhookUrl}
                    </code>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        navigator.clipboard?.writeText(status.inboundWebhookUrl);
                        setNotice("Copied inbound webhook URL to clipboard.");
                      }}
                    >
                      <Copy size={13} />
                    </button>
                  </div>
                </div>
                <div className="alert" style={{ fontSize: "0.82rem" }}>
                  Both directions authenticate using{" "}
                  <code>X-TMN-Signature: sha256=HMAC(secret, timestamp + &quot;.&quot; + body)</code>{" "}
                  and <code>X-TMN-Timestamp</code>. Configure{" "}
                  <code>TEACHMENOW_WEBHOOK_SECRET</code> and <code>TEACHMENOW_API_KEY</code> in
                  Cloudflare Pages Secrets.
                </div>
              </div>
            </div>

            {/* Interactive Inbound Simulator */}
            <div className="card">
              <h3>Simulate Inbound Event from teachmenow.ai</h3>
              <p style={{ marginBottom: "0.85rem", fontSize: "0.85rem" }}>
                Signs a real HMAC-SHA256 payload and sends it through{" "}
                <code>/api/webhooks/teachmenow</code> to verify learner progress, mocks,
                AI tutor summaries, and alerts live.
              </p>
              <form className="form-stack" onSubmit={handleSimulateInbound}>
                <div className="field">
                  <label>Target Learner</label>
                  <select
                    value={simLearnerId}
                    onChange={(e) => setSimLearnerId(e.target.value)}
                    required
                  >
                    {learners.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.full_name} ({l.email})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Inbound teachmenow.ai Event Type</label>
                  <select
                    value={simEventType}
                    onChange={(e) => setSimEventType(e.target.value as typeof simEventType)}
                  >
                    <option value="lesson.completed">lesson.completed (Update progress &amp; unit)</option>
                    <option value="mock.completed">mock.completed (Save Mock A / B scores)</option>
                    <option value="tutor.session_summary">
                      tutor.session_summary (Log AI tutor summary in Conversations)
                    </option>
                    <option value="learner.alert">
                      learner.alert (Post gentle check-in alert to Mentor Thread)
                    </option>
                    <option value="enrolment.confirmed">
                      enrolment.confirmed (Activate learner &amp; store TMN User ID)
                    </option>
                  </select>
                </div>
                <button className="btn btn-primary" disabled={busy || !simLearnerId} type="submit">
                  <Play size={15} />
                  {busy ? "Delivering signed webhook..." : "Send Signed Inbound Webhook"}
                </button>
              </form>
            </div>
          </div>

          {/* Sync Event Audit Log */}
          <h2 style={{ fontSize: "1.1rem", margin: "0 0 0.75rem" }}>
            Two-Way Sync Event Audit Log
          </h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Direction</th>
                  <th>Event Type</th>
                  <th>Learner</th>
                  <th>Status</th>
                  <th>Timestamp</th>
                  <th style={{ textAlign: "right" }}>Payload</th>
                </tr>
              </thead>
              <tbody>
                {status.events.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", color: "var(--muted)", padding: "1.75rem" }}>
                      No sync events recorded yet.
                    </td>
                  </tr>
                ) : (
                  status.events.map((evt) => (
                    <React.Fragment key={evt.id}>
                      <tr>
                        <td>
                          {evt.direction === "outbound" ? (
                            <span className="pill pill-blue">
                              <ArrowUpRight size={12} /> Outbound
                            </span>
                          ) : (
                            <span className="pill pill-teal">
                              <ArrowDownLeft size={12} /> Inbound
                            </span>
                          )}
                        </td>
                        <td>
                          <strong>{evt.event_type}</strong>
                          <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                            <code>{evt.endpoint}</code>
                          </div>
                        </td>
                        <td>{evt.learner_name || "Institution-level"}</td>
                        <td>
                          <span
                            className={`pill ${
                              evt.status === "failed"
                                ? "pill-red"
                                : evt.status === "simulated"
                                  ? "pill-amber"
                                  : "pill-teal"
                            }`}
                          >
                            {evt.signature_verified ? <CheckCircle2 size={11} /> : null}
                            {evt.status} ({evt.http_status || 200})
                          </span>
                        </td>
                        <td style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                          {formatShortDate(evt.created_at)}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => setExpandedId(expandedId === evt.id ? null : evt.id)}
                          >
                            {expandedId === evt.id ? "Hide JSON" : "Inspect"}
                          </button>
                        </td>
                      </tr>
                      {expandedId === evt.id && (
                        <tr>
                          <td colSpan={6} style={{ background: "var(--surface-subtle)" }}>
                            <div className="grid-2">
                              <div>
                                <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                                  PAYLOAD
                                </div>
                                <pre className="code-block">
                                  {JSON.stringify(evt.payload, null, 2)}
                                </pre>
                              </div>
                              <div>
                                <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: "0.3rem" }}>
                                  RESPONSE
                                </div>
                                <pre className="code-block">
                                  {JSON.stringify(evt.response || { error: evt.error_message }, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
