# Hackopoly operations and verification

**Release status: development branch. Do not deploy or merge as a launch.** The revised v2 build plan is the acceptance specification. This runbook describes the implemented workflow and the outstanding gates; it does not approve event rules or production content.

## Run a published edition

1. Create an edition and configure the linked registration dates, team sizes, capacity and eligibility. Approve registration before publishing the draft. During published setup, saving allowed changes updates the linked event without closing an open registration. Manual close stays closed until you choose **Reopen team registration**; reopening requires an approved future deadline. Existing registrations prevent tightening team limits or changing the review policy in place. Increasing capacity and widening team sizes remain possible.
2. Ask captains to use the edition’s **Register your team** link. Import accepted teams and assign domains before release. External team members use a verified invitation rather than the college registration form. The team dashboard opens after the roster is imported and shows the next action.
3. Publish four 10-point problems per domain. The live auction uses a fixed opening price, not the legacy market’s price cap, price step, or registration-of-interest window. Set the live-auction slots per problem, or leave it on automatic roster balancing. Check that every domain has capacity before approving gameplay and releasing the edition.
4. Operate each domain independently using the [auction runbook](hackopoly-auction.md). Preparation deliberately does not start the clock. A statement settles after 10 idle seconds; the host then prepares the next one. The whole auction includes host pacing and both passes, so it can last several minutes even when each statement settles on time.
5. Finish allocation, then run development, Monopoly Night and judging. Publish results before archival. The authenticated results view shows the team’s breakdown, and when rankings are enabled it lists published final totals. Only the CTO can permanently delete archived records; prefer retaining the archive.

## Run locally without production credentials

Use the repository Node version (26.15.1) and a local JDK 25. Run these in separate terminals at the repository root:

```sh
npx -y firebase-tools@16.0.1 emulators:start --config firestore.hackopoly.local.json --only auth,firestore --project demo-relu
node scripts/hackopoly-local.mjs
```

Use `http://127.0.0.1:3427` (not `localhost`). The runner builds a scratch copy without dotenv files or inherited Firebase, GCP or SMTP credentials; it generates a local workspace segment separately. Demo Auth is on port 9197 and named database `demo-db` is on 8197. The test harness uses random codes and synthetic accounts and releases its own current pointer on an assertion failure. If an interrupted run leaves a current edition, restart the dedicated demo emulators without an import/export directory. Emulator-only Auth uses a separate named Admin app; Firestore keeps its supported credential configuration. **Never clear or use a staging or production database to fix a local test.**

```sh
node tests/hackopolyParticipantJourney.mjs
node tests/hackopolyAuctionFlow.mjs
node tests/hackopolyFlow.mjs
npm test
npm run typecheck
npm run lint
npm run test:rules
node scripts/hackopoly-local.mjs --build
```

To exercise the exact `http://localhost:3000` browser origin, first free port 3000 and start `node scripts/hackopoly-local.mjs --dev-3000` with the dedicated emulators running. Set `HACKOPOLY_TEST_ORIGIN=http://localhost:3000` for the participant journey. For the admin rehearsal, release port 3000 first and set `HACKOPOLY_ADMIN_TEST_ORIGIN=http://localhost:3000`; that test owns the server lifecycle. These checks use synthetic accounts and the demo database, not the configured Firebase project of the ordinary dev server.

Run the registration and participant journey rehearsals sequentially: each publishes a synthetic current edition. `hackopolyParticipantJourney` exercises one public registration-to-archive edition with all four tracks and removes its fixture accounts and edition records. `hackopolyAuctionFlow` separately exercises 48 teams under concurrent bidding. With `PLAYWRIGHT_MODULE` pointing to an independently installed Playwright module, Chrome signs in, creates a team in the inline registration form, selects a domain, places a real opening bid, and checks standings and results. This does not add a site dependency. Without a configured sink, the legacy lifecycle flow verifies failed delivery and uses a synthetic invite record to exercise claims. With the sink configured, it captures actual messages and follows Firebase Auth emulator links for new accounts in both editions. Neither mode verifies delivery or provisioning in staging.

