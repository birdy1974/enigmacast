# EnigmaCast

EnigmaCast is a LAN-oriented bridge between a phone/source and an Enigma2 receiver. It includes browser-screen and RTMP mirror ingest, FFmpeg H.264/AAC MPEG-TS output, a stable live URL for bouquets, OpenWebif connection/zap actions, phone pairing QR, an always-visible collapsible menu, and a Docker Compose deployment with PostgreSQL.

## GitHub Docker image and Compose deployment

GitHub Actions builds the Linux/AMD64 Docker image from this repository and publishes it to GitHub Container Registry (GHCR) on branch pushes and version tags. Pull requests run a build check without publishing. Branch pushes receive a branch-named tag and `main` publishes `latest`.

After the first successful workflow run, open the `enigmacast` container package under the repository’s **Packages** tab and set package visibility to **Public** if the NAS should pull without `docker login ghcr.io`. For a private package, authenticate Docker on the NAS with a GitHub account that has package read access.

The checked-in `.env.example` selects the image built by this feature branch. On the NAS:

```sh
cp .env.example .env
# Edit .env: set a strong POSTGRES_PASSWORD and BRIDGE_PUBLIC_URL.
# BRIDGE_PUBLIC_URL should be the NAS LAN origin, e.g. http://192.168.1.50:3333
docker compose pull app
docker compose up -d
```

After changes are merged to `main`, you can change `ENIGMACAST_IMAGE` in `.env` to `ghcr.io/birdy1974/enigmacast:latest`. To build directly from a checkout rather than pull from GHCR, use `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.

Then visit `http://<nas-lan-ip>:3333`. Compose waits for PostgreSQL, initializes the settings table, and starts the app. The database and uploaded media use named Docker volumes and survive container recreation. The app serves HTTP on host TCP 3333, and the optional Android RTMP listener uses host TCP 1935. Check status and logs with:

```sh
docker compose ps
docker compose logs -f app
```

**If the app restarts with `EADDRNOTAVAIL` while trying to bind the NAS IP on port 3333:** the app must bind to `0.0.0.0` inside its container. `HOSTNAME` is forced to `0.0.0.0` by the entrypoint; put the NAS-facing URL in `BRIDGE_PUBLIC_URL`, not `HOSTNAME`. Pull and recreate the app with `docker compose pull app && docker compose up -d --force-recreate app`.

To stop without deleting saved data, run `docker compose down`. To remove all data as well, run `docker compose down -v` (destructive).

### Optional Synology Intel VAAPI acceleration

The default CPU H.264 path works without NAS hardware access. On a DS918+ with `/dev/dri/renderD128` exposed, check its numeric group (`stat -c %g /dev/dri/renderD128`), set `VIDEO_GID` in `.env` to that value, then start with `docker compose -f docker-compose.yml -f docker-compose.vaapi.yml up -d`. This enables FFmpeg's `h264_vaapi` path for mirror and library transcodes. Verify the device/encoder is available in the container before selecting it; if startup/encoding fails, remove the overlay and run `docker compose up -d`. Actual Synology driver and playback compatibility depend on DSM/kernel setup and have not been hardware-tested here.

### Configuration

Open **Configuration** in the app navigation to set the bridge URL, device label, default playback mode, audio codec, and audio bitrate. Settings are stored in PostgreSQL. The phone-pairing QR opens:

```text
<bridge-base-url>/broadcast?channel=phone-live
```

The QR contains no receiver passwords. The receiver’s eventual bouquet stream URL is separate from this phone-pairing URL. On a home installation, set `BRIDGE_PUBLIC_URL` to the NAS/server LAN origin so QR codes and links are reachable from your phone and receiver.

### Environment variables

