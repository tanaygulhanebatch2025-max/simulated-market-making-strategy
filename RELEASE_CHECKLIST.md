# Final Release Checklist

## Completed

- [x] Reviewed [QUANTITATIVE_AUDIT.md](QUANTITATIVE_AUDIT.md).
- [x] Reviewed all nine volatility/informed-share condition outputs.
- [x] Reviewed all sensitivity parameter levels and documented exact 1,000-run mean-PnL findings.
- [x] Verified the experiment in a fresh Python virtual environment.
- [x] Verified Python reproducibility with exact JSON SHA-256 hashes matching the workspace files.
- [x] Reviewed [README.md](README.md) for consistency with the implemented model.
- [x] Confirmed the canonical Python engine uses an arithmetic mid-price random walk, Poisson-style candidate arrivals, adverse selection, three strategies, fees, and inventory limits.
- [x] Confirmed the four generated JSON files exist and parse as valid JSON.
- [x] Confirmed baseline JSON contains 3000 per-strategy-run records and 27 condition summaries.
- [x] Confirmed complete condition JSON contains 27,000 per-strategy-condition-run records.
- [x] Confirmed sensitivity JSON contains 42 strategy summaries and 42,000 complete per-run records.
- [x] Added comprehensive Python, Node, environment, secret, cache, build, editor, and OS ignore rules in [.gitignore](.gitignore).
- [x] Removed targeted Python cache directories.
- [x] Checked the workspace for obvious secret and credential filenames; none were found.
- [x] Added GitHub repository, Pages, local setup, and Vercel instructions to [README.md](README.md).
- [x] Added Vercel configuration in [frontend/vercel.json](frontend/vercel.json).
- [x] Confirmed `npm ci`, frontend tests, browser/Python parity, and production build pass in a fresh source copy.
- [x] Confirmed 31 Python tests pass.
- [x] Confirmed 3 frontend tests pass.
- [x] Confirmed 3069 browser/Python parity checks pass.
- [x] Confirmed a production static preview loads the page, charts, table, condition cards, and sensitivity cards.
- [x] Confirmed the production preview returns HTTP 200 for `/` and `/resume.pdf`.
- [x] Confirmed chart containers render SVG charts in the production build.
- [x] Confirmed desktop, tablet, and mobile width checks have no page-level horizontal overflow.
- [x] Ran `npm audit`; all direct and transitive vulnerabilities were resolved by upgrading Vitest to 5.1.2.
- [x] Confirmed `npm ci` and the final frontend test, parity, and build pass after the security upgrade.
- [x] Initialized a local Git repository for release inspection; no public push or deployment was performed.
- [x] Confirmed the resume PDF opens successfully and contains the public Tanay Vijay Gulhane resume; it will be published with personal contact details.
- [x] Confirmed GitHub Pages workflow uses `npm ci`, builds `frontend/dist`, and uploads the Pages artifact.
- [x] Confirmed Vercel configuration uses the `frontend` root, `npm ci`, `npm run build`, and `dist`.

## Actual sensitivity findings

All figures are 1,000-run mean PnL in simulated units.

| Factor | Level | Fixed symmetric | Inventory-skewed | Avellaneda-Stoikov | Profitable runs |
|---|---:|---:|---:|---:|---|
| Informed share | 0.00 | 225.319142 | 202.189891 | 228.802319 | 100% for all |
| Informed share | 0.10 | 218.383787 | 193.347044 | 223.699292 | 100% for all |
| Informed share | 0.25 | 206.632299 | 177.811907 | 213.953214 | 100% for all |
| Informed share | 0.40 | 194.763459 | 158.632172 | 202.098218 | 100% for all |
| Fee per fill | 0.000 | 223.452864 | 198.460480 | 227.322389 | 100% for all |
| Fee per fill | 0.010 | 218.851954 | 193.453770 | 224.192199 | 100% for all |
| Fee per fill | 0.050 | 200.448314 | 173.426930 | 211.671439 | 100% for all |
| Fee per fill | 0.100 | 177.443764 | 148.393380 | 196.020489 | 100% for all |
| Volatility | 0.10 | 221.670708 | 197.199009 | 252.527090 | 100% for all |
| Volatility | 0.20 | 218.145256 | 193.384968 | 223.931316 | 100% for all |
| Volatility | 0.35 | 212.857079 | 187.663907 | 117.143222 | 100% for all |
| Arrival intensity | 0.50 | 72.501394 | 65.564805 | 76.707525 | Fixed 99.9%; other 100% |
| Arrival intensity | 1.50 | 218.255651 | 193.519227 | 223.681920 | 100% for all |
| Arrival intensity | 3.00 | 433.150848 | 368.854735 | 407.154649 | 100% for all |

## Generated JSON status

| File | SHA-256 prefix | Status |
|---|---|---|
| `dashboard-results.json` | `6e3466b29fc9c31b` | Current and SHA matched from fresh environment |
| `experiment-results.json` | `41ac46dbf7e79fe5` | Current and SHA matched from fresh environment |
| `sensitivity-results.json` | `dd0e75a73a08518` | Current and SHA matched from fresh environment |
| `python-parity-fixture.json` | `eacd6ba52ae951d2` | Current and SHA matched from fresh environment |

## Outstanding before public deployment

- [ ] Initialize or verify the actual Git repository and remote.
- [ ] Push the release commit to the intended GitHub repository.
- [ ] Set the GitHub repository public and verify repository description/About fields.
- [ ] Add the actual deployed HTTPS URL to README after deployment.
- [ ] Add the actual playground URL and Live Demo link after deployment.
- [ ] Enable GitHub Pages with GitHub Actions if GitHub Pages is selected.
- [ ] Configure a Vercel project and link the repository.
- [ ] Obtain a deployed HTTPS URL and verify `/` and `/resume.pdf` remotely.
- [ ] Verify all charts and JSON-driven sections on the deployed domain.
- [x] npm audit findings resolved: the audit currently reports zero vulnerabilities.
- [ ] Ensure repository Pages or Vercel production settings use the `frontend` directory and `dist` output.

## Deployment status

No public deployment was claimed or performed because no repository remote, deployment credentials, or Vercel project were supplied. Local production preview verification succeeded on `http://127.0.0.1:4173/`.
