FROM node:20-slim

# ingest needs FFmpeg to convert the incoming stream to HLS
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js ./
COPY public ./public

# shared HLS output folder (a volume is mounted here at runtime)
ENV HLS_DIR=/data/hls
RUN mkdir -p /data/hls && chown -R node:node /data /app
USER node

EXPOSE 8080
CMD ["node", "server.js"]
