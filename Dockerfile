FROM docker.io/library/node:22-alpine AS base

WORKDIR /app

COPY package.json package-lock.json ./

# Installs exactly what the lockfile says. Without it, npm crashes while picking versions.
RUN npm ci

# ── Development ──────────────────────────────────────────────
FROM base AS development

COPY . .

EXPOSE 5173

# node_modules lives in a volume that outlasts rebuilds, so bring it up to date on every start.
CMD ["sh", "-c", "npm ci --no-audit --no-fund && exec npm run dev -- --host 0.0.0.0 --port 5173"]

# ── Build ────────────────────────────────────────────────────
FROM base AS build

COPY . .

# The config builds for /pen-plotter/ on GitHub Pages; here the app sits at the root.
RUN npm run build -- --base=/

# ── Production ───────────────────────────────────────────────
FROM docker.io/library/nginx:1.27-alpine AS production

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
