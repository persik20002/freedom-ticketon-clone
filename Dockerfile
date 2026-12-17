FROM node:24-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY locales ./locales
COPY content ./content
COPY public ./public
COPY scripts ./scripts

RUN mkdir -p data/uploads/receipts

ENV PORT=3000
ENV HOST=0.0.0.0
EXPOSE 3000

CMD ["node", "src/server.js"]
