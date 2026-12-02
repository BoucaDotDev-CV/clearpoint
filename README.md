# Clearpoint

A web accessibility workspace for WCAG 2.2 audits, built with React, Vinext, and axe-core.

## Capabilities

- Retrieve a public URL or inspect a complete pasted/uploaded HTML document.
- Run live URLs through a separately deployed Playwright Chromium service, with JavaScript and external resources, viewport presets, up to three named interaction states, screenshots, and a bounded keyboard trace. See [runner setup](runner/README.md). This service must be configured before the live URL button is enabled.
- Run 15 source checks with selectors, markup evidence, candidate impact, and WCAG references.
- Run axe-core 4.13 in an isolated HTML snapshot at desktop, mobile, or narrow viewport widths. Inline CSS and data images are included; page scripts and external resources are blocked.
- Capture live page states using a bookmarklet or self-contained DevTools script and import the downloaded axe-core JSON.
- Track issue status and verification notes, compare audit evidence, and restore exported reports. Live browser comparisons use matching captures and identify states that were not retested.
- Review all 55 WCAG 2.2 A/AA criteria (31 at Level A), with notes and reviewer statuses.
- Calculate WCAG solid-color contrast using unrounded ratios.
- Retain the eight most recently added reports in IndexedDB. Older localStorage reports migrate the first time the database opens; the old copy is cleared only after migration commits. Notes save separately from report evidence and screenshots.
- Export escaped standalone HTML reports (printable to PDF), formula-protected CSV issue lists, and restorable JSON evidence.

## Scope

Source checks parse HTML using LinkeDOM without execution, rendering, or network-capable DOM elements. The separate rendered audit runs the trusted axe engine in an opaque-origin sandbox with a nonce-based CSP; supplied page scripts are removed and all external resources are blocked. They are heuristic evidence, not complete accessible-name computation or a WCAG conformance certificate. JavaScript-generated content, external styles, visual contrast, frames, shadow DOM, interaction states, and full processes require browser evidence/manual review. Full axe result imports are filtered by the selected criterion mappings. No success criterion is automatically marked as passed.

The URL endpoint accepts standard-port public domain HTTP(S) URLs, verifies DNS answers, validates every redirect, omits credentials, and limits retrieval time and response size. Reports are not stored in a server database. Browser storage and downloaded artifacts can contain source snippets and reviewer notes.

## Development and verification

Use Node.js 22.13+ and the pnpm version pinned in `package.json`.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open the URL printed by the dev server. The source checks, rendered snapshots, and contrast checker work without the live browser service. The [runner guide](runner/README.md) explains how to set that service up.

```sh
corepack pnpm exec tsc --noEmit
node tests/verify.mjs
corepack pnpm build
```

The included hosting manifest has no existing Sites project binding. Configure your own project only if deploying to Sites.

The verification script covers the criteria inventory, expected findings, accessible-name cases, hidden content, contrast thresholds, axe imports, public URL restrictions, redirect validation, content/size failures, and HTML export escaping.

## References

- https://www.w3.org/WAI/standards-guidelines/wcag/
- https://www.w3.org/TR/WCAG22/
- https://www.w3.org/WAI/test-evaluate/tools/selecting/
- https://www.deque.com/axe/core-documentation/api-documentation/

## Browser verification (2026-10-10)

Cloud Chrome testing covered source scans, rendered contrast/name/image findings, a corrected fixture, audit comparison, keyboard navigation, manual review, issue tracking, JSON download/restore, and the standalone contrast calculator. Two app text contrast issues were repaired. The tested Browser Audit screen then had zero axe violations and one incomplete contrast rule covering a gradient card. This is not a full app conformance assessment.

A production API smoke test successfully retrieved https://example.com/. W3C returned HTTP 403 to the server-side request; the app reports the retrieval limitation and offers pasted HTML or live browser capture. The preview environment has separate outbound-network limitations.

Bookmarklet construction and script syntax are verified. Installation and execution as a saved bookmark on third-party pages were not exercised; page CSP and network policies can prevent loading the engine.

## Live runner integration

The live audit UI and `/api/browser-audit` endpoint are implemented. `CLEARPOINT_RUNNER_URL` and secret `CLEARPOINT_RUNNER_TOKEN` connect the app to the separate service. No runner host is currently configured. The app reports this state explicitly and leaves source/snapshot/import workflows available.

24 app checks and 9 runner tests cover report state mapping, exports/restore, configuration validation, API authentication, restricted network targets, concurrency limits, partial runs, and cleanup. Chromium installation was unavailable in the authoring container, so the included real-browser integration test and container deployment still need to run on a compatible host.
