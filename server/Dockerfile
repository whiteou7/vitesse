FROM python:3.12-slim

# ffmpeg/ffprobe for trimming and rendering, tzdata so set ids use local time (TZ in docker-compose.yml)
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg tzdata \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./

# /data: vbt.db and the video folders (a volume). /client/dist: the web app build (mounted read-only).
ENV VBT_DATA=/data VBT_WEB=/client/dist PYTHONUNBUFFERED=1
EXPOSE 5002
CMD ["python", "app.py"]