### Hackopoly Team IDs

Approved registrations receive an edition-scoped `HP001`, `HP002`, … identifier. This is separate from the registration document, gameplay team document, and legacy auction alias. Review can approve one team or up to 50 selected teams atomically. A return to review or rejection hides the ID; reapproval restores the same reservation. Deleting a registration does not decrement the edition counter.

For editions created before this feature, open **Teams → Find a Hackopoly Team ID or assign missing IDs → Backfill IDs for approved registrations**. Continue through each batch until complete. Backfill skips pending, rejected, and already-identified registrations; it does not modify published result snapshots. Gameplay-only teams created without an approved registration keep their existing alias. The Registration directory report includes the short ID even before gameplay import.

### Local mail, backup, and standalone drills

Use an existing private scratch directory and a native absolute path on Windows, such as the result of `cygpath -m`. Only the exact demo Auth/Firestore hosts and the local site can use this sink. Only `@example.test` recipients are accepted, no SMTP connection is attempted, and the generated one-time links stay in the scratch directory. Do not publish or retain test messages unnecessarily.

If port 3427 is in use, launch with `--dev-3429` and set `HACKOPOLY_TEST_ORIGIN=http://127.0.0.1:3429` when running the lifecycle test. Give the launcher and test the same directory. The launcher exports `HACKOPOLY_LOCAL_MAIL_DIR` to the server; `HACKOPOLY_TEST_MAIL_DIR` tells the test where to read captured messages. The file transport works only on the allowlisted loopback ports with both demo emulators. It does not change the verification requirements for a claim.

```sh
node scripts/hackopoly-local.mjs --mail-sink=/absolute/scratch/mail
HACKOPOLY_TEST_MAIL_DIR=/absolute/scratch/mail node tests/hackopolyFlow.mjs
node tests/hackopolyBackup.mjs capture /absolute/scratch/archive.json
node tests/hackopolyBackup.mjs restore /absolute/scratch/archive.json restore-hackopoly-drill
node scripts/hackopoly-local.mjs --standalone-smoke --archive=TEST-EXAMPLE-A
```

Run the standalone check against an actual synthetic archived code from the emulator output. Firebase CLI emulator exports can omit the named Firestore database even if they report success. Do not rely on that success alone: the local archive verifier compares document hashes and wallet/board ledger totals in a separate, initially empty `restore-hackopoly-*` database. This drill is not a substitute for an authorised managed Firestore backup or a complete identity recovery drill.

See [the v2 acceptance crosswalk](hackopoly-v2-checklist.md) for evidence and the exact staging resources needed.

## Set up an edition

1. In the private workspace, choose **Hackopoly → New or duplicate edition**. The wizard creates the internal registration event automatically. A copied edition inherits rule and statement drafts, not identities, invitations, approvals, points, live counts or results. Codes cannot be reused.
2. Use **Configure event, registration and domains** to review the IST schedule, eligibility, team limits and public description. Use **Advanced settings** for gameplay configuration. The wizard suggestions require organiser approval. Do not put private statements in the public description.
3. Approved ReLU admins start with Hackopoly view, management and judging access. The CTO can restrict those independently under **Manage Admins → Club Roles → Event management**. Management and judging include read access; disable all three to hide Hackopoly for a role. Changes apply to the next request and update an open workspace without a new sign-in. Old individual edition grants are read-only history. Cancellation and exceptional historical corrections remain CTO-only.
4. Approve registration and select **Publish edition**. Only one real edition is current. The homepage CTA uses the dedicated edition registration page and the existing registration system, with the same authoritative capacity checks. The registration event itself does not appear in ordinary Events listings.
5. Close registration and resolve pending applications in **Teams → Review registrations**. Preview and import approved teams before release, or assign a verified participant to a manual team after registration closes. Use the edition dashboard to choose a domain. Keep private statements and roster exports out of the public repository.

