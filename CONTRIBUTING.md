# Come and help

Thank you for helping people get online. Bug reports, ideas, better translations and code are all welcome, and you don't need to be an expert.

**Found a bug or have an idea?** [Open an issue](https://github.com/blaineam/lightpost/issues). Say what you did, what you expected and what happened instead.

**Found a security problem?** Please don't open an issue. Use **Report a vulnerability** on the repository's **Security** tab. [SECURITY.md](SECURITY.md) has the details.

Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md). The short version: be kind.

## Before you send a change

```bash
npm ci
npm run coverage
npm run test:e2e
```

- Published sites must stay static, private and accessible. A change that adds a
  third-party request, an inline script or a user-chosen text colour will not be
  accepted.
- New interface text must be added to every file in `translations/`, then run
  `node scripts/build-locales.mjs`.
- Add tests for what you change. Line and function coverage must stay at 100%.

## Licence of your contribution

By submitting a contribution you agree that:

1. You wrote it, or have the right to submit it.
2. It is licensed to everyone under **AGPL-3.0-or-later**, including the
   additional permission in [LICENSING.md](LICENSING.md).
3. You also grant Blaine Miller a perpetual, worldwide, non-exclusive,
   royalty-free, irrevocable licence to use, change, sublicense and distribute
   your contribution **under other licence terms as well**. You keep the
   copyright in your contribution.

Add `Signed-off-by: Your Name <email>` to each commit (`git commit -s`) to show
that you agree.

The name, icon and artwork are not licensed: see [TRADEMARKS.md](TRADEMARKS.md).
