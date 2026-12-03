# SignPath Foundation application: answers to paste

Apply at https://signpath.org/apply.html (check the form for the current questions).

**Project name:** Lightpost

**Project description:** Lightpost is a free, open-source website builder for people who are not developers. It publishes fast, accessible static sites to the owner's own GitHub Pages, Cloudflare or S3 account, with no server of ours. The Lightpost Helper (the program to be signed) is a small program a site owner runs once on their own computer to put their website on their own domain; it runs only on that computer and saves no keys.

**Repository (source and CI):** https://github.com/blaineam/lightpost

**Download page:** https://github.com/blaineam/lightpost/releases (tags `helper-v*`)

**Home page:** https://github.com/blaineam/lightpost

**License:** AGPL-3.0-or-later (OSI approved). No proprietary components; the program is a desktop app built with the open-source Tauri framework (`helper-app/`).

**What will be signed:** one Windows executable, `lightpost-helper-windows-x64.exe`, built by `.github/workflows/helper.yml` on GitHub-hosted runners from a release tag.

**Build process:** fully automated in GitHub Actions; the signing job uploads the program as a workflow artifact and submits it with the official `signpath/github-action-submit-signing-request` action. Reruns and self-hosted runners are refused by the SignPath policy (`.signpath/policy.yml`).

**Code signing policy page:** https://github.com/blaineam/lightpost/blob/main/CODE_SIGNING.md (includes the required attribution and a privacy statement).

**Team and roles:** sole maintainer, Blaine Miller (author, committer, reviewer and approver). Multi-factor authentication is on for GitHub and will be on for SignPath.

**Why we need it:** the program is run by non-technical site owners, and an unsigned download makes Windows warn them. A signature identifies the program as built from the public source.

**Maintenance:** actively developed; the Helper has had several releases since 2026-12-02.
