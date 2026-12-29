# @fdw-kit/events

A typed event bus that chains independent pipelines: listeners awaited one by
one, a chain that stops at the first error, and loops cut short.

- Guide: `apps/docs/src/content/docs/guides/events.md`
- Tutorial, with live examples: `apps/docs/src/content/docs/tutorials/chain-with-events.mdx`
- Design (French): `specs/design/events.md`

```sh
npx nx build @fdw-kit/events
npx nx test @fdw-kit/events
```
