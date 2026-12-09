import React from "react";
import {
  ArrowRight,
  ArrowLeftRight,
  BookOpen,
  Building2,
  CheckCircle2,
  FileText,
  GraduationCap,
  HeartHandshake,
  MessageSquareText,
  ShieldCheck,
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
              IELTS With Us · E-TEACH, Goldsmiths &amp; TeachMeNow
            </div>
            <h1>
              Preparing for IELTS together — with migrant learners, charities, and TeachMeNow.
            </h1>
            <p className="hero-lead">
              <strong>IELTS With Us</strong> is the programme hub for{" "}
              <em>
                &ldquo;With, Not For: AI-Supported IELTS Preparation with Migrant
                Learners&rdquo;
              </em>{" "}
              — a charitable and participatory research partnership between{" "}
              <strong>E-TEACH</strong> (<code>e-teach.uk</code>),{" "}
              <strong>Goldsmiths, University of London</strong>, and{" "}
              <strong>TeachMeNow.ai</strong>. Partner charities enrol learners into
              self-paced Socratic AI tutoring alongside weekly human small-group
              sessions, bi-weekly pastoral check-ins, and logged, summarised
              conversations.
            </p>
            <div className="cta-row">
              <button
                className="btn btn-primary btn-lg"
                onClick={() => onNavigateAuth("register")}
              >
                Register your organisation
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
            <h2>Built for charitable institutions, NGOs &amp; widening-access partners</h2>
            <p>
              Designed for charities supporting refugees, migrants, healthcare
              candidates, and first-generation university applicants — giving
              volunteer mentors and coordinators clear oversight without losing
              student privacy.
            </p>
          </div>
          <div className="grid-4">
            <div className="card">
              <div className="icon-box">
                <Building2 size={20} />
              </div>
              <h3>Charity &amp; Partner Sign-up</h3>
              <p>
                Register your charitable organisation, assign cohorts and target
                IELTS bands, and enrol supported individuals one-by-one or via CSV
                upload in seconds.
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
              <h3>Live AI Speaking &amp; Mentor Chat</h3>
              <p>
                Learners practise spoken or written IELTS answers with a live AI
                conversation partner, or message coordinators — every turn
                permanently logged.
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

      {/* About "With, Not For" Research & Transparency */}
      <section className="section" id="about-research">
        <div className="container">
          <div className="section-header">
            <h2>About &ldquo;With, Not For&rdquo;: Blended Support &amp; Learner Agency</h2>
            <p>
              <strong>IELTS With Us</strong> brings together charitable partners,{" "}
              <strong>E-TEACH</strong> (<a href="https://e-teach.uk" target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>e-teach.uk</a>),{" "}
              <strong>Goldsmiths, University of London</strong>,{" "}
              <strong>TeachMeNow.ai</strong>, and migrant learners as co-designers
              and co-analysts.
            </p>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="icon-box">
                <HeartHandshake size={20} />
              </div>
              <h3>The 12-Week Blended Pilot Model</h3>
              <p style={{ marginBottom: "0.75rem" }}>
                Built for learners working irregular hours or caring for family —
                reframing IELTS certification as a practice of care rather than
                gatekeeping.
              </p>
              <ul className="summary-list">
                <li>
                  <strong>Self-paced AI tutoring:</strong> Free access to
                  TeachMeNow&rsquo;s Socratic IELTS courses via{" "}
                  <code>teachmenow.ai</code>.
                </li>
                <li>
                  <strong>Human tutoring &amp; pastoral care:</strong> Weekly
                  90-minute small-group sessions (4–5 learners) with paid
                  Goldsmiths student tutors plus bi-weekly pastoral check-ins.
                </li>
                <li>
                  <strong>Co-design &amp; learner diaries:</strong> Learners rank
                  IELTS topics, flag culturally unfamiliar content, and keep
                  diaries in any language.
                </li>
                <li>
                  <strong>Test-fee support:</strong> Charitable support from{" "}
                  <strong>E-TEACH</strong> toward IELTS test-sitting fees for
                  pilot participants ready by year-end.
                </li>
              </ul>
            </div>

            <div className="card">
              <div className="icon-box amber">
                <ShieldCheck size={20} />
              </div>
              <h3>Ethics, Ownership &amp; Logged Conversations</h3>
              <p style={{ marginBottom: "0.75rem" }}>
                Online speaking practice rooms, pastoral check-ins, and learner
                diary entries on <strong>IELTS With Us</strong> are logged and
                summarised transparently — with learner agency at the centre.
              </p>
              <ul className="summary-list">
                <li>
                  <strong>Layered, revocable consent:</strong> Plain-English
                  consent (translated where needed); learners retain ownership of
                  their diary content and can read or export transcripts anytime.
                </li>
                <li>
                  <strong>Dignity &amp; privacy:</strong> Public research outputs
                  use pseudonyms unless explicit consent is given, and the{" "}
                  <strong>Learner Advisory Group</strong> holds veto power over
                  curricular and public dissemination decisions.
                </li>
                <li>
                  <strong>No gatekeeping:</strong> Participation is never
                  contingent on, or conflated with, any immigration or benefits
                  decision.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Two-way Architecture & Governance */}
      <section className="section section-alt" id="integration">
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
                  Ready to launch an IELTS cohort for the learners you support?
                </h3>
                <p style={{ margin: 0, fontSize: "0.9rem" }}>
                  Create your charitable organisation workspace in under a minute,
                  or explore the seeded <strong>E-TEACH &amp; Migrant Futures Pilot</strong>{" "}
                  demo.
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
            <img src="/assets/logo.png" alt="IELTS With Us" style={{ height: "1.5rem" }} />
            <span>
              <strong>IELTS With Us</strong> · <em>With, Not For: AI Supported IELTS Preparation with Migrant Learners</em> · Powered by TeachMeNow
            </span>
          </div>
          <div style={{ display: "flex", gap: "1.25rem", alignItems: "center" }}>
            <a href="https://e-teach.uk" target="_blank" rel="noreferrer">
              e-teach.uk ↗
            </a>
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
