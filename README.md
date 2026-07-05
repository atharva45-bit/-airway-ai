# 🌬️ Airway AI
### Neighbourhood Pollution Intelligence Platform

Airway AI is a premium, modern, full-stack environmental intelligence platform designed to monitor, analyze, and mitigate hyperlocal air quality anomalies in real time. Optimized specifically for the Thane district, the platform correlates citizen forensics (smog, smoke, and dust photos) with IoT sensors and satellite data to coordinate automatic pollution suppression dispatches.

---

## 🚀 Live Demo Links
* **Live Web App (Vercel)**: [https://airway-ai-eta.vercel.app](https://airway-ai-eta.vercel.app)
* **Live WebSocket Server (Tunnel)**: `wss://silver-forks-rule.loca.lt`
* **Queries & Support Email**: [supportairwaysai.thane@gmail.com](mailto:supportairwaysai.thane@gmail.com)

---

## 🛠️ Key Platform Features

1. **Hyperlocal Google Maps Engine**:
   - Styled with a premium silver SaaS theme.
   - Built a custom `CustomHTMLMarkerClass` extending `google.maps.OverlayView` to project dynamic HTML components (pulsing sensors, hazard pins, and moving vehicle markers) onto coordinates with CSS animation support.
2. **WebSocket Telemetry Link**:
   - Runs a 3-second server telemetry loop that pushes real-time AQI, PM2.5, PM10, and CO₂ updates to all connected browser clients.
   - Instantly synchronizes reports, logs, and truck dispatches across multiple devices/tabs in real time.
3. **Graceful Offline Sandbox Mode**:
   - If the remote WebSocket server is offline, the app automatically fails over to an in-browser local simulator. All features (sensor ticks, reports filing, comments posting, and en-route dispatch suppression) remain fully functional for local demonstration.
4. **Municipal Mitigation Dispatcher**:
   - Automatically correlates citizen complaints to generate active hotspots.
   - Simulates en-route vehicle paths from Thane Municipal Headquarters, triggering server-side chemical suppression steps that lower local PM levels.
5. **Analytical Visualizations**:
   - Merged 24h predictive spikes (line charts) and weekly average particulate comparisons (bar charts) into a single, responsive Chart.js container.
6. **Community Thread commenting**:
   - Supports threaded discussions on citizen incident reports.
7. **Secure OTP & Google Auth**:
   - Features Google Sign-in simulation and Phone/Email OTP verification with on-screen SMS simulators. Access to citizen reporting is restricted to authenticated sessions.

---

## 📂 Project Architecture

```
Airway-AI/
├── assets/images/              # Citizen smoke, dust, and haze photo presets
├── server.js                   # Node.js Express & WebSockets server
├── app.js                      # Google Maps & WebSockets frontend client engine
├── index.html                  # Front-end dashboard landing portal
├── styles.css                  # UI Design system, glassmorphism, and animations
├── package.json                # Project dependencies (express, ws)
├── vercel.json                 # Vercel static build configuration
├── .vercelignore               # Vercel deployment exclusions
└── README.md                   # Platform documentation
```

---

## 💻 Local Development Setup

Follow these steps to run the full-stack project locally on your machine:

1. **Clone the repository**:
   ```bash
   git clone https://github.com/atharva45-bit/aromacraft-landing-page.git
   cd aromacraft-landing-page/Airway-AI
   ```

2. **Install Node.js dependencies**:
   ```bash
   npm install
   ```

3. **Start the local server**:
   ```bash
   npm start
   ```
   *The server will start on [http://localhost:8000](http://localhost:8000).*

4. **Launch the Portal**:
   Open `http://localhost:8000` in multiple side-by-side browser windows to test live WebSocket sync!

---

## 🌐 Deploying to Production

### 1. Backend Server Deployment (Render / Railway)
Since Vercel serverless functions do not support WebSockets, host the backend on Render:
1. Connect your repo to **Render.com** and create a **Web Service**.
2. Settings:
   - Build Command: `npm install`
   - Start Command: `node server.js`
3. Copy your live Render URL (e.g. `airway-ai-backend.onrender.com`).
4. In `app.js` (line 391), swap the `productionHost` placeholder with your Render domain:
   ```javascript
   const productionHost = "YOUR-RENDER-SUBDOMAIN.onrender.com";
   ```

### 2. Frontend Deployment (Vercel)
Deploy your static frontend to Vercel in one click:
```bash
npx vercel login
npx vercel --prod
```

---

## ✉️ Queries & Support
For municipal partnerships, developer integrations, or platform support, please contact:
**Email**: [supportairwaysai.thane@gmail.com](mailto:supportairwaysai.thane@gmail.com)
