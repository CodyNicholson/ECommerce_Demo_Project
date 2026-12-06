# Build context is the repository root (see docker-compose*.yml), so the local analytics library
# (../EcomAnalyticsLib) can be built and installed next to the app. Paths below are relative to it;
# Dockerfile.dockerignore next to this file keeps the context small.

FROM node:22-alpine AS analytics-lib
WORKDIR /src/EcomAnalyticsLib
COPY EcomAnalyticsLib/package.json EcomAnalyticsLib/package-lock.json EcomAnalyticsLib/.npmrc ./
RUN npm ci
COPY EcomAnalyticsLib/ ./
RUN npm run build

FROM node:22-alpine AS deps
# The app depends on "file:../EcomAnalyticsLib" (installed as a copy, see .npmrc): only the
# library's package.json and built dist/ are needed for that.
COPY --from=analytics-lib /src/EcomAnalyticsLib/package.json /src/EcomAnalyticsLib/package.json
COPY --from=analytics-lib /src/EcomAnalyticsLib/dist /src/EcomAnalyticsLib/dist
WORKDIR /src/EcommerceWebApp
COPY EcommerceWebApp/package.json EcommerceWebApp/package-lock.json EcommerceWebApp/.npmrc ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /src/EcommerceWebApp
COPY --from=deps /src/EcommerceWebApp/node_modules ./node_modules
COPY EcommerceWebApp/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /src/EcommerceWebApp/.next/standalone ./
COPY --from=build /src/EcommerceWebApp/.next/static ./.next/static
COPY --from=build /src/EcommerceWebApp/public ./public
EXPOSE 3000
CMD ["node", "server.js"]
