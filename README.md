# Parallax Pulse

Parallax Pulse is an interactive planetarium with a 3D Solar System, an observation planner, and a celestial atlas.

## Far Enough

Open **Universe** or go directly to `/?view=scale`. Choose an origin and a destination on Earth or in the Solar System. Hold to pull the camera back from street level. Once both places are in view, make a postcard from the frame.

---

## How to Run

Use Node.js 22.12 or later and Bun to install the versions in `bun.lock`.

```bash
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000`. Run `bun run lint` and `bun run test` to verify changes. Run `bun run build` and `bun run preview` to check the production bundle.

You can also install with `npm install` and run the same scripts with `npm run`.

---

## What Is Real vs. Approximate

### Real
- **Ground distances & bearings**: Exact Haversine great-circle distance ($R_E = 6371.0088\text{ km}$), chord length, and initial compass bearing.
- **Light-travel delay**: Exact vacuum speed of light ($c = 299,792.458\text{ km/s}$).
- **Optical framing ("Both in frame")**: Camera altitude is derived from real separation and a $46^\circ$ vertical field of view (`TAN_HALF_FOV`), not arbitrary animation stops.
- **Earth day/night terminator**: Shaded from the live UTC subsolar declination and longitude.
- **Planetary positions & elliptical orbits**: Earth, Mercury, Venus, Mars, Jupiter, Saturn, Uranus, and Neptune are solved for today's UTC date using J2000 osculating orbital elements (Kepler's equation, 8 Newton-Raphson iterations).
- **Lunar distance & phase**: Computed for today from low-precision lunar ephemeris (~363,000–406,000 km and illuminated percentage).
- **Local time & weather**: Live readings from Open-Meteo (falls back to approximate longitude solar time if offline).

### Approximate / Stylized
- **Planetary disk sizes in deep space**: Orbital distances remain true to scale, while planetary radii have a minimum pixel floor (`3.5–13 px`) so worlds remain visible against millions of kilometres of space. This is explicitly noted in the UI and on deep-space postcards.
- **Moon visual orbital angle**: Distance and illuminated phase are live; the Moon's screen angle relative to Earth is stylized for clear framing.
- **Voyager 1 distance**: Receding linear approximation anchored to 2026 (~166+ AU, receding at ~17 km/s / 3.57 AU/yr).
- **Offline globe fallback**: When offline or before Esri `z=2` satellite mosaic tiles load, Earth uses a built-in simplified landmass raster.

---

## Data Sources & Attribution

- **Zodiac constellation figures** include all 13 constellations crossed by the ecliptic. The new figures and J2000 star positions are adapted from [d3-celestial by Olaf Frohn](https://github.com/ofrohn/d3-celestial), with the [BSD 3-Clause terms](public/licenses/d3-celestial.txt).
- **Map tiles** use OpenStreetMap for the location picker's street basemaps, Esri for imagery and hybrid labels, OpenTopoMap for contours, and NASA GIBS for night lights. The cosmic scale view also uses Esri World Street Map. [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
- **Place search and address lookup** use OpenStreetMap data. The built-in places and manual coordinates remain available when the search service is unavailable. [Photon](https://github.com/komoot/photon)
- **Weather** uses cloud cover for the selected UTC hour when covered by the forecast. Locations and dates outside that coverage display astronomical conditions. [Open-Meteo Forecast API](https://open-meteo.com/en/docs)
- **Location access** is optional. The selected Earth coordinates are sent to the map, geocoding, or weather providers when their data is requested.

---

## Known Limitations

- **High-zoom satellite & rural street coverage**: In some rural or forested areas, Esri Imagery lacks `z=19` tiles (handled automatically via blank-tile detection and parent-tile fallback) and Esri Street Map has sparse road detail (Auto mode detects low-detail center tiles and switches back to Satellite).
- **Photon availability** depends on the provider. For a deployment with regular traffic, set `VITE_PHOTON_URL` before building to use a dedicated CORS-enabled Photon instance.
- **Off-world observations** use UTC with approximate site geometry. Earth weather and terrestrial rise/set schedules are available for Earth stations.
- **Canvas postcard CORS**: If a strict network proxy strips CORS headers from Esri tiles, the globe cleanly falls back to the built-in archival Earth raster so postcard PNG export never fails.

---

## What We Would Build Next

1. **Dual-timestamp exposure**: Let the recipient open a tiny coordinate-only postcard link and strike a second exposure at their exact moment, composing a side-by-side diptych.
2. **Real acoustic light-delay ping**: Play a subtle two-pulse telegraph tone separated by the exact real light-travel delay (instantaneous across a city, noticeable across Earth–Moon at `1.28 s`).
3. **Date dial for remembered days**: Let you set the sky and planetary alignment back to a meaningful date (e.g., the day you met or moved apart) and stamp that date on the postcard.
