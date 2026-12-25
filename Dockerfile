FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY bin bin
COPY src src
COPY assets assets
COPY demo demo
USER node
EXPOSE 4321
CMD ["node", "bin/repodeck.mjs", "serve", "--root", "/site", "--host", "0.0.0.0"]
