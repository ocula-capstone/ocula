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
- **Billing and Job orders are connected.** "Hand over" on a ready job order opens the order, so the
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
- **Frame repairs:** the clinic takes the frame to a repair shop. A repair is tracked in Job orders
  (choice 1B), and Frame repair is a service with a set price (choice 2B). Staff add it once with
  Add item → Services.
- **Others in New order:** staff type what was done and its amount, for anything not on the price
  list.
- **Job orders cards show only the JO number,** not the OR number, which was redundant.
- **Every button in the app is blue `#2F4FD8`** (the "action" token), including the main create
  button. Navy stays for the sidebar, avatars and steps. `CLAUDE.md` and `design-system.md` say so.
- **On the Job orders board, the buttons take their column's colour:** Send for processing is white
  outlined, Mark ready is blue and Hand over is green. The columns keep equal heights (the user
  reverted a hug-content try).
- **The dashboard's New button has a plus:** "+ New".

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
- **Frame repairs** (`4226120`):
  - an order whose only job is a repair makes a job order, with confirm sending
    `lab: "Repair shop"`;
  - its card on Job orders shows the JO number and "Frame repair · Outside shop", and while out
    "Frame repair · At the repair shop";
  - a repair with plain shades still goes to the repair shop (the shades are handed over at once);
  - the tick on a draft order says "Send to the repair shop";
  - glasses together with a repair make one job order, which goes to the lab (one job order per
    order).
- **Others:** the "What was done" and "Amount (₱)" boxes, with an Add button, add a line sent as
  `{ description, unitPrice, quantity }`. It needs Renz (below).
- **Job orders board redesign** (from the user's mockups):
  - the header shows the order count and how many are ready, with search on the right;
  - each column sits on a light blue-grey panel, with a grey header bar, a coloured dot (grey,
    blue, green, teal) and the count in a pill;
  - each card shows the name, the JO number, "Eyeglasses" or "Frame repair · Outside shop", a time
    line, a divider and the step button on the left;
  - Ready cards add the balance due, Hand over and a Call patient link;
  - Hand over still takes the payment first when money is owed.
  - The column titles are Ordered, Processing (renamed from In lab, 15 Dec), Ready for pickup and
    Picked up. The patient's My orders tracker still says "In lab".
  - The time lines use the job order's `createdAt` and `updatedAt`. `updatedAt` also changes when
    the patient is marked as called (marked shortcut).
- **Fake-server fix:** a job order shows on the board of the branch where its order was made, not
  the patient's home branch. A Taguig patient's repair made at Pasay was hidden.
- **Fake server:**
  - stock changes and movements;
  - `POST`, `GET` and `PATCH /products`;
  - lenses have no stock;
  - several lines of the same product add up against the shelf.
- **Checks (end of day):** 530 tests, lint, Prettier and build pass. No unused exports. Not checked
  in dark mode. #34 is ticked in `frontend-tasks.md`.

## Waiting on Renz (message sent to the user to forward)

1. Make `lens` unstocked like `service` (`UNSTOCKED` in `products.service.ts`). Until then,
   confirming an order with lenses checks lens stock and can be refused.
2. Add `staff` to `@Roles` on `POST /products` and `PATCH /products/:id`. Until then, staff adding or
   editing an item gets refused on staging.
3. Move the shades still filed as `frame` to `shades`. PATCH cannot change a category.
4. **Typed order lines (Others):** let an order item carry `description` (3–120 characters) and
   `unitPrice` instead of `productId`. Treat it as a service: no stock, priced as typed. Return it
   with `product: null` and `description` set. Until then, an order with an Others line gets refused
   on staging.
5. Seed a **Frame repair** service, or staff add it with Add item. Repairs use the job order's
   existing `lab` field ("Repair shop") on `POST /orders/:id/confirm`, so no change is needed
   there.
6. **A count that matches the shelf:** `POST /inventory/adjust` refuses `quantityChange: 0`, so
   Update stock cannot record "counted, nothing changed". Ask Renz if the clinic wants that.
7. Older asks still open: see `docs/plans/backend-updates-2026-12-08.md`.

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

## Message for Renz (14 Dec, send as is)

> Hi Renz! A few backend changes for Billing and Inventory, please:
>
> 1. **Lenses aren't stock.** Could `lens` be unstocked like `service` (`UNSTOCKED` in
>    `products.service.ts`)? Right now confirming an order with lenses can answer
>    `409 insufficient_stock`. Lens products stay in the price list; they just shouldn't need stock
>    or appear in `/inventory`.
> 2. **Staff can add and edit products.** Please add `staff` to `@Roles` on `POST /products` and
>    `PATCH /products/:id`. Staff still shouldn't see or set `cost`.
> 3. **Typed order lines ("Others").** For work that isn't on the price list, could an order item
>    take `{ description, unitPrice, quantity }` instead of `productId`? `description` 3–120 chars,
>    `unitPrice` > 0, no stock taken. On `POST /orders` and `PATCH /orders/:id`, and returned with
>    `product: null` plus `description` on the line (GET too).
> 4. **Frame repair.** It's a service product (staff can add it, or you could seed it). A repair
>    makes a job order with `lab: "Repair shop"` on `POST /orders/:id/confirm`, which your server
>    already supports, so nothing to change there.
> 5. Existing shades are still filed as `frame`. Since PATCH can't change a category, could you move
>    them to `shades` in the data?
>
> Thanks!
