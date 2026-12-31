FROM node:24-alpine AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci
COPY frontend ./frontend
RUN npm run build --workspace @codeguard/frontend

FROM nginx:1.29-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/frontend/dist /usr/share/nginx/html
RUN addgroup -S app && adduser -S app -G app \
  && mkdir -p /var/cache/nginx /var/run /var/log/nginx \
  && chown -R app:app /var/cache/nginx /var/run /var/log/nginx /usr/share/nginx/html
USER app
EXPOSE 8080
CMD ["nginx", "-g", "daemon off; pid /tmp/nginx.pid;"]
