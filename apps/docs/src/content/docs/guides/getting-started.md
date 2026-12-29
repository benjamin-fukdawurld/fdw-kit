---
title: Getting started
description: Clone the repository, build the packages, run the checks.
sidebar:
  order: 1
---

The packages are not on npm yet: work from the repository, with Node 24.

```sh
git clone https://github.com/benjamin-fukdawurld/fdw-kit.git
cd fdw-kit
npm ci
npm run build
```

## Everyday commands

| Command                   | What it does                                        |
| ------------------------- | --------------------------------------------------- |
| `npm test`                | Runs the unit tests                                 |
| `npm run coverage`        | Runs the unit tests, then prints the coverage table |
| `npm run coverage:update` | Writes that table into `specs/qa/test-plan.md`      |
| `npm run docs`            | Serves this documentation                           |
| `npm run ci`              | Runs everything the CI checks                       |

## Adding a package

Create it under `packages/<name>`, on the model of `packages/pipeline`, and add
it to the references of the root `tsconfig.json`. Its `vitest.config.mts` uses
`coverage(import.meta.dirname)`, so it enters the coverage table by itself. Add
its `src/index.ts` to the `entryPoints` of `apps/docs/astro.config.mjs` to get
its API reference.
