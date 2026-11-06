This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Trick Neon website

Official website prototype: hero -> the game -> **standalone Neon Arena** (3D) -> **Neon Tower** overview
(separate, lightweight 3D) -> community / news / download. See [ARCHITECTURE.md](./ARCHITECTURE.md).

- **Content is configuration:** `src/config/site.ts` (nav, copy, external links — all `null` until
  real URLs exist) and `src/config/tower.ts` (floors; placeholders until verified against the game).
- **Arena:** drag to orbit, pinch/scroll to zoom, two-finger or right-drag to pan; presets
  Overview / Table / Tunnel / Royal box / Upper tier; `/arena` is the full-screen page.
  `?debug` shows draw-call/triangle counts. **Seats** button: Seat Explorer (search by seat ID, filter by
  tier / type / status, click any seat in 3D).
- **Asset pipeline:** `node scripts/build-arena-variants.mjs` rebuilds
  `public/models/arena_rooftop.web.glb` and `public/data/arena-seats.v1.json` from the untouched
  original `public/models/arena_trick_neon.glb`.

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
