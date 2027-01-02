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
      whatweb \
      gobuster \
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
      perl \
      libjson-perl \
      chromium \
      chromium-headless-shell \
      fonts-liberation \
      fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# ffuf (static release binary)
RUN curl -fsSL https://github.com/ffuf/ffuf/releases/download/v2.1.0/ffuf_2.1.0_linux_amd64.tar.gz \
      | tar -xz -C /usr/local/bin ffuf && chmod +x /usr/local/bin/ffuf

# nikto (from upstream git)
RUN git clone --depth 1 https://github.com/sullo/nikto.git /opt/nikto \
    && chmod +x /opt/nikto/program/nikto.pl \
    && ln -s /opt/nikto/program/nikto.pl /usr/local/bin/nikto

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
RUN mkdir -p /app/data /app/generated /app/memory

EXPOSE 3000

CMD ["node", "server.js"]
