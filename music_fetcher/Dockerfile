# Stage 1: Build mobile-ready React/Vite PWA frontend
FROM node:22-alpine AS web-builder
WORKDIR /web
COPY package*.json ./
RUN npm ci
COPY index.html postcss.config.js tailwind.config.ts tsconfig.json vite.config.ts capacitor.config.ts components.json ./
COPY src/ ./src/
COPY components/ ./components/
COPY public/ ./public/
RUN npm run build

# Stage 2: FastAPI backend + yt-dlp + aria2c + ffmpeg serving API & PWA
FROM python:3.11-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg aria2 nodejs ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY server/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY server/app ./app
COPY --from=web-builder /web/dist ./static

ENV MUSIC_FETCHER_OUTPUT_DIR=/data/music
ENV MUSIC_FETCHER_STATIC_DIR=/app/static
RUN mkdir -p /data/music

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
