<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="mobile/assets/images/logo-on-dark.png">
  <img src="mobile/assets/images/logo-on-light.png" alt="A coral heart crossed by a heartbeat line" width="120">
</picture>

# HeartBP

**A blood pressure and medication companion for people living with hypertension and heart conditions.**

Arabic first · Works offline · iPhone, Android and web

[What it is](#what-it-is) · [Features](#features) · [How it works](#how-it-works) · [Privacy](#privacy-and-data) · [Safety](#clinical-safety) · [For developers](#for-developers)

</div>

---

## What it is

HeartBP helps patients record their blood pressure, take their medications on time, and get help quickly when something is wrong. On the phone it appears under the name **Cardiology**.

It is made for patients in Egypt, most of them older adults. The text is large, the wording is plain, and Arabic is the main language, with English as the second. There is no sign-up: no email, phone number or password.

The app is built on three pillars:

| Prevention | Early detection | Emergency response |
|---|---|---|
| Medication reminders, a guide to measuring correctly, and a breathing exercise | Every reading compared with the patient's own targets, with trends and patterns over time | An emergency screen one tap away, to call an ambulance, text family or find a hospital |

```mermaid
flowchart LR
    patient(["Patient"])
    phone["Phone app<br/>works offline"]
    browser["Web browser<br/>linked with a code"]
    account[("Patient's account<br/>on the server")]

    doctor["Doctor<br/>receives a PDF report"]
    family["Emergency contacts<br/>receive an SMS"]
    ambulance["Ambulance<br/>phone call"]

    patient --> phone
    patient --> browser
    phone <--> account
    browser <--> account
    phone -->|"patient shares"| doctor
    phone -->|"patient sends"| family
    phone -->|"patient calls"| ambulance
```

## Screenshots

| Home | New reading | Symptom check | More |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/home.png" alt="Home screen with the latest reading and the emergency button" width="200"> | <img src="docs/images/new-reading.png" alt="Form for entering a new blood pressure reading" width="200"> | <img src="docs/images/symptom-check.png" alt="List of urgent symptoms to choose from" width="200"> | <img src="docs/images/more.png" alt="More screen with health tools and emergency settings" width="200"> |

## Features

### Prevention

- **Medication schedule and reminders.** Patients add their medicines and times, then mark each dose as taken or skipped. Reminders are set on the phone, so they work without the internet.
- **Measuring guide.** Short steps for taking a reading correctly at home, plus an optional daily reminder to measure.
- **Breathing exercise.** A guided session of slow breathing, about six breaths a minute.

### Early detection

- **Blood pressure log.** Systolic, diastolic and pulse, entered by hand, with the date, time and notes.
- **Personal targets.** Patients enter the targets their doctor gave them, and each reading is compared with those.
- **History and patterns.** Averages, a chart, doses taken and missed, and plain descriptions such as "higher in the mornings than in the evenings".
- **Doctor report.** A PDF covering 7, 30 or 90 days, which the patient shares however they like.
- **AI assistant.** Answers questions about readings and blood pressure in Arabic or English, by text or voice.

### Emergency response

- **Emergency button on every screen.** It leads to the ambulance call, with the number already filled in.
- **Alert my contacts.** Prepares one SMS to up to five people, with a location link if the patient has allowed location.
- **Symptom check.** Choosing an urgent symptom, such as chest pain, opens the emergency screen immediately.
- **Hospitals.** 309 hospitals in Cairo and Giza. The list works offline; the map needs the internet.

The web version needs an internet connection. Reminders, emergency texts and location sharing are only in the phone app.

## How it works

### When a patient records a reading

```mermaid
flowchart TD
    entry["Patient enters a reading"] --> check{"Is the value<br/>plausible?"}
    check -->|"Impossible"| fix["Asked to correct it"]
    fix --> entry
    check -->|"Unusual"| confirm["Asked to check it,<br/>can still save"]
    check -->|"Yes"| saved["Reading is saved"]
    confirm --> saved
    saved --> severe{"Above 180 systolic<br/>or 120 diastolic?"}
    severe -->|"Yes"| urgent["Very high reading steps"]
    severe -->|"No"| targets{"Has the patient<br/>entered targets?"}
    targets -->|"Yes"| compare["Shown as above, below<br/>or within target"]
    targets -->|"No"| range["Shown with its AHA<br/>guideline range"]
```

### When a reading is very high

A button to call for help is available at every step.

```mermaid
flowchart TD
    high["Very high reading"] --> symptoms{"Any urgent<br/>symptom now?"}
    symptoms -->|"Yes"| emergency["Emergency screen"]
    symptoms -->|"No"| wait["Rest at least 1 minute,<br/>then measure again"]
    wait --> again{"Still very high?"}
    again -->|"No"| list["Back to the<br/>readings list"]
    again -->|"Yes"| recheck{"Any urgent<br/>symptom now?"}
    recheck -->|"Yes"| emergency
    recheck -->|"No"| doctor["Contact your doctor now"]
    emergency --> call["Call the ambulance"]
    emergency --> text["Text emergency contacts"]
    emergency --> hospital["Find a hospital"]
```

The emergency screen never waits for the internet, setup or a permission request. The phone opens the dialer or the message with everything filled in, and the patient presses call or send.

### When a patient asks the assistant

Messages are checked for urgent symptoms **before** they reach the AI model.

```mermaid
flowchart TD
    message["Patient sends a message"] --> flag{"Mentions an<br/>urgent symptom?"}
    flag -->|"Yes"| help["Emergency answer,<br/>no AI involved"]
    flag -->|"No"| consent{"Allowed to read<br/>patient data?"}
    consent -->|"Yes"| personal["Answers using the patient's<br/>readings and medications"]
    consent -->|"No"| general["Answers in general terms"]
```

The assistant can only read data. If the patient mentions a new reading, it offers to save it, and nothing is saved until the patient confirms. It is instructed never to diagnose or suggest changing a medicine.

Patients can also connect an outside AI assistant, such as Claude or ChatGPT, to their account. That access is read-only, needs the patient's approval, and can be removed at any time.

## Privacy and data

```mermaid
flowchart LR
    action["Patient saves<br/>a reading or dose"] --> local[("Encrypted copy<br/>on the phone")]
    local --> screens["Screens and reminders<br/>work offline"]
    local <-->|"syncs when online"| server[("Patient's account")]
    server <-->|"while the page is open"| web["Linked browser<br/>stores no health data"]
```

- **No personal sign-up.** The phone creates its own private account. Other devices join with a one-time code that lasts 10 minutes.
- **Encrypted on the phone.** The local database is encrypted, and its key is kept in the phone's secure storage.
- **No ads, analytics or tracking.**
- **Discreet reminders.** Notifications never show a medicine name or a reading.
- **Shared only by choice.** Reports, emergency messages and AI access all start with the patient.
- **Clear about AI.** Messages to the assistant go through the HeartBP server to Anthropic, which runs the AI model. Health data is included only if the patient allows it.
- **Easy to delete.** "Delete my data" removes the account and its data from the server and the phone.

There is no account recovery: a patient who loses their only linked device loses access to the account.

## Clinical safety

> [!IMPORTANT]
> HeartBP helps patients record and follow their blood pressure and medications. It does not diagnose and does not replace a doctor. Anyone with serious symptoms should call an ambulance right away.

- Reading ranges, the measuring guide and the emergency steps follow American Heart Association guidance.
- The app describes a reading and says who to contact. It never gives a diagnosis, and never tells a patient that something is not an emergency.
- **Clinical review is still pending.** The medical wording and default ranges have not yet been signed off by a clinician.

HeartBP does not connect to blood pressure monitors, does not have doctor accounts, and does not contact anyone on its own.

## For developers

| Part | Built with |
|---|---|
| [`mobile/`](mobile) (phone and web) | Expo SDK 58, React Native, TypeScript, encrypted SQLite with Drizzle |
| [`backend/`](backend) (API) | Go 1.27, PostgreSQL, sqlc, River |
| [`.railway/`](.railway) (hosting) | Railway, defined as code |

<details>
<summary><b>Run it locally</b></summary>

<br>

You need Go 1.27.4, Node 24.11.1, Docker, and a HeartBP development build on a device or emulator. Expo Go is not supported.

**1. Start the API**

```bash
cd backend
cp .env.example .env
```

Fill in `.env`:

| Variable | Value |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | Your choice, for the local database |
| `DATABASE_URL` | `postgres://POSTGRES_USER:POSTGRES_PASSWORD@localhost:POSTGRES_PORT/POSTGRES_DB?sslmode=disable`, using the values above |
| `PORT` | `8080` |
| `AUTH_HMAC_KEY` | At least 32 random bytes in hex, for example from `openssl rand -hex 32` |

```bash
go tool -modfile=tools/go.mod task db:up
go tool -modfile=tools/go.mod task run
```

Database migrations run when the API starts. The assistant stays off until `ASSISTANT_PROVIDER` is set.

**2. Start the app**

```bash
cd mobile
npm ci
npx expo start --dev-client
```

The app calls `http://localhost:8080` by default. On an Android emulator or a USB-connected phone, run `adb reverse tcp:8080 tcp:8080` first. Otherwise, set `HEARTBP_API_BASE_URL` to an address the device can reach.

</details>

<details>
<summary><b>Run the checks</b></summary>

<br>

| Mobile, from `mobile/` | Backend, from `backend/` |
|---|---|
| `npm run format:check` | `go tool -modfile=tools/go.mod task fmt:check` |
| `npm run lint` | `go tool -modfile=tools/go.mod task lint` |
| `npm run typecheck` | `go tool -modfile=tools/go.mod task test` |
| `npm test` | `go tool -modfile=tools/go.mod task test:integration` (needs Docker) |

Run `go tool -modfile=tools/go.mod task tools:lint` once per clone before the backend format and lint checks. On Windows, use Git Bash.

</details>

Commands and project conventions are in [`CLAUDE.md`](CLAUDE.md).

## Credits

Hospital data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License. Map tiles by [OpenFreeMap](https://openfreemap.org).
