# Starship flight tracker

Follow SpaceX Starship in 3D while it flies, in a normal browser. Turn the camera round the ship, the booster and the
launch tower while the page shows the time, altitude, speed and pitch of the flight.

**Open it: https://josiahwilson.me/starship-tracker/** (phone or computer, no download, no account)

![Starship leaves Pad 2, with the flight data and the timeline on the screen](shots/tracker.jpg)

| Liftoff | Ascent |
| --- | --- |
| ![Smoke round the tower at liftoff](shots/liftoff.jpg) | ![The full stack climbs above the Gulf](shots/ascent.jpg) |
| **Space** | **From the pad** |
| ![The ship above the curved Earth after staging](shots/space.jpg) | ![The stack and the tower from the ground](shots/pad.jpg) |

A fan project. SpaceX has no part in it. SpaceX publishes no live telemetry, so parts of the flight are measured from
earlier webcasts and parts are estimated. The page names the source in use, and the table below lists them.

## Run it on your computer

You need Node.js 22 or later.

    git clone https://github.com/Aperturesurvivor/starship-tracker.git
    cd starship-tracker
    npm install
    npm run dev      # http://127.0.0.1:5231
    npm run build    # static site in dist/

Every mesh, material and the sky is generated in code with three.js. There are no model files. Photo files
add wear (`src/surfaces.jpg`) and the real ground colours (`src/ground/`). At run time the page asks Launch Library 2 for the liftoff time.

The scene is a true local map: x = east, y = up, z = south, in metres, origin on the Pad 2 mount. `src/frame.js` converts
latitude, longitude and height to scene coordinates, ready for flight tracking.

Controls: drag to orbit, scroll to zoom, right-drag to pan, keys 1 to 9 for the first nine views, H hides the interface.

## Where the flight data come from

Checks: `node tools/check-flight.mjs`.

The tracker joins these sources, and the page names the one in use:

| Part of the flight | Position and speed | Attitude |
| --- | --- | --- |
| Ascent | Flight 15 webcast readings, one per second, fitted to the Flight 16 event times | Pitch from the webcast attitude ball at T+0, 30, 64, 139 and 145; thrust direction after staging |
| Booster return | Flight 15 booster heights, path moved to end at the tower | Estimated |
| Orbit | 277 km, 30.5 degrees, phase fitted so that entry leads to the pad | Estimated: nose forward, tiles down |
| Entry and landing | Estimated from the published event times and the reported route | Estimated: 66 to 62 degree angle of attack, belly flop, flip |

"Read the webcast" (desktop) reads the clock, speed and altitude from a shared webcast window, inside the browser, and corrects
the clock, height and displayed speed. It does not correct the ground track or the attitude. It read 7 of 7 Flight 15 test pictures correctly.

The model assumes that each event occurs. It does not know about a changed or cancelled ship return.

- `src/flight/model.js`, `math.js`: position and attitude at any mission time, with no three.js.
- `src/flight/view.js`: places the vehicles, arms, exhaust and sun. The scene is a flat map within 60 km of the pad and follows the vehicle beyond that.
- `src/flight/earth.js`: curved Earth. `effects.js`: plumes and entry plasma. `ui.js`: interface. `live.js`: launch time. `webcast.js`: overlay reader.
- `src/flight/cloud.js`: exhaust cloud, deluge steam and landing haze. `cloud-field.js` fills a coarse 3D grid in a worker, and the shader adds the billows.
  The cloud is drawn at half size while the view moves. `vents.js`: vapour streams before launch.
- `src/flight/cold.js`: frost amount and tank level through the flight, cold vapour, falling ice, and the vapour collar near the speed of sound.
  The frost line follows the estimated propellant level. Pattern and colour were matched by eye to photos of fuelled vehicles.
- `src/boot.js`: small first file. It shows the flight data while the 3D code loads. The launch site is built only when a view needs it.
- `src/device.js`: picks the drawing level (0 desktop, 1 phone, 2 lightest), retries the WebGL context, and steps down one level after a crash or a lost context.
  The public build has no debug code. `npm run build:check` makes a test copy with `window.__app`, `?level=N` and `?debug`.
