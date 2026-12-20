import React, { useEffect, useState } from "react";
import { RefreshCw, UserPlus } from "lucide-react";
import { apiFetch, type TutorRecord } from "../lib/api";

export const TutorsPanel: React.FC = () => {
  const [tutors, setTutors] = useState<TutorRecord[]>([]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadTutors() {
    const res = await apiFetch<{ tutors: TutorRecord[] }>("/api/tutors");
    setTutors(res.tutors);
  }

  useEffect(() => {
    void loadTutors().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load tutors.");
    });
  }, []);

  async function inviteTutor(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ inviteEmail?: { sent?: boolean; error?: string } }>("/api/tutors", {
        method: "POST",
        body: JSON.stringify({ fullName, email }),
      });
      setFullName("");
      setEmail("");
      setMessage(
        res.inviteEmail?.sent
          ? "Tutor invited. They will receive an email with a link to choose their IELTS password."
          : res.inviteEmail?.error || "Tutor invited. Copy the invite code and send it to them."
      );
      await loadTutors();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not invite tutor.");
    } finally {
      setBusy(false);
    }
  }

  async function resendInvite(tutor: TutorRecord) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch(`/api/tutors/${tutor.id}/resend-invite`, { method: "POST" });
      setMessage(`Invitation resent to ${tutor.email}.`);
      await loadTutors();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function syncAdmin() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch("/api/staff/sync-admin", { method: "POST" });
      setMessage("Your coordinator account is now an organisation admin on teachmenow.ai.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync the coordinator account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Tutors</h1>
          <p>Invite tutors to this IELTS site. They become teachers on teachmenow.ai and can see learners in the IELTS With Us class.</p>
        </div>
        <button className="btn btn-secondary" disabled={busy} onClick={() => void syncAdmin()}>
          <RefreshCw size={15} /> Make me a TeachMeNow admin
        </button>
      </div>

      {message && <div className="alert alert-success" style={{ marginBottom: "1rem" }}>{message}</div>}
      {error && <div className="alert alert-error" style={{ marginBottom: "1rem" }}>{error}</div>}

      <form className="card form-stack" onSubmit={inviteTutor} style={{ marginBottom: "1rem" }}>
        <div className="form-row">
          <div className="field">
            <label>Tutor name</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="field">
            <label>Tutor email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>
        <button className="btn btn-primary" disabled={busy} type="submit">
          <UserPlus size={15} /> Invite tutor
        </button>
      </form>

      <div className="card">
        {tutors.length === 0 ? (
          <p>No tutors invited yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Tutor</th>
                <th>Invite code</th>
                <th>Email</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tutors.map((tutor) => (
                <tr key={tutor.id}>
                  <td>
                    <strong>{tutor.full_name}</strong>
                    <div style={{ color: "var(--muted)", fontSize: "0.8rem" }}>{tutor.email}</div>
                  </td>
                  <td><code>{tutor.invite_code}</code></td>
                  <td>{tutor.invite_email_status || "pending"}</td>
                  <td>{tutor.user_id ? "Activated" : "Waiting for tutor"}</td>
                  <td>
                    {!tutor.user_id && (
                      <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => void resendInvite(tutor)}>
                        Resend invite
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
