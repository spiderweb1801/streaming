# delivery

Serves the viewer page and the HLS files produced by the [ingest](../ingest/README.md) service.

## How it works

- `GET /` returns the viewer page (`public/index.html`), which plays the stream with [hls.js](https://github.com/video-dev/hls.js) (native HLS on Safari).
- `GET /hls/stream.m3u8` and `GET /hls/seg_*.ts` are served straight from `HLS_DIR`.
- The playlist is sent with `Cache-Control: no-cache` so viewers always see the latest segments. Segments are cached for 30 seconds.
- If the stream is not live yet, the viewer page shows a message and retries every 3 seconds.

The delivery service never writes to `HLS_DIR`. It only reads what ingest produces, so it can be scaled to as many replicas as needed.

## Endpoints

| Path | Description |
|---|---|
| `GET /` | Viewer page |
| `GET /healthz` | Health check, returns `ok` |
| `GET /hls/*` | HLS playlist and segments |

## Configuration

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8081` | Listen port |
| `HLS_DIR` | `../ingest/hls` (`/data/hls` in the image) | Folder containing the HLS files |

`HLS_DIR` must point to the same folder that ingest writes to.

## Run locally

Requires Node 18+. Start ingest first (or at least use the same `HLS_DIR`).

```bash
npm install
HLS_DIR=/tmp/hls npm start
```

Open http://localhost:8081.

## Run with Docker

The image is based on `node:20-slim` (about 300 MB, no FFmpeg), runs as a non-root user, and reads from `/data/hls`. Mount the same volume that ingest writes to.

```bash
docker build -t live-delivery:local .
docker run -d --name delivery -p 8081:8081 -v hls:/data/hls live-delivery:local
```

## Notes

- Expect 6 to 10 seconds of latency between the camera and the viewer (standard HLS).
- On Kubernetes, `HLS_DIR` is a shared volume (EFS) mounted in both the ingest and delivery pods. The delivery Deployment can be scaled with a HorizontalPodAutoscaler.
- For larger audiences, segments can be moved to S3 and served through CloudFront instead of this service.