- `src/load.js`: the loading bar. It follows built parts and finished shaders.
- The moving picture changes its resolution to hold about 30 frames per second on phones (scale 1 to 3). `src/post.js` sharpens the picture, with limits that stop halos.
- `tools/bake-flight.mjs`, `tools/bake-land.mjs`: make the data files.

Data: flight-replay (github.com/egnaro9/flight-replay, MIT) for ascent readings and digit shapes, Launch Library 2 (The Space Devs), the SpaceX
mission timeline, Natural Earth coastlines (public domain).

Vehicles, lifts and crates on the pad are invented. They show in Inspect mode and until three hours before liftoff, then the pad is clear.

## Files

- `src/vehicle.js`: all geometry, in metres. Booster y = 0 is the outer nozzle exit plane, ship y = 0 is its aft skirt.
- `src/materials.js`: steel, heat tiles and parts shaders (ring welds, rivets, oil-canning, frost, hexagonal tiles).
- `src/sky.js`: atmospheric scattering, clouds, and the environment map the steel reflects.
- `src/pad.js`: Pad 2 tower, catch arms, fuel arm, launch mount, service bunker and flame trench.
- `src/complex.js`: tank farm, buildings, walls, Tower 1, Starhopper and scrub.
- `src/site.js`: concrete, tidal flats, scrub, beach, Gulf and the planar water reflection.
- `src/ground.js`: aerial and satellite photos of the real ground. `src/grass.js`: marsh grass near the camera. `src/lobes.js`: cell noise for the smoke.
- `src/shadows.js`: splits the sun between a sharp pad shadow map and a wide site map.
- `src/map-data.json`: OpenStreetMap outlines, made by `tools/bake-map.py` (ODbL, © OpenStreetMap contributors).
- `src/post.js`: ambient occlusion, still-frame supersampling, bloom and grading.

## Sources

Photo textures: Poly Haven (https://polyhaven.com, CC0): `dirt_aerial_02`, `coast_land_rocks_01`, `aerial_asphalt_01`, `dirty_concrete`.
They are packed as four grey squares in `src/surfaces.jpg`; `src/photo.js` unpacks them into one texture. If the file does not load, the surfaces stay generated.

Ground: aerial photos from the USGS National Map (NAIP), and Landsat and Blue Marble images from NASA. All are public domain.

The smoke, vapour, sky and ground were matched by eye to frames of Flight 16 from solved camera positions. No broadcast frame is part of this repository.

Dimensions: https://github.com/spacecraft-models/starship/blob/main/dimensions.md (V3 figures, compiled
October 2026; many are photo estimates). Appearance: Wikimedia Commons photos of Ship 20, Ship 39 and the V3 stack render.

Pad 2: tower footprint, trench outline, tank, wall and building positions come from OpenStreetMap. Tower height is 144.5 m.
Shapes were matched by eye to NASASpaceflight photos (https://www.nasaspaceflight.com/2026/05/spacex-starship-pad-first-launch/).

Estimates: deck height above the pad (17 m), trench depth (9 m), arm length (27 m) and truss layout, fuel arm truss, parts hidden
under the hoods, the pump skids in the tank farm, RVac pitch circle and clocking, engine plumbing and weathering.
Tower 1 reuses the Tower 2 mesh, and the Pad 1 mount is not modelled. Hull markings are not modelled.

## License

The code is under the MIT license (`LICENSE`). Some data files have their own terms:

- `src/map-data.json` is made from OpenStreetMap data, © OpenStreetMap contributors, under the
  [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
- `src/flight/ascent.json` and `src/flight/glyphs.json` are made from flight-replay (MIT). Its notice is in `THIRD_PARTY.md`.
- `src/surfaces.jpg` is made from Poly Haven textures (CC0). `src/flight/land*.png` are made from Natural Earth (public domain).
