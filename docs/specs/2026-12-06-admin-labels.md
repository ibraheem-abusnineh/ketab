# Spec — Admin label clarity (video review, 6 Dec 2026)

**Source:** `WhatsApp Video 2026-12-06 at 18.48.25.mp4` (39m 46s, screen recording of
`visiblevoices.qra.jo/admin/dashboard` during a call).

**Method:** every frame was sampled (1 frame / 5s), the browser's blue text-selection was
detected pixel-wise, and each selection was cropped and read. A selection marks a label
the reviewer was talking about. 327 distinct selections were found.

**Status legend:** ✅ done in the working tree · 🟡 partially done · ⬜ not started ·
❓ a question, not a change

---

## 1. The problem

The admin showed **the same quantity under several different names**, and several labels
that described a *type* where a *name* was needed.

| Same thing | Names it appeared under |
|---|---|
| count of logins | إجمالي عمليات الدخول · عمليات الدخول · عدد الدخولات · دخولات المقررات · الزيارات |
| distinct people with logins | المستخدمون النشطون · عدد المستخدمين للمنصة · مستخدمو الدليل · المتثقفون النشطون |
| schools having accounts | إجمالي عدد المدارس المسجّلة · المدارس المسجّلة · مدارس مسجّلة في المديريات |
| content item identity | `ب` · `G (EN)` · `/awareness/addiction.mp4` |

Result: a reviewer cannot tell whether two numbers that *look* different are actually the
same metric, and cannot tell which course a content row belongs to.

---

## 2. Naming rules adopted

1. **One metric, one name.** A quantity has exactly one label across every screen.
2. **Say what it counts.** `مرّات الدخول` (times people logged in) beats `عمليات الدخول`
   (login *operations*) — the latter suggests a system action.
3. **Never two labels that look alike.** `الأعداد` vs `الأرقام` was the worst case.
4. **Type vs. name.** A *type* column gets a type; a *name* column gets a name.
5. **Content is identified by course.** Arabic and English letters are different courses and
   must never share one row.
6. **Every hint explains where the number came from** (`31 يومًا في السجل`, not `31 يومًا مسجّلًا`).

---

## 3. Segments of the video

| # | Time | Screen | Focus |
|---|---|---|---|
| A | 00:00 – 07:20 | الإحصاءات | page title, KPI row, period bar |
| B | 07:30 – 11:30 | التقارير · نظرة عامة | daily chart, donut, bar chart, KPI row |
| C | 11:40 – 14:40 | الإحصاءات | hourly chart, heatmap, donut legend |
| D | 17:30 – 24:00 | التقارير · المدارس + المديريات | school KPIs, directorate KPIs, notes |
| E | 27:30 – 28:40 | التقارير · المديريات | zero-activity directorates, the note |
| F | 30:40 – 35:00 | التقارير · المحتوى والتقييمات | content KPIs, content table, per-user panel |
| G | 34:30 – 35:30 | التقارير · المحتوى | table headers, sort control |
| H | 36:40 – 39:10 | سجل الدخول | whole page |
| I | 33:00 – 36:00 | المستخدمون / النسخ الاحتياطي | table columns, backup controls |

---

## 4. Tickets

### A — الإحصاءات (Statistics)

| ID | Ticket | Before → After | Status |
|---|---|---|---|
| T-01 | Drop the page title and its description | `الإحصاءات` + the two-sentence description → removed | ✅ |
| T-02 | Total logins KPI | `إجمالي عمليات الدخول` → `مجموع مرّات الدخول` + hint `كل مرة دخل فيها أي مستخدم` | ✅ |
| T-03 | Active users KPI | `المستخدمون النشطون` → `أشخاص دخلوا المنصة` | ✅ |
| T-04 | Schools KPI | `المدارس في الفترة` → `مدارس سجّلت دخولًا` | ✅ |
| T-05 | Daily average KPI | `متوسط الدخول اليومي` → `متوسط المرّات في اليوم` | ✅ |
| T-06 | Platform users: chart → KPI | `عدد المستخدمين للمنصة` (a one-bar chart) → KPI `حسابات على المنصة` | ✅ |
| T-07 | Period bar wording | the statistics page and the reports print toolbar offered **different** sets — one had «اليوم», the other «هذا الشهر». Both now offer: `كل الفترات` · `اليوم` · `آخر 7 أيام` · `آخر 30 يومًا` · `هذا الشهر` (+ `فترة مخصصة` on statistics) | ✅ |
| T-08 | Days-in-record hint | `31 يومًا مسجّلًا` → `31 يومًا في السجل` | ✅ |
| T-09 | Hourly chart title | `النشاط حسب الساعة` + subtitle `عدد عمليات الدخول في كل ساعة من ساعات اليوم (00–23)` → one clear title | ✅ now reads `عدد مرّات الدخول في كل ساعة من ساعات اليوم (00–23)` |
| T-10 | Heatmap title | `أوقات الاستخدام (أيام × ساعات)` → `متى دخل الناس؟ (اليوم × الساعة)` | ✅ |
| T-11 | Heatmap subtitle | `عدد عمليات الدخول في كل يوم وكل ساعة` → removed | ✅ |
| T-12 | Donut legend figures | the reviewer highlighted 22 / 16 / 14 / 12 / 36. **Answer: it is a number.** The legend now shows the count only; the share moved to the hover title | ✅ |

