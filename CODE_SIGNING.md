# Code signing policy

The Windows program of the Lightpost Helper (a desktop app) is signed so Windows can show who it came from.

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## What is signed

Only the Windows Helper program (`lightpost-helper-windows-x64.exe`), and only when the `Build Helper` workflow builds it from a `helper-v*` tag of this repository on a GitHub-hosted runner. The signed file is the one the workflow produced; nothing is added by hand. The Mac programs are signed and notarized separately with the author's own Apple Developer ID. The Linux programs are not signed; check them against `SHA256SUMS.txt`.

## Who may do what

- **Authors, committers and reviewers:** the maintainers listed in the repository's contributors. Changes to the workflow and to the Helper's code go through the same review as the rest of the project.
- **Approvers of a signing request:** the repository owner, [@blaineam](https://github.com/blaineam).
- Everyone with access to SignPath or to the repository uses multi-factor authentication.

## Privacy

The Helper runs only on the computer it is opened on. It sends your GitHub, Cloudflare and domain details only to GitHub, Cloudflare and public DNS, only when you press a button, and it saves none of them. It has no analytics and sends nothing to the project or to SignPath. See [your own domain](docs/05-your-own-domain.md).

## Reporting a problem

If you think a signed file is malicious or was not built from this repository, open an issue or follow [SECURITY.md](SECURITY.md).
