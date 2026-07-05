const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Serve static assets and frontend code from the workspace directory
app.use(express.static(__dirname));

// --- Server-Side Application State (Central Database) ---
let state = {
  sensors: {
    "sensor-1": {
      id: "sensor-1",
      name: "Sector 1 (Wagle Estate IT Hub)",
      coords: [19.195, 72.955],
      aqi: 35,
      pm25: 8.4,
      pm10: 15.2,
      co2: 405,
      temp: 23.8,
      humidity: 55,
      wind: 10,
      windDir: "NE",
      status: "Good",
      trend: "down",
      history: [38, 37, 36, 35, 34, 35, 35]
    },
    "sensor-2": {
      id: "sensor-2",
      name: "Sector 2 (Majiwada Residential)",
      coords: [19.222, 72.985],
      aqi: 82,
      pm25: 26.8,
      pm10: 42.1,
      co2: 425,
      temp: 22.5,
      humidity: 68,
      wind: 15,
      windDir: "N",
      status: "Moderate",
      trend: "up",
      history: [72, 75, 78, 80, 82, 81, 82]
    },
    "sensor-3": {
      id: "sensor-3",
      name: "Sector 3 (Meadows Green Zone)",
      coords: [19.212, 72.970],
      aqi: 48,
      pm25: 11.5,
      pm10: 22.0,
      co2: 408,
      temp: 21.2,
      humidity: 70,
      wind: 8,
      windDir: "NW",
      status: "Good",
      trend: "down",
      history: [50, 49, 48, 46, 48, 48, 48]
    },
    "sensor-4": {
      id: "sensor-4",
      name: "Sector 4 (Kalyan Industrial Border)",
      coords: [19.245, 73.010],
      aqi: 145,
      pm25: 57.3,
      pm10: 95.2,
      co2: 480,
      temp: 26.4,
      humidity: 45,
      wind: 5,
      windDir: "E",
      status: "Unhealthy",
      trend: "up",
      history: [110, 122, 130, 138, 142, 145, 145]
    }
  },
  citizenReports: [],
  hotspots: [
    {
      id: "hotspot-1",
      name: "Kalyan-Bhiwandi Logistics Hub",
      coords: [19.2465, 73.0075],
      aqi: 145,
      trigger: "Sensor 4 telemetry anomalies + Satellite plume spikes",
      severity: "Critical",
      status: "Action Required",
      recommendedAction: "Water Mist Cannon #3 Deployment",
      actionType: "cannon"
    },
    {
      id: "hotspot-2",
      name: "Majiwada Bridge Construction",
      coords: [19.225, 72.988],
      aqi: 82,
      trigger: "Sensor 2 particulate threshold breach + Construction zone proximity",
      severity: "Severe",
      status: "Action Required",
      recommendedAction: "Cleanup Crew #7 Dispatch",
      actionType: "cleanup"
    }
  ],
  activeDispatches: {},
  otps: {}
};

