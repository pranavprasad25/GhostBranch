FROM node:24-alpine
RUN mkdir -p /var/lib/demo && chown node:node /var/lib/demo
COPY server.mjs /app/server.mjs
USER node
CMD ["node", "/app/server.mjs"]