- `ENIGMACAST_IMAGE`: GHCR image to run. Defaults to this feature branch tag in `.env.example`; use `ghcr.io/birdy1974/enigmacast:latest` after merge to `main`, or select a `sha-…` tag for a pinned deployment.
- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`: database credentials. Use a strong alphanumeric password; these values are interpolated into `DATABASE_URL` by Compose.
- `APP_PORT`: host-side HTTP port (default `3333`).
- `RTMP_PUBLIC_PORT`: public LAN RTMP ingest port (default `1935`); map it to container port 1935 and keep it LAN-only.
- `BRIDGE_PUBLIC_URL`: externally reachable bridge origin for LAN clients. Use only an `http(s)://host[:port]` origin.
- `FFMPEG_HARDWARE_ACCELERATION`: leave unset for CPU `libx264`; set to `vaapi` only with the optional VAAPI Compose overlay and working `/dev/dri` access.

### RTMP logs in Portainer

In Portainer, open **Containers → enigmacast app container → Logs** (or the stack's app container logs). Filter/search for `[EnigmaCast]`. RTMP sessions now emit structured events for FFmpeg startup and arguments, process spawn/exit, verbose FFmpeg stderr, waiting-for-publisher intervals, first MPEG-TS output, and periodic output progress. FFmpeg diagnostics are mirrored to the container log so they remain available even after the in-app session history expires. The generated RTMP stream key is redacted from logged arguments and FFmpeg messages. Never share a publish URL or stream key.

A normal RTMP sequence includes `session_started`, `ffmpeg_process_spawned`, FFmpeg connection messages, then `mpegts_output_started`. If it stays at `waiting_for_rtmp_publish`, the listener hasn't produced stream output; if `ffmpeg_process_exit` appears first, inspect the preceding `ffmpeg_stderr` lines for the specific failure. The armed RTMP listener now waits up to five minutes for a publisher before automatic shutdown.

## Local development

```sh
npm install
npm run dev
```

The local dev server listens on `http://localhost:3333`. For settings persistence locally, start a PostgreSQL instance and set `DATABASE_URL`, then run `npm run db:push`. Without a database, the stage and QR preview still work, but the Configuration page reports that persistence is offline.

## Current implementation boundary

The Library can upload video files (MP4, M4V, MKV, WebM, MOV, TS, M2TS, AVI; 300 MB max) to the persistent app-storage volume, inspect video/audio tracks with FFprobe/FFmpeg, and transcode uploaded files or public direct HTTP(S) sources to receiver-friendly H.264/AAC MPEG-TS. The upload stream is written to disk incrementally rather than buffered in app memory. Direct remote URLs are limited to public IP hosts; localhost, private, and link-local sources are blocked. Bouquet studio can add saved library items, add/remove channels, and export Enigma2 `.tv` and `bouquets.tv` snippets. Receivers can save LAN profiles, test OpenWebif `/web/about`, and request a zap to the live mirror. Activity records these actions. Library metadata, bouquets, and receiver profiles are browser-local; uploaded media bytes persist in the Docker `app_storage` volume. Receiver passwords are entered only for a request and are not stored. Configuration settings are server-persisted in PostgreSQL.

The responsive EnigmaCast dashboard is fully styled from the app’s local stylesheet (no external font/CDN dependency) and is designed for Android Brave as the LAN control surface. Brave can configure the bridge, arm RTMP, and monitor stats; Android browsers generally cannot capture the complete device screen/internal audio themselves, so use a compatible Android RTMP screen-publishing app for game/audio capture. The phone mirror path accepts browser MediaRecorder chunks or an Android RTMP publishing app; FFmpeg emits a continuous H.264/AAC MPEG-TS stream at the stable `/api/mirror/live` bouquet URL. A live source is required before tuning on the receiver. Media uploads are capped at 300 MB; app container storage must be monitored and backed up. Server-side library metadata/bouquet/receiver persistence, current-service/bouquet reload, and automatic bouquet installation are not implemented. Capture limits still apply: mobile browser screen/audio capture varies by OS/browser, Android internal audio permissions vary, and DRM-protected playback may be black or silent.

## Checks

```sh
npm run typecheck
npm run build
```