### B — التقارير · نظرة عامة (Reports overview)

| ID | Ticket | Before → After | Status |
|---|---|---|---|
| T-13 | Remove the daily chart plate | `الدخول اليومي` + `كل يوم في الفترة المحددة` → plate removed | ✅ |
| T-14 | Donut title | `نسبة عمليات الدخول في الفترة` → `توزيع مرّات الدخول على المدارس` | ✅ |
| T-15 | Donut subtitle | `حصة كل مدرسة من إجمالي عمليات الدخول` → removed | ✅ |
| T-16 | School-bar subtitle | `دخول لكل مدرسة، مرتّبة من الأعلى` → removed | ✅ |
| T-17 | KPI row | same five renames as T-02…T-05 | ✅ |
| T-18 | Total kept moving while recording | 219 → 229 → 220 on the same screen. **It is live traffic — but a count of how many entered must never go down, and it did.** The boot sync pulled a stale remote copy over newer local data, and concurrent logins overwrote each other. Both fixed (see T-79…T-83) | ✅ |
| T-19 | Duplicate KPI | `عدد حسابات الدليل` repeated the user count → removed | ✅ |

### D/E — التقارير · المدارس + المديريات (Schools + directorates)

| ID | Ticket | Before → After | Status |
|---|---|---|---|
| T-20 | Schools KPI | `إجمالي عدد المدارس المسجّلة` → `مدارس مسجّلة` | ✅ |
| T-21 | Schools KPI hint | `مدارس مسجّلة في المديريات` → `لها حسابات في هذه المديريات` | ✅ |
| T-22 | Directorates KPI hint | `من 12 مديرية` → `من 12 مديرية في القائمة الرسمية` | ✅ |
| T-23 | School-bar title | `أعلى المدارس دخولًا` → `المدارس الأكثر دخولًا` | ✅ |
| T-24 | Long school names in the chart | `الأمل الثانوية المختلطة للصم` was clipped to a ten-character stub. Labels now wrap to two lines (the full name is still on hover) | ✅ |
| T-25 | Requests KPI | `طلبات بانتظار الرد` → `طلبات تعديل بانتظار القرار` | ✅ |
| T-26 | Updates KPI | `تحديثات الملف` → `تعديلات على الملفات` | ✅ |
| T-27 | Zero-activity directorates | `الكورة`, `زياد`, `ماركا` shown at 0 — **answer: keep them.** They are the official list, so a silent school is visible | ✅ |
| T-28 | Directorates note | long circular paragraph → rewritten in plain Arabic | ✅ |
| T-29 | Directorate table headers | `المستخدمون النشطون` / `عمليات الدخول` / `النسبة` → `أشخاص دخلوا` / `مرّات الدخول` / `حصة المديرية` | ✅ |
| T-30 | School table headers | `الحسابات` / `المستخدمون الفريدون` / `عمليات الدخول` / `النسبة` → `حسابات` / `عدد الأشخاص` / `مرّات الدخول` / `حصة المدرسة` | ✅ |
| T-31 | Data-quality labels | `مدرسة ناقصة` / `مديرية ناقصة` → `حساب بلا مدرسة` / `حساب بلا مديرية` | ✅ |

### F — التقارير · المحتوى والتقييمات (Content tracking)

