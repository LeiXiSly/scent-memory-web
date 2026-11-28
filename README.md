# Nostalgia Experience

An English-language memory experience that turns a season, place, free-written scent description and remembered details into a multi-colour point-cloud world.

## Experience

The interface follows the full-screen visual language of the earlier Nostalgia prototype: a dark immersive background, an approximately 1120 px glass panel, large English display type, fine cyan lines and muted cyan, rose and gold light.

Visitors can:

- write the scent in their own words rather than choosing from presets;
- generate a 3D environment directly through Meshy Text-to-3D;
- view the result as a point cloud in the browser;
- distinguish source material regions through a coordinated low-saturation colour palette;
- rotate, zoom, reset and enter fullscreen;
- photograph the current view as a PNG;
- export the coloured point cloud itself as a GLB.

The initial garden is a programmatic point-cloud study and does not create a cloud generation task.

## Server credential and tasks

- Production requires the server secret `MESHY_API_KEY`. It is stored in encrypted Sites runtime configuration and is not included in browser requests, source code, local storage or a database.
- The browser sends only the memory description and task reference to the site API.
- Preview generation is followed by a material refinement task so the browser can map distinct material regions to separate muted colours.
- Paid POST requests are not retried automatically.
- The model proxy accepts only HTTPS model URLs returned from `meshy.ai` hosts.

## Development

Node.js >= 22.13. The project uses Vinext, React, Three.js and the Sites Cloudflare Worker integration.

```sh
npm ci
npm run dev
```

Set `MESHY_API_KEY` in the local environment when testing real generation.

```sh
node --test tests/meshy-route.test.mjs
npx tsc --noEmit
npm run build
```

Automated tests use mocked provider responses and do not consume Meshy credit.

## GitHub Pages

Run `npm run build:github-pages` to build the interactive application into
`dist/github-pages`. Publish the contents of that directory as a static site.
The browser can open the example point cloud, export PNG and GLB, and connect
to the ESP32 over Web Serial on browsers that support it.

For live Meshy generation, set `NOSTALGIA_PAGES_API_ENDPOINT` at build time
to an HTTPS deployment of the Meshy route. On that server, set
`MESHY_PAGES_ORIGIN` to the exact Pages origin, with no path or trailing slash,
to allow POST requests and CORS preflights from that site. The Meshy API key
belongs only in the backend environment. The default Vinext build continues
to use its bundled `/api/meshy` route.

Key files:

- `app/page.tsx`: English memory form, progress, photography and point-cloud download actions.
- `app/api/meshy/route.ts`: server credential, validation, Meshy proxy and source model streaming.
- `components/memory-viewer.tsx`: point-cloud conversion, material colour mapping, capture and GLB export.
- `app/globals.css`: immersive desktop and mobile layouts.
