FROM node:20-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js ./
COPY public ./public

ENV HLS_DIR=/data/hls
RUN mkdir -p /data/hls && chown -R node:node /data /app
USER node

EXPOSE 8081
CMD ["node", "server.js"]
