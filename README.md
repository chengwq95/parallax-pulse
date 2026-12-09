# Parallax Pulse

An interactive planetarium for the browser. See tonight's sky from anywhere on Earth or from another world, fly around a 3D Solar System, plan what to look at with a telescope, and pull back from street level until two places on Earth fit in one frame.

**Live:** https://parallax-pulse.pages.dev/

![The evening sky over San Francisco with Saturn selected](docs/images/sky.jpg)

---

## Explore

```
Sky → Solar System → Universe (Far Enough) → Explore → Atlas
```

## Features

- **Live sky**: stars, planets, the Moon, deep-sky objects and all 13 zodiac constellations, placed for your location and time. Drag to look around, scroll or pinch to zoom, and tap anything to see where it is and when it rises and sets.
- **Observe from other worlds**: switch the observer from Earth to the Moon, Mars, Mercury, Europa, Titan, Ceres or the James Webb telescope at Sun–Earth L2, each with real landing or mission sites.
- **Time controls**: scrub through the day, play time forward, or jump to any date. Daylight, twilight and night follow the real position of the Sun.

- **3D Solar System**: the eight planets, dwarf planets, asteroids and comets on their real orbits for the chosen date, plus the James Webb telescope looping around Sun–Earth L2. Switch between a 3D and a top-down view, follow any body, and use **Display** to trade detail for speed.

  ![The 3D Solar System](docs/images/solar-system.jpg)

- **Far Enough**: choose a starting place and a destination, on Earth or out in the Solar System. Hold the button to pull the camera back from street level. Once both places are in view, save the frame as a postcard with the real distance and light-travel time on it.

  ![San Francisco and Tokyo framed on the globe](docs/images/far-enough.jpg)
  ![A postcard of Kuala Lumpur and Tokyo, 5,318 km apart](docs/images/postcard.jpg)

- **Observing planner**: a ranked list of what is worth looking at right now, filtered by naked eye, binoculars or telescope. It takes the brightness of the sky into account, so faint galaxies only appear once it is dark. Build your own list and export it as Markdown or JSON.

  ![The observing planner at night](docs/images/planner.jpg)

- **Explore studio**: also holds upcoming Earth events (eclipses, meteor showers, Moon phases), live positions of space missions, a telescope and camera field-of-view calculator, and three guided tours.
- **Celestial atlas**: 78 objects (planets, stars, galaxies, nebulae, clusters, exoplanets, black holes and pulsars) with search, filters and saved favourites.

  ![The celestial atlas](docs/images/atlas.jpg)

- **Search and share**: press `⌘K` / `Ctrl+K` to search for any object or place. Share links keep the view, place, time and target.
- **English / Chinese** interface that follows your browser language (or add `?lang=zh` / `?lang=en` to a link), and works on desktop and phone.

## What to try

1. **Open Universe** and hold **Hold to step back** until San Francisco and Tokyo are both in frame, then make a postcard.
2. **Set the time to tonight** and open **Explore** to see which targets are worth a look from your location.
3. **Switch the observer to the Moon** and find Earth hanging in the black sky.
4. **Take the Cosmic Time Machine tour** to see Halley's Comet in 1986 and ʻOumuamua passing through in 2017.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `⌘K` / `Ctrl+K` | Search |
| `Space` | Play or pause time (hold to step back in Far Enough) |
| `F` | Fullscreen (frame both places in Far Enough) |
| `R` | Reset the view (back to street level in Far Enough) |
| `H` | Hide the Solar System controls |
| `Esc` | Close a panel or leave fullscreen |

## What is real and what is approximate

**Real**

- Planet, Sun and Moon positions come from [astronomy-engine](https://github.com/cosinekitty/astronomy) for the chosen date and place, including the Moon's phase and brightness.
- Asteroids, dwarf planets and comets get their brightness from published JPL photometric parameters, so the planner only suggests what you can actually see. Anything fainter than the naked eye is drawn as a hollow marker.
- Distances and compass bearings on Earth use great-circle maths. Light-travel time uses the exact speed of light.
- "Both in frame" in Far Enough comes from the real separation of the two places and the camera's field of view.
- The day and night sides of Earth follow the real position of the Sun.
- Local weather and cloud cover come from Open-Meteo when they are available.

**Approximate**

- The 3D Solar System opens in **Visual Scale**, which compresses distances and enlarges planets so everything fits on screen; JWST's distance from Earth is enlarged with them so it clears Earth's globe. Switch to **True 1:1** for real distances and sizes.
- In Far Enough's deep-space views, planets are drawn larger than true scale so they stay visible, but distances stay to scale.
- JWST's halo orbit is drawn at the size NASA quotes (about 832,000 × 250,000 km, six months per loop), as a simple ellipse rather than its exact path.
- The Moon's angle beside Earth in Far Enough is arranged for a clear frame. Its distance and phase are real.
- Voyager 1's distance is a straight-line estimate from its 2026 position and speed.
- The planner's visibility limits are rounded values for daylight, twilight and night, not a full sky-brightness model.
- Observing from other worlds uses UTC and simplified site geometry.

## Run locally

You need Node.js 22.12 or later and [Bun](https://bun.sh/).

```bash
bun install --frozen-lockfile
bun run dev
```

Then open `http://localhost:3000`.

| Command | What it does |
| --- | --- |
| `bun run lint` | Type-check the project |
| `bun run test` | Run the tests |
| `bun run build` | Build the site into `dist/` |
| `bun run preview` | Serve the built site |

`npm install` and `npm run <command>` work too.

Add `?debug=1` to the URL to show the Solar System's scene diagnostics, a developer check that compares computed and drawn positions.

The place search uses a public Photon server. For a site with regular traffic, set `VITE_PHOTON_URL` to your own CORS-enabled Photon server before building (see `.env.example`).

## Project layout

```
src/
  App.tsx        Main app: views, controls and time
  components/    Solar System viewport, planner, atlas, search and other panels
  lib/           Astronomy, orbits, map tiles, rendering and data
  assets/        Constellation and zodiac artwork
public/          Icons, planet textures and third-party licences
tests/           Regression tests (Node test runner)
docs/images/     Screenshots used in this README
```

## Deploy

The site is a static Vite build hosted on Cloudflare Pages:

1. Build command: `bun run build`
2. Build output directory: `dist`

## Data sources and credits

- **Astronomy**: [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT).
- **Zodiac constellation figures and star positions**: adapted from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn, under the [BSD 3-Clause licence](public/licenses/d3-celestial.txt).
- **Maps**: street maps from [OpenStreetMap](https://www.openstreetmap.org/copyright) and Esri, satellite imagery and labels from Esri, contours from OpenTopoMap, and night lights from NASA GIBS.
- **Place search**: [Photon](https://github.com/komoot/photon), using OpenStreetMap data. Built-in places and typed coordinates still work when the search is down.
- **Weather**: [Open-Meteo](https://open-meteo.com/).
- **3D rendering**: [three.js](https://threejs.org/).

Location access is optional. When map, search or weather data is requested, the chosen coordinates are sent to that provider.

## Known limitations

- Some rural areas have no high-zoom satellite or detailed street tiles. The map then falls back to a lower zoom or switches back to satellite.
- If map tiles can't be loaded (offline, or blocked by a network), the globe uses a built-in Earth image, so postcards still export.
- Earth weather and rise and set times are only available for observers on Earth.

## License

The code is licensed under the [MIT License](LICENSE). The zodiac figures adapted from d3-celestial keep their [BSD 3-Clause licence](public/licenses/d3-celestial.txt), and map tiles, imagery and data remain under their providers' terms.
