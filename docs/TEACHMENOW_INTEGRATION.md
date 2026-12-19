# Lessons API and the IELTS dashboard

The dashboard is [https://ielts.e-teach.uk](https://ielts.e-teach.uk). Learners open lessons at [https://teachmenow.ai](https://teachmenow.ai). Live calls from the dashboard go to the lessons API:

`http://ec2-16-61-48-69.eu-west-2.compute.amazonaws.com:8500`

That value is `TEACHMENOW_API_BASE_URL`, with no trailing slash. `https://teachmenow.ai` is only the site a learner sees. `https://teachmenow.ai/api/v1` and `https://api.teachmenow.ai` are not this API. If either of those is configured, the portal rewrites the base to the EC2 host above.

The committed default of `TEACHMENOW_MODE` is `sandbox`. Sandbox stores the enrolment on the dashboard and writes a pretend response. It does not call the lessons API. Set `TEACHMENOW_MODE` to `live` in the Cloudflare worker to send the requests below.

## Live requests

Authentication is the header `X-API-Key: <TEACHMENOW_API_KEY>`. The key comes from a signed-in teachmenow.ai admin (API key page). Store it as an encrypted Cloudflare secret. The portal also sends `X-TMN-Timestamp`, `X-TMN-Signature`, `X-TMN-Event-Id`, and `X-TMN-Event-Type`. The lessons API grants access from `X-API-Key`, not from those signature headers, and not from `Authorization: Bearer`.

Until `TEACHMENOW_API_KEY` is set, charity signup and progress pull are saved on the dashboard only. The audit log says the key is missing. The learner stays pending sync.

| Dashboard action | Live request |
|---|---|
| Charity registers | `POST /admin/organisations` with `{ "name", "allow_public_courses": false }`, then create class `IELTS With Us` and grant `IELTS Academic (tests)`, `IELTS With Us (Text)`, and `IELTS With Us (Video)` |
| Learner enrols, or Sync is pressed | `POST /organisations/{organisation_id}/users` with `{ "emails": [email], "organisation_role": "STUDENT" }`, then add that learner to the `IELTS With Us` class |
| Pull progress | `GET /manage/users/{user_id}` when the numeric user id is known. Otherwise `GET /organisations/{organisation_id}/management`, then `GET /manage/users/{user_id}` for the matching email |
| Open lessons | No lessons-API call. The browser opens `https://teachmenow.ai/?returnUrl=https://ielts.e-teach.uk` |
| Conversation summary | Not sent. The lessons API has no endpoint for it. In live mode the audit log records that the call is unavailable |

`organisation_id` and `user_id` must be numeric ids returned by the lessons API. A sandbox stand-in such as `tmn_org_…` is not an organisation id. Register the charity again after the API key is set, then enrol the learner again, before Pull can succeed.

A successful organisation response must include a numeric `organisation.id` (or a numeric top-level `id`). The portal stores that as `teachmenowOrgId`.

A successful enrolment response is `{ "results": [{ "status": "created" | "resent" | "skipped", "user_id": 123, "email": "…" }] }`. The portal stores `user_id` as `teachmenowUserId`.

Pull reads `lessons_completed` and `lesson_count` from the user payload and writes the lesson count, total, and current unit onto the learner. It does not write mock scores.

teachmenow.ai does not push lesson results. There is no **Back to IELTS dashboard** control on teachmenow.ai. `returnUrl` is only a query on the address the portal opens.

## Optional inbound webhook

The dashboard still accepts a signed `POST` at:

`https://ielts.e-teach.uk/api/webhooks/teachmenow`

teachmenow.ai does not call this URL. Use it only if some other sender is built later, or from **Simulate Inbound Event** on the Sync page. A simulated event writes a real row and is an example, not a lesson the learner finished.

The body is raw JSON. The signature is hex HMAC-SHA256 of `timestamp + "." + rawBody`, using `TEACHMENOW_WEBHOOK_SECRET`.

| Header | Value |
|---|---|
| `X-TMN-Timestamp` | Unix epoch seconds |
| `X-TMN-Signature` | `sha256=` plus the hex HMAC |
| `Content-Type` | `application/json` |

An unsigned body is rejected. The same `eventId` is stored once and is not applied again.

| `eventType` | Effect on the dashboard |
|---|---|
| `enrolment.confirmed` | Learner becomes active and the teachmenow ids are saved |
| `lesson.completed` | Sets or increments `lessonsCompleted`, recalculates the percentage, updates `currentUnit` |
| `mock.completed` | Saves Mock A or Mock B. `paper` containing `b` selects Mock B. Fields: `listening`, `reading`, `writing`, `speaking`, `overallEstimate`, `focusSkill` |
| `tutor.session_summary` | Adds a conversation of the type synced from teachmenow.ai, with the summary attached |
| `learner.alert` | Adds a note on that learner’s mentor thread |

The learner is matched by `learnerId`, then `teachmenowUserId`, then `learnerEmail`.

```json
{
  "eventId": "tmn_evt_1001",
  "eventType": "lesson.completed",
  "teachmenowUserId": "tmn_u_amina88",
  "data": {
    "lessonTitle": "5.9: Test the Reach of a Claim",
    "unitTitle": "Unit 5 - Writing Task 2",
    "lessonsCompleted": 31
  }
}
```

```json
{
  "eventId": "tmn_evt_1002",
  "eventType": "mock.completed",
  "learnerEmail": "amina.hassan@thamescollege.edu.uk",
  "data": {
    "paper": "mock_a",
    "listening": "31/40 (≈6.5)",
    "reading": "28/40 (≈6.0)",
    "writing": "Task 1 overview is clear; Task 2 claims are too broad",
    "speaking": "Fluent in Parts 1 and 2; Part 3 needs a reason and an example",
    "overallEstimate": "6.0 – 6.5",
    "focusSkill": "Writing Task 2"
  }
}
```
