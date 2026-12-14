# 10–14 Dec 2026: Billing, Job orders, revenue, privacy consent, and Inventory (#34)

**Next step:** run the whole-codebase check (Part 5 of `frontend-standard.md`) on
`feature/inventory-api`, push it, and open the PR into `develop`. Merge only when the user says so.
Then pick the next task from [[frontend-tasks]].

## Merged into `develop` (all on 14 Dec)

- **PR #89:** billing pack. Refunds, salary deduction (with the company or employee number), discount
  type, and lens options.
- **PR #90:** Data Privacy consent box on Register (#26).
- **PR #91:** staff notifications (#31), consent, and the shades category.
- **PR #92:** Billing, New order, Job orders and the revenue report (#41) on the real API, with five
  review rounds of fixes.
- **PR #93:** staff notices open their page (#31). Privacy consent shows only on Register.

## Decisions the user made (keep these)

- **Job orders are a tracker only.** The lab is a separate company, so there are no lab notes or lab
  window. Stages: made, sent to lab, back from the lab, ready, picked up.
- **No promised pickup date.** The word "promised" is wrong for this clinic. There are no due or
  delayed labels and no date on job orders.
- **Billing and Job orders are connected.** "Picked up" on a ready job order opens the order, so the
  balance is paid there, and the job moves to Picked up.
- **What goes to the lab:**
  - Lenses always go, even when the order is only a frame: the lab shapes the lenses for the new
    frame.
  - Plain shades (no grade) and ordinary frames alone are handed over at once and are not job orders.
  - Shades with a grade go with their lenses.
- **Shades are their own category,** in Billing and in Inventory, like frames and lenses.
- **No in-house option** for job orders.
- **Data privacy:** only the box on Register. Everyone who registers has already accepted. There is
  no consent box on New patient, no button and nothing shown on the patient record. The notice text
  comes from the team: task **#80**, a placeholder until then.
- **The Call button stays** on records.
- **Lenses are not stock.** The clinic buys lenses or pays to have them made for each order. They are
  not in Inventory, and Add item lists them as "price list only". New order says "made to order".
- **Staff can add and edit items,** not only admins and doctors. Cost is shown to admins and doctors
  only.
- **Wording:** "Remove item" (not Retire), "Update stock" (not Change stock).
- **New order, Other items:** dropdowns for contact lenses, solutions, accessories and services
  instead of a search bar.

## Built on `feature/inventory-api` (not pushed yet)

- **Stock list:** stock list on `GET /inventory`.
  - Status in words: Out of stock at 0, Low at or below the reorder level, otherwise In stock.
  - A "needs restocking" panel, with low items sorted to the top.
  - Category tabs: All, Frames, Shades, Contact lenses, Solutions, Accessories.
  - Search by name or SKU.
- **Update stock window**, with these tabs:
  - Receive, with an optional note.
  - Count, with a reason. The change is worked out from the shelf count.
  - Transfer to the other branch.
  - Reorder level.
  - History: what changed, by how much, who changed it, when, and the note.
- **Add item:**
  - kind, name, SKU, brand, selling price;
  - cost (admins and doctors only);
  - frame details for frames and shades;
  - starting stock, received at this branch.
- **Edit item:** click the item name. The kind cannot change, because the server does not allow it.
- **Remove item:** hides the item from Inventory and New order, with Undo.
- **New order Other items as dropdowns.** Out-of-stock items show but cannot be picked.
- **Fake server:**
  - stock changes and movements;
  - `POST`, `GET` and `PATCH /products`;
  - lenses have no stock;
  - several lines of the same product add up against the shelf.
- **Checks:** 528 tests, lint, Prettier and build pass. #34 is ticked in `frontend-tasks.md`.

## Waiting on Renz (message sent to the user to forward)

1. Make `lens` unstocked like `service` (`UNSTOCKED` in `products.service.ts`). Until then,
   confirming an order with lenses checks lens stock and can be refused.
2. Add `staff` to `@Roles` on `POST /products` and `PATCH /products/:id`. Until then, staff adding or
   editing an item gets refused on staging.
3. Move the shades still filed as `frame` to `shades`. PATCH cannot change a category.
4. Older asks still open: see `docs/plans/backend-updates-2026-12-08.md`.

## Fixed along the way

- **Sign-out on localhost:** every rebuild sent you back to sign in, because the fake server read
  tokens from a stale per-tab cache. Fixed, and checked in a headless browser.
- **"New order does not reach Job orders":** only orders with lenses make a job order.

## Still open

- Click through #92 and #93 on staging. `staff@ocula.test` does not exist there, so use a real staff
  login.
- #80: privacy notice text from the team.
- #44: admin Settings, including the clinic-wide low-stock number (default 3).
- Other options: #39, #40, #23, #24 (dashboards and records on real data), #78 and #79 (EOD check
  and archive), #52 OCR, #75 recall "Called by", #25, #64, admin pages.
