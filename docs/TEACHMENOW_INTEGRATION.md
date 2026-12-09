# Two-Way Integration Contract with `teachmenow.ai`

This document specifies the signed HTTP/JSON contract between the **TeachMeNow IELTS Programme Portal** (hosted on Cloudflare Pages) and **`teachmenow.ai`**.

## Authentication & Request Signing

Every outbound request (`Portal → teachmenow.ai`) and every inbound webhook (`teachmenow.ai → Portal`) is signed using HMAC-SHA256 with a shared secret (`TEACHMENOW_WEBHOOK_SECRET`).

### Required Headers

| Header | Description |
|---|---|
| `X-TMN-Timestamp` | Unix epoch seconds (string), e.g. `1765113600` |
| `X-TMN-Signature` | `sha256=<hex(HMAC_SHA256(secret, timestamp + "." + rawBody))>` |
| `X-TMN-Event-Id` | Unique event ID used for idempotency |
| `X-TMN-Event-Type` | Event name (e.g. `enrolment.create`, `lesson.completed`) |
| `Authorization` | *(Outbound only)* `Bearer <TEACHMENOW_API_KEY>` |

---

## 1. Outbound Endpoints (`Portal → teachmenow.ai`)

Configured via `TEACHMENOW_API_BASE_URL` (default `https://teachmenow.ai/api/v1`) and enabled when `TEACHMENOW_MODE=live`.

### `POST /institutions/sync`
Registers or updates a partner institution.
```json
{
  "institutionId": "inst_abc123",
  "name": "Bridgeway Educational Trust",
  "orgType": "Registered Charity / Widening Access",
  "country": "United Kingdom",
  "contactEmail": "coordinator@thamescollege.edu.uk",
  "seatLimit": 150,
  "programme": "teachmenow-ielts"
}
```
Expected response: `{ "teachmenowOrgId": "tmn_org_...", "status": "synced" }`

### `POST /enrolments`
Enrols an individual learner into one or more TeachMeNow IELTS courses (`english-bridge-ielts`, `ielts-academic-animation`, `ielts-academic-text`, `ielts-academic-tests`).
```json
{
  "institutionId": "inst_abc123",
  "learnerId": "lrn_xyz789",
  "fullName": "Amina Hassan",
  "email": "amina.hassan@thamescollege.edu.uk",
  "studentRef": "TVIC-2026-014",
  "cohort": "Pre-Sessional Autumn 2026",
  "cefrLevel": "B2",
  "targetBand": "7.0",
  "pathway": "academic_animation",
  "courseIds": ["ielts-academic-animation", "ielts-academic-tests"]
}
```
Expected response: `{ "teachmenowUserId": "tmn_u_...", "teachmenowEnrolmentId": "tmn_enr_...", "status": "active" }`

### `POST /learners/:teachmenowUserId/launch-session`
Requests a short-lived SSO / magic launch URL so the learner can jump directly from the institutional portal into their active IELTS course on `teachmenow.ai`.
```json
{
  "institutionId": "inst_abc123",
  "learnerId": "lrn_xyz789",
  "teachmenowUserId": "tmn_u_amina88",
  "courseId": "ielts-academic-animation",
  "returnUrl": "https://ielts.yourdomain.org/portal"
}
```
Expected response: `{ "launchUrl": "https://teachmenow.ai/...", "expiresInSeconds": 300 }`

### `GET /enrolments/:teachmenowEnrolmentId/progress`
Pulls current lesson count and active unit on demand.
Expected response: `{ "lessonsCompleted": 31, "totalLessons": 67, "currentUnit": "Unit 5 - Writing Task 2" }`

### `POST /conversations/summaries`
Pushes an AI-generated summary of a logged institutional conversation (mentor thread or speaking room) so the `teachmenow.ai` AI tutor has up-to-date context.

---

## 2. Inbound Webhook (`teachmenow.ai → Portal`)

Endpoint: `POST https://<your-cloudflare-domain>/api/webhooks/teachmenow`

Supported `eventType` values:

1. **`enrolment.confirmed`** — Activates learner and saves `teachmenowUserId` / `teachmenowEnrolmentId`.
2. **`lesson.completed`** — Increments or sets `lessonsCompleted`, recalculates progress %, updates `currentUnit`.
3. **`mock.completed`** — Records Mock A or Mock B skill scores (`listening`, `reading`, `writing`, `speaking`, `overallEstimate`, `focusSkill`).
4. **`tutor.session_summary`** — Logs an AI tutor session summary from `teachmenow.ai` directly into the portal's Conversations & Summaries archive.
5. **`learner.alert`** — Appends a gentle check-in alert to the learner's coordinator mentor thread.

### Example Inbound Payload (`mock.completed`)
```json
{
  "eventId": "tmn_evt_987654",
  "eventType": "mock.completed",
  "teachmenowUserId": "tmn_u_amina88",
  "learnerEmail": "amina.hassan@thamescollege.edu.uk",
  "data": {
    "paper": "mock_b",
    "listening": "35/40 (≈7.5)",
    "reading": "33/40 (≈7.0)",
    "writing": "Clear Task 1 overview; well-qualified Task 2 thesis",
    "speaking": "Extended Part 3 answers with concrete examples",
    "overallEstimate": "7.0",
    "focusSkill": "Reading Passage 3 timing"
  }
}
```
