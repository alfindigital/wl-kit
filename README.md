# WatchlistKit

A free formatter for IDX (Indonesia Stock Exchange) stock watchlists. Paste tickers in any format and export them for TradingView, as plain text, or as a newline list, then save and share. Made for Indonesian traders who move watchlists between brokers, spreadsheets and TradingView.

**Try it live: https://wl.lotmetrik.my.id**

## Features

- **Smart parsing**: accepts tickers separated by commas, spaces, tabs, semicolons, or newlines, including messy input pasted from PDFs and spreadsheets.
- **IDX validation**: every token is checked against an IDX symbol list (`src/lib/idx-tickers.ts`); malformed and duplicate tickers are flagged.
- **Multiple export formats**: TradingView (`IDX:BBCA,IDX:BBRI,...`), plain comma-separated, or one-per-line, with optional alphabetical sorting.
- **Save and manage**: store up to 20 named watchlists in your browser, with pin and tags. Import and export everything as a `.txt` file.
- **Share**: generate a share link (with QR code) that preloads tickers, or export a watchlist as an image.
- **PWA**: installable, offline-capable service worker, light/dark theme. FAQ and privacy pages included.

## Tech stack

- [TanStack Start](https://tanstack.com/start) (React 19, SSR) on
  [Cloudflare Workers](https://workers.cloudflare.com/)
- [Vite 7](https://vite.dev/) build
- [Tailwind CSS 4](https://tailwindcss.com/) + [Radix UI](https://www.radix-ui.com/) primitives
- [Zod](https://zod.dev/) for search-param validation
- TypeScript throughout

## Getting started

```bash
npm install
npm run dev        # start the dev server
```

Then open the printed local URL.

## Scripts

| Script            | Description                            |
| ----------------- | -------------------------------------- |
| `npm run dev`     | Start the Vite dev server              |
| `npm run build`   | Production build (client + SSR worker) |
| `npm run preview` | Preview the production build locally   |
| `npm run lint`    | ESLint + Prettier check                |
| `npm run format`  | Format the codebase with Prettier      |
| `npm run test`    | Run the unit test suite (Vitest)       |

## Project structure

```
src/
  routes/        # File-based routes (index, faq, privacy, sitemap, __root)
  components/
    ui/          # Radix-based design-system primitives
    watchlist/   # App-specific feature components
  lib/           # Pure logic: ticker parsing, storage, IDX symbol list
  router.tsx     # Router + QueryClient setup
  server.ts      # Cloudflare Worker entry (security headers, error handling)
  start.ts       # TanStack Start middleware
```

The core ticker logic lives in `src/lib/tickers.ts` and is fully unit-tested in
`src/lib/tickers.test.ts`. Persistence and the `.txt` import/export format live
in `src/lib/storage.ts` (`src/lib/storage.test.ts`).

## Deployment

The app is configured for Cloudflare Workers via `wrangler.jsonc`. A production
build is produced with `npm run build`; the Worker entry is `src/server.ts`.

## Privacy

Watchlists are stored in your browser's local storage. The live site is hosted on Lovable, which adds its own visitor statistics script. See the in-app Privacy page for details.

## Disclaimer

A formatting and information aid, not investment advice.

## License

[MIT](LICENSE). Made by [Lotmetrik](https://wl.lotmetrik.my.id).
