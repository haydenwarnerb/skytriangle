# SkyTriangle

Point your phone at the sky and see a triangle where each plane should be, using public ADS-B data.

![SkyTriangle showing triangles, the plane list and plane details](docs/preview.jpg)

*Screenshots use a simulated sky and made-up traffic.*

- **Triangles** mark each plane in view, with its callsign, type, distance and speed in knots.
- **Arrows** at the edge of the screen show which way to turn for planes out of view.
- **Planes** lists every plane found, nearest first. Choose one for its altitude, speed and where to look.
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

Apple doesn't allow installing an app from a download link, so on iPhone it runs inside Expo Go, a free
app from the App Store. Set it up once:

1. Create a free account at [expo.dev](https://expo.dev/signup).
2. Create an access token at [expo.dev/settings/access-tokens](https://expo.dev/settings/access-tokens).
3. In this repository, open **Settings > Secrets and variables > Actions**, add a secret named
   `EXPO_TOKEN`, and paste the token as its value.
4. In the **Actions** tab, run **iPhone app (Expo Go)**. When it finishes, its summary shows a QR code.
5. On your iPhone, install [Expo Go](https://expo.dev/go), sign in to the same account, and scan the code
   with the Camera app.

Every change to `main` publishes a new version, and the same QR code opens it. If you copied this
project to your own Expo account, first remove `owner`, `updates` and `extra` from `app.json` and run
`npx eas-cli init`. Expo Go supports only the newest Expo release, so the
project needs an update when a new one comes out.

To get its own app icon, plug the iPhone into a Mac with Xcode and run
`npx expo run:ios --device --configuration Release`.

## Get accurate triangles

1. Stand outside, away from cars and metal railings. They bend the compass.
2. Wave the phone in a figure 8 if the app says the compass is off.
3. Find a plane you can see, tap **Align**, and drag until its triangle sits on it.
4. If planes match in the middle of the screen but not near the edges, change **Camera view angle** in
   Settings. The app can't read the exact angle from the phone, so it starts at a typical 69°.

The compass is the largest source of error, often several degrees. One degree is about 100 feet at one
nautical mile.

## Use it in a car

For passengers only. Car mode starts by itself above about 6 mph and stays on at red lights.

1. Keep **Precise Location** on for the app (or for Expo Go) in your phone's location settings.
2. Hold the phone where it can see the sky through a window.
3. If the app says it is finding direction, wait for the car to turn or change speed, or tap **Align** and
   drag a triangle onto a plane you can see. A long straight road gives it nothing to work with, so align there.

Car mode ignores the compass, because a car's metal bends it and can even turn it backwards. The
gyroscope follows every turn, and GPS corrects it: how the car really sped up, slowed down and turned over
the last minute is compared with what the phone felt. That finds the right direction even when the app
starts out facing the wrong way.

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
- Triangles never jump. Corrections and new reports are eased in over about a second.
- Your own position also moves forward between GPS readings, which come about once a second.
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
