This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Neon Arena viewer

The home page is an interactive 3D viewer for `public/models/arena_trick_neon.glb`
(React Three Fiber + three.js, no extra dependencies).

- **Controls:** drag to orbit, pinch/scroll to zoom, two-finger or right-drag to pan.
  Preset buttons fly the camera to Overview / Table / Tunnel / Royal box / Upper tier.
- **`?debug`** in the URL shows draw-call and triangle counts.
- **Web model:** the viewer loads `public/models/arena_trick_neon.web.glb`, generated from the
  original by `node scripts/make-web-glb.mjs`. It only removes two ~12 MB felt textures
  that the source file cannot use (no mesh has UV coordinates). The original GLB is untouched.
- Viewer-side fixes for the exported scene (hidden offline-render volumes, material tuning,
  seat instancing, bloom) live in `src/components/arena/`.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
