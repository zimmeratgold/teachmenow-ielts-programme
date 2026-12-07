import React from "react";
import {
  ArrowRight,
  ArrowLeftRight,
  BookOpen,
  Building2,
  CheckCircle2,
  FileText,
  GraduationCap,
  MessageSquareText,
  Sparkles,
  Users,
} from "lucide-react";
import type { ProgrammeCourse } from "../lib/api";

interface LandingPageProps {
  courses: ProgrammeCourse[];
  onNavigateAuth: (tab: "login" | "register" | "claim") => void;
  onDemoLogin: (role: "admin" | "learner") => Promise<void>;
  busy: boolean;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  courses,
  onNavigateAuth,
  onDemoLogin,
  busy,
}) => {
  return (
    <div>
      {/* Hero */}
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="eyebrow">
              <Sparkles size={14} />
              Institutional English-to-IELTS Programme · Powered by TeachMeNow
            </div>
            <h1>
              Scale one-to-one IELTS tutoring across your entire institution.
            </h1>
            <p className="hero-lead">
              Enrol individual learners or full cohorts into TeachMeNow&rsquo;s
              structured English Bridge and IELTS Academic courses. Sync enrolments
              and progress both ways with <strong>teachmenow.ai</strong>, and run
              logged, AI-summarised online conversations for speaking practice and
              mentor support.
            </p>
            <div className="cta-row">
              <button
                className="btn btn-primary btn-lg"
                onClick={() => onNavigateAuth("register")}
              >
                Register your institution
                <ArrowRight size={17} />
              </button>
              <button
                className="btn btn-soft btn-lg"
                disabled={busy}
                onClick={() => onDemoLogin("admin")}
              >
                Try Coordinator Demo
              </button>
              <button
                className="btn btn-secondary btn-lg"
                disabled={busy}
                onClick={() => onDemoLogin("learner")}
              >
                Try Learner Demo
              </button>
            </div>
          </div>

          <div className="hero-card">
            <img
              className="hero-illustration"
              src="/assets/logo-full.png"
              alt="TeachMeNow AI Tutor working alongside a learner"
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "0.5rem",
              }}
            >
              <strong style={{ fontSize: "0.9rem" }}>
                Live Two-Way Bridge with teachmenow.ai
              </strong>
              <span className="pill pill-teal">HMAC-SHA256 Signed</span>
            </div>
            <div className="mini-sync-list">
              <div className="mini-sync-item">
                <span>
                  <strong>→ Outbound:</strong> Enrol learner &amp; launch SSO session
                </span>
                <span className="pill pill-blue">POST /enrolments</span>
              </div>
              <div className="mini-sync-item">
                <span>
                  <strong>← Inbound:</strong> Lesson &amp; Mock A/B completions
                </span>
                <span className="pill pill-teal">Webhook</span>
              </div>
              <div className="mini-sync-item">
                <span>
                  <strong>⇄ Conversations:</strong> Logged &amp; AI-summarised
                </span>
                <span className="pill pill-amber">Workers AI</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section className="section" id="how-it-works">
        <div className="container">
          <div className="section-header">
            <h2>Built for universities, colleges, language schools &amp; employers</h2>
            <p>
              Everything needed to manage institutional IELTS preparation without
              losing human oversight or student privacy.
            </p>
          </div>
          <div className="grid-4">
            <div className="card">
              <div className="icon-box">
                <Building2 size={20} />
              </div>
              <h3>Institution Sign-up</h3>
              <p>
                Register your organisation, assign cohorts and target bands, and
                enrol learners individually or via CSV upload in seconds.
              </p>
            </div>
            <div className="card">
              <div className="icon-box">
                <ArrowLeftRight size={20} />
              </div>
              <h3>Two-Way teachmenow.ai Sync</h3>
              <p>
                Push enrolments, launch links, and mentor summaries to{" "}
                <strong>teachmenow.ai</strong>; receive lesson milestones, Mock A/B
                scores, and AI tutor summaries via signed webhooks.
              </p>
            </div>
            <div className="card">
              <div className="icon-box amber">
                <MessageSquareText size={20} />
              </div>
              <h3>Logged Online Conversations</h3>
              <p>
                Run coordinator mentor check-ins and IELTS Speaking / Task 2
                discussion rooms with optional voice-to-text transcripts — every
                turn permanently logged.
              </p>
            </div>
            <div className="card">
              <div className="icon-box amber">
                <Sparkles size={20} />
              </div>
              <h3>Automated AI Summaries</h3>
              <p>
                Summarise threads on demand with Cloudflare Workers AI into clear
                strengths, repair priorities, and recommended next TeachMeNow
                lessons.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Curriculum Pathways */}
      <section className="section section-alt" id="pathways">
        <div className="container">
          <div className="section-header">
            <h2>Structured pathways from everyday English to Band 7.0+</h2>
            <p>
              Grounded directly in TeachMeNow&rsquo;s four-skill IELTS Academic
              courses — teaching real language and exam judgement rather than
              memorised templates.
            </p>
          </div>

          <div className="grid-2">
            {courses.map((course) => (
              <div className="card" key={course.id} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem" }}>
                  <div>
                    <span className="pill pill-teal" style={{ marginBottom: "0.45rem" }}>
                      {course.levelRange} · {course.targetBand}
                    </span>
                    <h3 style={{ marginTop: "0.2rem" }}>{course.title}</h3>
                  </div>
                  <span className="pill">{course.lessonCount} items</span>
                </div>
                <p>{course.summary}</p>
                <div style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
                  <strong style={{ color: "var(--ink)" }}>Format:</strong> {course.format}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", marginTop: "auto" }}>
                  {course.units.slice(0, 4).map((u) => (
                    <span key={u} className="pill" style={{ fontWeight: 500 }}>
                      {u}
                    </span>
                  ))}
                  {course.units.length > 4 && (
                    <span className="pill">+{course.units.length - 4} more units</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Two-way Architecture & Governance */}
      <section className="section" id="integration">
        <div className="container">
          <div className="section-header">
            <h2>Transparent two-way communication &amp; conversation auditability</h2>
            <p>
              Designed to host cleanly on Cloudflare Pages + D1 + Workers AI and
              deploy automatically from GitHub.
            </p>
          </div>

          <div className="grid-3">
            <div className="card">
              <div className="icon-box">
                <Users size={20} />
              </div>
              <h3>1. Institution Enrols Learners</h3>
              <p style={{ marginBottom: "0.75rem" }}>
                Coordinators add individual students or paste a cohort CSV. Each
                learner receives a pathway, invite code, and automatic outbound
                enrolment request to <code>teachmenow.ai</code>.
              </p>
              <ul className="summary-list">
                <li>Tracks CEFR starting level &amp; target IELTS band</li>
                <li>Supports Animation or low-bandwidth Text tracks</li>
              </ul>
            </div>

            <div className="card">
              <div className="icon-box">
                <BookOpen size={20} />
              </div>
              <h3>2. Learners Study on teachmenow.ai</h3>
              <p style={{ marginBottom: "0.75rem" }}>
                Learners launch straight into <code>teachmenow.ai</code> with a
                single-use session link. As they complete lessons or Mocks A &amp;
                B, signed webhooks update your institutional portal in real time.
              </p>
              <ul className="summary-list">
                <li>Lesson milestones &amp; current unit synced back</li>
                <li>AI tutor summaries &amp; gentle check-in alerts</li>
              </ul>
            </div>

            <div className="card">
              <div className="icon-box amber">
                <FileText size={20} />
              </div>
              <h3>3. Logged &amp; Summarised Conversations</h3>
              <p style={{ marginBottom: "0.75rem" }}>
                Speaking workshops and mentor threads are stored verbatim in
                Cloudflare D1, summarised with Workers AI, exportable as Markdown
                or JSON, and pushed back to guide the AI tutor.
              </p>
              <ul className="summary-list">
                <li>Distinguishes voice transcripts from live pronunciation checks</li>
                <li>Full audit trail for academic coordinators</li>
              </ul>
            </div>
          </div>

          <div
            className="card"
            style={{
              marginTop: "1.75rem",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
              background: "var(--primary-soft)",
              borderColor: "var(--primary-ring)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
              <GraduationCap size={28} color="var(--primary-dark)" />
              <div>
                <h3 style={{ margin: 0, color: "var(--primary-dark)" }}>
                  Ready to launch an institutional IELTS cohort?
                </h3>
                <p style={{ margin: 0, fontSize: "0.9rem" }}>
                  Create your institution workspace in under a minute, or explore the
                  seeded Thames Valley International College demo.
                </p>
              </div>
            </div>
            <div className="cta-row">
              <button
                className="btn btn-primary"
                onClick={() => onNavigateAuth("register")}
              >
                <CheckCircle2 size={16} />
                Register Institution
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => onNavigateAuth("claim")}
              >
                I have a Learner Invite Code
              </button>
            </div>
          </div>
        </div>
      </section>

      <footer className="footer">
        <div
          className="container"
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: "1rem",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <img src="/assets/logo.png" alt="TeachMeNow" style={{ height: "1.5rem" }} />
            <span>
              <strong>TeachMeNow IELTS Institutional Programme</strong> · Hosted on
              Cloudflare Pages &amp; D1
            </span>
          </div>
          <div style={{ display: "flex", gap: "1.25rem" }}>
            <a href="https://teachmenow.ai" target="_blank" rel="noreferrer">
              teachmenow.ai ↗
            </a>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigateAuth("login")}
            >
              Portal Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
