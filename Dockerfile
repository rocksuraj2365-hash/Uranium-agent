# Max AI — self-hosted agent with an authorized, scope-locked security toolkit.
# Debian bookworm + Node.js 20. Runs as root by design so pentest CLIs work inside the container.
FROM node:20-bookworm

ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000

RUN apt-get update && apt-get install -y --no-install-recommends \
      nmap \
      sqlmap \
      nikto \
      whatweb \
      gobuster \
      ffuf \
      dnsutils \
      whois \
      openssl \
      curl \
      ca-certificates \
      python3 \
      python3-pip \
      netcat-openbsd \
      iputils-ping \
      jq \
      git \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
RUN mkdir -p /app/data /app/generated /app/memory

EXPOSE 3000

CMD ["node", "server.js"]
