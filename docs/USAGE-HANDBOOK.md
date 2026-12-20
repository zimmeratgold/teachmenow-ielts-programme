# IELTS With Us — Usage Handbook

**IELTS With Us** is the programme website for *With, Not For: AI-Supported IELTS Preparation with Migrant Learners*. It is used by E-TEACH, Goldsmiths, partner charities, tutors, and learners. Teaching itself happens on [teachmenow.ai](https://teachmenow.ai). This website is where a charity enrols people, keeps a record of conversations, and sees how learners are getting on.

Live site: [https://ielts.e-teach.uk](https://ielts.e-teach.uk)

Also available at [https://teachmenow-ielts-programme.zimmer-a0f.workers.dev](https://teachmenow-ielts-programme.zimmer-a0f.workers.dev).

---

## 1. What each person does

| Person | On this website | On teachmenow.ai |
|---|---|---|
| Charity coordinator | Registers the organisation, enrols learners, reads progress, runs check-ins | Does not teach here |
| Tutor or mentor | Uses Conversations for pastoral check-ins and speaking practice | May also tutor in the weekly small groups |
| Learner | Activates an invite, sees their own progress, practises English in Conversations, opens their course | Does the IELTS lessons, mocks, and AI tutoring |
| TeachMeNow operator | Turns on the live link (section 8) | Receives new organisations and learners. Lesson progress stays on teachmenow.ai until a coordinator presses Pull |

A learner’s course is one of three pathways:

- **English Bridge to IELTS, then Academic (Animation)** — for learners around A2 or early B1.
- **IELTS Academic (Animation)** — the usual route for learners around B1 to B2, aiming at Band 6.0–7.5.
- **IELTS Academic (Text)** — the same syllabus in low-bandwidth text, for phones and shared computers.

Each Academic pathway also includes the diagnostic and practice papers (Mock A, then Mock B).

---

## 2. Signing in

Open the site and use the buttons in the top right.

### Register a charitable organisation

1. Choose **Register your organisation**.
2. Enter the organisation name, type, country, coordinator name, work email, and a password of at least 8 characters.
3. The default organisation type is **Registered Charity / Educational Trust**. Refugee and migrant support charities and community programmes are in the same list.
4. Submit **Create Institution & Sync to teachmenow.ai**.

You are signed in as the coordinator. The left-hand panel shows the organisation name and a join code such as `INST-……`. Keep that code; it identifies the organisation.

The registration is always saved on IELTS With Us. It is also created on the lessons site only when the live link in section 8 is on and the API key is set. Otherwise it stays here, and the Sync page says the key is missing or that the call was only practised.

### Sign in later

Choose **Sign in** and use the coordinator email and password.

### Activate a learner or tutor who already has an invite

A coordinator creates the learner or tutor first. That person then:

1. Opens the link in the invitation email, or chooses **Use invite code**.
2. Enters the email the charity registered, the code (`LRN-……` for a learner, `TUT-……` for a tutor), and a new password for this IELTS site.
3. Signs in. A learner’s home page is **My IELTS Progress**. A tutor sees the institution pages.

TeachMeNow sends a separate email so the same person can choose a password for the lessons site. The two sites use separate passwords.

### Look around without creating an organisation

On the home page, **Try Coordinator Demo** opens a sample charity, **E-TEACH (With, Not For Pilot)**. **Try Learner Demo** opens one sample learner, Amina Hassan. These are demonstration records. Do not put real learner details into the demo organisation.

---

## 3. Enrol learners

Coordinators use **Learners & Enrolment** in the left-hand menu.

### One person

1. Choose **Enrol Individual**.
2. Enter the learner’s name and email. Add a student reference if the charity uses one.
3. Set the cohort, current CEFR level, target IELTS band, and pathway.
4. Leave **Automatically push enrolment to teachmenow.ai** ticked.
5. Choose **Enrol Learner**.

The site creates:

- a learner row, with progress starting at 0;
- an invite code the learner uses to activate their own login;
- a mentor thread titled **Mentor Support: [name]**.

If invite email is configured, the learner receives a link and the invite code. If email is not configured, copy the invite code from the table and send it with the email address you entered. They need both.

The institution coordinator can open **Tutors** to invite a tutor. The tutor receives the same kind of invitation, then becomes a teacher on teachmenow.ai.

### A group

1. Choose **Bulk CSV Sign-up**.
2. Paste rows in this order:

```text
fullName,email,studentRef,cohort,cefrLevel,targetBand,pathway
Mei Lin,mei.lin@example.org,STU-101,Migrant Futures Pilot — Group A,B1,6.5,academic_animation
Omar Farooq,omar.farooq@example.org,STU-102,Migrant Futures Pilot — Group A,A2,6.0,bridge_to_academic
```

`pathway` must be one of `academic_animation`, `academic_text`, or `bridge_to_academic`. Up to 100 rows can be imported at once. People who are already enrolled are skipped.

### What the table shows

- **Synced & Active** means the lessons site accepted the enrolment, or practice mode filled in a stand-in acceptance. A stand-in is not a real teachmenow.ai account.
- **Pending sync** means the enrolment is saved here but the lessons site has not accepted it. That is what you see when the API key is missing.
- The progress bar is lessons completed against the pathway total. It changes when someone presses **Pull**, or when a signed progress message arrives.
- Mock A is the diagnostic. Mock B is the later practice paper. teachmenow.ai does not send these by itself. They appear when a signed result arrives, or when a coordinator uses the practice event in section 6.

**Details** opens the current unit, both mock records, the teachmenow.ai user ID, and the invite code.

### Buttons on each learner

| Button | What it does |
|---|---|
| **Sync** | Sends the enrolment to the lessons site again |
| **Pull** | Reads that learner’s lesson count and current unit from the lessons site |
| **Launch** | Opens [teachmenow.ai](https://teachmenow.ai) in a new tab, with a return address of this dashboard. teachmenow.ai does not yet show a button back here. |
| **Details** | Shows mocks, notes, and IDs |

A learner’s own page has **Continue on teachmenow.ai**. That opens the lessons site in the same way. The learner comes back to this dashboard by opening [https://ielts.e-teach.uk](https://ielts.e-teach.uk) again.

---

## 4. Conversations

Open **Conversations** in the left-hand menu. The page has three columns.

1. **Conversation Threads** — the list of rooms and check-ins.
2. **Live Logged Conversation** — every turn, kept word for word.
3. **AI Summary & Next Steps** — a short IELTS digest of that thread.

Filters along the top are **All Conversations**, **AI Speaking & Co-Design**, **Pastoral Check-ins & Tutors**, and **Synced from teachmenow.ai**.

### AI speaking practice

Use the teal bar to start a session immediately:

- Speaking Part 1, Part 2, or Part 3
- a Writing Task 2 debate
- **Learner Diary & Co-Design**, for “what helped, what felt unfamiliar, what should change”

The AI Speaking Partner opens the session, replies in a few sentences, and asks one follow-up. **AI Speaking Partner replies automatically** is on in these rooms. Turn it off if a tutor wants a human-only thread.

- **Speak Answer** uses the browser microphone and stores the words as a transcript. It does not judge pronunciation.
- **Audio Replies** reads the partner’s reply aloud in the browser.
- **Send & Get AI Reply** saves the learner’s turn and the partner’s reply.
- **.md** or **JSON** downloads the whole log.

### Pastoral check-ins

**New Custom Conversation**, then **Mentor Check-in Thread**, links a private thread to one learner. Use it for weekly targets, mock reviews, and notes from the small-group sessions. These threads are between people. The AI partner does not reply unless someone presses **Ask AI to Reply**.

### Summaries

**Summarise Conversation Now** reads the logged turns and writes:

- a short account of the conversation;
- topics, strengths, and repair priorities;
- suggested TeachMeNow lessons;
- action items for the learner or coordinator.

The summary is saved on IELTS With Us. The lessons site has no place to receive it, so ticking **Push summary back to teachmenow.ai** does not change what the learner sees on teachmenow.ai. In practice mode the Sync page records a pretend delivery. In live mode the audit log says that call is not available.

### What learners are told

A notice at the top of Conversations says that turns, check-ins, and diary reflections are logged and may be summarised. Learners can read every summary and export their own transcript. Participation is not linked to any immigration or benefits decision. Public research writing uses pseudonyms unless a learner agrees otherwise.

---

## 5. Reading progress

**How much** a learner has done is the lesson count, the percentage, and the current unit on **Learners & Enrolment**.

**How well** they have done is:

- Mock A and Mock B, under **Details**: Listening, Reading, Writing, Speaking, an overall estimate, and the skill to work on next;
- tutor-session summaries, under **Synced from teachmenow.ai**;
- conversation summaries, in column 3 of Conversations.

**Pull** updates how much of the course is done. It does not fill in mock scores. Mock scores and tutor-session summaries appear when a signed message arrives, or when a coordinator sends a practice event from section 6. A practice event writes a real row here, but it is an example, not a result from a learner’s actual lesson. teachmenow.ai does not send these messages on its own.

---

## 6. The teachmenow.ai Sync page

Coordinators open **teachmenow.ai Sync** in the left-hand menu.

The top of the page shows:

- **Integration mode** — `sandbox` or `live`;
- how many messages have gone out, and how many have come in;
- whether Workers AI is connected;
- the address teachmenow.ai must call (the inbound webhook);
- the address this website calls (the teachmenow.ai API).

**Simulate Inbound Event from teachmenow.ai** lets a coordinator pick a learner and an event, then send a correctly signed test message. Use it to check that progress, a mock result, a tutor summary, or a check-in alert lands in the right place.

The audit log lists every outbound and inbound message, with the JSON that was sent and the JSON that came back. **Inspect** opens that JSON.

---

## 7. How the two sites talk to each other

Lessons are on [teachmenow.ai](https://teachmenow.ai). The programme dashboard is [https://ielts.e-teach.uk](https://ielts.e-teach.uk). The lessons API is `http://ec2-16-61-48-69.eu-west-2.compute.amazonaws.com:8500`.

```text
IELTS With Us                         lessons API
--------------                        -----------
Charity registers        ---------->  organisation is created
Learner is enrolled      ---------->  that email is added as a student
Pull                     ---------->  lesson count and current unit come back

Continue / Launch        ---------->  teachmenow.ai opens in the browser
                                       (this does not call the API)
```

teachmenow.ai does not send lesson results by itself. After a learner finishes a lesson, a coordinator presses **Pull**.

### From this website to the lessons API

The API key is sent as `X-API-Key`. It is not a bearer token.

| Moment on IELTS With Us | Request |
|---|---|
| Charity registers | `POST /admin/organisations` with the charity name |
| Learner is enrolled or **Sync** is pressed | `POST /organisations/{organisation_id}/users` with that learner’s email as a student |
| **Pull** is pressed | `GET /manage/users/{user_id}`. If only the email is known, the portal looks the person up on the organisation list first |
| **Continue** or **Launch** | Opens `https://teachmenow.ai/?returnUrl=https://ielts.e-teach.uk`. There is no button on teachmenow.ai back to this dashboard yet |

A conversation summary is not sent. The lessons API has no endpoint for it.

### If something does send a result

The portal can still accept a signed message at:

`https://ielts.e-teach.uk/api/webhooks/teachmenow`

teachmenow.ai does not call this address. A coordinator can send a practice event from the Sync page. The practice event is labelled as an example.

| Event | What appears on IELTS With Us |
|---|---|
| `enrolment.confirmed` | Learner becomes **Synced & Active**, and the teachmenow.ai IDs are saved |
| `lesson.completed` | Progress bar, lesson count, and current unit change |
| `mock.completed` | Mock A or Mock B scores are saved. Include `paper` as `mock_a` or `mock_b` |
| `tutor.session_summary` | A new conversation of the type **Synced from teachmenow.ai**, with the summary already attached |
| `learner.alert` | A note is added to that learner’s mentor thread |

Each event needs a stable `eventId`. If the same `eventId` arrives twice, the website accepts it and does not apply it again.

A lesson update names the learner by `learnerId` (the ID from this website), or `teachmenowUserId`, or `learnerEmail`. Example:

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

A mock result names the paper and the four skills:

```json
{
  "eventId": "tmn_evt_1002",
  "eventType": "mock.completed",
  "teachmenowUserId": "tmn_u_amina88",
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

A signed inbound message uses `X-TMN-Timestamp` and `X-TMN-Signature`. The signature is the hex HMAC-SHA256 of `timestamp + "." + rawBody`, using `TEACHMENOW_WEBHOOK_SECRET`. The website rejects a message when the signature does not match. The same `eventId` is applied only once.

Field-by-field examples of those optional messages are in [TEACHMENOW_INTEGRATION.md](TEACHMENOW_INTEGRATION.md).

---

## 8. Turning the live link on

The copy of the site in Git defaults to practice mode (`sandbox`). Practice mode saves the enrolment here and writes a pretend response on the Sync page. It does not call the lessons API.

On Cloudflare, open **Workers & Pages → teachmenow-ielts-programme → Settings → Variables and Secrets** and set:

- `TEACHMENOW_MODE` = `live`
- `TEACHMENOW_API_BASE_URL` = `http://ec2-16-61-48-69.eu-west-2.compute.amazonaws.com:8500`
- `TEACHMENOW_API_KEY` = the admin API key from a signed-in teachmenow.ai account (choose **Encrypt**). Live calls send it as `X-API-Key`.
- `SESSION_SECRET` = a separate long random string, if it is not already set (choose **Encrypt**)

Then open **Deployments** and retry the latest deployment. Sign in, open **teachmenow.ai Sync**, and confirm the mode says **live**.

Until the API key is set, charity signup and **Pull** stay on this website. The audit log says the key is missing, and the learner stays **Pending sync**.

`TEACHMENOW_WEBHOOK_SECRET` is only needed if some other system will post signed results to `https://ielts.e-teach.uk/api/webhooks/teachmenow`. teachmenow.ai does not do that. Progress after a real lesson comes from **Pull**.

---

## 9. A normal week for a coordinator

1. Enrol new learners and send each person their email and invite code.
2. Ask them to activate the invite, then press **Launch** once to confirm they can open teachmenow.ai. They return to this dashboard by opening the site again.
3. During the 12-week pilot, press **Pull** after they have worked on teachmenow.ai. The lesson count does not move until you do.
4. When Mock A or Mock B arrives, open **Details** and agree the next skill in the mentor thread.
5. Use **AI Speaking & Co-Design** between the weekly small-group sessions. Summarise a thread when a tutor or the Learner Advisory Group needs a record.
6. If a check-in note has been recorded on a mentor thread, use it for the bi-weekly pastoral check-in. It is not a judgement, and teachmenow.ai does not create that note on its own.

## 10. A normal week for a learner

1. Sign in at [https://ielts.e-teach.uk](https://ielts.e-teach.uk).
2. On **My IELTS Progress**, choose **Continue on teachmenow.ai** and do the next lesson. When you want your dashboard again, open [https://ielts.e-teach.uk](https://ielts.e-teach.uk). teachmenow.ai does not yet have a button for that.
3. Come back to **Conversations** for speaking practice, a diary note, or a reply to a tutor.
4. Read the summary of any conversation that includes you. Download it if you want a copy.
5. After a mock, look at **My IELTS Progress** for the result and the skill your coordinator suggests next.
