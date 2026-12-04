# Security Review — Release v0.4.0

## Summary

This review covers the v0.4.0 release diff after dependency remediation. One actionable medium-severity CSV export issue remains unresolved. Public template distribution was reviewed and is an owner-accepted risk. No credentials, DRM keys, or private-unicast addresses were found in the release files.

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | [src/lib/comparison/export.ts](./src/lib/comparison/export.ts) | 57, 107-108 | CSV export does not neutralize formula-leading text from untrusted JSON values; a spreadsheet may execute it when the exported file is opened. | 8/10 |
| 2 | 🟠 HIGH | [public/templates/](./public/templates/) | N/A | Template JSON files are directly downloadable without authentication. The owner explicitly approved unauthenticated, link-based use and public template distribution; this is accepted exposure, not access control. | 10/10 |
| 3 | 🟠 HIGH | [package-lock.json](./package-lock.json) | Varies | The production dependency graph reports 11 HIGH advisories. Review found no reachable HIGH-advisory code path in current app flows; the remaining dependency exposure is unresolved and some fixes require major-version changes. | 8/10 |

## Dependency audit

After updating Next.js to `15.5.29` and running `npm audit fix` without `--force`, the audit reports:

- Production graph: 0 CRITICAL, 11 HIGH, 63 MODERATE.
- Full graph: 0 CRITICAL, 15 HIGH, 63 MODERATE.

The security review found no reachable HIGH advisory path through the app's current routes/actions for the affected Firebase/Firestore, Genkit/Google Cloud, gRPC, OpenTelemetry, Zod, or PostCSS functionality. Reachability findings do not remove the need to plan safe dependency upgrades; major upgrades were not forced.

## Remediated during this release

- Server Actions no longer derive the template-fetch origin from request `Host` or `X-Forwarded-Proto` headers. The shared fetcher validates filenames against the local catalog and uses a trusted server origin.
- Regression coverage verifies host spoofing and path-traversal rejection.
- The prior CRITICAL dependency findings were reduced to zero; the Golden Master and template files were not updated.

## Accepted data exposure

Templates remain static public assets. They contain multicast configuration values; exact values are intentionally omitted from this report. The owner approved public distribution for the requested link-access model. This does not establish authentication or restrict direct asset access.

## Release status

The Vercel project page for `headend-studio` showed no Production Deployment and requested Git connection. The production domain responded with a legacy configurator page. Production deployment, main-branch push, and release tagging were therefore not performed pending confirmation of the correct Vercel project/linkage.
