import React, { useState } from "react";
import { ArrowLeft, Building2, KeyRound, LogIn, Sparkles } from "lucide-react";
import { apiFetch } from "../lib/api";

interface AuthPageProps {
  initialTab: "login" | "register" | "claim";
  initialEmail?: string;
  initialCode?: string;
  onSuccess: () => Promise<void>;
  onDemoLogin: (role: "admin" | "learner") => Promise<void>;
  onBackHome: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialTab,
  initialEmail = "",
  initialCode = "",
  onSuccess,
  onDemoLogin,
  onBackHome,
}) => {
  const [tab, setTab] = useState<"login" | "register" | "claim">(initialTab);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register institution state
  const [instName, setInstName] = useState("");
  const [orgType, setOrgType] = useState("Registered Charity / Educational Trust");
  const [country, setCountry] = useState("United Kingdom");
  const [seatLimit, setSeatLimit] = useState(100);
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  // Learner claim state
  const [claimEmail, setClaimEmail] = useState(initialEmail);
  const [claimCode, setClaimCode] = useState(initialCode);
  const [claimPassword, setClaimPassword] = useState("");

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch("/api/auth/register-institution", {
        method: "POST",
        body: JSON.stringify({
          institutionName: instName,
          orgType,
          country,
          seatLimit,
          fullName: adminName,
          email: adminEmail,
          password: adminPassword,
        }),
      });
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch("/api/auth/claim-learner", {
        method: "POST",
        body: JSON.stringify({
          email: claimEmail,
          inviteCode: claimCode,
          password: claimPassword,
        }),
      });
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Activation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <button
          className="btn btn-ghost btn-sm"
          style={{ marginBottom: "0.75rem", paddingLeft: 0 }}
          onClick={onBackHome}
        >
          <ArrowLeft size={15} /> Back to home
        </button>

        <h1 style={{ margin: "0 0 0.35rem", fontSize: "1.45rem" }}>
          Welcome to IELTS With Us
        </h1>
        <p style={{ margin: "0 0 1.25rem", color: "var(--muted)", fontSize: "0.9rem" }}>
          Sign in, register your organisation or use the invite code your organisation gave you.
        </p>

        <div className="tabs">
          <button
            className={`tab-btn ${tab === "login" ? "active" : ""}`}
            onClick={() => {
              setTab("login");
              setError(null);
            }}
          >
            Sign In
          </button>
          <button
            className={`tab-btn ${tab === "register" ? "active" : ""}`}
            onClick={() => {
              setTab("register");
              setError(null);
            }}
          >
            Register organisation
          </button>
          <button
            className={`tab-btn ${tab === "claim" ? "active" : ""}`}
            onClick={() => {
              setTab("claim");
              setError(null);
            }}
          >
            Use invite code
          </button>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: "1rem" }}>
            {error}
          </div>
        )}

        {tab === "login" && (
          <form className="form-stack" onSubmit={handleLogin}>
            <div className="field">
              <label>Email address</label>
              <input
                type="email"
                required
                placeholder="coordinator@institution.edu"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Password</label>
              <input
                type="password"
                required
                placeholder="Enter your password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
              />
            </div>
            <button className="btn btn-primary" disabled={busy} type="submit">
              <LogIn size={16} />
              {busy ? "Signing in..." : "Sign In"}
            </button>
          </form>
        )}

        {tab === "register" && (
          <form className="form-stack" onSubmit={handleRegister}>
            <div className="field">
              <label>Charitable Institution / Partner Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Bridgeway Refugee &amp; Migrant Education Trust"
                value={instName}
                onChange={(e) => setInstName(e.target.value)}
              />
            </div>
            <div className="form-row">
              <div className="field">
                <label>Organisation Type</label>
                <select value={orgType} onChange={(e) => setOrgType(e.target.value)}>
                  <option>Registered Charity / Educational Trust</option>
                  <option>Refugee / Migrant Support Charity</option>
                  <option>NGO / Community Education Programme</option>
                  <option>University / Pathway College</option>
                  <option>Language School / Other Partner</option>
                </select>
              </div>
              <div className="field">
                <label>Country</label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
              </div>
            </div>
            <div className="form-row">
              <div className="field">
                <label>Lead Coordinator Name</label>
                <input
                  type="text"
                  required
                  placeholder="Dr. Sarah Patel"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Initial Learner Seats</label>
                <input
                  type="number"
                  min={5}
                  max={10000}
                  value={seatLimit}
                  onChange={(e) => setSeatLimit(Number(e.target.value))}
                />
              </div>
            </div>
            <div className="field">
              <label>Coordinator Work Email</label>
              <input
                type="email"
                required
                placeholder="s.patel@college.ac.uk"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Password (8+ characters)</label>
              <input
                type="password"
                required
                minLength={8}
                placeholder="Create a strong password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
              />
            </div>
            <button className="btn btn-primary" disabled={busy} type="submit">
              <Building2 size={16} />
              {busy ? "Creating institution & syncing..." : "Create Institution & Sync to teachmenow.ai"}
            </button>
          </form>
        )}

        {tab === "claim" && (
          <form className="form-stack" onSubmit={handleClaim}>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--muted)" }}>
              If your institution has invited you as a learner or tutor, enter
              the email address they registered, your invite code, and a password
              for this IELTS site. TeachMeNow will send a separate email for the
              lessons password.
            </p>
            <div className="field">
              <label>Registered Email</label>
              <input
                type="email"
                required
                placeholder="student@college.edu"
                value={claimEmail}
                onChange={(e) => setClaimEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Invite Code</label>
              <input
                type="text"
                required
                placeholder="e.g. LRN-DAVID4 or TUT-AB12CD"
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Choose Password (8+ characters)</label>
              <input
                type="password"
                required
                minLength={8}
                value={claimPassword}
                onChange={(e) => setClaimPassword(e.target.value)}
              />
            </div>
            <button className="btn btn-primary" disabled={busy} type="submit">
              <KeyRound size={16} />
              {busy ? "Activating..." : "Activate account"}
            </button>
          </form>
        )}

        <div
          style={{
            marginTop: "1.4rem",
            paddingTop: "1.1rem",
            borderTop: "1px solid var(--border)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              fontSize: "0.82rem",
              fontWeight: 600,
              color: "var(--muted)",
              marginBottom: "0.65rem",
            }}
          >
            <Sparkles size={14} /> Instant Demo Access (E-TEACH � With, Not For Pilot)
          </div>
          <div className="form-row">
            <button
              className="btn btn-soft btn-sm"
              disabled={busy}
              onClick={() => onDemoLogin("admin")}
            >
              Demo Coordinator
            </button>
            <button
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() => onDemoLogin("learner")}
            >
              Demo Learner (Amina)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
