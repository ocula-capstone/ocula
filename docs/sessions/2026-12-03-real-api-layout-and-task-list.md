# Session 1–3 Dec 2026: Patients on the real API, one layout, and the full task list

**Next step:** work the ranked list in [[frontend-tasks]] from the top: #1–4 (sign-in bugs), then
#5 (Patients recall filters), then send Renz the questions (#7) and switch staff Appointments (#8).

## What was merged into `develop`

- **PR #62, Patients on the real API.** `GET /patients` does the search, filters, sort and paging;
  loading and offline states; patients with no phone, visit or branch handled; the fake server answers
  the same way. Filters the API lacked were hidden (recall filters now exist: task #5).
- **PR #63, one layout across roles.**
  - Top bar: staff and doctors see their branch; patients get a breadcrumb (Ocula / Page).
  - Settings and Sign out are in the account menu for every role; every sidebar ends with the clinic card.
  - Menus in sentence case with a lucide icon on every item. Staff also got Frame finder and EOD
    report; patients got My appointments.
  - Patient dashboard: next visit card, summary strip, latest prescription, visit history, frames banner.
    "Book an appointment" opens the booking window in place (shared `SelfBookingModal`).
  - Staff dashboard stat cards have icons (shared `StatCard`); every dashboard icon tile is grey.
  - My appointments: green Confirmed badge and a ⋯ menu (Reschedule, red Cancel visit); cancelling can
    be undone unless the time was taken.
  - Redesigned: status badges, toasts (white card, check mark, Undo, one line), page header (buttons
    centred, no plus sign, wraps on phones).
  - Calendars: a picked day is a soft teal tile; the staff Date filter is the calendar only.

## Decisions

- The wait time ("waiting 12 min") is dropped: the status just says **Waiting** (backend `checked_in`).
- Status map for the switch: pending → Pending, confirmed → Booked, checked_in → Waiting,
  in_exam → In exam, exam_done → Exam done, completed, cancelled, no_show.
- My prescriptions is covered by My records (no separate page).
- Icons: lucide only, one stroke; no hand-drawn icons.

## Backend news (Renz, 2 Dec)

Recalls (CRM) are live: `GET /recalls`, mark contacted / booked / dismissed, automatic reminders and
`recall_due` notifications, and `/patients` now has `status=overdue_recall|due_today` and
`sort=next_recall`. Notifications are at `/me/notifications` (his message said `/notifications`).
Next on his side: the patient history endpoint.

## The task list

[[frontend-tasks]] has all 74 remaining frontend tasks ranked from most to least important, checked
against all 82 backend routes, every page in the router, all `shortcut:` notes, the roadmap and the
backlog note, plus a code audit. Four questions for Renz are at its end.

## Mistakes to avoid

- Never run Prettier on `src/components` as a folder: it rewrites the generated `components/ui` files.
  Format exact files or use the CI glob; restore `components/ui` before committing.
- A test server must wait for the page heading after a reload (the sign-in is restored first).
