# HotelSync v2: backend con frontend

# compilar el frontend
FROM node:24-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# imagen final del backend
FROM node:24-alpine
# zona horaria de Ecuador
RUN apk add --no-cache tzdata
ENV NODE_ENV=production TZ=America/Guayaquil
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY backend/ ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist
# logs escribibles sin root
RUN mkdir -p logs && chown -R node:node logs
USER node
EXPOSE 3000 4000
CMD ["node", "server.js"]
