# Family finance: plan

A private money website for two people, Jinesh and Keerthi. Both add expenses. Both salaries feed one saving plan with four funds: Emergency, Entertainment, Family and Other expenses.

Written 31 December 2026. Rupees are assumed. Every figure in the UI is an invented sample.

## 1. What each person can do

Both people have the same rights: add, edit and delete any expense, change salaries, fixed costs and the split, and see every total. Each expense records who paid.

**Decided:** both see everything. Nothing is private between the two of you.

## 2. Screens

| Screen | What it answers |
|---|---|
| Home | How much is left to spend this month, and in which fund? |
| Add expense | A sheet on the phone; always open beside the funds on a computer |
| Expenses | What did we spend, on what, and who paid? Filter by month, fund, person or words |
| Plan | Salaries, fixed costs, the split, and the emergency target |
| Starting money | What each fund already held, and the month it counts from. Opened from Plan; Home points to it in a new, empty household |
| Backup | A spreadsheet, a full backup, and putting a backup back. Linked at the bottom of every page |

**Adding an expense on a phone.** Tap Add, type the amount, tap a fund, tap "Add to Family". Date is already today and the payer is already you. Tapping a recent item such as "Groceries" fills in the note and the fund together. Target: under five seconds, four taps plus the amount.

**Fixing a mistake.** Tap an expense to edit it. Delete shows an Undo message for a few seconds.

**Changing the plan.** Edit on the Plan screen, watch the four funds change as you type, then save. Nothing changes until you save.

## 3. How the saving plan works

All money is stored as whole paise, never as decimals, so nothing drifts by rounding.

### Monthly split

```
Income     = Jinesh's salary + Keerthi's salary
Fixed      = sum of the fixed costs (rent, loan, bills)
To share   = Income − Fixed, or 0 if that is negative
Shortfall  = Fixed − Income, or 0 if that is negative
```

**By percentage** (starting point 30 / 10 / 40 / 20, all editable):

```
Fund share = To share × fund % ÷ 100, in whole rupees
```

Rounding down can leave a few rupees. They go one each to the funds that lost the biggest fraction, so the shares always add up exactly. Any odd paise go to the last fund with a percentage above zero.

**By amount**: type rupees for each fund instead of a percentage.

*Worked example.* 60,000 + 55,000 = 1,15,000. Fixed 35,000. To share 80,000. Emergency 30% = 24,000, Entertainment 10% = 8,000, Family 40% = 32,000, Other 20% = 16,000. Total 80,000.

### If the split does not add up

- **Under 100%**: allowed. The rest is shown as "Not in any fund", so it is never lost from view.
- **Over 100%**, or amounts above what there is to share: cannot be saved. The screen says by how much, and one button scales it to fit.

### How an expense relates to a fund

**Every expense comes out of exactly one fund.** Fixed costs are taken out before the split, so they are not entered again as expenses. That would count them twice.

- Emergency: hospital, urgent repairs, loss of income
- Entertainment: eating out, films, trips
- Family: groceries, medicine, parents, gifts
- Other expenses: fuel, clothes, household items

### Fund balance

```
Balance = starting balance
        + every monthly share so far
        − every expense from the fund so far
        + money moved in − money moved out
```

Leftover money stays in its fund and carries into the next month.

### Starting money

One amount for each fund: what was in it at the start of the first month, before that month's salary was shared out and before anything was spent. The screen shows what each fund holds today, now and after saving.

*Worked example.* First month December, emergency 1,32,000. December's share is 24,000, so it holds 1,56,000. The target is 3,30,000: 1,74,000 ÷ 24,000 = 7.25, so 8 months to go.

- **Zero** is a valid answer. "Start from zero" on Home says so in one tap.
- **Above the target:** the target counts as reached. The monthly share does not stop by itself.
- **Already overspent:** tick "Overspent" beside the amount. The fund starts below zero and its next share pays it back. Loans do not go here; their monthly payment is a fixed cost.
- **Changing an amount later** changes that fund by the same sum in every month.

**Changing the first month:**

| Change | What happens |
|---|---|
| Later, and expenses or moves exist before it | Refused. It says how many, and which month is the latest possible |
| Later, and nothing exists before it | Allowed. The shares of the months in between stop counting, and it says so. The plan stays in force |
| Earlier | Allowed. The shares of the added months count, using the first plan. It asks for the expenses of those months too |
| In the future | Not offered |

The service checks this in the same step as the save, so an old expense and a later start that arrive together cannot both get in. The one refused is shown to the person who made it.

### Special cases

- **Overspent month.** The fund goes below zero and says "Over by ₹…". Next month's share pays that back first. You can also move money from another fund. The site never moves money by itself.
- **Salary changes.** The new salary counts from the month you change it. Earlier months keep the plan they had. Percentages recalculate; amounts stay as typed.
- **Typed amounts no longer fit after a salary cut.** The new salary cannot be saved until the amounts fit, or "Scale to fit" is used.
- **No salary, or fixed costs above income.** All four shares are zero, the shortfall is shown, and balances from earlier months stay usable.

