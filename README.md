# www.ioxet.com

Website for IOXET Labs: Amigaa (AI automation) and OneERP (all-in-one ERP).

- Plain static HTML and CSS, built by `scripts/build.mjs`. The only JavaScript is the self-hosted savings calculator (`src/roi.js`) on /roi-calculator/. No third-party scripts, fonts or trackers, and no npm dependencies.
- Every fact the site states is in `src/facts.mjs`. Page wording is in `src/pages.mjs`, styles in `src/styles.css`.
- `npm run build:preview` builds a preview with gaps highlighted; `npm run build` builds the live site and refuses to run while a required fact is missing.
- Pushes to `main` deploy to the server (see `DEPLOY.md`). Work happens on other branches and reaches `main` only when it is approved.
