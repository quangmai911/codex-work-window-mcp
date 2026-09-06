# Contributing

Keep the project small, deterministic and fail-closed.

Before a pull request:

```bash
npm install
npm run check
```

Rules:

- do not add credential-reading fallbacks;
- do not call a quota estimate a real quota reading;
- do not add automatic purchase behaviour;
- isolate host-specific integrations behind interfaces;
- add tests for policy changes;
- preserve third-party licence notices for copied or adapted code.
