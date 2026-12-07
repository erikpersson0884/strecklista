# Strecklista

The frontend for a "strecklista" (a tally list for the shop), originally developed for <a href="https://prit.chalmers.it/">P.R.I.T.</a>

[![Last Commit][last-commit-shield]][last-commit-url]
[![Build Status][build-shield]][build-url]
[![Test Coverage][coverage-shield]][coverage-url]
[![Repo Size][repo-size-shield]][repo-size-url]
[![Author][author-shield]][author-url]

# Index

1. [About the project](#about-the-project)
1. [Features](#features)
1. [Screenshots](#screenshots)
1. [Built with](#built-with)
1. [Getting started](#getting-started)
1. [Configuration](#configuration)
1. [Scripts](#scripts)
1. [Testing](#testing)
1. [Code analysis](#code-analysis)
1. [Deployment](#deployment)
1. [Contributing](#contributing)
1. [Authors](#authors)
1. [Acknowledgments](#acknowledgments)

# About the project
Strecklista is a digital tally system for small communities, such as those at Chalmers Student Union. It can run on a shared display, showing inventory counts and enabling shop purchases.

This repository contains **only the frontend**. It needs the backend, [prit-streck-backend](https://github.com/olillin/prit-streck-backend) by olillin, which stores users, items, balances and transactions and handles authentication.

## Built with
![Vite][vite-shield]
![React][react-shield]
![TypeScript][typescript-shield]
![Vitest][vitest-shield]
![Docker][docker-shield]

## Features
- Shop and barcode-scanner view for purchases
- Inventory management: add, edit, delete, refill and favourite items
- Balances and deposits, with Swish QR codes for payment
- Paginated transaction history with search and filters
- Login as a user (OAuth2 through Gamma) or as a client (ID and secret) for shared screens
- "Remember me" for users and clients, with automatic client session renewal
- Client management with scopes
- Command console for quick actions (`help` lists available commands)
- Customizable colour theme saved in the browser
- Backend connection status and session-expiry notifications
- Optional web push notifications for purchases and deposits made by someone else, configurable from the user profile

Transaction search and filters other than the user filter apply to the currently loaded page, not the entire history.
In the barcode shop, scan a product to add it to the cart or a user to select who pays. The `checkout` and `emptyCart` barcodes complete or clear the cart.

## Screenshots

| Shop | Products | Users |
|---|---|---|
| ![Shop page](docs/images/shop-page.png) | ![Products page](docs/images/products-page.png) | ![Users page](docs/images/users-page.png) |

| Cart | Refill item | Update item |
|---|---|---|
| ![Shop cart popup](docs/images/shop-cart-popup.png) | ![Refill item popup](docs/images/refill-item-popup.png) | ![Update item](docs/images/update-item.png) |

| User profile | Refill user balance | Style manager |
|---|---|---|
| ![User profile page](docs/images/user-profile-page.png) | ![Refill user balance popup](docs/images/refill-user-balance-popup.png) | ![Style manager page](docs/images/style-manager-page.png) |

# Getting started

You need [Node.js](https://nodejs.org/) 20.19 or later in the 20.x series, 22.12 or later in the 22.x series, or 24+ and a running backend. CI and the Docker build use Node.js 20.

```sh
# Clone the repository
git clone https://github.com/erikpersson0884/strecklista.git

# Navigate into the project directory
cd strecklista

# Install dependencies
npm install

# Start the dev server
npm run dev
```

The app runs on [http://localhost:3000](http://localhost:3000). Requests to `/api` are proxied to the backend, with the `/api` prefix removed. Login requires the backend's OAuth configuration to be set up.

# Configuration

An `.env` file is optional. Copy `.env.example` to `.env` and replace its example URL if the development backend is not at the default address.

| Variable | Default | Description |
|---|---|---|
| `API_URL` | `http://localhost:8080` | URL of the backend that `/api` is proxied to by Vite |

`API_URL` configures Vite's development and preview proxy; it does not change the production nginx proxy or the built frontend. The backend must expose `/health` for the connection-status check.

The browser stores theme settings locally. Client login also stores the client ID and secret in browser local storage, including when "Remember me" is disabled; logging out does not remove those credentials. Use only a trusted browser/device for client login.

Web push requires a user login, HTTPS (or localhost), a browser with Push API support, and a backend configured with VAPID keys and its database migrations. Open Pushnotiser from your profile to enable it; permission is requested only when you activate it. On iOS/iPadOS, first add the app to the Home Screen and open it there. Purchase and deposit preferences apply across all devices and groups. Logging out removes the current browser's subscription; if removal fails, sign in again and log out to retry. If the server's VAPID keys change, disable and re-enable push on each device. Notification clicks open transaction history for the current backend group, not a specific transaction. Delivery is best-effort.

Purchase notifications are generic by default. When supported by the backend, you can opt in to show item names and quantities; these may appear on lock screens. This preference applies across all your devices and groups.

# Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server on port 3000 |
| `npm run build` | Type-check and build for production into `dist/` |
| `npm run test` | Run the tests (watch mode in an interactive terminal) |
| `npm test -- --run` | Run the tests once |
| `npm run test:coverage -- --run` | Run the tests once and print a coverage report (HTML report in `coverage/`) |
| `npm run lint` | Run ESLint |
| `npm run preview` | Preview the production build locally |
| `npm run sonar` | Send the project to your own SonarQube server for analysis (see [Code analysis](#code-analysis)) |

# Testing

Tests use [Vitest](https://vitest.dev/) and Testing Library. They cover the API layer, adapters, contexts, components, pages and utilities.

```sh
npm run test:coverage -- --run
```

The coverage badge is updated by a GitHub Actions workflow on every push to `main`.
The frontend test workflow also runs tests, lint and a build on pushes to `main`, `dev` and `production`, and on pull requests targeting `main` or `dev`.

For frontend data flow and development conventions, see [Frontend Architecture](docs/ARCHITECTURE.md).

# Code analysis

The project can optionally be analyzed with [SonarQube](https://www.sonarsource.com/products/sonarqube/). This requires access to your own SonarQube server, so it is not part of the normal setup.

1. Create a project in SonarQube and generate a token (My Account → Security → Tokens).
2. Set the server details as environment variables, for example in `~/.bashrc`:

```sh
   export SONAR_HOST_URL=http://your-server:9000
   export SONAR_TOKEN=your_token
```

3. Make sure `sonar.projectKey` in `sonar-project.properties` matches your SonarQube project, or override it:

```sh
   npm run sonar -- -Dsonar.projectKey=your-project-key
```

4. Generate coverage, then run the analysis:

```sh
   npm run test:coverage -- --run
   npm run sonar
```

Never commit your token. The temporary `.scannerwork/` folder is git-ignored.

# Deployment

The repository includes a `Dockerfile`, a `docker-compose.yml` and an `nginx.conf`. The app is built into static files and served by nginx. Compose defines only the frontend: configure the backend separately on a shared Docker network with the DNS name or network alias `strecklista-backend` before starting nginx.

```sh
docker compose up --build
```

The app is then available on [http://localhost:3000](http://localhost:3000) (host port 3000 maps to port 80 in the container).

**The backend must be running on the same Docker network, reachable as `strecklista-backend` on port 8080.** The provided Compose file does not create or connect a backend. nginx looks this name up when it starts and will not start without it. To use a different backend, change `proxy_pass` in `nginx.conf`. `npm run preview` uses Vite's proxy rather than this nginx configuration.

On pushes to `production`, GitHub Actions validates the app and publishes `ghcr.io/erikpersson0884/strecklista/app` with `latest` and commit-SHA tags for amd64 and arm64.

## How nginx is configured

- **Static files:** the built app is served from `/usr/share/nginx/html`.
- **Page reloads and deep links:** `try_files $uri $uri/ /index.html` falls back to `index.html` for any path that isn't a file, so client-side routes such as `/inventory` or the login callback work on reload instead of returning 404.
- **API proxy:** requests to `/api/` are forwarded to `http://strecklista-backend:8080/`. The trailing slash removes the `/api` prefix (`/api/group` becomes `/group`), the same as the Vite dev proxy. The browser talks to a single origin, so no CORS setup is needed.
- **Forwarded headers:** `Host`, `X-Real-IP`, `X-Forwarded-For` and `X-Forwarded-Proto` are passed on, so the backend sees the original host, client IP and whether the request used HTTPS.

# Contributing
If you want to contribute, follow these steps:

1. Fork the repository
2. Create a new branch (`git checkout -b feature-branch`)
3. Make your changes and run the tests (`npm run test:coverage -- --run`)
4. Commit your changes (`git commit -m 'Add new feature'`)
5. Push to the branch (`git push origin feature-branch`)
6. Create a Pull Request

<!-- # Licence -->

# Authors
- <a href="https://erikpersson0884.github.io/portfolio">Erik Persson</a> 🐦

# Acknowledgments
- <a href="https://github.com/Adenholm">Hanna Adenholm</a> for contributing a lot to the remake of the design
- <a href="https://github.com/olillin">Cal</a> for developing the backend this application uses






<!-- Repo info Shields -->
[last-commit-shield]: https://img.shields.io/github/last-commit/erikpersson0884/strecklista/main?style=for-the-badge&cacheSeconds=30
[last-commit-url]: https://github.com/erikpersson0884/strecklista/commits/main

[repo-size-shield]: https://img.shields.io/github/repo-size/erikpersson0884/strecklista?style=for-the-badge&cacheSeconds=60
[repo-size-url]: https://github.com/erikpersson0884/strecklista

[author-shield]: https://img.shields.io/badge/Author-Erik%20Persson-blue?style=for-the-badge
[author-url]: https://github.com/erikpersson0884

[build-shield]: https://img.shields.io/github/actions/workflow/status/erikpersson0884/strecklista/frontend-tests.yml?branch=main&style=for-the-badge
[build-url]: https://github.com/erikpersson0884/strecklista/actions


<!-- Frameworks & Languages Shields -->
[vite-shield]: https://img.shields.io/badge/Vite-646CFF?logo=Vite&logoColor=white&style=for-the-badge
[react-shield]: https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=white&style=for-the-badge
[vitest-shield]: https://img.shields.io/badge/Vitest-3E7CFF?logo=vitest&logoColor=white&style=for-the-badge
[docker-shield]: https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white&style=for-the-badge
[typescript-shield]: https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white&style=for-the-badge


<!-- Test Coverage Shields -->
[coverage-shield]: https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/erikpersson0884/strecklista/coverage/.github/coverage.json&style=for-the-badge&v=2
[coverage-url]: https://github.com/erikpersson0884/strecklista/actions