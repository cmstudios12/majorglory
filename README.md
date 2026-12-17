# Ticket Studio Gate Scanner

Standalone installable mobile web app for the existing Ticket Studio Supabase project. No npm install or build is required.

## Start using
1. Extract the ZIP and deploy the contents of this folder to any static HTTPS host. Keep the directory structure intact.
2. Open the hosted URL on your phone. Sign in with your existing Ticket Studio account.
3. Choose your event, allow rear-camera access, and scan the ticket. The app shows a server-confirmed approve or decline result. Move the previous ticket away and tap **Next ticket**.
4. In Settings, test the approval and decline sounds and enable/disable vibration. Make sure media volume is audible.
5. Optional: use your browser's **Add to Home Screen** or **Install app** action. iOS: Safari > Share > Add to Home Screen. Android: Chrome > menu > Install app/Add to Home screen.

For local desktop testing, run `python -m http.server 8080` in the extracted directory, then open http://localhost:8080. Camera access requires a secure context (HTTPS or localhost). Opening index.html directly from the filesystem is not supported. A phone accessing an ordinary HTTP LAN IP may not get camera or service-worker access.

## Backend
This scanner is configured with the project's public Supabase publishable key. No service-role key is included or required. It uses existing Supabase Auth, owner-only row-level security and the atomic `ticket_studio_gate_scan` RPC; no new migrations are required for the existing Ticket Studio backend. Event selection is mandatory. Internet is required for admission; a timeout does not mean a ticket is valid. If uncertain, verify status before admitting. An unconfirmed network request may have already reached the server. No private ticket records or credentials are cached by the service worker.

The scanner accepts actual Ticket Studio QR codes and serials. Camera frames and uploaded photos are decoded locally on the device. The app includes original approval/decline WAV tones, SVG interface icons, an install manifest and local vendored libraries. Camera permissions, flashlight, sound, haptics and installation depend on the device/browser. No native APK is included.

## Source
- index.html — mobile app layout and inline SVG icons
- styles.css — responsive, accessible app design
- app.js — authentication, events, camera, QR reading, gate verification and feedback
- core.js — pure result classification and event counts
- sw.js / manifest.webmanifest — installable app shell
- assets — app icons and original audio
- vendor — Supabase client and jsQR, with upstream license files
