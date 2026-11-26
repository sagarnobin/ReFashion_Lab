# Booth / offline web: the built SPA behind nginx, /api proxied to the API container (same origin, no CORS).
# The cloud frontend is a Render static site instead (render.yaml).
FROM node:26-slim AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Empty: the browser calls /api on the same origin.
ENV VITE_API_URL=
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist /usr/share/nginx/html
EXPOSE 8080
