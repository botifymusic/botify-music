# BOTIFY MUSIC

## 1. Firebase (console.firebase.google.com)
1. Create a project, add a **Web app**, and copy apiKey, authDomain, projectId and appId into `public/config.js`.
2. Authentication > Sign-in method: enable **Google**, **Email/Password** and **Phone**. Phone SMS may require the paid Blaze plan; add a test number for development.
3. Authentication > Settings > Authorized domains: add `localhost` and your deployed domain.
4. Create a **Firestore** database, paste `firestore.rules` into its Rules tab and Publish.

## 2. Music API
Get a free client ID at devportal.jamendo.com.

## 3. Run locally (Node 18+)
    npm i -g vercel
    echo "JAMENDO_CLIENT_ID=your_id" > .env.local
    vercel dev
Open http://localhost:3000.

## 4. Deploy
    vercel
    vercel env add JAMENDO_CLIENT_ID production
    vercel --prod
Then add the domain in Firebase (step 1.3).

## 5. Install on Android
Open the site in Chrome > menu > Install app (or Add to Home screen).

## Good to know
- Jamendo songs are Creative Commons licensed. Its free API is for non-commercial use; get a commercial licence before making money from the app.
- Commercial catalogues (major labels) need their own agreements and are not included.
- Uploads stay in the browser on one device (max 30 MB each); clearing site data deletes them.
- Background playback uses the Media Session API; aggressive battery savers can still stop it.
- Before launch: enable Firebase App Check and rate-limit /api/jamendo.
