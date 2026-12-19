// Delivery service: serves the viewer page and the HLS files written by ingest.
const path = require('path');
const express = require('express');

const PORT = process.env.PORT || 8081;
const HLS_DIR = process.env.HLS_DIR || path.join(__dirname, '..', 'ingest', 'hls');

const app = express();
app.get('/healthz', (_req, res) => res.send('ok'));

app.use('/hls', express.static(HLS_DIR, {
  setHeaders(res, file) {
    if (file.endsWith('.m3u8')) res.setHeader('Cache-Control', 'no-cache');
    else res.setHeader('Cache-Control', 'public, max-age=30');
  },
}));

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => console.log(`Delivery listening on :${PORT}, serving ${HLS_DIR}`));
