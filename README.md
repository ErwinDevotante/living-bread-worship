# Living Bread Music

Chords, setlists and backing tracks for the worship team of Jesus the Living Bread Church.

## Why it stays free

| Part | Where it runs | When a limit is reached |
|---|---|---|
| Splitting songs into parts | On the device of whoever splits it | No limit |
| App and band storage | Cloudflare Workers Free, with Workers KV (1 GB, about 50 to 60 songs) | It pauses. Nothing is charged |
| Sign-in, setlists, messages | Firebase Spark plan | It pauses. Nothing is charged |

Neither account needs a payment card. To keep it that way, stay on **Workers Free** and **Firebase Spark**, and don't upgrade either one. The companies can change their free plans, but they can't bill an account that has no card.

## Try it on your computer

Needs Node 22 or later. The first run downloads the splitting model, about 98 MB.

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
2. Run:
   ```
   npx wrangler login
   npm run deploy
   ```
3. In Firebase, under Authentication, Settings, Authorized domains, add your `workers.dev` address.

## Splitting songs

Use a laptop or desktop with Chrome or Edge. The model downloads once per device. Phones may run out of memory, but they play shared tracks fine.

To change the model later, edit `MODELS` in `src/app/split/worker.js`. It accepts HTDemucs models exported to ONNX.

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

HTDemucs by Meta, ONNX Runtime Web, Signalsmith Stretch, LAME (through wasm-media-encoders), Preact, PDF.js, Firebase JS SDK, jose, Bricolage Grotesque and Figtree. Each keeps its own licence. Meta publishes Demucs under MIT, and most exports of the model repeat that. The npm package used for the four-part model says the weights are for personal and research use. Check this before using the app commercially.