| ID | Ticket | Before → After | Status |
|---|---|---|---|
| T-32 | Content type KPIs | `الحروف` / `الأعداد` / `التوعية` → four course KPIs `العربية` / `الإنجليزية` / `الأرقام` / `التوعية` | ✅ |
| T-33 | Content table identity | `المحتوى` showed `ب`, `G (EN)`, `/awareness/addiction.mp4` → now the **course** (`العربية`, `الإنجليزية`, `الأرقام`, `التوعية`) | ✅ |
| T-34 | Exercise name in Arabic | `النوع` showed `حرف` / `عدد` / `توعية` → now `حرف عربي «ب»`, `حرف إنجليزي «G»`, `رقم «7»`, `مقطع: الإدمان` | ✅ |
| T-35 | Awareness clip titles | clip name resolved from the shared `AWARENESS_VIDEOS` list, not a file path | ✅ |
| T-36 | Ratings KPI | `إجمالي التقييمات` → `مجموع النجوم`; `متوسط التقييم العام` → `متوسط تقييم المحتوى` | ✅ |
| T-37 | Content table headers | `الزيارات` / `المستخدمون` → `مرّات الزيارة` / `عدد الأشخاص` | ✅ |
| T-38 | Per-user panel | grouped by course, tabs `العربية`/`الإنجليزية`/`الأرقام`/`التوعية` | ✅ |
| T-39 | Per-user panel note | rewritten | ✅ |
| T-40 | Viewers button | showed `0 — عرض` when the only visitor was unidentified → counts the people in the breakdown | ✅ |
| T-41 | Printable A4 report + CSV exports still use the old names (`عدد الدخولات`) — the screen says `مرّات الدخول`, the export says something else | ✅ |

### H — سجل الدخول (Login history) — the reviewer selected the whole page

| ID | Ticket | Before → After | Status |
|---|---|---|---|
| T-42 | Description | `مَن سجّل الدخول، وكم مرة…` → `لكل شخص على المنصة: كم مرة دخل، ومتى كانت آخر مرة، ومن أي مدرسة.` | ✅ |
| T-43 | KPI 1 | `أشخاص لديهم نشاط` → `أشخاص دخلوا المنصة` | ✅ |
| T-44 | KPI 2 | `إجمالي عمليات الدخول` → `مجموع مرّات الدخول` | ✅ |
| T-45 | KPI 3 | `المتوسط لكل شخص` → `متوسط الدخول للشخص` | ✅ |
| T-46 | KPI 4 | `آخر نشاط` → `آخر دخول مسجّل` | ✅ |
| T-47 | Search placeholder | add `أو المديرية` | ✅ |
| T-48 | Table headers | `الشخص` → `المستخدم`; `عدد الدخولات` → `مرّات الدخول` | ✅ |
| T-49 | Sort dropdown | `الفرز حسب عدد الدخولات` → `الفرز حسب مرّات الدخول` | ✅ |
| T-50 | Pagination | `99 أشخاص` → `99 شخصًا` | ✅ |

### I — المستخدمون / النسخ الاحتياطي (Users + backup)

| ID | Ticket | Status |
|---|---|---|
| T-51 | Users table in the reports · المستخدمون tab | `عدد الدخولات` → `مرّات الدخول` | ✅ |
| T-52 | Backup page controls — reviewer selected several; intent unclear. **Answer: keep as it is**; its labels were aligned with the rest of the admin | ✅ |

---

## 4b. Work requested directly (not in the video)

These came from written feedback in the chat, not from the recording, so they
have no ticket number above:

- the admin font floor raised to 12px, and Arabic moved off IBM Plex Mono
- the daily chart's hover tooltip and the day+month axis labels
- the heatmap's low end made visible (0.04 → 0.35)

## 5. Cross-cutting work (not in the video, found while implementing)

| ID | Ticket | Status |
|---|---|---|
| T-53 | One definition of a login, a user and a school (`src/components/admin/accountRules.ts`) — the same quantity showed 7 different totals across screens | ✅ |
| T-54 | `/api/stats/by-time` counted day-records instead of logins (144 vs 221 for the same period) | ✅ |
| T-55 | `/api/stats/by-time` bucketed hours by the **server's** clock (UTC) not Asia/Amman — every login in the wrong hour | ✅ |
| T-56 | Content drill-down did not reconcile: headline said 14 views, the breakdown listed 1 | ✅ |
| T-57 | Guests were excluded from all figures — 149 of 222 logins were real visitors using name+phone | ✅ (now included) |
| T-58 | Arabic labels rendered in IBM Plex Mono, which has no Arabic glyphs, so every weight was ignored | ✅ |
| T-59 | Favicon/manifest still React's; `logo192/512` deleted but referenced | ✅ |
| T-60 | `npm run test:server` always exited 1 (helper file run as a test suite) | ✅ |