// --- WebSockets Broadcast Helper ---
function broadcast(data) {
  const message = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

// --- Dynamic Telemetry Simulation Loop ---
// Slightly fluctuates sensor metrics every 3 seconds to keep UI metrics active in real time
setInterval(() => {
  Object.values(state.sensors).forEach(sensor => {
    // Avoid updating sensors that are currently being actively suppressed
    const isSuppressed = Object.values(state.activeDispatches).some(
      d => d.step >= 10 && d.hotspotId === (sensor.id === "sensor-4" ? "hotspot-1" : sensor.id === "sensor-2" ? "hotspot-2" : "")
    );
    if (isSuppressed) return;

    // Small random walk +/- 1 or 2
    const change = Math.random() > 0.5 ? 1 : -1;
    sensor.aqi = Math.max(10, Math.min(250, sensor.aqi + change));
    
    // Scale associated particulates and CO2 proportionally
    const ratio = sensor.aqi / 100;
    sensor.pm25 = parseFloat((25 * ratio + (Math.random() * 0.8)).toFixed(1));
    sensor.pm10 = parseFloat((40 * ratio + (Math.random() * 1.5)).toFixed(1));
    sensor.co2 = Math.round(400 + (120 * ratio) + (Math.random() * 5));

    // Shift temperatures slightly
    sensor.temp = parseFloat((sensor.temp + (Math.random() * 0.2 - 0.1)).toFixed(1));

    // Update status strings
    if (sensor.aqi <= 50) sensor.status = "Good";
    else if (sensor.aqi <= 100) sensor.status = "Moderate";
    else if (sensor.aqi <= 200) sensor.status = "Unhealthy";
    else sensor.status = "Hazardous";

    sensor.trend = change > 0 ? "up" : "down";
    
    // Append to rolling history
    sensor.history.push(sensor.aqi);
    if (sensor.history.length > 7) {
      sensor.history.shift();
    }
  });

  broadcast({
    type: 'SENSOR_UPDATE',
    sensors: state.sensors
  });
}, 3000);

// --- WebSocket Event Router ---
wss.on('connection', (ws) => {
  console.log('Client connected to Airway AI Real-time WebSocket');
  
  // Instantly send initial state snapshot upon handshake
  ws.send(JSON.stringify({
    type: 'INIT',
    sensors: state.sensors,
    citizenReports: state.citizenReports,
    hotspots: state.hotspots,
    activeDispatches: state.activeDispatches
  }));

  ws.on('message', (messageString) => {
    try {
      const data = JSON.parse(messageString);
      console.log(`Received message: ${data.type}`);

      switch (data.type) {
        case 'CREATE_REPORT':
          handleCreateReport(data.report);
          break;
        case 'CREATE_REPLY':
          handleCreateReply(data.reportId, data.text, data.author);
          break;
        case 'DISPATCH':
          handleDispatchMitigation(data.hotspotId, data.actionType);
          break;
        case 'AUTH_SEND_OTP':
          handleAuthSendOtp(ws, data.identifier);
          break;
        case 'AUTH_VERIFY_OTP':
          handleAuthVerifyOtp(ws, data.identifier, data.otp);
          break;
        case 'AUTH_GOOGLE':
          handleAuthGoogle(ws, data.name);
          break;
        default:
          console.warn(`Unknown message type: ${data.type}`);
      }
    } catch (e) {
      console.error('Failed to parse WebSocket message', e);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

// --- Action Handlers ---

// Handles new citizen reports, triggers hot spots dynamically, and broadcasts additions
function handleCreateReport(reportData) {
  const newId = "report-" + (state.citizenReports.length + 1);
  const newReport = {
    id: newId,
    coords: [reportData.lat, reportData.lng],
    hazard: reportData.hazard,
    hazardLabel: getHazardLabel(reportData.hazard),
    severity: reportData.severity,
    description: reportData.description,
    photo: reportData.photo,
    time: "Just now",
    reporter: reportData.reporter || "Citizen Forester",
    verified: true,
    replies: []
  };

  state.citizenReports.unshift(newReport);

  // Broadcast new report to all clients
  broadcast({
    type: 'REPORT_ADDED',
    report: newReport
  });

  // If report is Critical, dynamically insert a Hotspot on the server!
  if (reportData.severity === "Critical") {
    const isSmoke = reportData.hazard === "smoke" || reportData.hazard === "burning";
    const hotspotId = "hotspot-" + (state.hotspots.length + 5);
    const newHotspot = {
      id: hotspotId,
      name: `Sector ${isSmoke ? "4 (Kalyan Industrial)" : "2 (Majiwada)"} Alert`,
      coords: [reportData.lat, reportData.lng],
      aqi: isSmoke ? 165 : 105,
      trigger: `Citizen reported Critical ${newReport.hazardLabel}`,
      severity: "Critical",
      status: "Action Required",
      recommendedAction: isSmoke ? "Water Mist Cannon Deployment" : "Cleanup Crew Dispatch",
      actionType: isSmoke ? "cannon" : "cleanup"
    };

    state.hotspots.push(newHotspot);
    
    broadcast({
      type: 'HOTSPOT_ADDED',
      hotspot: newHotspot
    });

    broadcast({
      type: 'DISPATCH_LOG',
      message: `New pollution hotspot registered via citizen forensics at Sector coordinates [${reportData.lat.toFixed(4)}, ${reportData.lng.toFixed(4)}].`
    });
  }
}

// Handles comment threads on citizen reports
function handleCreateReply(reportId, text, author) {
  const report = state.citizenReports.find(r => r.id === reportId);
  if (!report) return;

  if (!report.replies) {
    report.replies = [];
  }

  const newReply = {
    id: "reply-" + Date.now(),
    text: text,
    author: author || "Municipal Response Team",
    time: "Just now"
  };

  report.replies.push(newReply);

  // Broadcast the update to all clients
  broadcast({
    type: 'REPLY_ADDED',
    reportId: reportId,
    reply: newReply
  });
}

// Authentication Logic
function handleAuthSendOtp(ws, identifier) {
  if (!identifier) return;

  const otp = Math.floor(100000 + Math.random() * 900000);
  state.otps[identifier] = otp;

  console.log(`[SMS/EMAIL GATEWAY SIMULATOR] Sent OTP ${otp} to user ${identifier}`);

  ws.send(JSON.stringify({
    type: 'OTP_SENT',
    identifier: identifier,
    simulatedOtp: otp
  }));
}

function handleAuthVerifyOtp(ws, identifier, otp) {
  if (!identifier || !otp) return;

  const savedOtp = state.otps[identifier];
  if (savedOtp && parseInt(otp) === savedOtp) {
    delete state.otps[identifier];

    ws.send(JSON.stringify({
      type: 'AUTH_SUCCESS',
      user: {
        name: identifier.includes('@') ? identifier.split('@')[0] : identifier,
        identifier: identifier,
        role: 'Resident Forester'
      }
    }));
  } else {
    ws.send(JSON.stringify({
      type: 'AUTH_ERROR',
      message: 'Invalid OTP verification code. Please try again.'
    }));
  }
}

function handleAuthGoogle(ws, name) {
  const displayName = name || 'Thane Citizen';
  ws.send(JSON.stringify({
    type: 'AUTH_SUCCESS',
    user: {
      name: displayName,
      identifier: displayName.toLowerCase().replace(/\s+/g, '.') + '@gmail.com',
      role: 'Verified Contributor'
    }
  }));
}

// Coordinate calculations for real-time dispatch and suppression animations
function handleDispatchMitigation(hotspotId, actionType) {
  const hotspot = state.hotspots.find(h => h.id === hotspotId);
  if (!hotspot) return;

  // Mark in database
  state.activeDispatches[hotspotId] = {
    hotspotId: hotspotId,
    status: "En Route...",
    coords: [19.199, 72.974], // Starts at TMC HQ
    step: 0,
    totalSteps: 15
  };

  broadcast({
    type: 'DISPATCH_STATE_CHANGE',
    activeDispatches: state.activeDispatches,
    hotspotId: hotspotId
  });

  broadcast({
    type: 'DISPATCH_LOG',
    message: `Dispatch command acknowledged: ${hotspot.recommendedAction} deployed to ${hotspot.name}.`
  });

  // Path coordinates simulation loops
  const startCoords = [19.199, 72.974];
  const endCoords = hotspot.coords;
  const totalSteps = 15;
  let currentStep = 0;

  const dispatchTimer = setInterval(() => {
    currentStep++;
    const ratio = currentStep / totalSteps;
    const currentLat = startCoords[0] + (endCoords[0] - startCoords[0]) * ratio;
    const currentLng = startCoords[1] + (endCoords[1] - startCoords[1]) * ratio;

    if (state.activeDispatches[hotspotId]) {
      state.activeDispatches[hotspotId].coords = [currentLat, currentLng];
      state.activeDispatches[hotspotId].step = currentStep;
      
      broadcast({
        type: 'DISPATCH_UPDATE',
        hotspotId: hotspotId,
        coords: [currentLat, currentLng],
        step: currentStep,
        totalSteps: totalSteps
      });
    }

    if (currentStep >= totalSteps) {
      clearInterval(dispatchTimer);
      arriveAndSuppress(hotspotId, hotspot);
    }
  }, 200); // 3 seconds total travel time
}

function arriveAndSuppress(hotspotId, hotspot) {
  if (!state.activeDispatches[hotspotId]) return;

  state.activeDispatches[hotspotId].status = "Suppressing Air Plume...";
  state.activeDispatches[hotspotId].step = 16; // arrived status

  broadcast({
    type: 'DISPATCH_STATE_CHANGE',
    activeDispatches: state.activeDispatches,
    hotspotId: hotspotId
  });

  broadcast({
    type: 'DISPATCH_LOG',
    message: `Response unit arrived at ${hotspot.name}. Initiating active water-suppression/debris cleanup.`,
    isSuccess: true
  });

  // Gradually reduce AQI at the associated sector
  let ticks = 0;
  const totalTicks = 8;
  const targetAqi = hotspotId === "hotspot-1" ? 52 : 40;

  const suppressTimer = setInterval(() => {
    ticks++;
    
    // Find nearby sensor based on target sector
    const sensorId = hotspotId === "hotspot-1" ? "sensor-4" : "sensor-2";
    const sensor = state.sensors[sensorId];
    
    if (sensor) {
      const initialAqi = hotspotId === "hotspot-1" ? 145 : 82;
      const initialPm25 = hotspotId === "hotspot-1" ? 57.3 : 26.8;
      const initialPm10 = hotspotId === "hotspot-1" ? 95.2 : 42.1;

      sensor.aqi = Math.round(initialAqi - (initialAqi - targetAqi) * (ticks / totalTicks));
      sensor.pm25 = parseFloat((initialPm25 - (initialPm25 - (targetAqi/5)) * (ticks / totalTicks)).toFixed(1));
      sensor.pm10 = parseFloat((initialPm10 - (initialPm10 - (targetAqi/2)) * (ticks / totalTicks)).toFixed(1));
      
      if (sensor.aqi <= 50) {
        sensor.status = "Good";
        sensor.trend = "down";
      } else {
        sensor.status = "Moderate";
      }
      sensor.history.push(sensor.aqi);
      if (sensor.history.length > 7) sensor.history.shift();
    }

    broadcast({
      type: 'SENSOR_UPDATE',
      sensors: state.sensors
    });

    if (ticks >= totalTicks) {
      clearInterval(suppressTimer);
      completeSuppression(hotspotId, hotspot);
    }
  }, 500); // 4 seconds total suppression
}

function completeSuppression(hotspotId, hotspot) {
  // Clear from state database
  state.hotspots = state.hotspots.filter(h => h.id !== hotspotId);
  delete state.activeDispatches[hotspotId];

  broadcast({
    type: 'HOTSPOT_RESOLVED',
    hotspotId: hotspotId,
    hotspots: state.hotspots
  });

  broadcast({
    type: 'DISPATCH_LOG',
    message: `Pollution suppressed at ${hotspot.name}. Local environmental standards restored.`,
    isSuccess: true
  });
}

function getHazardLabel(hazard) {
  switch (hazard) {
    case 'smoke': return "Industrial Smoke Plume";
    case 'dust': return "Heavy Dust Leakage";
    case 'burning': return "Illegal Garbage Burning";
    case 'exhaust': return "Severe Vehicle Smog";
    default: return "Environmental Incident";
  }
}

// --- Start Server ---
const PORT = process.env.PORT || 8000;
server.listen(PORT, () => {
  console.log(`Airway AI platform successfully running on http://localhost:${PORT}`);
});
