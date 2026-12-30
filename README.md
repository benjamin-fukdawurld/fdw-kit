# fdw-kit

Generic TypeScript building blocks, without any notion of game.

## The three layers

| Repository                                                  | Scope         | Role                    |
| ----------------------------------------------------------- | ------------- | ----------------------- |
| [fdw-dnd5](https://github.com/benjamin-fukdawurld/fdw-dnd5) | `@fdw-dnd5/*` | The rules of D&D 5e     |
| [fdw-tgk](https://github.com/benjamin-fukdawurld/fdw-tgk)   | `@fdw-tgk/*`  | Turn-based games        |
| [fdw-kit](https://github.com/benjamin-fukdawurld/fdw-kit)   | `@fdw-kit/*`  | Generic building blocks |

Dependencies go one way only: `fdw-dnd5` → `fdw-tgk` → `fdw-kit`.

## Development

With Node 24:

```sh
npm ci
npm run ci        # everything the CI checks
npm run docs      # the documentation, served locally
```

- Documentation (English and French): <https://benjamin-fukdawurld.github.io/fdw-kit/>, from `apps/docs`
- Specifications, roadmap and test plan (French): [specs/](specs/README.md)
