// The documentation of fdw-kit: Starlight, in English (default) and French.
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { createStarlightTypeDocPlugin } from 'starlight-typedoc';

// The API reference, from the TSDoc comments of each package.
const references = ['pipeline', 'events'].map((name) => {
  const [plugin, sidebarGroup] = createStarlightTypeDocPlugin();
  return {
    sidebarGroup,
    plugin: plugin({
      entryPoints: [`../../packages/${name}/src/index.ts`],
      tsconfig: `../../packages/${name}/tsconfig.lib.json`,
      output: `api/${name}`,
      sidebar: { label: name, collapsed: true },
    }),
  };
});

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
      plugins: references.map(({ plugin }) => plugin),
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
        {
          label: 'API',
          items: references.map(({ sidebarGroup }) => sidebarGroup),
        },
      ],
    }),
  ],
});
