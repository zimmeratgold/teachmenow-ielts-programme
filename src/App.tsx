import React, { useCallback, useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import {
  apiFetch,
  type InstitutionInfo,
  type ProgrammeCourse,
  type SpeakingTemplate,
  type UserSession,
} from "./lib/api";
import { AuthPage } from "./pages/AuthPage";
import { LandingPage } from "./pages/LandingPage";
import { PortalPage } from "./pages/PortalPage";

type View = "landing" | "auth" | "portal";

export const App: React.FC = () => {
  const [view, setView] = useState<View>("landing");
  const inviteParams = new URLSearchParams(window.location.search);
  const inviteEmail = inviteParams.get("email") || "";
  const inviteCode = inviteParams.get("code") || "";
  const openedFromInvite = inviteParams.get("invite") === "1" && Boolean(inviteEmail && inviteCode);
  const [authTab, setAuthTab] = useState<"login" | "register" | "claim">(openedFromInvite ? "claim" : "login");
  const [user, setUser] = useState<UserSession | null>(null);
  const [institution, setInstitution] = useState<InstitutionInfo | null>(null);
  const [courses, setCourses] = useState<ProgrammeCourse[]>([]);
  const [speakingTemplates, setSpeakingTemplates] = useState<SpeakingTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadSession = useCallback(async () => {
    try {
      const me = await apiFetch<{
        authenticated: boolean;
        user: UserSession | null;
        institution: InstitutionInfo | null;
      }>("/api/auth/me");
      if (me.authenticated && me.user) {
        setUser(me.user);
        setInstitution(me.institution);
        setView("portal");
      } else {
        setUser(null);
        setInstitution(null);
        if (openedFromInvite) setView("auth");
      }
    } catch {
      setUser(null);
      setInstitution(null);
    }
  }, []);

  useEffect(() => {
    async function bootstrap() {
      try {
        const [cat] = await Promise.all([
          apiFetch<{ courses: ProgrammeCourse[]; speakingTemplates: SpeakingTemplate[] }>(
            "/api/catalogue"
          ),
          loadSession(),
        ]);
        setCourses(cat.courses);
        setSpeakingTemplates(cat.speakingTemplates);
      } catch {
        // Ignore catalogue error on offline boot
      } finally {
        setLoading(false);
      }
    }
    void bootstrap();
  }, [loadSession]);

  useEffect(() => {
    if (view !== "landing") window.scrollTo(0, 0);
  }, [view]);

  async function handleDemoLogin(role: "admin" | "learner") {
    setBusy(true);
    try {
      await apiFetch("/api/auth/demo-login", {
        method: "POST",
        body: JSON.stringify({ role }),
      });
      await loadSession();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setInstitution(null);
    setView("landing");
  }

  return (
    <div>
      <nav className="nav">
        <div className="container nav-inner" style={view === "portal" ? { maxWidth: "100%" } : undefined}>
          <a
            href="#top"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo(0, 0);
              setView(user ? "portal" : "landing");
            }}
          >
            <img src="/assets/logo.png" alt="" className="brand-logo" />
            <span>IELTS With Us</span>
          </a>

          {view === "landing" && (
            <div className="nav-links">
              <a href="#how-it-works">How it works</a>
              <a href="#pathways">Courses</a>
              <a href="#about-research">About</a>
            </div>
          )}

          <div className="nav-actions">
            {user ? (
              <>
                <span className="pill pill-teal">
                  {user.fullName} � {user.role === "learner" ? "Learner" : "Coordinator"}
                </span>
                <button className="btn btn-ghost btn-sm" onClick={handleLogout}>
                  <LogOut size={15} /> Sign out
                </button>
              </>
            ) : view === "landing" && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setAuthTab("login");
                  setView("auth");
                }}
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </nav>

      {loading ? (
        <div style={{ padding: "4rem 1.25rem", textAlign: "center", color: "var(--muted)" }}>
          Loading IELTS With Us...
        </div>
      ) : view === "portal" && user ? (
        <PortalPage
          user={user}
          institution={institution}
          speakingTemplates={speakingTemplates}
        />
      ) : view === "auth" ? (
        <AuthPage
          initialTab={authTab}
          initialEmail={inviteEmail}
          initialCode={inviteCode}
          onSuccess={loadSession}
          onDemoLogin={handleDemoLogin}
          onBackHome={() => setView("landing")}
        />
      ) : (
        <LandingPage
          courses={courses}
          busy={busy}
          onNavigateAuth={(tab) => {
            setAuthTab(tab);
            setView("auth");
          }}
          onDemoLogin={handleDemoLogin}
        />
      )}
    </div>
  );
};
