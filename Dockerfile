FROM node:24-alpine

WORKDIR /app

COPY package.json ./
COPY src ./src
COPY public ./public

ENV HOST=0.0.0.0
ENV PORT=4000
ENV DB_PATH=/data/placement.sqlite

VOLUME ["/data"]
EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD sh -c 'wget -qO- http://127.0.0.1:${PORT:-4000}/api/health || exit 1'

CMD ["node", "src/server.js"]
