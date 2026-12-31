# Family finance

A shared money plan for two people. Runs on this Mac only, with sample figures. The plan is in `PLAN.md`.

## Try it

`npm run dev` opens the site at http://127.0.0.1:5235/ with a test sign-in. For the second person, open the same address in a private window and pick the other test user. The test sign-in page can also put the sample figures back.

## Check it

- `npm test` checks the money sums and the data service (sign-in, clashes, input, restore)
- `npm run check` builds the real version, clicks through it in Chrome as both people, and retakes `screenshots/`
- `node checks/local.mjs` tries the running test version as both users

## Parts

- `src/`: the site. `src/sync.ts` sends changes, keeps them while offline, and brings in the other person's.
- `worker/index.ts`: the real data service. `worker/dev.ts`: the test sign-in, used only by `wrangler.dev.jsonc`.
- `migrations/`: the database tables.
- `checks/household.mjs`: a stand-in for Cloudflare Access, for the checks only.

## Going online

Only when both of you have said so. Never deploy `wrangler.dev.jsonc`.

The real service needs three settings, given as secrets in Cloudflare and never written in this folder: `TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`), `POLICY_AUD` (the Access application's audience tag) and `MEMBERS` (`jinesh:<email>,keerthi:<email>`). Until all three are right, it answers nobody.

This code is public, so its safety never rests on being hidden: every data request needs a valid Cloudflare sign-in from one of the two allowed emails. Keep these out of git: the settings above, the real database id (it goes in a copy named `wrangler.live.jsonc`, which git ignores), backups, spreadsheets and screenshots with real figures.

React Bits components in `src/components/reactbits` keep their own licence (MIT + Commons Clause).
