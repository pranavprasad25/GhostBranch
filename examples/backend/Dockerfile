FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
RUN mkdir -p /var/lib/demo && chown node:node /var/lib/demo
COPY server.mjs /app/server.mjs
USER node
CMD ["node", "/app/server.mjs"]
