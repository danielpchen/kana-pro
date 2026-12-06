import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config';

// Generates the PNG app icons in public/ from public/favicon.svg:
//   npx pwa-assets-generator
const accent = '#c2410c';
export default defineConfig({
  preset: {
    ...preset,
    maskable: { ...preset.maskable, resizeOptions: { background: accent } },
    apple: { ...preset.apple, resizeOptions: { background: accent } },
  },
  images: ['public/favicon.svg'],
});
