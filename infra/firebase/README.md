# STAR NET - instant sync (Cloud Functions)

Wakes the team's other phones with a push when one phone moves a round (`starnet/{space}/link/{member}`).
The Functions run in the team's own Firebase project. Nothing here is deployed by CI.

## Deploy (from your laptop, once per change)

1. Firebase console → the project → Upgrade to **Blaze** (pay as you go). Functions need it.
2. In a terminal, in this folder:

   ```bash
   cd infra/firebase
   npm i -g firebase-tools
   firebase login
   firebase use <your-project-id>
   cd functions && npm install && npm test && cd ..
   firebase deploy --only functions
   ```

3. Check the function is listed as `notifyTeamOnRound` in the console.

## Tests

`cd infra/firebase/functions && npm test` runs the pure part (who gets the push, dead tokens).

## Not yet

- The phones don't store their FCM token yet (`members/{uid}.fcm`). The app side comes next.
- Waking a fully closed app on Android needs a native handler; it is built and tested on a phone after the token part.