| T-61 | Backup-and-restore summary KPI | `إجمالي عمليات الدخول` → `مجموع مرّات الدخول` | ✅ |
| T-62 | Login-history detail row | `عدد الدخولات` → `مرّات الدخول` | ✅ |
| T-63 | Overview hero + KPI | `إجمالي عمليات الدخول` / `المستخدمون النشطون` → `مجموع مرّات الدخول` / `أشخاص دخلوا المنصة` | ✅ |
| T-64 | In-app chart legends (print + screen) | `عمليات الدخول` / `مستخدمون نشطون` → `مرّات الدخول` / `أشخاص دخلوا` | ✅ |

| T-65 | Review blocker: `aggregateDaily` bucketed by the UTC date while the server filters on the Asia/Amman day — a 00:00–03:00 Amman login counted in the KPI but not the chart | ✅ |
| T-66 | Review blocker: the reports page mixed an unfiltered server aggregate with a filtered client one, so two figures counted different people | ✅ |
| T-67 | Guests were filed under a school called «زيارة عامة», so they topped the "most active schools" chart and inflated the school counts | ✅ |
| T-68 | Two school KPIs counted the same thing differently — one normalised spelling variants, one did not | ✅ |
| T-69 | Dead code: `isInternalUser`, `countLogins`, three unexported helpers, a default export and an unused CSS variable | ✅ |
| T-70 | `ContentCourse` duplicated the domain type `CourseType` | ✅ |
| T-71 | `axisDay` kept a parameter it no longer read | ✅ |
| T-72 | The content "عدد الأشخاص" count included unidentified visitors while the note said otherwise | ✅ |
| T-73 | «أيام فيها دخول» now meant the length of the period, not the days that had logins | ✅ |
| T-74 | The overview's `totalVisits` held a login count | ✅ |
| T-75 | `AGENTS.md` claimed there was no backend test suite and documented only two commit prefixes | ✅ |
| T-76 | `CONTEXT.md` did not know about the new reduction module or its vocabulary | ✅ |
| T-77 | `src/index.css` was rewritten CRLF→LF, hiding a 2-line change | ✅ |
| T-78 | The chart's pointer→index mapping assumed the SVG kept its aspect ratio | ✅ |
| T-79 | Final metric-name sweep: `عمليات الدخول`, `مرّات دخول`, `الزيارات`, `المدارس`, `المستخدمون`, `متوسط الوقت / شخص` still named the same metric differently | ✅ |
| T-81 | Concurrent logins overwrote each other — every mutation is a read-modify-write with no lock, so two logins in the same moment lost one increment | ✅ |
| T-82 | The boot sync pulled the remote copy over the local one, so a stale remote snapshot could lower the counter | ✅ |
| T-83 | A write could erase a collection the caller never mentioned | ✅ |
| T-84 | The statistics row left a dead grid column (4 + 7 of 12) and the donut sat small in a corner of its card | ✅ |
| T-85 | The hourly chart sat small in the middle of a full-width plate — a donut-only `max-width` had leaked onto every chart, and the chart was too short | ✅ |
| T-86 | «مدارس مسجّلة» said 11, but the platform has 13 schools: two names repeat across directorates («الأمل للصم» in مادبا and ذيبان, «الأمل الثانوية المختلطة للصم» in السلط and الكورة) and grouping by name merged each pair | ✅ |
| T-87 | The small hint lines under the report KPI cards («من 5», «خلال الفترة المحددة», «حسب الفلاتر الحالية» …) were clutter; the label and the number say enough | ✅ |
| T-88 | In the content table, «النوع» is now «نشاط», and «عرض» no longer unfolds a panel under the table — the viewers/raters lists open in a popup over the page | ✅ |
| T-89 | «المقررات» and «المحتوى والتقييمات» were two tabs about the same thing. Merged into one tab with two labelled sections (course totals, then content and ratings); the duplicate per-person «حسب المقرر» table was dropped | ✅ |
| T-90 | Restoring a backup silently deleted the content reports: the importer rebuilt `visits.json` from `totalVisits` + `loginHistory` only, dropping `contentViews`, `contentDurations`, `contentRatings` and `courseActivity` — so the «المقررات والمحتوى» tab emptied after a restore even though the backup file held the rows. The importer now carries every collection through, rejecting one that is not an array. The backup page also lists what it holds, so a zero and a missing figure cannot be mistaken for each other | ✅ |
| T-91 | «مدارس مسجّلة» read 15 on the directorates tab while the schools report read 13. That KPI summed the raw school strings per directorate, so «مدرسة الأمل للصم» counted as a second school in مأدبا, and the guests' «زيارة عامة» (no directorate) became a school in a «غير محدد» row. The rollup now normalises the name and skips the guest bucket, and the KPI reads the same `countRegisteredSchools` as every other surface — one definition, so it cannot drift again | ✅ |
| T-92 | The availability page carried a sentence under its title — «افتح المقرر ليتيح للمتعلمين رؤيته. الإغلاق يخفيه عن الجميع فورًا.» It restated what the open/close control does, so it was removed and the page opens on the title alone | ✅ |
| T-80 | The account count had two names — the platform total and the filtered subset now read `حسابات على المنصة` and `حسابات مفلترة` | ✅ |

