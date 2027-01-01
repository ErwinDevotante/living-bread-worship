# Living Bread Worship

Chords, setlists and backing tracks for the worship team of Jesus the Living Bread Church.

## Why it stays free

| Part | Where it runs | When a limit is reached |
|---|---|---|
| Splitting songs into parts | On the device of whoever splits it | No limit |
| App and band storage | Cloudflare Workers Free, with Workers KV (1 GB, about 50 to 60 songs) | It pauses. Nothing is charged |
| Sign-in, setlists, messages | Firebase Spark plan | It pauses. Nothing is charged |

Neither account needs a payment card. To keep it that way, stay on **Workers Free** and **Firebase Spark**, and don't upgrade either one. The companies can change their free plans, but they can't bill an account that has no card.

## Try it on your computer

Needs Node 22 or later. The first build downloads the splitting and listening models, about 700 MB, and keeps them in `.model`. Set `SKIP_DOWNLOADS=1` to build with only what's already there.

```
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Open http://localhost:8787. Without Firebase, everything is saved in your browser, with a demo song to try.

## Put it online

**1. Firebase**
1. Create a project at https://console.firebase.google.com and stay on the Spark plan. Add a Web app.
2. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `FIREBASE_CONFIG` in `wrangler.jsonc`.
3. Under Authentication, turn on Google and Email/Password.
4. Under Firestore Database, create a database in production mode.
5. Publish the security rules:
   ```
   npx firebase-tools login
   npm run deploy:rules -- --project YOUR_PROJECT_ID
   ```

**2. Cloudflare**
1. In `wrangler.jsonc`, list the emails of people who may share backing tracks in `ALLOWED_EMAILS`. Everyone else can still use the app and keep tracks on their own device.
2. Connect this repository under Workers & Pages, with the deploy command `npx wrangler deploy`. Every push publishes the app again. Or, from your computer, run `npx wrangler login` and then `npm run deploy`.
3. In Firebase, under Authentication, Settings, Authorized domains, add your `workers.dev` address.

The build log ends with the splitting models it included. If one couldn't be downloaded, the app offers the others. Run the build again to retry.

## Splitting songs

| Choice | Model | Needs |
|---|---|---|
| Best sound, six parts | BS-RoFormer SW | Chrome or Edge on a computer with a graphics chip |
| Six parts | HTDemucs 6s | Any computer, slower without a graphics chip |
| Quick, four parts | HTDemucs | Any computer. The lightest |

Models are part of the published site, so splitting doesn't depend on other websites. They download once per device. To change one, edit `MODELS` in `build.mjs`. Files over 25 MB are cut into pieces, because that's Cloudflare's limit.

## Click and lyric timing

After a split, the app finds the beat from the drums. If the tempo drifts, the click follows it beat by beat. It then listens to the vocals and matches them to the words in your chart, so the chart scrolls with the singing. Add the words before splitting for the best result.

For older tracks, or when a match is off, open **Timing** on the song: detect again, tap the beat, or tap each line as it's sung.

## Adding songs

Press **Add**, then search Google, paste a chart, open a PDF or type it. Text copied from a website is tidied up: menus, ads and tablature are left out, headings and chords are lined up, and the title, artist, key, capo and tempo are filled in. You can see what was left out and put it back. The rules are in `src/app/paste.js`.

From a setlist, **New song** saves the song to your library and to that setlist. On Android, once the app is installed, you can also share text to it from the browser.

## Using it without internet

The app itself is kept on the device after the first visit. For a setlist, press **Save offline** and choose words and chords, or the backing tracks too. Saved setlists follow changes by themselves when there's a connection. Changes made while offline are sent later. Splitting, web search and leading the band live need a connection.

## Words on a screen

In a setlist's menu, **Show the words on a screen** opens a full-screen page for a projector or TV. It follows whoever is leading, or use the arrow keys. B blanks the screen. The green background is for livestream software that removes green. Showing copyrighted words to a congregation usually needs a licence, such as CCLI.

## Writing charts

Chords above words and ChordPro both work. Put section names in brackets, like `[Chorus]`. Lines starting with `@drums:`, `@bass:`, `@guitar:`, `@piano:` or `@others:` only show for that part.

## Privacy

Audio addresses contain a random ID and are only stored where band members can read them. Anyone given the exact address can open that file, including someone who has left the band. Charts and setlists stay private until you publish them.

## Tests

```
npm test             # music logic, sound maths and the Worker
npm run test:rules   # Firestore rules, needs Java
```

## Third-party work

HTDemucs by Meta, ONNX Runtime Web, Signalsmith Stretch, LAME (through wasm-media-encoders), Preact, PDF.js, Firebase JS SDK, jose, Transformers.js, Whisper by OpenAI, qrcode-generator, Red Hat Display and Red Hat Text. Each keeps its own licence. Meta publishes Demucs under MIT, and most exports of the model repeat that. The npm package used for the four-part model says the weights are for personal and research use. The BS-RoFormer SW weights are shared publicly without a stated licence. Check both before using the app commercially.