Only unused drafts and private rehearsals can be deleted. Once a managed edition has registrations, close registration rather than returning it to draft. Publish team results before archiving a completed real edition. `node tests/hackopolyAdminFlow.mjs` exercises these administrative boundaries and process-restart persistence using the dedicated emulators; leave port 3427 free for its owned web process. Set `PLAYWRIGHT_MODULE` to include the Club Roles browser workflow.

## External participation

Keep `allowExternal` and `invitesEnabled` off unless expressly approved. For manual placement, look up a verified account and use its UID. No student profile or fabricated roll number is necessary for an eligible external account. A staff/applicant account is not a participant. Manual seats and accepted invited seats count against the linked Events capacity and activate only after it closes.

For invitations, use the **Teams → External invitations** panel, select the team by name and set an expiry, and monitor delivery. This needs an allowlisted HTTPS `APP_ORIGIN`, Firebase email action links, and the existing Gmail mailer credentials on a separately authorised host. The page never displays raw tokens. A resend rotates the token; revoke stale or abandoned invitations. Provide the recipient with the normal Firebase recovery route if they already have an account. Password setup is separate from email verification. Do not overwrite an existing password, bypass mailbox verification, or send test mail to real addresses. Valid recipients sign in and explicitly claim; unclaimed invitations never confer roster or admin access. Resolve pending invitations before release.

## Event day and recovery

- Publish statement drafts, approve gameplay rules, then **Release**. A running operation is locked; **Process next operation batch** resumes its checkpoint until it finishes. Reload the workspace after a lost response. Open interest, close it, finalise prices, and reopen only before purchases if approved. Show the approved version when opening purchases. Treat deadline enforcement as server-side, independent of countdowns.
- Close purchases and assign each unassigned team. Refund the specific purchase ID with a reason; a later purchase is a different record. Corrections before freeze append ledger entries; do not edit Firestore balances. Reconcile actual balances against continuing ledger totals before progressing.
- Start development. Record initial idea scores, start Monopoly Night, draw and settle each battle, then freeze. Freeze locks mutation and hides the team leaderboard; validate and finish the snapshot operation. Record final scores or explicit disqualifications, complete and publish team results separately. Verify the result snapshot, download exports and archive. Archived public pages show only the saved archive summary. Individual results require edition membership; organisers can export within their grants.
- A locked job with a mismatch is a stop condition: do not manually advance it, change a wallet, delete a real edition or redirect traffic to a different edition. Record the edition code, operation ID and non-sensitive request references; use staging reconciliation to investigate. For an exceptional frozen points correction, the CTO must supply a reason, complete the new frozen and results snapshots, and explicitly publish the revision. Do not alter the original snapshot or re-enable the leaderboard.

## Human launch gates

Before staging or production operations, obtain owner approval and verify the actual current target project, service and hosting configuration. Production data, rules, indexes and infrastructure were not changed by this branch. Verify named database compatibility and the index plans, review the focused Firestore rule diff, and use a separately authorised staging project first. Commands below are for the operator, not automated by this module:

```sh
firebase deploy --only firestore:rules,firestore:indexes --project <approved-project>
gcloud firestore export gs://<approved-backup-bucket>/<backup-prefix> --project <approved-project> --database='(default)'
```

Never approve deletion of unrelated indexes. Run a backup/restore dry-run into an isolated database, confirm origins, private caching and mail/action-link configuration, compare live rules before deployment, and confirm current Cloud Run/Cloudflare controls and campus-IP behavior with the ops owner. Agree traffic assumptions and latency/error/cost thresholds before an isolated staging load rehearsal; involve staff and run two independent editions using the same build. Only then consider authorising release. Test registered-team views, organiser controls and signup/verification on phones and supported browsers.

Additional release gates include rehearsing exceptional corrections and roster changes, completing account-redaction recovery for all identity paths, and closing the remaining contention/recovery/visibility acceptance matrix. Participant updates currently use scoped server polling; there are no direct browser Firestore reads, including read models. Validate its latency and read budget at staging load before signing off.
