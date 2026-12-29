// The documentation of fdw-kit: Starlight, in English (default) and French.
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import starlightTypeDoc, { typeDocSidebarGroup } from 'starlight-typedoc';

export default defineConfig({
  site: 'https://benjamin-fukdawurld.github.io',
  base: '/fdw-kit',
  integrations: [
    starlight({
      title: 'fdw-kit',
      description:
        'Generic TypeScript building blocks, without any notion of game.',
      defaultLocale: 'root',
      locales: {
        root: { label: 'English', lang: 'en' },
        fr: { label: 'Français', lang: 'fr' },
      },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/benjamin-fukdawurld/fdw-kit',
        },
      ],
      plugins: [
        // The API reference, from the TSDoc comments of the packages.
        starlightTypeDoc({
          entryPoints: ['../../packages/pipeline/src/index.ts'],
          tsconfig: '../../packages/pipeline/tsconfig.lib.json',
          sidebar: { label: 'API', collapsed: true },
        }),
      ],
      sidebar: [
        {
          label: 'Guides',
          translations: { fr: 'Guides' },
          items: [{ autogenerate: { directory: 'guides' } }],
        },
        {
          label: 'Tutorials',
          translations: { fr: 'Tutoriels' },
          items: [{ autogenerate: { directory: 'tutorials' } }],
        },
        typeDocSidebarGroup,
      ],
    }),
  ],
});
