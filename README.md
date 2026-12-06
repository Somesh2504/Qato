# QRAVE (ServeQ) — QR-Based Restaurant Ordering PWA & Kitchen OS

[![CI](https://github.com/snehithkumar18/QRAVE/actions/workflows/ci.yml/badge.svg)](https://github.com/snehithkumar18/QRAVE/actions/workflows/ci.yml)

**Live Demo:** [https://qravee.me](https://qravee.me)

QRAVE is a QR-first, installable Progressive Web App (PWA) for restaurants that replaces paper menus and counter bottlenecks with instant mobile ordering, real-time kitchen queue synchronization, a live token pickup board, split-payment checkout via Razorpay Route, AI-assisted menu digitization, and an interactive 3D/AR dish viewer.

---

## Key Features

- **Zero-App Customer Ordering:** Diners scan a QR code (`/menu/:slug`), filter Veg/Non-Veg dishes, customize items, and check out via UPI or Cash at Counter.
- **Server-Enforced Checkout & Anti-Price-Spoofing:** `POST /api/orders/checkout` fetches authoritative item prices from PostgreSQL, generates atomic sequential token numbers via a row-locked Supabase RPC (`get_next_token_number`), and creates Razorpay Route split-transfer orders.
- **Razorpay Route + HMAC-SHA256 Verification:** Supports both client-return signature verification (`/api/payments/verify`) and server-to-server webhook verification (`/api/payments/webhook` using `X-Razorpay-Signature` and `timingSafeEqual`), with explicit `order-failed` and `payment-failed` recovery states.
- **Real-Time Kitchen Queue & Pickup Board:** Supabase Postgres Realtime (`postgres_changes`) pushes new orders and status transitions (`pending` → `preparing` → `ready` → `delivered`) instantaneously to the kitchen dashboard and customer-facing token display board.
- **Interactive 3D & AR Dish Viewer:** Powered by `@google/model-viewer` with `.glb` / `.usdz` support, 360° touch orbit, and WebXR / Scene Viewer / Apple QuickLook tabletop AR.
- **AI Menu Scanner:** Restaurant owners can photograph a printed menu to extract categories, items, and prices into an editable import wizard.

---

## Screenshots

| Customer Menu (Mobile) | 3D / AR Dish Viewer |
| :---: | :---: |
| <img src="docs/screenshots/customer-menu-mobile.png" alt="Customer Menu Mobile" width="280" /> | <img src="docs/screenshots/ar-viewer.png" alt="AR Dish Viewer" width="280" /> |

| Kitchen Live Order Queue | Self-Pickup Token Board |
| :---: | :---: |
| <img src="docs/screenshots/kitchen-queue.png" alt="Kitchen Queue" width="420" /> | <img src="docs/screenshots/pickup-board.png" alt="Pickup Board" width="420" /> |

| Lighthouse Audit (`https://qravee.me/`) |
| :---: |
| <img src="docs/screenshots/lighthouse-report.png" alt="Lighthouse Report" width="680" /> |

---

## Architecture

```mermaid
flowchart LR
    Customer["Customer Mobile PWA\n(React 19 + Vite + Tailwind)"]
    Kitchen["Kitchen Queue & Pickup Board\n(React + Supabase Realtime)"]
    API["Node.js / Express 5 API\n(Helmet, Rate Limit, Logger)"]
    DB["Supabase\n(PostgreSQL, Auth, Storage, Realtime)"]
    RZP["Razorpay Route\n(Split Transfers + Webhooks)"]

    Customer -- "Browse menu / 3D GLB" --> DB
    Customer -- "POST /api/orders/checkout" --> API
    API -- "Fetch prices + atomic token RPC" --> DB
    API -- "Create Route order" --> RZP
    Customer -- "UPI Checkout" --> RZP
    Customer -- "POST /api/payments/verify" --> API
    RZP -- "POST /api/payments/webhook\n(HMAC-SHA256)" --> API
    API -- "Update order + ledger" --> DB
    DB -- "WebSocket postgres_changes" --> Kitchen
    DB -- "WebSocket order tracker" --> Customer
```

---

## Tech Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS 4, React Router v7, `@google/model-viewer`, Recharts, Lucide Icons
- **Backend:** Node.js, Express 5, Helmet, `express-rate-limit`, Morgan, Razorpay Node SDK, structured JSON error logger
- **Database & Infra:** Supabase (PostgreSQL, Row-Level Security, Auth, Storage buckets, Realtime), Render, Namecheap DNS

---

## Lighthouse Score (Measured)

Measured via Lighthouse CLI (mobile emulation) on `https://qravee.me/` on 2026-12-06:

- **Performance:** 41 (FCP `3.8 s`, LCP `6.7 s`, TBT `1,240 ms`, CLS `0`, Speed Index `5.7 s`)
- **Accessibility:** 89
- **Best Practices:** 100
- **SEO:** 100

> Note: Initial landing bundle size and Lottie animation/Render cold-start latency are the main drivers of the mobile Performance score of 41; Best Practices and SEO both score 100.

---

## Getting Started (Local Development)

### Prerequisites
- Node.js 20+ (tested on Node 22 / 25) and npm
- A Supabase project with the schema from `serveq-backend/src/config/schema.sql` applied
- A Razorpay **Test Mode** account (`rzp_test_*`) for payment testing

### 1. Clone the repository

```bash
git clone https://github.com/snehithkumar18/QRAVE.git
cd QRAVE
```

### 2. Backend Setup (`serveq-backend`)

```bash
cd serveq-backend
npm install
```

Create `serveq-backend/.env` with the required variable names (see **Environment Variables** below), then start the API server:

```bash
npm run dev
# Runs on http://localhost:5000 (health check: GET /api/health)
```

Run the backend test suite (uses Node's built-in test runner with mocked DB/Razorpay test secrets — no real charges):

```bash
npm test
```

### 3. Frontend Setup (`serveq-frontend`)

```bash
cd ../serveq-frontend
npm install
```

Create `serveq-frontend/.env` with the required variable names, then start the Vite dev server:

```bash
npm run dev
# Runs on http://localhost:3000 (proxies /api to http://localhost:5000)
```

To create a production build:

```bash
npm run build
```

---

## Environment Variables (Names Only)

### Backend (`serveq-backend/.env`)
- `PORT`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_KEY`
- `RAZORPAY_KEY_ID` (use `rzp_test_*` during testing/pilots before going live)
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

### Frontend (`serveq-frontend/.env`)
- `VITE_API_URL`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_RAZORPAY_KEY_ID` (use `rzp_test_*` during testing/pilots before going live)
- `VITE_SUPERADMIN_EMAIL`
- `VITE_SUPERADMIN_PASSWORD`

---

## Pilot Readiness Checklist

- [x] Landing page sample stats replaced with product capabilities / labeled sample previews (no unlabeled usage metrics)
- [x] Razorpay HMAC-SHA256 signature verification (`/api/payments/verify`) and webhook verification (`/api/payments/webhook`) tested in automated test suite
- [x] Explicit `order-failed` and `payment-failed` UI states in `CheckoutPage` and `PaymentResultPage`
- [x] Structured backend error logging (`serveq-backend/src/utils/logger.js`)
- [ ] `[verify]` Real-phone end-to-end checkout test over mobile data (4G/5G) with Supabase project unpaused and `rzp_test_*` keys configured

---

## Team

- **Snehith Kumar** ([@snehithkumar18](https://github.com/snehithkumar18)) — Co-creator, Full-Stack & AR/AI Engineering
- **Somesh** ([@Somesh2504](https://github.com/Somesh2504)) — Co-creator, Full-Stack Engineering & Product
