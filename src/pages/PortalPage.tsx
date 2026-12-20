import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, GraduationCap, MessageSquareText, Users } from "lucide-react";
import {
  apiFetch,
  type ConversationItem,
  type InstitutionInfo,
  type LearnerRecord,
  type SpeakingTemplate,
  type UserSession,
} from "../lib/api";
import { ConversationsPanel } from "../components/ConversationsPanel";
import { IntegrationPanel } from "../components/IntegrationPanel";
import { LearnersPanel } from "../components/LearnersPanel";
import { TutorsPanel } from "../components/TutorsPanel";

interface PortalPageProps {
  user: UserSession;
  institution: InstitutionInfo | null;
  speakingTemplates: SpeakingTemplate[];
}

export const PortalPage: React.FC<PortalPageProps> = ({
  user,
  institution,
  speakingTemplates,
}) => {
  const isStaff = user.role === "institution_admin" || user.role === "coordinator";
  const [section, setSection] = useState<"learners" | "tutors" | "conversations" | "integration">("learners");
  const [learners, setLearners] = useState<LearnerRecord[]>([]);
  const [stats, setStats] = useState({ total: 0, active: 0, synced: 0, avgProgress: 0 });
  const [conversations, setConversations] = useState<ConversationItem[]>([]);

  const loadLearners = useCallback(async () => {
    const res = await apiFetch<{
      learners: LearnerRecord[];
      stats: { total: number; active: number; synced: number; avgProgress: number };
    }>("/api/learners");
    setLearners(res.learners);
    setStats(res.stats);
  }, []);

  const loadConversations = useCallback(async () => {
    const res = await apiFetch<{ conversations: ConversationItem[] }>("/api/conversations");
    setConversations(res.conversations);
  }, []);

  const loadAll = useCallback(async () => {
    await Promise.all([loadLearners(), loadConversations()]);
  }, [loadLearners, loadConversations]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="portal-shell">
      <aside className="portal-sidebar">
        {institution && (
          <div className="sidebar-org">
            <div className="sidebar-org-name">{institution.name}</div>
            <div className="sidebar-org-meta">
              {institution.org_type} · {institution.country}
            </div>
            <div className="sidebar-org-meta" style={{ marginTop: "0.3rem" }}>
              Join Code: <code>{institution.join_code}</code>
            </div>
          </div>
        )}

        <button
          className={`sidebar-item ${section === "learners" ? "active" : ""}`}
          onClick={() => setSection("learners")}
        >
          <Users size={17} />
          {isStaff ? "Learners & Enrolment" : "My IELTS Progress"}
        </button>

        {user.role === "institution_admin" && (
          <button
            className={`sidebar-item ${section === "tutors" ? "active" : ""}`}
            onClick={() => setSection("tutors")}
          >
            <GraduationCap size={17} />
            Tutors
          </button>
        )}

        <button
          className={`sidebar-item ${section === "conversations" ? "active" : ""}`}
          onClick={() => setSection("conversations")}
        >
          <MessageSquareText size={17} />
          Conversations ({conversations.length})
        </button>

        {isStaff && (
          <button
            className={`sidebar-item ${section === "integration" ? "active" : ""}`}
            onClick={() => setSection("integration")}
          >
            <ArrowLeftRight size={17} />
            teachmenow.ai Sync
          </button>
        )}
      </aside>

      <main className="portal-main">
        {section === "learners" && (
          <LearnersPanel
            user={user}
            learners={learners}
            stats={stats}
            conversationCount={conversations.length}
            onRefresh={loadAll}
            onOpenConversations={() => setSection("conversations")}
          />
        )}

        {section === "tutors" && user.role === "institution_admin" && <TutorsPanel />}

        {section === "conversations" && (
          <ConversationsPanel
            user={user}
            learners={learners}
            conversations={conversations}
            speakingTemplates={speakingTemplates}
            onRefreshConversations={loadConversations}
          />
        )}

        {section === "integration" && isStaff && (
          <IntegrationPanel learners={learners} onDataMutated={loadAll} />
        )}
      </main>
    </div>
  );
};
