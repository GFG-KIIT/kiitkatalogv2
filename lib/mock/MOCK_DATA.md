# Mock Data — Handoff Guide

This directory (`lib/mock/`) contains placeholder data used by frontend
components while the MongoDB backend is being wired. Every file maps to one
or more real API endpoints. Once an endpoint is live and returning real data,
delete the corresponding mock file and update the imports in the components
that use it.

**Do not add new hardcoded data here.** If a new feature needs placeholder
data, add it to the relevant file below, not inline in a page or component.

---

## File → API route mapping

### `semesters.ts`
- **Replaces:** `GET /api/semesters`
- **Used by:** `app/(user)/dashboard/page.tsx` via `components/dashboard/semester-tabs.tsx`
- **Delete when:** The dashboard fetches semesters from the real API.
- **Exported:** `ISemesterMeta`, `MOCK_SEMESTERS`

### `subjects.ts`
- **Replaces:** `GET /api/semesters/:semesterId/subjects` and `GET /api/subjects/:id`
- **Used by:** `components/dashboard/subject-card.tsx`, `app/(user)/subject/[id]/layout.tsx`, and every subject sub-page.
- **Delete when:** The dashboard and subject pages fetch subjects from the real API.
- **Exported:** `ISubjectCard`, `ISubjectMeta`, `ExamType`, `MOCK_SUBJECTS_BY_SEMESTER`, `MOCK_SUBJECT_META`

### `papers.ts`
- **Replaces:** `GET /api/subjects/:subjectId/papers` (returns Paper documents, not extracted questions)
- **Used by:** `app/(user)/subject/[id]/papers/page.tsx` via `components/subject/paper-card.tsx`
- **Delete when:** The papers page fetches Paper records from the real API.
- **Exported:** `IPaperRecord`, `ParseStatus`, `MOCK_PAPERS`, `getMockPapers`

### `questions.ts`
- **Replaces:** `GET /api/subjects/:subjectId/papers` (which returns embedded questions)
- **Used by:** `app/(user)/subject/[id]/page.tsx` (PYQ table), `app/(user)/subject/[id]/analytics/page.tsx`, `app/(user)/subject/[id]/practice/page.tsx`
- **Delete when:** The PYQ browser, analytics, and practice pages fetch questions from the real API.
- **Exported:** `IQuestion`, `ISolution`, `MOCK_QUESTIONS`, `MOCK_SOLUTIONS`, `getMockSolution`

### `notes.ts`
- **Replaces:** `GET /api/subjects/:subjectId/materials`
- **Used by:** `app/(user)/subject/[id]/notes/page.tsx`
- **Delete when:** The notes page fetches materials from the real API.
- **Exported:** `INote`, `NoteFileType`, `MOCK_NOTES`, `getMockNotes`

### `analytics.ts`
- **Not a mock** — this file contains a pure computation function (`computeAnalytics`)
  that derives analytics from any `IQuestion[]`. It does NOT contain hardcoded data.
- **Keep this file.** When real questions come from the API, pass them to
  `computeAnalytics()` directly — the analytics page needs no changes.
- **Exported:** `ITopicStat`, `IYearStat`, `IMarksStat`, `IAnalytics`, `computeAnalytics`

### `practice.ts`
- **Not a mock** — contains pure utility functions (`buildSession`, `sessionScore`,
  `formatTime`, `extractTopics`) and UI config constants (`TIME_PRESETS`, `COUNT_PRESETS`).
- **Keep this file.** Session logic is frontend-only and independent of the API.
- **Exported:** `IPracticeQuestion`, `IPracticeSession`, `IPracticeConfig`, `PracticeResult`

---

## Deletion order (follow backend rollout phases)

Per the HDL phased rollout:

**Phase 1 — Base directory:**
Delete `semesters.ts` and `subjects.ts` once curriculum CRUD endpoints are live.

**Phase 2 — AI pipeline:**
Delete `questions.ts` once paper processing is complete and the API returns
embedded questions with `parse_status: 'done'`.

**Phase 4 — Materials and contributions:**
Delete `notes.ts` once `GET /api/subjects/:id/materials` is live.

---

## Do not delete

- `analytics.ts` — pure computation, backend-agnostic
- `practice.ts` — frontend session logic, backend-agnostic