### Emergency target

```
Essential month = fixed costs marked essential + everyday essentials (one figure you set)
Target          = essential month × number of months (starts at 6)
Months to go    = (Target − emergency balance) ÷ monthly emergency share, rounded up
```

*Worked example.* (35,000 + 20,000) × 6 = 3,30,000. With 1,32,000 saved and 24,000 a month: 1,98,000 ÷ 24,000 = 8.25, so 9 months.

With no monthly share there is no finish date, and the screen says so. When the target is reached the share does not stop by itself; you decide whether to lower it.

This is budgeting arithmetic only. The site does not suggest investments or financial products.

## 4. Data

| Record | Fields |
|---|---|
| Person | id, name |
| Expense | id, amount in paise, fund, note, paid by, date |
| Plan version | first month it applies, both salaries, fixed costs (name, amount, essential?), split (percent or amount), everyday essentials, target months |
| Move | id, amount, from fund, to fund, month |
| Starting money | one amount per fund (below zero if overspent), the first month, and whether someone has entered it |

Balances are always calculated from these records, never stored, so an edit cannot leave an old total behind. Every record also holds who last changed it, when, and a version number. The tables are in `migrations/`.

## 5. Sign-in and storage

**Decided:** Cloudflare Workers (the data service), D1 (the database) and Access (sign-in by a code sent to your email). Built and tested on this Mac only. Nothing is online and no account exists.

**Who gets in.** Cloudflare Access lets only your two emails through. The service then checks the Access token itself on every data request: signature, issuer, audience, expiry and email. Anything missing or wrong is refused, and if the settings are incomplete it is closed to everyone. The emails are settings in Cloudflare, never in the code. Whoever controls either inbox can get in, so both inboxes need two-step sign-in.

**Test sign-in.** On this Mac, two made-up users stand in for you. It is a separate file that the real build does not contain, and it answers only on this Mac's own address.

**Two people at once.**

| Situation | What happens |
|---|---|
| One of you adds or changes something | It shows for the other within about 5 seconds, while their page is open |
| Both change the same thing | The second is not saved. Both versions are shown and that person picks |
| No connection | Changes stay on the device, marked "not saved yet", and go in by themselves later, even if the page was closed |
| An answer gets lost on the way | It is sent again with the same id, and the service counts it once |
| Sign-in runs out | It says so, and keeps what is waiting |

The line at the top always says whether everything is saved. The page itself needs a connection to open; figures are not stored on the device, only changes that are still waiting.

**Backup.** A spreadsheet of all expenses, and a full backup that can be put back after a preview and a confirmation. It is refused if anyone changed something after the preview.

### Facts from Cloudflare's pages, read on 31 December 2026

