FROM node:22-bookworm-slim

ARG TARGETARCH
ARG TYPST_VERSION=0.13.1

RUN apt-get update && apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  unzip \
  xz-utils \
  fonts-inter \
  fonts-jetbrains-mono \
  fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /usr/share/fonts/opentype/martian-mono \
  && curl -fsSL "https://github.com/evilmartians/mono/releases/download/v1.1.0/martian-mono-1.1.0-otf.zip" -o /tmp/martian-mono.zip \
  && unzip -q -j /tmp/martian-mono.zip "MartianMono-Std*.otf" -d /usr/share/fonts/opentype/martian-mono \
  && rm -f /tmp/martian-mono.zip

RUN case "${TARGETARCH}" in \
      amd64) TYPST_ARCH="x86_64-unknown-linux-musl" ;; \
      arm64) TYPST_ARCH="aarch64-unknown-linux-musl" ;; \
      *) echo "Unsupported TARGETARCH: ${TARGETARCH}" && exit 1 ;; \
    esac \
  && curl -fsSL "https://github.com/typst/typst/releases/download/v${TYPST_VERSION}/typst-${TYPST_ARCH}.tar.xz" \
    | tar -xJ --strip-components=1 -C /usr/local/bin "typst-${TYPST_ARCH}/typst" \
  && chmod +x /usr/local/bin/typst \
  && typst --version

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY template.typ server.mjs ./

ENV PORT=8080
EXPOSE 8080

CMD ["node", "server.mjs"]
