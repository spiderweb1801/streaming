# ingest

Receives a live video stream from the broadcaster's browser and converts it to HLS using FFmpeg.

## How it works

1. The broadcaster page (`public/index.html`) opens the camera with `getUserMedia` and records it with `MediaRecorder` as webm, in 1-second chunks.
2. Chunks are sent over a WebSocket to `/ingest?key=<STREAM_KEY>`.
3. The server pipes the chunks into an FFmpeg process, which encodes H.264 video and AAC audio and writes an HLS playlist (`stream.m3u8`) and segments (`seg_<epoch>.ts`) to `HLS_DIR`.
4. When the broadcaster disconnects, FFmpeg is stopped. The next broadcast clears the old files and starts fresh.

Segment names are based on the current time, so they never repeat between broadcasts and browsers never replay stale cached segments.

## Endpoints

| Path | Description |
|---|---|
| `GET /` | Broadcaster page |
| `GET /healthz` | Health check, returns `ok` |
| `WS /ingest?key=...` | Stream upload |

WebSocket close codes:

| Code | Meaning |
|---|---|
| `4401` | Wrong stream key |
| `4409` | Someone is already live |
| `1011` | FFmpeg stopped unexpectedly |

## Configuration

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8080` | Listen port |
| `STREAM_KEY` | `changeme` | Key the broadcaster must provide |
| `HLS_DIR` | `./hls` (`/data/hls` in the image) | Output folder for HLS files |
| `SEGMENT_SECONDS` | `2` | Segment length in seconds |
| `PLAYLIST_SIZE` | `6` | Segments kept in the playlist |

Set a real `STREAM_KEY`. On Kubernetes, store it in a Secret.

## Run locally

Requires Node 18+ and `ffmpeg` installed.

```bash
npm install
STREAM_KEY=secret HLS_DIR=/tmp/hls npm start
```

Open http://localhost:8080, enter the key, and click **Go live**.

## Run with Docker

The image is based on `node:20-slim` with FFmpeg installed (about 950 MB), runs as a non-root user, and writes to `/data/hls`. Mount a volume there so the delivery service can read the files.

```bash
docker build -t live-ingest:local .
docker run -d --name ingest -p 8080:8080 -e STREAM_KEY=secret -v hls:/data/hls live-ingest:local
```

## Tests

`test/smoke.js` is an end-to-end smoke test. It expects ingest and delivery to be running, then:

1. Checks both `/healthz` endpoints.
2. Confirms a wrong stream key is rejected (code `4401`).
3. Streams a synthetic test video (generated with FFmpeg) into ingest.
4. Verifies that delivery serves a valid playlist and a segment.

```bash
# with both services running and the same HLS_DIR
STREAM_KEY=secret npm test
```

Optional variables: `INGEST_URL` (default `http://localhost:8080`) and `DELIVERY_URL` (default `http://localhost:8081`).

## Notes

- Only one broadcaster can be live at a time, so run a single replica.
- Use Chrome or Firefox to broadcast. Camera access needs `localhost` or HTTPS.
- Behind a load balancer, make sure WebSocket connections are allowed and the idle timeout is long enough for a live stream.
