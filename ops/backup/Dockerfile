FROM mongo:7.0
RUN apt-get update && apt-get install -y --no-install-recommends python3 restic rclone ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/backup
COPY run.py verify.py integration.sh ./
ENV PYTHONDONTWRITEBYTECODE=1
ENTRYPOINT ["python3", "/opt/backup/run.py"]
