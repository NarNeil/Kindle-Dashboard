# iPhone → Kindle Dashboard: Apple Shortcut setup

This Shortcut reads **Apple Health**, **Apple Calendar** and **Apple Reminders**
on your iPhone and POSTs them to the backend `iphone-sync` function, which the
Kindle then displays. It replaces Telegram as the primary way to update the
dashboard. (Telegram still works as a fallback until you decide to retire it.)

> **Why a guide and not a ready-made `.shortcut` file?**
> A shortcut this size (Health sample queries + Calendar/Reminders loops +
> nested JSON) cannot be hand-authored as a signed file without a high risk of
> importing broken. Building it in the Shortcuts app takes ~15 minutes and is
> reliable. Follow the steps exactly.

---

## 0. What you need first

| Thing | Value |
|---|---|
| Endpoint URL | `https://YOUR-PROJECT.insforge.app/functions/iphone-sync` (your assistant will give you the exact URL) |
| Header name | `x-iphone-sync-token` |
| Header value | your `IPHONE_SYNC_TOKEN` (a long random secret — paste it once, never screenshot it) |
| Timezone | `Australia/Sydney` |

Create two Reminders lists in the Reminders app **first**:

- **Kindle Chores**
- **Kindle Groceries**

Put a couple of test items in each.

---

## 1. Permissions the Shortcut will ask for

The first time you run it, iOS prompts once per data source. Allow all:

- **Health** — read access to: Steps, Dietary Energy, Active Energy, Resting
  Energy, Protein, Carbohydrates, Total Fat.
  (Health app → your profile → **Apps and Services → Shortcuts → Turn On All**
  for these categories, or just tap *Allow* when prompted.)
- **Calendars** — allow full calendar access. Google calendars that already
  appear in the Apple Calendar app are included automatically.
- **Reminders** — allow access.
- **Network** — the first POST prompts to allow the outgoing request; allow it.

---

## 2. Build the Shortcut

Open **Shortcuts → + (new)** and name it **Update Kindle Dashboard**.
Add these actions in order. Text in `code` is typed literally.

### 2a. Set up constants

1. **Text** → `Australia/Sydney`. Then **Set Variable** → `TZ`.
2. **Text** → paste your sync token. Then **Set Variable** → `TOKEN`.
   *(Alternatively store the token in a password field — see §6 Security.)*
3. **Date** → *Current Date*. **Set Variable** → `NOW`.

### 2b. Health (today's totals)

For **each** metric below, add a **Find Health Samples** action, then a
**Calculate Statistics** action, then **Set Variable**. Use *Start of Today* to
*Now* as the range on every one.

| Find Health Samples type | Calculate Statistics | Set Variable |
|---|---|---|
| Steps | Sum | `steps` |
| Dietary Energy | Sum | `dietKcal` |
| Active Energy | Sum | `activeKcal` |
| Resting Energy | Sum | `restKcal` |
| Protein | Sum | `proteinG` |
| Carbohydrates | Sum | `carbsG` |
| Total Fat | Sum | `fatG` |

> Tip: in **Find Health Samples**, tap *Add Filter → Start Date → is in range →
> Start of Today … Current Date*. In **Calculate Statistics**, choose *Sum* over
> *Health Sample*. If a metric has no data today it returns 0 — that's fine.

Then build the health dictionary:

4. **Dictionary** action named later as `healthDict` with these keys/values:

| Key | Value type | Value |
|---|---|---|
| `date` | Text | `NOW` formatted `yyyy-MM-dd` (use **Format Date**, ISO date, or a Format Date action set to *Custom → yyyy-MM-dd*) |
| `steps` | Number | Variable `steps` |
| `dietary_energy_kcal` | Number | Variable `dietKcal` |
| `active_energy_kcal` | Number | Variable `activeKcal` |
| `resting_energy_kcal` | Number | Variable `restKcal` |
| `protein_g` | Number | Variable `proteinG` |
| `carbs_g` | Number | Variable `carbsG` |
| `fat_g` | Number | Variable `fatG` |

5. **Set Variable** → `health` = the Dictionary.

### 2c. Reminders — the easy way (NO loops, NO dictionaries)

