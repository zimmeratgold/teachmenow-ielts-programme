import React, { useState } from "react";
import { ArrowRight } from "lucide-react";
import type { ProgrammeCourse } from "../lib/api";

interface LandingPageProps {
  courses: ProgrammeCourse[];
  onNavigateAuth: (tab: "register" | "claim") => void;
  onDemoLogin: (role: "admin" | "learner") => Promise<void>;
  busy: boolean;
}

const courseIntroductions: Record<string, string> = {
  "english-bridge-ielts": "Build your everyday English before starting IELTS preparation.",
  "ielts-academic-animation": "Practise listening, reading, writing and speaking with animated lessons you can pause to ask questions.",
  "ielts-academic-text": "Practise the same four skills with text lessons and listening clips. This version uses less data.",
  "ielts-academic-tests": "Take a practice test to see where to start, then take a second test after studying to see what has improved.",
};

export const LandingPage: React.FC<LandingPageProps> = ({
  courses,
  onNavigateAuth,
  onDemoLogin,
  busy,
}) => {
  const [demoError, setDemoError] = useState(false);

  async function openDemo(role: "admin" | "learner") {
    setDemoError(false);
    try {
      await onDemoLogin(role);
    } catch {
      setDemoError(true);
    }
  }

  return (
    <div>
      <main className="programme-home" id="top">
        <section className="hero">
          <div className="container programme-hero">
            <p className="programme-credit">
              <strong>Goldsmiths, University of London</strong>
              <a href="https://www.gold.ac.uk/research/centres-units/migrant-futures-institute/">
                Migrant Futures Institute
              </a>
            </p>
            <h1>Prepare for IELTS Academic</h1>
            <p className="hero-lead">
              IELTS With Us helps migrant and refugee learners build their English with
              TeachMeNow lessons and support from partner organisations.
            </p>
            <div className="cta-row">
              <button className="btn btn-primary btn-lg" onClick={() => onNavigateAuth("claim")}>
                Use my invite code <ArrowRight size={17} />
              </button>
              <button className="btn btn-secondary btn-lg" onClick={() => onNavigateAuth("register")}>
                Register an organisation
              </button>
            </div>
          </div>
        </section>

        <section className="section" id="how-it-works" aria-labelledby="programme-steps">
          <div className="container">
            <div className="section-header">
              <h2 id="programme-steps">How it works</h2>
            </div>
            <ol className="grid-3 programme-steps" role="list">
              <li className="card">
                <h3>Join through your organisation</h3>
                <p>Your charity or education provider helps you choose a starting point and gives you an invite code.</p>
              </li>
              <li className="card">
                <h3>Study at your own pace</h3>
                <p>Work through lessons with the TeachMeNow AI tutor. Ask questions and practise when it suits you.</p>
              </li>
              <li className="card">
                <h3>Get support as you go</h3>
                <p>Practise for the exam, try mock tests and discuss your progress with your coordinator.</p>
              </li>
            </ol>
          </div>
        </section>

        <section className="section section-alt" id="pathways" aria-labelledby="programme-courses">
          <div className="container">
            <div className="section-header">
              <h2 id="programme-courses">What you can study</h2>
              <p>Start with everyday English or go straight to IELTS Academic preparation.</p>
            </div>
            {courses.length > 0 ? (
              <div className="grid-2">
                {courses.map((course) => (
                  <article className="card" key={course.id}>
                    <h3>{course.title}</h3>
                    <p>{courseIntroductions[course.id] ?? course.summary}</p>
                  </article>
                ))}
              </div>
            ) : (
              <p>The programme includes an English starter course, animated and text-based IELTS lessons, and two mock tests.</p>
            )}
          </div>
        </section>

        <section className="section" id="about-research" aria-labelledby="programme-about">
          <div className="container">
            <div className="section-header">
              <h2 id="programme-about">About the programme</h2>
              <p>
                Goldsmiths, University of London, leads the <em>With, Not For</em> research
                proposal with E-TEACH and TeachMeNow. The proposal names the Migrant Futures
                Institute as the project’s academic home. The 12-week pilot would combine online
                study, small-group tutoring and regular check-ins.
              </p>
            </div>
            <details className="card programme-details">
              <summary>Learner involvement and privacy</summary>
              <p>
                The pilot plans for learners to help shape lesson topics and keep diaries in
                any language. The site saves conversations and can use AI to summarise them.
                Learners can view or export their transcripts. Research participation is
                voluntary, and published research uses pseudonyms unless learners give explicit consent.
              </p>
            </details>
            <details className="card programme-details">
              <summary>Try a demo</summary>
              <p>Explore the site as a learner or an organisation coordinator using sample data.</p>
              <div className="cta-row">
                <button className="btn btn-secondary" disabled={busy} onClick={() => void openDemo("learner")}>
                  Learner demo
                </button>
                <button className="btn btn-secondary" disabled={busy} onClick={() => void openDemo("admin")}>
                  Coordinator demo
                </button>
              </div>
              {demoError && <p role="alert">The demo could not open. Please try again.</p>}
            </details>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container programme-footer">
          <strong>IELTS With Us</strong>
          <a href="https://e-teach.uk">E-TEACH</a>
          <a href="https://teachmenow.ai">TeachMeNow</a>
        </div>
      </footer>
    </div>
  );
};
