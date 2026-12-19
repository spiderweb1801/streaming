# Minimal Live Streaming

A bare-minimum live streaming app built as two microservices, designed to be containerized and deployed on Kubernetes (EKS).

A broadcaster opens their camera in the browser, the video is sent to the **ingest** service, converted to HLS with FFmpeg, and served to viewers by the **delivery** service.

```
Broadcaster browser                                         Viewer browser
  camera + MediaRecorder                                      hls.js player
        |                                                          ^
        | WebSocket (webm chunks)                                  | HTTP (.m3u8 + .ts)
        v                                                          |
  +-----------+      writes       +-------------+     reads    +-----------+
  |  ingest   | ----------------> | HLS volume  | -----------> |  delivery |
  |  FFmpeg   |                   | /data/hls   |              |  Express  |
  +-----------+                   +-------------+              +-----------+
     :8080                      (shared folder)                    :8081
```

Decoding happens in the viewer's browser. The backend only encodes and packages the stream.

## Services

| Service | Port | Role | Docs |
|---|---|---|---|
| [ingest](ingest/README.md) | 8080 | Broadcaster page, receives the stream, runs FFmpeg to produce HLS | [ingest/README.md](ingest/README.md) |
| [delivery](delivery/README.md) | 8081 | Viewer page, serves the HLS playlist and segments | [delivery/README.md](delivery/README.md) |

The two services share only a folder of HLS files (`HLS_DIR`). Locally this is a Docker volume; on EKS it will be a shared EFS volume.

## Repository layout

```
.
├── .github/workflows/ci.yml   # CI: runs both services and an end-to-end smoke test
├── ingest/
│   ├── Dockerfile
│   ├── server.js
│   ├── public/index.html      # broadcaster page
│   └── test/smoke.js          # end-to-end smoke test
└── delivery/
    ├── Dockerfile
    ├── server.js
    └── public/index.html      # viewer page
```

## Quick start with Docker

Requires Docker.

```bash
# build
docker build -t live-ingest:local ./ingest
docker build -t live-delivery:local ./delivery

# shared volume for the HLS files
docker volume create hls

# run
docker run -d --name ingest   -p 8080:8080 -e STREAM_KEY=secret -v hls:/data/hls live-ingest:local
docker run -d --name delivery -p 8081:8081 -v hls:/data/hls live-delivery:local
```

- Broadcaster: http://localhost:8080 (enter the stream key, click **Go live**)
- Viewer: http://localhost:8081 (video appears after about 6 to 10 seconds)

Clean up:

```bash
docker rm -f ingest delivery
docker volume rm hls
```

On Windows Git Bash, if the `-v` path gets mangled, prefix the commands with `MSYS_NO_PATHCONV=1`.

## Quick start without Docker

Requires Node 18+ and `ffmpeg` on your PATH.

```bash
export HLS_DIR=/tmp/hls STREAM_KEY=secret
(cd ingest   && npm install && npm start) &
(cd delivery && npm install && npm start) &
```

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests. It installs FFmpeg, starts both services, and runs a smoke test that streams a synthetic test video into ingest and verifies that delivery serves a valid playlist and segment. See [ingest/README.md](ingest/README.md#tests).

## Configuration

| Variable | Service | Default | Purpose |
|---|---|---|---|
| `STREAM_KEY` | ingest | `changeme` | Password the broadcaster must provide |
| `HLS_DIR` | both | `/data/hls` in images | Folder where HLS files are written and read |
| `PORT` | both | `8080` / `8081` | Listen port |
| `SEGMENT_SECONDS` | ingest | `2` | HLS segment length |
| `PLAYLIST_SIZE` | ingest | `6` | Number of segments kept in the playlist |

## Limitations

- One broadcaster at a time, so ingest must run as a single replica.
- Typical latency is 6 to 10 seconds (standard HLS).
- Broadcasting needs Chrome or Firefox (Safari cannot record webm).
- Browsers only allow camera access on `localhost` or HTTPS.
- The stream key is a single shared secret, not a full authentication system.

## Roadmap

- Push images to Amazon ECR from GitHub Actions
- Kubernetes manifests for EKS: Deployments, Services, Ingress (ALB), ConfigMap, Secret, shared EFS volume, HPA for delivery
- Optional: serve segments from S3 and CloudFront for scale
