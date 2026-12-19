// End-to-end smoke test: fake broadcaster -> ingest -> ffmpeg -> HLS -> delivery.
// Expects both services to be already running.
const { spawn } = require('child_process');
const WebSocket = require('ws');

const INGEST = process.env.INGEST_URL || 'http://localhost:8080';
const DELIVERY = process.env.DELIVERY_URL || 'http://localhost:8081';
const KEY = process.env.STREAM_KEY || 'secret';
const wsBase = INGEST.replace(/^http/, 'ws') + '/ingest';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => { console.error('FAIL:', msg); process.exit(1); };

async function checkHealth() {
  for (const [name, url] of [['ingest', INGEST], ['delivery', DELIVERY]]) {
    const res = await fetch(url + '/healthz');
    if (!res.ok) fail(`${name} /healthz returned ${res.status}`);
  }
  console.log('OK: both services healthy');
}

function checkBadKeyRejected() {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${wsBase}?key=wrong`);
    ws.on('close', (code) => {
      if (code !== 4401) fail(`bad key closed with ${code}, expected 4401`);
      console.log('OK: wrong stream key rejected');
      resolve();
    });
    ws.on('error', () => {});
  });
}

async function streamAndVerify() {
  const ws = new WebSocket(`${wsBase}?key=${KEY}`);
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

  // Synthetic webm (video test pattern + sine tone), same format a browser MediaRecorder sends.
  const gen = spawn('ffmpeg', [
    '-loglevel', 'error', '-re',
    '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440',
    '-c:v', 'libvpx', '-deadline', 'realtime', '-b:v', '1M',
    '-c:a', 'libopus', '-f', 'webm', 'pipe:1',
  ], { stdio: ['ignore', 'pipe', 'inherit'] });
  gen.stdout.on('data', (c) => ws.readyState === WebSocket.OPEN && ws.send(c));
  console.log('Streaming test video to ingest...');

  // Wait up to 40s for the playlist to show up on the DELIVERY service.
  let playlist = '';
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    const res = await fetch(DELIVERY + '/hls/stream.m3u8');
    if (res.ok) {
      playlist = await res.text();
      if (playlist.includes('.ts')) break;
    }
  }
  if (!playlist.startsWith('#EXTM3U')) fail('delivery did not serve a valid playlist');
  const seg = playlist.split('\n').find((l) => l.endsWith('.ts'));
  if (!seg) fail('playlist has no segments');
  console.log('OK: delivery serves playlist with segments');

  const segRes = await fetch(`${DELIVERY}/hls/${seg}`);
  const size = (await segRes.arrayBuffer()).byteLength;
  if (!segRes.ok || size < 1000) fail(`segment ${seg} bad (status ${segRes.status}, ${size} bytes)`);
  console.log(`OK: segment ${seg} fetched (${size} bytes)`);

  gen.kill();
  ws.close();
}

(async () => {
  await checkHealth();
  await checkBadKeyRejected();
  await streamAndVerify();
  console.log('SMOKE TEST PASSED');
  process.exit(0);
})().catch((e) => fail(e.message));
