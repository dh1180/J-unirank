FROM python:3.12-slim-bookworm AS base
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY ranking.py ./
COPY data ./data

FROM base AS spark
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-17-jre-headless procps && rm -rf /var/lib/apt/lists/* && pip install --no-cache-dir pyspark==3.5.5
ENV SPARK_LOCAL_IP=127.0.0.1
CMD ["python", "ranking.py", "--spark"]

FROM base AS web
RUN useradd -m web && mkdir -p /db && chown web /db
COPY app.py start.py accounts.py votes.py seo.py advisor.py scores.py ./
COPY static ./static
ENV DB_PATH=/db
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=12s CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:'+os.getenv('PORT','8000')+'/api/health')"
CMD ["python", "start.py"]
