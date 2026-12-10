Connect DesktopHub to Google Calendar (one time, about 5 minutes)
==================================================================

Google requires every app that reads a calendar to have its own "OAuth client".
You create one in your own Google account. It is free and only your app uses it.

1. Open https://console.cloud.google.com/ and sign in with the Google account
   whose calendar you want on the desktop.

2. Top bar -> project picker -> NEW PROJECT. Name it "DesktopHub" -> Create.
   Make sure the new project is selected.

3. Turn on the API:
   Menu -> APIs & Services -> Library -> search "Google Calendar API" -> Enable.

4. Consent screen:
   APIs & Services -> OAuth consent screen (may be called "Google Auth Platform").
   - App name: DesktopHub, support email: your email.
   - Audience / User type: External.
   - Test users: add YOUR OWN Google address.
   Save. (Leaving it in "Testing" is fine for personal use.)

5. Create the client:
   APIs & Services -> Credentials -> + CREATE CREDENTIALS -> OAuth client ID.
   - Application type: Desktop app
   - Name: DesktopHub
   Create. Copy the "Client ID" and "Client secret".

6. Right-click the DesktopHub tray icon -> Edit config... and fill in:
     "googleClientId": "....apps.googleusercontent.com",
     "googleClientSecret": "...."
   Save the file, then tray icon -> Reload.

7. On the desktop, click "Connect Google Calendar" in the calendar panel.
   Your browser opens Google's sign-in page. Choose your account and allow access.
   (Google shows "Google hasn't verified this app" because it's your own private app:
   click Continue.)

Notes
- While the consent screen is in "Testing", Google expires the sign-in after 7 days and
  you click Connect again. To avoid that, on the OAuth consent screen click
  "Publish app" (no review is needed for personal use with these scopes).
- Your sign-in is stored encrypted for your Windows account only, in
  %LOCALAPPDATA%\DesktopHub\google.dat. "Disconnect" in the calendar panel removes it
  and revokes access.
- Do this again on your other PC, or copy the two config values there.