> This is the part that usually errors ("No value was provided to the Set
> Dictionary Value action"). The trick: send the reminder **names as plain
> text**, one per line. The backend turns each line into an item. No `Repeat`,
> no per-item `Dictionary`.

6. **Find Reminders** → filter *List* is `Kindle Chores`, and *Is Completed* is
   `false`.
7. **Combine Text** → *Text* = the Find Reminders result, *Separator* = **New
   Lines**. → **Set Variable** → `choresText`.
8. **Find Reminders** → *List* is `Kindle Groceries`, *Is Completed* is `false`.
9. **Combine Text** → *Separator* = **New Lines** → **Set Variable** →
   `groceriesText`.

(Combining a list of reminders as text yields their names, newline-separated —
exactly what the backend wants.)

### 2d. Calendar — simple text lines

10. **Find Calendar Events** → filter *Start Date* is **Today**. Sort by *Start
    Date*, ascending. Limit `20`.
11. **Repeat with Each** (the Find Calendar Events result). Inside:
    - **Format Date** → *Date* = **Repeat Item** (its Start Date), *Format* =
      **ISO 8601** (include time). → gives an ISO string.
    - **Text** → type: `[Formatted Date]|[Repeat Item]` — insert the Format Date
      result, then a literal `|`, then the **Repeat Item** (which resolves to the
      event's title). 
    - **Add to Variable** → `calLines`.
12. After the loop: **Combine Text** → *Text* = `calLines`, *Separator* = **New
    Lines** → **Set Variable** → `calText`.

*(If you'd rather skip the calendar for now, just don't set `calText` and omit it
from the dictionary in 2e — everything else still works.)*

### 2e. Assemble and send (one flat dictionary)

13. **Dictionary** — add these keys (all **Text** except `health`):
    | Key | Value |
    |---|---|
    | `timezone` | Variable `TZ` (or just type `Australia/Sydney`) |
    | `health` | Variable `health` (the dictionary from step 2b) |
    | `chores_text` | Variable `choresText` |
    | `groceries_text` | Variable `groceriesText` |
    | `calendar_text` | Variable `calText` |

14. **Get Contents of URL**:
    - URL: `https://YOUR-PROJECT.insforge.app/functions/iphone-sync`
    - Method: **POST**
    - Request Body: **JSON**, set it to the **Dictionary** from step 13
      (Shortcuts serialises it automatically — do **not** hand-build JSON text).
    - Headers → add one: key `x-iphone-sync-token`, value = Variable `TOKEN`.

15. **Show Notification** → `Kindle dashboard synced` (optional: add an **If** on
    the response, but not required).

Tap the play button once to test. Approve every Health / Calendar / Reminders
permission prompt.

---

## 3. Siri phrases

The Shortcut name **is** the Siri phrase, so "Hey Siri, **Update Kindle
Dashboard**" already works.

For the phrases you asked for:

- **"Add eggs to Kindle groceries"** — make a tiny second shortcut named
  *Add to Kindle Groceries* that takes text input and does **Add New Reminder**
  → List `Kindle Groceries`, then (optionally) runs *Update Kindle Dashboard*.
  Siri will accept "Add eggs to Kindle Groceries".
- **"Add submit assignment to Kindle chores"** — same, named *Add to Kindle
  Chores*, list `Kindle Chores`.

Because the reminder lists are the source of truth, adding via Siri/Reminders and
then syncing keeps everything consistent.

---

## 4. Home Screen button / widget

- **Home Screen icon:** Shortcuts app → long-press *Update Kindle Dashboard* →
  **Add to Home Screen**.
- **Widget:** add the **Shortcuts** widget to your Home Screen and pick
  *Update Kindle Dashboard* so it's one tap.

---

## 5. Scheduled personal automation (safe, no confirmation)

Shortcuts app → **Automation → + → Create Personal Automation → Time of Day**:

1. Choose e.g. **07:00** and **08:00** and lunch/evening times, or *Repeat: Daily*.
2. Action: **Run Shortcut → Update Kindle Dashboard**.
3. Turn **Ask Before Running → Off** and **Notify When Run → Off** (optional) so
   it runs silently.

You can add several time triggers (morning, midday, evening) to keep calories and
agenda fresh through the day. The Kindle also refreshes on its own interval.

---

## 6. Security notes

- The token is the **only** secret the phone holds. It is not an InsForge admin
  key and can only reach the `iphone-sync` function.
- Prefer not to leave the raw token visible in the Shortcut. Options:
  - Store it in a **Note** locked with Face ID and read it via a *Get Note* step, or
  - Keep it in the single **Text** action and never share/screenshot the Shortcut.
- If the token is ever exposed, ask your assistant to rotate `IPHONE_SYNC_TOKEN`
  (that is a deliberate, confirmed action).

---

## 7. Reminders reconciliation (how completion behaves)

This is **one-way**: Apple Reminders → dashboard.

- The Shortcut sends only **incomplete** reminders. When you complete or delete a
  reminder in Apple, the next sync **removes** it from the Kindle (it is not
  recreated).
- Tapping an item on the Kindle still toggles it locally, but the **next sync
  overwrites** that with Apple's state. Apple Reminders is the source of truth.
- Reverse sync (Kindle → Apple Reminders) is **not** implemented in this version.
- Items you added via **Telegram** are `source=manual` and are never touched by
  reminder syncing — they remain until you clear them.
