// Ingest service: receives webm chunks over WebSocket, FFmpeg converts them to HLS.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const STREAM_KEY = process.env.STREAM_KEY || 'changeme';
const HLS_DIR = process.env.HLS_DIR || path.join(__dirname, 'hls');
const SEGMENT_SECONDS = process.env.SEGMENT_SECONDS || '2';
const PLAYLIST_SIZE = process.env.PLAYLIST_SIZE || '6';

fs.mkdirSync(HLS_DIR, { recursive: true });

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/healthz', (_req, res) => res.send('ok'));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ingest' });

let live = false;

function cleanHls() {
  for (const f of fs.readdirSync(HLS_DIR)) {
    if (f.endsWith('.ts') || f.endsWith('.m3u8')) fs.unlinkSync(path.join(HLS_DIR, f));
  }
}

function startFfmpeg() {
  const args = [
    '-loglevel', 'warning',
    '-i', 'pipe:0',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
    '-pix_fmt', 'yuv420p',
    '-force_key_frames', `expr:gte(t,n_forced*${SEGMENT_SECONDS})`,
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
    '-f', 'hls',
    '-hls_time', SEGMENT_SECONDS,
    '-hls_list_size', PLAYLIST_SIZE,
    '-hls_flags', 'delete_segments',
    '-hls_segment_filename', path.join(HLS_DIR, 'seg_%05d.ts'),
    '-pix_fmt', 'yuv420p',
    '-r', '30',                                   // NEW: force steady 30 fps
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
    '-af', 'aresample=async=1:first_pts=0',       // NEW: keep audio in sync
    '-f', 'hls',
    '-hls_flags', 'delete_segments',
    '-hls_start_number_source', 'epoch',          // NEW: unique segment names every broadcast
    path.join(HLS_DIR, 'stream.m3u8'),
  ];
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
  ff.stdin.on('error', () => {}); // ignore EPIPE when ffmpeg exits
  return ff;
}

wss.on('connection', (ws, req) => {
  const key = new URL(req.url, 'http://x').searchParams.get('key');
  if (key !== STREAM_KEY) return ws.close(4401, 'bad stream key');
  if (live) return ws.close(4409, 'someone is already live');

  live = true;
  cleanHls();
  console.log('Broadcaster connected, starting ffmpeg');
  const ff = startFfmpeg();

  ws.on('message', (chunk) => ff.stdin.write(chunk));
  ws.on('close', () => {
    console.log('Broadcaster disconnected');
    ff.stdin.end();
    live = false;
  });
  ff.on('exit', (code) => {
    console.log('ffmpeg exited', code);
    if (ws.readyState === ws.OPEN) ws.close(1011, 'ffmpeg stopped');
    live = false;
  });
});

server.listen(PORT, () => console.log(`Ingest listening on :${PORT}, HLS dir ${HLS_DIR}`));
