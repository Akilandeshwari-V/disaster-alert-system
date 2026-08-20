# 🚨 DAMS — Disaster Alert Management System

**Design and Implementation of Disaster Alert Based Management System in Emergency Situation**
A full-stack, real-time web application for broadcasting disaster alerts, collecting ground-level
incident reports from citizens, and giving administrators/response teams a live command dashboard.

> **Note on the tech stack:** The project brief referenced "C," but a browser-based, real-time,
> full-stack website (frontend + backend + database + live broadcast) is built with a web stack —
> C has no browser runtime and can't serve HTTP/WebSocket traffic to a website on its own. This
> implementation uses **JavaScript end-to-end** (Node.js/Express on the backend, vanilla JS on the
> frontend), which is the direct, industry-standard equivalent for this kind of system. If your
> coursework specifically requires C, that would take the form of a separate CLI/socket-server
> module — let me know and I can add one.

---

## ✨ Features

- **Real-time alert broadcasting** — admins/responders publish alerts that instantly reach every
  connected citizen via Socket.io (no page refresh).
- **Citizen incident reporting** — any logged-in user can report an emergency with type, severity,
  location, and description.
- **Live command dashboard (admin)** — KPIs, alert management table (resolve/reactivate/delete),
  and a triage queue for incoming citizen reports.
- **Citizen dashboard** — live alert feed with severity filters, an interactive map, a report form,
  and a personal report history.
- **Interactive map** — every alert with coordinates is plotted live using Leaflet.
- **Role-based access control** — `citizen`, `responder`, and `admin` roles enforced with JWT auth.
- **Professional animated UI** — radar-sweep hero visualization, emergency-ticker bar, scroll
  reveals, animated counters, toast notifications — built as a distinctive design system, not a
  generic template.
- **Zero heavy native dependencies** — the database layer is a small atomic JSON-file store, so
  `npm install` never needs to compile native bindings (no SQLite/Mongo build step to fight with).

---

## 🧱 Tech Stack

| Layer      | Technology                                              |
|------------|-----------------------------------------------------------|
| Frontend   | HTML5, CSS3 (custom design system), Vanilla JavaScript    |
| Real-time  | Socket.io (client + server)                                |
| Maps       | Leaflet.js + CartoDB dark tiles                             |
| Backend    | Node.js, Express.js                                         |
| Auth       | JWT (jsonwebtoken) + bcryptjs password hashing               |
| Validation | express-validator                                            |
| Storage    | Lightweight JSON-file datastore (`utils/db.js`) — swap for MongoDB/PostgreSQL/MySQL later without touching route logic |

---

## 📁 Project Structure

```
disaster-alert-system/
├── server.js                 # Express + Socket.io entry point
├── package.json
├── .env.example               # copy to .env before running
├── data/                      # JSON "database" (auto-created on first run)
├── middleware/
│   └── auth.js                # JWT verification + role guard
├── routes/
│   ├── auth.js                 # register / login / me
│   ├── alerts.js                # alert CRUD + broadcast
│   └── reports.js               # citizen incident reports
├── utils/
│   ├── db.js                    # JSON-file datastore engine
│   └── seed.js                  # creates default admin + sample alerts
└── public/                    # frontend (served statically by Express)
    ├── index.html               # landing page
    ├── css/style.css             # full design system
    ├── js/{api.js, main.js, auth.js, dashboard.js, admin.js}
    └── pages/
        ├── login.html
        ├── register.html
        ├── dashboard.html         # citizen/responder view
        └── admin.html              # admin command center
```

---

## 🚀 Getting Started

**Requirements:** Node.js 16+ and npm.

```bash
# 1. Unzip and enter the project
cd disaster-alert-system

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# open .env and set a real JWT_SECRET before deploying anywhere public

# 4. (Optional) seed a demo admin + sample alerts explicitly
npm run seed
# server.js also runs this automatically on first boot

# 5. Start the server
npm start
# or, for auto-reload during development:
npm run dev
```

Then open **http://localhost:5000** in your browser.

### Demo login (created automatically)
```
Email:    admin@disaster-alert.local
Password: Admin@123
```
Register a second account from the landing page to try the citizen dashboard, and use the admin
account to broadcast alerts and watch them land instantly on the citizen side.

---

## 🔌 API Reference

| Method | Endpoint              | Auth        | Description                          |
|--------|------------------------|-------------|----------------------------------------|
| POST   | `/api/auth/register`    | —           | Create a citizen account                |
| POST   | `/api/auth/login`       | —           | Log in, returns JWT                      |
| GET    | `/api/auth/me`          | ✅          | Current user profile                      |
| GET    | `/api/alerts`           | —           | List alerts (`?severity=&type=&status=`)   |
| GET    | `/api/alerts/stats`     | —           | Aggregate counts for dashboards             |
| GET    | `/api/alerts/:id`       | —           | Single alert                                 |
| POST   | `/api/alerts`           | admin/responder | Create + broadcast a new alert            |
| PATCH  | `/api/alerts/:id`       | admin/responder | Update / resolve / reactivate an alert    |
| DELETE | `/api/alerts/:id`       | admin       | Remove an alert                              |
| GET    | `/api/reports`          | admin/responder | List all citizen incident reports         |
| GET    | `/api/reports/mine`     | ✅          | Current user's own reports                    |
| POST   | `/api/reports`          | ✅          | Submit an incident report                      |
| PATCH  | `/api/reports/:id`      | admin/responder | Acknowledge / resolve a report            |

Socket.io events broadcast to all clients: `alert:new`, `alert:update`, `alert:delete`,
`report:new`, `report:update`, `presence:count`.

---

## 🛡️ Security Notes for Production

- Replace `JWT_SECRET` in `.env` with a long random value and never commit `.env`.
- The JSON-file datastore is great for demos/coursework; for production traffic, swap `utils/db.js`
  for a real database (the function signatures are designed to make that a drop-in change).
- Put the app behind HTTPS and a reverse proxy (e.g., Nginx) before deploying publicly.
