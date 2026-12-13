# --- Build the Vue PWA ---
FROM node:22-alpine AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# --- Server + built client ---
FROM node:22-alpine
ENV NODE_ENV=production PORT=3000 PUBLIC_DIR=/app/server/public
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/ ./
COPY --from=client /app/client/dist ./public
EXPOSE 3000
USER node
CMD ["node", "src/index.js"]