### The counter could go down

T-18 turned out to be a real defect, not just confusing display. Three
mechanisms, all now closed:

1. **Concurrent logins lost increments.** Every mutation is
   read-modify-write, and Node handles requests concurrently — two logins
   in the same moment both read the file, each incremented, each wrote, and
   one increment vanished. All mutations now run through
   `mutateVisitsData()`, which serialises them.
2. **The boot sync overwrote newer local data with a stale remote copy.**
   The remote is dual-written and pulled back at boot; if the remote lagged
   (a failed write, or a second instance booting alongside), the pull
   lowered the count. The pull is now a merge.
3. **A write could erase a collection it never mentioned.** The merge now
   carries untouched collections forward.

The merge lives in `server/storage/visitsMerge.js` so both the store and the
access layer use it. It takes the *larger* of every counter, so a stale
writer can never move the number backwards — proved by a test and by
20 parallel writes landing as exactly 20.

### How the checklist was verified

Not by reading the ✅ marks — the first review found three of them were wrong.
Instead a script extracts every Arabic label out of `src/components/admin/`, groups
them by the metric they denote, and fails when one metric has more than one name.
The remaining differences are deliberate and stated here:

| Metric | Names | Why two |
|---|---|---|
| logins | `مجموع مرّات الدخول` / `مرّات الدخول` | a total, vs. a per-row count |
| accounts | `حسابات على المنصة` / `حسابات مفلترة` | the whole platform, vs. the current filters |
| schools | `مدارس مسجّلة` / `مدارس سجّلت دخولًا` | with accounts, vs. with logins |
| content | `مجموع زيارات المحتوى` / `مجموع وقت التصفح` | visits, vs. minutes |

---

## 6. Open questions to answer before the next round

Each one is marked on the **local** site (`localhost:3000/admin/dashboard`); the
screenshots live in `docs/specs/screenshots/`.

| # | Question | Where to look | Screenshot |
|---|---|---|---|
| 1 | **T-12** — in the donut legend, is the figure a count of logins or a percentage? The row shows `149` and `72%`; the centre shows `208` | الإحصاءات → «توزيع مرّات الدخول على المدارس» → the legend beside the circle | `T-12-donut-legend.png` |
| 2 | **T-18** — the total moved `219 → 229 → 220` on one screen during the recording. Live traffic, or a caching bug? | الإحصاءات → the «مجموع مرّات الدخول» KPI | `T-18-total-moved.png` |
| 3 | **T-27** — directorates with zero logins (اربد، العقية، الكورة، دس، مادبا، ناعور) are listed. Keep them visible so they can be chased, or hide them? | التقارير → المديريات → «مرّات الدخول حسب المديرية» | `T-27-zero-directorates.png` |
| 4 | **T-52** — what exactly should change on the backup page? The labels are aligned, but the intent is unknown: the three restore actions (`تنزيل` / `معاينة (بدون كتابة)` / `استعادة الآن`), the mode radio, or the help block | النسخ الاحتياطي والاستعادة → the restore card's action row | `T-52-backup-page.png` |


1. **T-12** — in the donut legend, is the figure a count of logins or a percentage of the total?
2. **T-18** — the total changed three times during the recording. Confirm live traffic is expected and not a caching bug.
3. **T-24** — should long school names be shortened in charts, or is the full official name required?
4. **T-27** — keep zero-activity directorates visible (for follow-up) or hide them?
5. **T-52** — what exactly should change on the backup page?
6. **T-07** — what should the period chips be called? Suggested set:
   `كل الوقت` · `اليوم` · `آخر أسبوع` · `آخر شهر` · `نطاق مخصص`
