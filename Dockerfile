FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
USER node
ENV HOST=0.0.0.0
CMD ["node","src/server.js"]
