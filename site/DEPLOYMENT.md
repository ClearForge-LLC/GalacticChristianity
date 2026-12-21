# ClearView production deployment

The production site uses Cloudflare Pages Direct Upload, project
`clearview`, branch `main`. The GitHub Actions workflow rebuilds from
the reviewed revision and the pinned WordsOfJesus commit, verifies
that the build matches the committed output, checks its exact output
inventory and hashes, and runs the build and UI regression tests.
PR verification has no Cloudflare credentials. It checks the authenticated
GitHub main-ref lookup used before deployment and verifies that the integrity
gate rejects invalid payloads even with Python optimization enabled. The deployment job
uses standard GitHub-hosted Linux runners and the pinned Wrangler CLI.

## One-time owner setup

1. Create a distinct Cloudflare API token with Account / Cloudflare
   Pages / Edit, scoped to the account that owns the Pages project.
   Cloudflare documents this as an account-level permission, not a
   project-only token; review the resulting access before using it.
2. In repository Settings → Environments, create
   `clearview-production` and restrict deployment branches to main.
   Add environment secrets `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID`. Never commit or paste token values into logs.
3. In Settings → Secrets and variables → Actions → Variables, create
   repository variable `CLEARVIEW_AUTO_DEPLOY` with value `true` only
   once the environment is configured and the workflow reviewed.
4. On main, run the workflow manually once and verify the exact Git
   SHA in Cloudflare's production deployment record and on the live
   site. Subsequent relevant pushes to main deploy automatically.

The activation variable is deliberately off by default. To pause
deployments, set it to false; verification continues. To roll back,
prefer a reviewed Git revert followed by CI; emergency Pages rollbacks
must be reconciled with Git main. Do not widen the token to DNS, Workers
or account administration. Rotate/revoke the dedicated credential when
needed. The workflow will refuse to upload an older commit after a
newer main is visible.

To update the scripture corpus, review the new WordsOfJesus commit,
update its pinned revision in the workflow, rebuild, and commit the
generated artifacts in the same PR. No daily scheduled deployment.
