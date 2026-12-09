# Security Audit

- **Last audit:** 2026-12-09 (AI-assisted, Claude, iterative loop)
- **Audited commit:** e0d29c25d98359db15835ba0ffc0b371603bc053
- **Result:** clean with accepted risks (clean after 2 passes)
- **Method:** see AUDIT-PROMPT.md template (checklist + fix-until-clean loop)

## Findings fixed
| # | Severity | Area | Summary | Fix commit |
|---|----------|------|---------|------------|
| 1 | Low | Path handling | A file inside content/ that is a symlink to a path outside it (possible in a cloned template) was followed by the build (copied into the public site) and by the Helper's read_text/read_bytes (uploaded to the owner's repo). Both now resolve the real path and require it to stay inside content/. | e0d29c2 |

## Accepted risks (do not re-raise)
- The editor's CSP allows connect-src to https://*.workers.dev so owners can reach their own edge Worker on the default Cloudflare address.
- Dependabot auto-merge merges minor/patch updates after Tests pass (majors are left for a person).
- Owner-authored HTML (members content, custom HTML embeds) is trusted; embeds run in a sandboxed iframe, members HTML is served only to authorized members from the owner's own server.
- Gumroad pings carry no signature, so the ping address holds the secret (documented).

## Owner action required
- None. Notes: the open jsdom 31 Dependabot branch was not reviewed or changed (dev dependency only; npm audit reports 0 vulnerabilities on the lockfile). Branch protection is the owner's call.

## History
| Date | Commit | Passes | Result |
|------|--------|--------|--------|
| 2026-12-09 | e0d29c25d98359db15835ba0ffc0b371603bc053 | 2 | clean with accepted risks |
