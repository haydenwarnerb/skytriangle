# SkyTriangle

Point your phone at the sky and see a triangle where each plane should be, using public ADS-B data.

![SkyTriangle showing triangles, plane details and align mode](docs/preview.jpg)

*Screenshots use a simulated sky and made-up traffic.*

- **Triangles** mark each plane in view, with its callsign, type and distance. Orange means within 3 nautical miles.
- **Arrows** at the edge of the screen show which way to turn for planes out of view.
- **Tap a triangle** for altitude, speed and where to look.
- **Align** lets you drag the triangles onto a plane you can see, which corrects compass error.
- **Demo planes** in Settings let you try it with no traffic or internet.

> SkyTriangle is for spotting planes from the ground. Some aircraft never appear, and positions can be
> late or wrong. Don't use it to avoid other aircraft.

## Get it on your phone

### Android

1. Upload this project to a GitHub repository on the `main` branch.
2. GitHub builds the app by itself. Follow along in the **Actions** tab.
3. On your phone, open the repository's **Releases** page and tap `skytriangle.apk`.
4. Android will ask you to allow installs from your browser. Allow it, then install.

If the last build step fails with a permission error, open **Settings > Actions > General** in the
repository and set **Workflow permissions** to **Read and write**.

### iPhone

Apple doesn't allow installing an app from a download link, so pick one:

- **Quickest:** install [Expo Go](https://expo.dev/go) from the App Store. On a computer with
  [Node.js](https://nodejs.org) 22.13 or newer, run the commands below, then scan the QR code with your
  iPhone camera. The phone and computer need to be on the same Wi-Fi.

  ```bash
  npm install
  npx expo start
  ```

- **Its own app icon:** on a Mac with Xcode, plug in the iPhone and run
  `npx expo run:ios --device --configuration Release`.

## Get accurate triangles

1. Stand outside, away from cars and metal railings. They bend the compass.
2. Wave the phone in a figure 8 if the app says the compass is off.
3. Find a plane you can see, tap **Align**, and drag until its triangle sits on it.
4. If planes match in the middle of the screen but not near the edges, change **Camera view angle** in
   Settings. The app can't read the exact angle from the phone, so it starts at a typical 69°.

The compass is the largest source of error, often several degrees. One degree is about 100 feet at one
nautical mile.

## How it works

```
live feed ──> predict where each plane is now ──┐
GPS ────────> direction from you to the plane ──┼──> point on the camera picture ──> triangle
sensors ────> which way the phone points ───────┘
```

| Folder | What's inside |
| --- | --- |
| `src/core` | The math: positions, prediction, phone orientation, screen placement. No phone code, so it can be reused on smart glasses. |
| `src/traffic` | Downloads live traffic, and makes the demo planes. |
| `src/hooks` | Connects GPS, sensors, traffic and saved settings to the screens. |
| `src/components` | Everything you see. |
| `__tests__` | Tests for the math and the traffic feed. |

A few details worth knowing:

- Traffic refreshes every 4 seconds. In between, each plane moves along its last known track and climb.
- Raw motion sensors are combined in `src/core/orientation.ts`, because iPhone and Android report
  motion in different ways.
- True north comes from the World Magnetic Model, which works offline.

## Develop

```bash
npm install
npx expo start      # run on a phone or simulator
npm test
npm run typecheck
```

## Data and privacy

Live positions come from [adsb.lol](https://adsb.lol) (data under the
[ODbL](https://opendatacommons.org/licenses/odbl/) license), with [adsb.fi](https://adsb.fi) as a backup.
They receive your location rounded to about 1 km. The camera picture never leaves the phone.

**Before you sell or publish this app:** adsb.fi allows personal, non-commercial use only, so remove it
from `src/traffic/feed.ts` or get permission. adsb.lol says it will need an API key in the future. The
automatic build also signs the app with a test key, which app stores don't accept.
