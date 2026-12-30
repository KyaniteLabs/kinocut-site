# kinocut-site — agent rules

Before any card on this repository, read `PRODUCT.md` and `ARCHITECTURE.md`.
Preserve the Forgejo-first authority and separate deployment gates below.

## Primary surface is the homepage

**Canonical product surface:** `index.html` + `css/site.css` + `css/tokens.css` at
https://kinocut.dev/

Doc pages (`install.html`, `receipt.html`, `css/pages.css`, …) are secondary.

### Design interview → redesign

When a Kinocut design-system interview is **approved** and the task is to implement
the redesign:

1. **Change the primary surface first** (homepage structure + `site.css` / tokens).
2. Doc-shell polish alone is **not** a redesign.
3. Do **not** claim “redesign shipped / looks different / design system applied”
   until the primary-surface gate passes.

### Primary-surface gate (required evidence)

Before claiming redesign done, merged, or live, run:

```bash
./scripts/verify-primary-surface.sh
# optional: ./scripts/verify-primary-surface.sh https://kinocut.dev/
```

The script must exit 0. It checks for edit-bay markers on the homepage
(local file and/or live URL): `bay-top`, `gate-strip`, `receipt-monitor`, and
that `css/site.css` describes the agent edit bay (not doc-shell-only work).

If markers are missing, the redesign is **not done** — keep working the homepage.

### Dual remotes

- **Forgejo** `KyaniteLabs/kinocut-site` → canonical source of truth.
- **GitHub** `KyaniteLabs/kinocut-site` → public collaboration mirror.
- **Cloudflare Pages** source configuration names project `kinocut-dev` for
  **kinocut.dev** (`wrangler.toml`, migration recorded 2026-09-24). Verify the
  active account, project and domain before deployment. Legacy Netlify files
  were deleted after commit `78318c5` (recorded in `ARCHITECTURE.md`).

Merge source changes to Forgejo first. Keep GitHub synchronized, but do not treat a
GitHub push or successful GitHub Pages build as production deployment evidence.
After explicit deployment approval and active-project verification, run
`npx wrangler pages deploy . --project-name kinocut-dev --branch main`, then
verify the live primary surface, approved assets and changed claims on
`https://kinocut.dev/`. Record the actual deployment ID and revision separately
from source merge or GitHub Pages results.

### Product design authority

Kinocut-only interview (product repo): `docs/DESIGN-SYSTEM-INTERVIEW-KINOCUT.md`  
Site contract: `DESIGN-SYSTEM.md`  
This is a **product edit-bay** surface, not the KyaniteLabs org homepage.

### Version cutover (1.8+)

When the product publishes a new version, bump site claims **only after** the package
exists (or the release PR is the same human go-ahead). Use:

```bash
node scripts/release-cutover.mjs ../kinocut/docs/public_claims.json
node --test
./scripts/verify-primary-surface.sh
```

Do not leave `chip--trust` on an old published version while the homepage hero claims
the new one. Historical release callouts keep `data-release-history`.