- **Price:** the free plans are enough. Workers: [100,000 requests a day](https://developers.cloudflare.com/workers/platform/pricing/). D1: [5 million rows read and 100,000 written a day](https://developers.cloudflare.com/d1/platform/pricing/), [500 MB per database](https://developers.cloudflare.com/d1/platform/limits/). Access: [$0, up to 50 users](https://www.cloudflare.com/plans/zero-trust-services/).
- **Payment details:** [needed when Zero Trust is set up, even on the free plan; you are not charged](https://developers.cloudflare.com/cloudflare-one/setup/).
- **Where the data is kept:** you can ask for [Asia-Pacific, but not India, and it is a preference, not a promise](https://developers.cloudflare.com/d1/configuration/data-location/). A guaranteed region exists only for the EU, the US and FedRAMP. It is chosen when the database is created.
- **Undo:** the database can go back to [any minute in the last 7 days](https://developers.cloudflare.com/d1/reference/time-travel/) on the free plan.
- **Privacy:** Cloudflare could technically read the data. There is no field for bank details, and none are needed.

## 6. Design

**Idea: the tiffin carrier, kept plain.** One household's money packed into four stacked tins under one handle. The navy lid holds the big total; each tin below is a fund, and its tinted part is what is left. An overspent tin turns pale red. Restyled on 31 December 2026 for a newer look, then recoloured the same day because you wanted simpler, more professional colours.

- **Colour:** navy `#1E3A66` for the lid and main buttons, on white and cool grey `#F3F5F8`; in dark, slate `#0F1624` and `#182234`. Funds use small muted marks and light tints: Emergency blue `#2F62B8`, Entertainment plum `#A6507F`, Family ochre `#A8741A`, Other teal `#178A72`, each a step lighter in dark. Both sets pass the colour-blindness check, and every fund is also named in words.
- **Light and dark:** follows the device until someone uses the sun or moon button; the choice is remembered in that browser.
- **Shape:** large rounded cards, pill buttons, and a floating see-through bar on the phone.
- **Type:** Anek Latin, from the Indian foundry Ek Type, now heavier and wider for headings and totals. It has a matching Malayalam family if you want Malayalam later. Fonts are served from the site itself, so no outside company sees a visit.
- **Motion:** the tins slide out of the lid once when the site opens; fills move when a number changes. Typing and saving never wait for motion.

### Competitor comparison, before building

Seen on 31 December 2026 at computer and phone size. These are their public pages; the apps themselves need an account.

| | UI | What people can do | Missing or awkward for you |
|---|---|---|---|
| Monarch | Large family photo, serif headline, orange accent | Shared dashboard, goals, reports, tag your partner | Built around linked bank accounts; paid |
| YNAB | Bold navy and violet, big friendly type | Give every rupee a job, targets, reports, up to six people | A method to learn first; paid |
| Goodbudget | Green and purple, flat drawings; looks dated | Envelopes, shared between phones, typed by hand | Free plan limits envelopes; plain long lists |
| Honeydue | Red gradient, phone pictures; looks dated | Couple view: mine, yours, joint | Bank-linking first; budgets by month only; adverts |
| Splitwise | Clean, teal, geometric | Who paid, fast entry, settle up | Tracks debts between people, not a plan |

- **Takes over:** envelopes that carry over (Goodbudget), moving money to cover overspending (YNAB), who paid (Splitwise).
- **Does better:** adding an expense in seconds, no bank link, no adverts, Indian number grouping, computer and phone equally usable.
- **Does differently:** both salaries, fixed costs and an emergency target are one short page.

### After building

Compared the finished screens on 31 December 2026 with the phone and computer captures of the same five public pages. The paid apps were not opened, so this covers what those pages show.

| What they did better | What was done |
|---|---|
| Spending over several months (Monarch, YNAB, Honeydue) | Added "Month by month" on Expenses; it follows the fund, person and search filters |
| Covering an overspent category (YNAB) | "Cover it" on the overspent tin, with "Move back" |
| A clear picture of what is left (Honeydue's ring, Goodbudget's bars) | The solid part of each tin's colour shows it, beside the number |
| Reading bank transactions automatically (Monarch, YNAB) | Left out on purpose; no bank details are needed |
| Spreadsheet export, receipts, reminders, apps for the phone | Not built. Export is planned for stage 3; the rest only if you want it |

What this site puts first that those pages do not: both salaries on one page, a fund's balance shown before you save an expense, and rupees grouped the Indian way.

### After the restyle

Compared again on 31 December 2026: Copilot Money, Monarch, YNAB and Goodbudget at computer and phone size, Revolut and CRED at computer size only. Public pages, not the paid apps.

| What they do well | What was done |
|---|---|
| One big balance first (Revolut, Copilot Money) | The total fills the lid, up to 96 px tall |
| One main colour used with restraint (Copilot Money) | Navy for the total and main buttons; fund colours stay small. Full-colour tins were tried first and replaced at your request |
| Rounded floating cards and pill buttons (Copilot Money, Revolut) | Used throughout, with the floating bar on the phone |
| Dark mood (CRED) | A full dark theme, with a light one beside it |
| A spending line through the month (Copilot Money) | Not built; "Month by month" compares whole months only |

### New screens, compared again

Export and backup, compared on 31 December 2026 from help pages, not inside the paid apps.

| | What they offer | Here |
|---|---|---|
| [YNAB](https://support.ynab.com/en_us/how-to-export-plan-data-Sy_CouWA9) | Plan and transactions as CSV; leaves out targets and category notes | A spreadsheet, and a full backup with everything |
| [Goodbudget](https://goodbudget.com/?p=5218) | Transactions as CSV | The same, plus who last changed each one |
| Both | No page found for putting a full backup back with a preview | Preview side by side, then confirm |

For starting money, [Goodbudget](https://goodbudget.com/?p=7869) has you add accounts first and then share that money into envelopes. Here it is one amount per fund, with the result shown before saving. YNAB was not compared for this.

The sign-in and "no connection" screens are the tiffin carrier with its lid closed. They have no animation, because someone who sees them wants to get past them.

## 7. Build stages

1. Plan and UI on sample data. **Done.**
2. Design approved. **Done.**
3. Shared, signed-in version on this Mac, with sample figures. **Done.**
4. Static sample version for GitHub Pages: invented figures, changes kept in each browser, no sign-in and no sharing. **Built.**
5. A screen for money already in the funds. **Built.**
6. Accounts and the shared version online, tested with sample figures on both phones. Waits for your word.
7. Real figures, entered by the two of you, and a first backup.

## 8. Decisions

Settled on 31 December 2026:

| Question | Answer |
|---|---|
| Private entries? | No, both see everything |
| Where the data lives | Cloudflare |
| Currency | Rupees |
| Month starts | On the 1st |
| Leftovers | Stay in the fund |
| Emergency target | 6 months |
| Language | English |

Added later: starting money may be below zero for a fund that is already overspent, and the first month can only move later when no expense or move would be lost.
