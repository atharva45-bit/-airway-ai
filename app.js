// -------------------------------------------------------------
// Airway AI - Real-time Google Maps & WebSocket Client
// -------------------------------------------------------------

let map;
let ws;
const mapOverlays = {
  sensors: {},
  reports: {},
  hotspots: {},
  dispatches: {},
  plumes: [],
  windVectors: [],
  predictionPlume: null
};

// Global application state (synchronized with server over WebSockets)
const state = {
  selectedSensorId: "sensor-4",
  sensors: {},
  citizenReports: [],
  hotspots: [],
  activeDispatches: {},
  mapLayers: {
    sensors: true,
    reports: true,
    satellite: true,
    hotspots: true,
    predictions: false,
    wind: true
  },
  tempPin: null,
  timelineIndex: 0,
  isPlayingTimeline: false,
  timelineInterval: null,
  activeChartTab: "24h",
  isSimulationActive: false,
  simulationInterval: null
};

// Custom HTML overlay class for Google Maps to render pulsing HTML/CSS markers
let CustomHTMLMarkerClass;

document.addEventListener("DOMContentLoaded", () => {
  // Initialize Lucide Icons
  lucide.createIcons();

  // --- Sticky Navbar Effect ---
  const navbar = document.getElementById("navbar");
  window.addEventListener("scroll", () => {
    if (window.scrollY > 20) {
      navbar.classList.add("scrolled");
    } else {
      navbar.classList.remove("scrolled");
    }
  });

  // --- Mobile Navigation Menu ---
  const menuToggle = document.getElementById("menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");
  menuToggle.addEventListener("click", () => {
    const isVisible = mobileNav.style.display === "block";
    mobileNav.style.display = isVisible ? "none" : "block";
    menuToggle.innerHTML = isVisible ? '<i data-lucide="menu"></i>' : '<i data-lucide="x"></i>';
    lucide.createIcons();
  });

  // Close mobile nav when link is clicked
  const mobileLinks = mobileNav.querySelectorAll("a");
  mobileLinks.forEach(link => {
    link.addEventListener("click", () => {
      mobileNav.style.display = "none";
      menuToggle.innerHTML = '<i data-lucide="menu"></i>';
      lucide.createIcons();
    });
  });

  // --- Layer toggles ---
  document.getElementById("toggle-satellite").addEventListener("change", (e) => {
    state.mapLayers.satellite = e.target.checked;
    drawSatelliteHeatmap();
  });

  document.getElementById("toggle-sensors").addEventListener("change", (e) => {
    state.mapLayers.sensors = e.target.checked;
    renderSensorMarkers();
  });

  document.getElementById("toggle-reports").addEventListener("change", (e) => {
    state.mapLayers.reports = e.target.checked;
    renderReportMarkers();
  });

  document.getElementById("toggle-hotspots").addEventListener("change", (e) => {
    state.mapLayers.hotspots = e.target.checked;
    renderHotspotHalos();
  });

  document.getElementById("toggle-predictions").addEventListener("change", (e) => {
    state.mapLayers.predictions = e.target.checked;
    drawPredictionPlume();
  });

  document.getElementById("toggle-wind").addEventListener("change", (e) => {
    state.mapLayers.wind = e.target.checked;
    drawWindVectors();
  });

  // --- Geolocation FAB click ---
  document.getElementById("fab-location").addEventListener("click", () => {
    if (map) {
      map.panTo({ lat: 19.218, lng: 72.978 });
      map.setZoom(13);
    }
  });

  // --- Timeline Simulation Slider ---
  const timelineSlider = document.getElementById("timeline-slider");
  const playBtn = document.getElementById("play-timeline-btn");
  const timeDisplay = document.getElementById("time-display");

  const timelineLabels = [
    "08:00 AM (Live)",
    "12:00 PM",
    "04:00 PM",
    "08:00 PM",
    "12:00 AM",
    "04:00 AM",
    "08:00 AM (Next Day)"
  ];

  function updateTimelineStep(index) {
    state.timelineIndex = index;
    timelineSlider.value = index;
    timeDisplay.textContent = timelineLabels[index];

    // Highlight active text label
    const labels = document.querySelectorAll(".timeline-labels span");
    labels.forEach((l, i) => {
      if (i === index) l.classList.add("active");
      else l.classList.remove("active");
    });

    drawSatelliteHeatmap();
    drawWindVectors();
  }

  timelineSlider.addEventListener("input", (e) => {
    updateTimelineStep(parseInt(e.target.value));
  });

  playBtn.addEventListener("click", () => {
    if (state.isPlayingTimeline) {
      clearInterval(state.timelineInterval);
      playBtn.innerHTML = '<i data-lucide="play"></i>';
      state.isPlayingTimeline = false;
    } else {
      playBtn.innerHTML = '<i data-lucide="pause"></i>';
      state.isPlayingTimeline = true;
      
      state.timelineInterval = setInterval(() => {
        let nextIndex = state.timelineIndex + 1;
        if (nextIndex >= timelineLabels.length) {
          nextIndex = 0;
        }
        updateTimelineStep(nextIndex);
      }, 1800);
    }
    lucide.createIcons();
  });

  // --- Chart Tabs Toggle Logic ---
  const btn24h = document.getElementById("btn-chart-24h");
  const btnWeekly = document.getElementById("btn-chart-weekly");

  btn24h.addEventListener("click", () => {
    btn24h.classList.add("active");
    btnWeekly.classList.remove("active");
    state.activeChartTab = "24h";
    renderTrendCharts();
  });

  btnWeekly.addEventListener("click", () => {
    btnWeekly.classList.add("active");
    btn24h.classList.remove("active");
    state.activeChartTab = "weekly";
    renderTrendCharts();
  });

  // --- Auth Modal Tab Toggling ---
  const tabGoogle = document.getElementById("tab-google");
  const tabPhone = document.getElementById("tab-phone");
  const paneGoogle = document.getElementById("pane-google");
  const panePhone = document.getElementById("pane-phone");

  tabGoogle.addEventListener("click", () => {
    tabGoogle.classList.add("active");
    tabPhone.classList.remove("active");
    paneGoogle.classList.remove("hidden");
    panePhone.classList.add("hidden");
  });

  tabPhone.addEventListener("click", () => {
    tabPhone.classList.add("active");
    tabGoogle.classList.remove("active");
    panePhone.classList.remove("hidden");
    paneGoogle.classList.add("hidden");
  });

  // --- Auth Dialog Actions ---
  const signinBtn = document.getElementById("nav-btn-signin");
  const mobileSigninBtn = document.getElementById("mobile-btn-signin");
  const closeBtn = document.getElementById("auth-modal-close");

  if (signinBtn) signinBtn.addEventListener("click", (e) => { e.preventDefault(); openAuthModal(); });
  if (mobileSigninBtn) mobileSigninBtn.addEventListener("click", (e) => { e.preventDefault(); openAuthModal(); });
  if (closeBtn) closeBtn.addEventListener("click", closeAuthModal);

  document.getElementById("btn-google-signin").addEventListener("click", triggerGoogleAuth);
  document.getElementById("btn-send-otp").addEventListener("click", sendOtpCode);
  document.getElementById("btn-verify-otp").addEventListener("click", verifyOtpCode);
  document.getElementById("btn-resend-otp").addEventListener("click", sendOtpCode);

  // --- Mobile Map Controls Collapsible Tray ---
  const mobileToggleBtn = document.getElementById("mobile-controls-toggle-btn");
  const mobileCollapsible = document.getElementById("mobile-controls-collapsible");
  const mobileToggleIcon = document.getElementById("mobile-controls-toggle-icon");

  if (mobileToggleBtn) {
    mobileToggleBtn.addEventListener("click", () => {
      const isExpanded = mobileCollapsible.classList.toggle("expanded");
      mobileToggleBtn.classList.toggle("active", isExpanded);
      if (mobileToggleIcon) {
        mobileToggleIcon.style.transform = isExpanded ? "rotate(180deg)" : "rotate(0deg)";
      }
    });
  }

  // --- Search Lookup ---
  const searchInput = document.getElementById("map-search");
  const searchBtn = document.getElementById("search-btn");

  const neighborhoods = {
    "sector 1": { lat: 19.195, lng: 72.955 },
    "wagle estate": { lat: 19.195, lng: 72.955 },
    "sector 2": { lat: 19.222, lng: 72.985 },
    "majiwada": { lat: 19.222, lng: 72.985 },
    "sector 3": { lat: 19.212, lng: 72.970 },
    "meadows": { lat: 19.212, lng: 72.970 },
    "sector 4": { lat: 19.245, lng: 73.010 },
    "kalyan": { lat: 19.245, lng: 73.010 },
    "thane": { lat: 19.218, lng: 72.978 }
  };

  function handleSearch() {
    const val = searchInput.value.toLowerCase().trim();
    if (!val) return;

    if (neighborhoods[val]) {
      const coords = neighborhoods[val];
      map.panTo(coords);
      map.setZoom(14);
      
      if (val.includes("1") || val.includes("wagle")) {
        state.selectedSensorId = "sensor-1";
      } else if (val.includes("2") || val.includes("majiwada")) {
        state.selectedSensorId = "sensor-2";
      } else if (val.includes("3") || val.includes("meadows")) {
        state.selectedSensorId = "sensor-3";
      } else if (val.includes("4") || val.includes("kalyan")) {
        state.selectedSensorId = "sensor-4";
      }
      updateDashboardUI();
    } else {
      alert(`Neighborhood "${searchInput.value}" not in simulated coverage zone. Try "Wagle Estate", "Majiwada", or "Kalyan".`);
    }
  }

  searchBtn.addEventListener("click", handleSearch);
  searchInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handleSearch();
  });

  // Dynamically load Google Maps script to avoid callback race conditions
  const gmapsScript = document.createElement("script");
  gmapsScript.src = "https://maps.googleapis.com/maps/api/js?callback=initMap&v=weekly";
  gmapsScript.async = true;
  gmapsScript.defer = true;
  document.head.appendChild(gmapsScript);
});

// --- Google Maps Callback Initializer ---
function initMap() {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMap);
    return;
  }
  console.log("Initializing Google Maps Canvas...");

  // Define Custom HTML Overlay Class inheriting from google.maps.OverlayView
  CustomHTMLMarkerClass = class extends google.maps.OverlayView {
    constructor(latlng, element, map) {
      super();
      this.latlng = latlng;
      this.element = element;
      this.setMap(map);
    }
    onAdd() {
      const panes = this.getPanes();
      panes.overlayMouseTarget.appendChild(this.element);
    }
    draw() {
      const overlayProjection = this.getProjection();
      if (!overlayProjection) return;
      const position = overlayProjection.fromLatLngToDivPixel(this.latlng);
      if (!position) return;
      
      this.element.style.left = position.x + 'px';
      this.element.style.top = position.y + 'px';
      this.element.style.position = 'absolute';
      this.element.style.zIndex = '500';
    }
    onRemove() {
      if (this.element.parentNode) {
        this.element.parentNode.removeChild(this.element);
      }
      this.setMap(null);
    }
    setPosition(latlng) {
      this.latlng = latlng;
      this.draw();
    }
  };

  // Google Maps Style Array (Clean light silver/gray theme matching Apple/Stripe aesthetic)
  const mapStyle = [
    { "featureType": "all", "elementType": "labels.text.fill", "stylers": [{"color": "#64748b"}] },
    { "featureType": "all", "elementType": "labels.text.stroke", "stylers": [{"visibility": "on"}, {"color": "#f8fafc"}, {"weight": 2}] },
    { "featureType": "landscape", "elementType": "all", "stylers": [{"color": "#f1f5f9"}] },
    { "featureType": "poi", "elementType": "all", "stylers": [{"visibility": "off"}] },
    { "featureType": "road", "elementType": "all", "stylers": [{"saturation": -100}, {"lightness": 45}] },
    { "featureType": "road.highway", "elementType": "all", "stylers": [{"visibility": "simplified"}] },
    { "featureType": "road.highway", "elementType": "geometry.fill", "stylers": [{"color": "#cbd5e1"}] },
    { "featureType": "water", "elementType": "all", "stylers": [{"color": "#e2e8f0"}] }
  ];

  map = new google.maps.Map(document.getElementById("pollution-map"), {
    center: { lat: 19.218, lng: 72.978 },
    zoom: 13,
    disableDefaultUI: true,
    zoomControl: false,
    styles: mapStyle
  });

  // Map Click Listener to drop pin for citizen reporting
  map.addListener("click", (e) => {
    const lat = e.latLng.lat().toFixed(5);
    const lng = e.latLng.lng().toFixed(5);

    document.getElementById("report-lat").value = lat;
    document.getElementById("report-lng").value = lng;

    if (state.tempPin) {
      state.tempPin.onRemove();
    }

    const pinEl = document.createElement("div");
    pinEl.className = "temp-pin";
    pinEl.style.width = "12px";
    pinEl.style.height = "12px";
    pinEl.style.borderRadius = "50%";
    pinEl.style.backgroundColor = "var(--primary)";
    pinEl.style.border = "2px solid white";
    pinEl.style.boxShadow = "var(--shadow-md)";
    pinEl.style.transform = "translate(-50%, -50%)";

    state.tempPin = new CustomHTMLMarkerClass(e.latLng, pinEl, map);

    if (window.innerWidth <= 768) {
      document.getElementById("insights-section").scrollIntoView({ behavior: "smooth" });
    }
  });

  // Connect to the WebSocket Server once map is initialized
  connectWebSocket();
}

// --- WebSocket Connection ---
function connectWebSocket() {
  const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  
  // PLACEHOLDER: Replace this with your actual Render/Railway backend domain once deployed!
  // Example: "airway-ai-backend.onrender.com" or "airway-ai-production.up.railway.app"
  const productionHost = "silver-forks-rule.loca.lt"; 

  const wsProtocol = (window.location.protocol === 'https:' || !isLocal) ? 'wss://' : 'ws://';
  const wsUrl = isLocal 
    ? wsProtocol + window.location.host
    : wsProtocol + productionHost;
  
  console.log(`Connecting to WebSocket Server: ${wsUrl}...`);
  ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    console.log("WebSocket Handshake Completed.");
    if (state.simulationInterval) {
      clearInterval(state.simulationInterval);
      state.simulationInterval = null;
    }
    state.isSimulationActive = false;
  };

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    
    switch (data.type) {
      case 'INIT':
        state.sensors = data.sensors;
        state.citizenReports = data.citizenReports;
        state.hotspots = data.hotspots;
        state.activeDispatches = data.activeDispatches;
        
        updateDashboardUI();
        renderSensorMarkers();
        renderReportMarkers();
        renderHotspotHalos();
        renderHotspotsUI();
        renderReportsFeedUI();
        drawSatelliteHeatmap();
        drawWindVectors();
        drawPredictionPlume();
        syncReconstructDispatches();
        break;

      case 'SENSOR_UPDATE':
        state.sensors = data.sensors;
        updateDashboardUI();
        renderSensorMarkers();
        break;

      case 'REPORT_ADDED':
        state.citizenReports.unshift(data.report);
        renderReportMarkers();
        renderReportsFeedUI();
        break;

      case 'HOTSPOT_ADDED':
        state.hotspots.push(data.hotspot);
        renderHotspotHalos();
        renderHotspotsUI();
        break;

      case 'HOTSPOT_RESOLVED':
        state.hotspots = data.hotspots;
        
        if (mapOverlays.dispatches[data.hotspotId]) {
          mapOverlays.dispatches[data.hotspotId].onRemove();
          delete mapOverlays.dispatches[data.hotspotId];
        }

        renderHotspotHalos();
        renderHotspotsUI();
        break;

      case 'DISPATCH_STATE_CHANGE':
        state.activeDispatches = data.activeDispatches;
        renderHotspotsUI();
        syncReconstructDispatches();
        break;

      case 'DISPATCH_UPDATE':
        if (state.activeDispatches[data.hotspotId]) {
          state.activeDispatches[data.hotspotId].coords = data.coords;
          state.activeDispatches[data.hotspotId].step = data.step;
        }
        updateDispatchMarker(data.hotspotId, data.coords, data.step, data.totalSteps);
        break;

      case 'REPLY_ADDED':
        const targetReport = state.citizenReports.find(r => r.id === data.reportId);
        if (targetReport) {
          if (!targetReport.replies) targetReport.replies = [];
          targetReport.replies.push(data.reply);
          renderReportsFeedUI();
        }
        break;

      case 'OTP_SENT':
        handleOtpSentCallback(data.identifier, data.simulatedOtp);
        break;

      case 'AUTH_SUCCESS':
        handleAuthSuccessCallback(data.user);
        break;

      case 'AUTH_ERROR':
        handleAuthErrorCallback(data.message);
        break;

      case 'DISPATCH_LOG':
        addDispatchLog(data.message, data.isSuccess);
        break;
    }
  };

  ws.onclose = () => {
    console.warn("WebSocket disconnected. Reconnecting in 5 seconds...");
    startSimulationFallback();
    setTimeout(connectWebSocket, 5000);
  };

  ws.onerror = (err) => {
    console.warn("WebSocket error, fallback to local simulation active.", err);
    startSimulationFallback();
  };
}

// --- Submit User Report Form Handler ---
const reportForm = document.getElementById("citizen-report-form");
reportForm.addEventListener("submit", (e) => {
  e.preventDefault();

  if (!state.user) {
    openAuthModal("Please sign in to submit a citizen report.");
    return;
  }

  const lat = parseFloat(document.getElementById("report-lat").value);
  const lng = parseFloat(document.getElementById("report-lng").value);
  const hazard = document.getElementById("report-hazard").value;
  const severity = document.querySelector('input[name="severity"]:checked').value;
  const description = document.getElementById("report-description").value;
  const photo = document.querySelector('input[name="report-photo"]:checked').value;

  const report = {
    lat,
    lng,
    hazard,
    severity,
    description,
    photo,
    reporter: state.user.name
  };

  // Push to server over WebSockets
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'CREATE_REPORT',
      report: report
    }));
  } else {
    handleLocalReportCreation(report);
  }

  // Reset form and marker
  reportForm.reset();
  if (state.tempPin) {
    state.tempPin.onRemove();
    state.tempPin = null;
  }

  alert("Incident successfully filed! Sending forensics report to the municipal server in real time.");
});

// Listener for dispatch click binding
document.addEventListener("dispatchMitigation", (e) => {
  const { id, type } = e.detail;
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'DISPATCH',
      hotspotId: id,
      actionType: type
    }));
  } else {
    handleLocalDispatchMitigation(id, type);
  }
});

// --- Map Custom Overlay Rendering Logics ---

function renderSensorMarkers() {
  // Clear existing
  Object.values(mapOverlays.sensors).forEach(ov => ov.onRemove());
  mapOverlays.sensors = {};

  if (!state.mapLayers.sensors) return;

  Object.values(state.sensors).forEach(sensor => {
    const severity = getSeverityClass(sensor.aqi);

    const el = document.createElement("div");
    el.className = `sensor-pulse-marker ${severity}`;
    el.style.width = "16px";
    el.style.height = "16px";
    el.style.borderRadius = "50%";
    el.style.border = "2px solid white";
    el.style.boxShadow = "0 0 10px rgba(0, 0, 0, 0.15)";
    el.style.transform = "translate(-50%, -50%)";
    el.style.cursor = "pointer";

    // Bind click event to Custom HTML Marker
    el.addEventListener("click", () => {
      state.selectedSensorId = sensor.id;
      updateDashboardUI();
      document.getElementById("dashboard").scrollIntoView({ behavior: "smooth" });
    });

    const overlay = new CustomHTMLMarkerClass(
      new google.maps.LatLng(sensor.coords[0], sensor.coords[1]),
      el,
      map
    );

    mapOverlays.sensors[sensor.id] = overlay;
  });
}

function renderReportMarkers() {
  Object.values(mapOverlays.reports).forEach(ov => ov.onRemove());
  mapOverlays.reports = {};

  if (!state.mapLayers.reports) return;

  state.citizenReports.forEach(report => {
    let markerColor = "#f59e0b";
    if (report.severity === "Severe") markerColor = "#f97316";
    if (report.severity === "Critical") markerColor = "#ef4444";

    const el = document.createElement("div");
    el.className = "report-pin";
    el.style.width = "14px";
    el.style.height = "14px";
    el.style.borderRadius = "50%";
    el.style.backgroundColor = markerColor;
    el.style.border = "2px solid white";
    el.style.boxShadow = "var(--shadow-sm)";
    el.style.transform = "translate(-50%, -50%)";
    el.style.cursor = "pointer";

    // Google Maps InfoWindow to render popup preview
    const infoWindow = new google.maps.InfoWindow({
      content: `
        <div class="map-popup-card">
          <h4 style="color: var(--primary); font-family: 'Outfit'; margin-bottom: 2px;">${report.hazardLabel}</h4>
          <span style="font-size: 0.75rem; color: var(--text-muted);">Filed by ${report.reporter} &bull; ${report.time}</span>
          <div style="margin: 6px 0;">
            <span class="feed-severity-badge ${report.severity.toLowerCase()}" style="position: static; display: inline-block;">${report.severity}</span>
          </div>
          <p style="font-size: 0.8rem; line-height: 1.4; color: var(--text-muted);">${report.description}</p>
          <img src="${report.photo}" class="popup-img" alt="${report.hazardLabel}">
        </div>
      `,
      pixelOffset: new google.maps.Size(0, -10)
    });

    el.addEventListener("click", () => {
      infoWindow.setPosition(new google.maps.LatLng(report.coords[0], report.coords[1]));
      infoWindow.open(map);
    });

    const overlay = new CustomHTMLMarkerClass(
      new google.maps.LatLng(report.coords[0], report.coords[1]),
      el,
      map
    );

    mapOverlays.reports[report.id] = overlay;
  });
}

function renderHotspotHalos() {
  Object.values(mapOverlays.hotspots).forEach(ov => ov.onRemove());
  mapOverlays.hotspots = {};

  if (!state.mapLayers.hotspots) return;

  state.hotspots.forEach(hotspot => {
    const el = document.createElement("div");
    el.className = "hotspot-halo-marker";
    el.style.width = "44px";
    el.style.height = "44px";
    el.style.transform = "translate(-50%, -50%)";
    el.style.cursor = "pointer";

    const infoWindow = new google.maps.InfoWindow({
      content: `
        <div class="map-popup-card">
          <h4 style="color: var(--danger);"><i data-lucide="flame" style="width: 14px; height: 14px; display: inline; vertical-align: middle; margin-right: 4px;"></i>${hotspot.name}</h4>
          <p style="font-size: 0.85rem; margin-bottom: 4px;">Identified Pollution Hotspot</p>
          <div class="popup-aqi-row">
            <div class="popup-aqi-circle hazardous">${hotspot.aqi}</div>
            <div>
              <strong>Trigger Cause</strong><br>
              <span style="font-size: 0.75rem; color: var(--text-muted);">${hotspot.trigger}</span>
            </div>
          </div>
          <p style="font-size: 0.75rem; margin-top: 6px; border-top: 1px solid var(--border-color); padding-top: 6px;">
            Mitigation Recommended: <br><strong>${hotspot.recommendedAction}</strong>
          </p>
        </div>
      `,
      pixelOffset: new google.maps.Size(0, -22)
    });

    el.addEventListener("click", () => {
      infoWindow.setPosition(new google.maps.LatLng(hotspot.coords[0], hotspot.coords[1]));
      infoWindow.open(map);
      lucide.createIcons();
    });

    const overlay = new CustomHTMLMarkerClass(
      new google.maps.LatLng(hotspot.coords[0], hotspot.coords[1]),
      el,
      map
    );

    mapOverlays.hotspots[hotspot.id] = overlay;
  });
}

function syncReconstructDispatches() {
  // Sync the client display overlay dictionary with the server active dispatch array
  Object.keys(mapOverlays.dispatches).forEach(key => {
    if (!state.activeDispatches[key]) {
      mapOverlays.dispatches[key].onRemove();
      delete mapOverlays.dispatches[key];
    }
  });

  Object.keys(state.activeDispatches).forEach(key => {
    const disp = state.activeDispatches[key];
    if (!mapOverlays.dispatches[key]) {
      const el = document.createElement("div");
      el.id = `dispatch-unit-${key}`;
      el.style.transform = "translate(-50%, -50%)";
      
      const hotspot = state.hotspots.find(h => h.id === key);
      const isCannon = hotspot ? hotspot.actionType === "cannon" : true;

      el.className = disp.step >= 15 ? "dispatch-spray-marker" : "dispatch-unit-marker";
      el.innerHTML = getDispatchIconHtml(isCannon, disp.step >= 15);

      const overlay = new CustomHTMLMarkerClass(
        new google.maps.LatLng(disp.coords[0], disp.coords[1]),
        el,
        map
      );
      mapOverlays.dispatches[key] = overlay;
      lucide.createIcons();
    }
  });
}

function updateDispatchMarker(hotspotId, coords, step, totalSteps) {
  const overlay = mapOverlays.dispatches[hotspotId];
  if (overlay) {
    overlay.setPosition(new google.maps.LatLng(coords[0], coords[1]));
    
    // If it reaches target coords (step 15), transform icon to spray marker
    if (step >= totalSteps) {
      const el = document.getElementById(`dispatch-unit-${hotspotId}`);
      if (el) {
        el.className = "dispatch-spray-marker";
        const hotspot = state.hotspots.find(h => h.id === hotspotId);
        const isCannon = hotspot ? hotspot.actionType === "cannon" : true;
        el.innerHTML = getDispatchIconHtml(isCannon, true);
        lucide.createIcons();
      }
    }
  } else {
    // If not constructed yet, sync and draw
    syncReconstructDispatches();
  }
}

function getDispatchIconHtml(isCannon, isSpraying) {
  if (isSpraying) {
    return isCannon
      ? `<div style="background-color: #0284c7; color: white; border-radius: 50%; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 15px rgba(2, 132, 199, 0.8);"><i data-lucide="cloud-rain" style="width: 16px; height: 16px;" class="animate-pulse"></i></div>`
      : `<div style="background-color: var(--secondary); color: white; border-radius: 50%; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 15px rgba(46, 139, 87, 0.8);"><i data-lucide="spray-can" style="width: 16px; height: 16px;" class="animate-pulse"></i></div>`;
  } else {
    return isCannon
      ? `<div style="background-color: var(--primary); color: white; border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; box-shadow: var(--shadow-lg);"><i data-lucide="droplet" style="width: 14px; height: 14px;"></i></div>`
      : `<div style="background-color: var(--secondary); color: white; border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; box-shadow: var(--shadow-lg);"><i data-lucide="truck" style="width: 14px; height: 14px;"></i></div>`;
  }
}

// --- Satellite Heatmap Visualization using Google Maps Circles ---
const satelliteHeatmapPlumes = [
  { coords: [19.245, 73.010], baseRadius: 1800, baseOpacity: 0.28, color: "#EF4444" },
  { coords: [19.245, 73.010], baseRadius: 900, baseOpacity: 0.25, color: "#F97316" },
  { coords: [19.222, 72.985], baseRadius: 1200, baseOpacity: 0.18, color: "#F59E0B" },
  { coords: [19.195, 72.955], baseRadius: 800, baseOpacity: 0.12, color: "#10B981" }
];

function drawSatelliteHeatmap() {
  // Clear existing circles
  mapOverlays.plumes.forEach(c => c.setMap(null));
  mapOverlays.plumes = [];

  if (!state.mapLayers.satellite || !map) return;

  const shiftLat = state.timelineIndex * 0.0012;
  const shiftLng = state.timelineIndex * 0.0018;
  const sizeMultiplier = 1 + (state.timelineIndex * 0.08);
  const opacityMultiplier = Math.max(0.4, 1 - (state.timelineIndex * 0.07));

  satelliteHeatmapPlumes.forEach(p => {
    const finalCoords = {
      lat: p.coords[0] + shiftLat,
      lng: p.coords[1] + shiftLng
    };

    const plume = new google.maps.Circle({
      strokeColor: "transparent",
      strokeOpacity: 0,
      strokeWeight: 0,
      fillColor: p.color,
      fillOpacity: p.baseOpacity * opacityMultiplier,
      map: map,
      center: finalCoords,
      radius: p.baseRadius * sizeMultiplier,
      clickable: false
    });

    mapOverlays.plumes.push(plume);
  });
}

// --- Wind Vectors Drawing using Google Maps Polylines ---
function drawWindVectors() {
  mapOverlays.windVectors.forEach(v => v.setMap(null));
  mapOverlays.windVectors = [];

  if (!state.mapLayers.wind || !map) return;

  const windGridPoints = [
    [19.240, 72.960], [19.240, 72.980], [19.240, 73.000],
    [19.210, 72.960], [19.210, 72.980], [19.210, 73.000],
    [19.180, 72.960], [19.180, 72.980], [19.180, 73.000]
  ];

  const windAngle = 45 + (state.timelineIndex * 8);

  windGridPoints.forEach(pt => {
    const angleRad = (windAngle + 180) * (Math.PI / 180);
    const dx = Math.sin(angleRad) * 0.004;
    const dy = Math.cos(angleRad) * 0.003;

    const start = { lat: pt[0], lng: pt[1] };
    const end = { lat: pt[0] + dy, lng: pt[1] + dx };

    const line = new google.maps.Polyline({
      path: [start, end],
      geodesic: true,
      strokeColor: "rgba(15, 76, 129, 0.25)",
      strokeOpacity: 1,
      strokeWeight: 2,
      map: map,
      clickable: false
    });
    mapOverlays.windVectors.push(line);

    // Arrowhead shape
    const headAngle1 = angleRad + (150 * Math.PI / 180);
    const headAngle2 = angleRad - (150 * Math.PI / 180);
    const headLen = 0.001;

    const headPt1 = { lat: end.lat + Math.cos(headAngle1) * headLen, lng: end.lng + Math.sin(headAngle1) * headLen };
    const headPt2 = { lat: end.lat + Math.cos(headAngle2) * headLen, lng: end.lng + Math.sin(headAngle2) * headLen };

    const arrowhead = new google.maps.Polygon({
      paths: [end, headPt1, headPt2],
      strokeColor: "rgba(15, 76, 129, 0.35)",
      strokeOpacity: 1,
      strokeWeight: 1,
      fillColor: "rgba(15, 76, 129, 0.35)",
      fillOpacity: 1,
      map: map,
      clickable: false
    });
    mapOverlays.windVectors.push(arrowhead);
  });
}

// --- Render 24h Prediction Plume (Google Maps Circle Overlay) ---
function drawPredictionPlume() {
  if (mapOverlays.predictionPlume) {
    mapOverlays.predictionPlume.setMap(null);
    mapOverlays.predictionPlume = null;
  }

  if (!state.mapLayers.predictions || !map) return;

  mapOverlays.predictionPlume = new google.maps.Circle({
    strokeColor: "transparent",
    strokeOpacity: 0,
    strokeWeight: 0,
    fillColor: "#EF4444",
    fillOpacity: 0.15,
    map: map,
    center: { lat: 19.250, lng: 73.020 },
    radius: 2500,
    clickable: false
  });
}

// --- Dashboard Telemetry Metrics Renderers ---

const sparklineChartInstances = {};

function renderSparklines() {
  const sparklineConfigs = [
    { id: "sparkline-aqi", key: "aqi", color: "rgba(15, 76, 129, 0.8)", fill: "rgba(15, 76, 129, 0.05)" },
    { id: "sparkline-pm25", key: "pm25", color: "rgba(249, 115, 22, 0.8)", fill: "rgba(249, 115, 22, 0.05)" },
    { id: "sparkline-pm10", key: "pm10", color: "rgba(46, 139, 87, 0.8)", fill: "rgba(46, 139, 87, 0.05)" },
    { id: "sparkline-co2", key: "co2", color: "rgba(100, 116, 139, 0.8)", fill: "rgba(100, 116, 139, 0.03)" }
  ];

  sparklineConfigs.forEach(conf => {
    const canvas = document.getElementById(conf.id);
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (sparklineChartInstances[conf.id]) {
      sparklineChartInstances[conf.id].destroy();
    }

    const activeSensor = state.sensors[state.selectedSensorId];
    if (!activeSensor) return;

    const val = activeSensor[conf.key];
    const history = activeSensor.history.map(pt => {
      const ratio = val / activeSensor.aqi;
      return pt * (conf.key === "aqi" ? 1 : ratio);
    });

    const grad = ctx.createLinearGradient(0, 0, 0, 45);
    grad.addColorStop(0, conf.fill);
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");

    sparklineChartInstances[conf.id] = new Chart(ctx, {
      type: "line",
      data: {
        labels: ["", "", "", "", "", "", ""],
        datasets: [{
          data: history,
          borderColor: conf.color,
          borderWidth: 1.5,
          fill: true,
          backgroundColor: grad,
          pointRadius: 0,
          tension: 0.4
        }]
      },
      options: {
        responsive: false,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { display: false },
          y: { display: false, min: Math.min(...history) - 2 }
        }
      }
    });
  });
}

let trendChart = null;

function renderTrendCharts() {
  const canvas = document.getElementById("pollution-trend-chart");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const activeSensor = state.sensors[state.selectedSensorId];
  if (!activeSensor) return;

  if (state.activeChartTab === "24h") {
    // Render 24h Line Chart
    const baseline = activeSensor.aqi;
    const hours = ["08:00 AM", "11:00 AM", "02:00 PM", "05:00 PM", "08:00 PM", "11:00 PM", "02:00 AM", "05:00 AM", "08:00 AM"];
    const predictedAqi = hours.map((h, i) => {
      let multiplier = 1.0;
      if (i === 2) multiplier = 1.25;
      if (i === 3) multiplier = 1.40;
      if (i === 4) multiplier = 1.20;
      if (i === 5) multiplier = 1.05;
      if (i >= 6) multiplier = 0.85;
      return Math.round(baseline * multiplier);
    });

    const chartData = {
      labels: hours,
      datasets: [{
        label: `${activeSensor.name} - Predicted AQI`,
        data: predictedAqi,
        borderColor: "rgba(15, 76, 129, 1)",
        backgroundColor: "rgba(15, 76, 129, 0.05)",
        borderWidth: 2.5,
        tension: 0.35,
        fill: true,
        pointBackgroundColor: "rgba(15, 76, 129, 1)",
        pointRadius: 4,
        pointHoverRadius: 6
      }]
    };

    const chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          mode: "index",
          intersect: false,
          backgroundColor: "rgba(255,255,255,0.95)",
          titleColor: "#1e293b",
          bodyColor: "#64748b",
          borderColor: "#e2e8f0",
          borderWidth: 1,
          padding: 10,
          displayColors: false
        }
      },
      scales: {
        y: {
          grid: { color: "rgba(226, 232, 240, 0.6)" },
          ticks: { color: "#64748b" }
        },
        x: {
          grid: { display: false },
          ticks: { color: "#64748b" }
        }
      }
    };

    if (trendChart && trendChart.config.type === 'line') {
      trendChart.data = chartData;
      trendChart.options = chartOptions;
      trendChart.update();
    } else {
      if (trendChart) trendChart.destroy();
      trendChart = new Chart(ctx, {
        type: 'line',
        data: chartData,
        options: chartOptions
      });
    }
  } else {
    // Render Weekly Bar Chart
    const pm25Base = activeSensor.pm25;
    const pm10Base = activeSensor.pm10;
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

    const chartData = {
      labels: days,
      datasets: [
        {
          label: "PM2.5",
          data: days.map((d, i) => Math.round(pm25Base * (0.8 + Math.sin(i) * 0.2))),
          backgroundColor: "rgba(46, 139, 87, 0.85)",
          borderRadius: 6
        },
        {
          label: "PM10",
          data: days.map((d, i) => Math.round(pm10Base * (0.75 + Math.sin(i + 1) * 0.18))),
          backgroundColor: "rgba(15, 76, 129, 0.85)",
          borderRadius: 6
        }
      ]
    };

    const chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", labels: { color: "#64748b" } }
      },
      scales: {
        y: {
          grid: { color: "rgba(226, 232, 240, 0.6)" },
          ticks: { color: "#64748b" }
        },
        x: {
          grid: { display: false },
          ticks: { color: "#64748b" }
        }
      }
    };

    if (trendChart && trendChart.config.type === 'bar') {
      trendChart.data = chartData;
      trendChart.options = chartOptions;
      trendChart.update();
    } else {
      if (trendChart) trendChart.destroy();
      trendChart = new Chart(ctx, {
        type: 'bar',
        data: chartData,
        options: chartOptions
      });
    }
  }
}

function updateDashboardUI() {
  const sensor = state.sensors[state.selectedSensorId];
  if (!sensor) return;

  document.querySelectorAll(".dashboard-card").forEach(c => c.classList.remove("active-sensor"));
  const activeAqiCard = document.getElementById("card-aqi");
  if (activeAqiCard) activeAqiCard.classList.add("active-sensor");

  document.getElementById("val-aqi").textContent = sensor.aqi;
  document.getElementById("lbl-aqi").textContent = `${sensor.status} (${sensor.aqi <= 50 ? 'Healthy' : sensor.aqi <= 100 ? 'Moderate exposure risk' : 'Unhealthy air warning'})`;
  
  const lblAqi = document.getElementById("lbl-aqi");
  lblAqi.className = "card-subval " + getSeverityTextClass(sensor.aqi);

  document.getElementById("val-pm25").innerHTML = `${sensor.pm25} <span class="unit">µg/m³</span>`;
  const lblPm25 = document.getElementById("lbl-pm25");
  lblPm25.textContent = sensor.pm25 <= 15 ? "Within WHO safe limits" : "Exceeds annual guidelines";
  lblPm25.className = "card-subval " + (sensor.pm25 <= 15 ? "text-green" : "text-orange");

  document.getElementById("val-pm10").innerHTML = `${sensor.pm10} <span class="unit">µg/m³</span>`;
  const lblPm10 = document.getElementById("lbl-pm10");
  lblPm10.textContent = sensor.pm10 <= 45 ? "Within standard limits" : "Elevated dust risk";
  lblPm10.className = "card-subval " + (sensor.pm10 <= 45 ? "text-green" : "text-orange");

  document.getElementById("val-co2").innerHTML = `${sensor.co2} <span class="unit">ppm</span>`;
  const lblCo2 = document.getElementById("lbl-co2");
  lblCo2.textContent = sensor.co2 <= 420 ? "Typical background" : "Elevated greenhouse gases";
  lblCo2.className = "card-subval " + (sensor.co2 <= 420 ? "text-gray" : "text-orange");

  document.getElementById("val-temp").textContent = `${sensor.temp} °C`;
  document.getElementById("val-humidity").textContent = `${sensor.humidity}%`;
  document.getElementById("val-wind").innerHTML = `${sensor.wind} km/h <span class="wind-dir">${sensor.windDir}</span>`;

  updateTrendBadge("trend-aqi", sensor.trend, 12);
  updateTrendBadge("trend-pm25", sensor.pm25 > 20 ? "up" : "down", 8);
  updateTrendBadge("trend-pm10", sensor.pm10 > 40 ? "up" : "down", 3);

  renderSparklines();
  renderTrendCharts();
}

function updateTrendBadge(elemId, direction, val) {
  const el = document.getElementById(elemId);
  if (!el) return;
  
  if (direction === "up") {
    el.className = "trend-badge red";
    el.innerHTML = `<i data-lucide="arrow-up"></i> ${val}% vs last hr`;
  } else if (direction === "down") {
    el.className = "trend-badge green";
    el.innerHTML = `<i data-lucide="arrow-down"></i> ${val}% vs last hr`;
  } else {
    el.className = "trend-badge gray";
    el.innerHTML = `0% change`;
  }
  lucide.createIcons();
}

// --- Active Hotspots list and mitigation dispatch logger ---

function renderHotspotsUI() {
  const container = document.getElementById("hotspot-alerts-list");
  if (!container) return;

  if (state.hotspots.length === 0) {
    container.innerHTML = `
      <div class="alert-card card" style="border-left: 4px solid var(--success);">
        <div class="alert-card-header">
          <span class="alert-card-title" style="color: var(--success);"><i data-lucide="check-circle2" style="color: var(--success);"></i> All Hotspots Resolved</span>
        </div>
        <p class="alert-body-text">Municipal misting and sweepers have successfully reduced pollution clusters. No active danger points.</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  container.innerHTML = "";
  state.hotspots.forEach(hotspot => {
    const isCritical = hotspot.severity === "Critical";
    const badgeClass = isCritical ? "critical-text" : "severe-text";
    const borderClass = isCritical ? "var(--danger)" : "var(--orange)";

    const isDispatching = !!state.activeDispatches[hotspot.id];
    const dispatchStatus = state.activeDispatches[hotspot.id]?.status || "";

    let actionBtnHtml = "";
    if (!isDispatching) {
      actionBtnHtml = `
        <button class="btn btn-sm ${isCritical ? 'btn-primary' : 'btn-secondary'}" onclick="document.dispatchEvent(new CustomEvent('dispatchMitigation', {detail: {id: '${hotspot.id}', type: '${hotspot.actionType}'}}))">
          <i data-lucide="send"></i> Dispatch Crew / Cannons
        </button>
      `;
    } else {
      const iconName = hotspot.actionType === "cannon" ? "droplet" : "truck";
      actionBtnHtml = `
        <button class="btn btn-sm btn-secondary" disabled style="background-color: var(--bg-main); color: var(--text-muted);">
          <i data-lucide="${iconName}" class="animate-spin"></i> ${dispatchStatus}
        </button>
      `;
    }

    const card = document.createElement("div");
    card.className = "alert-card card";
    card.style.borderLeft = `4px solid ${borderClass}`;
    card.innerHTML = `
      <div class="alert-card-header">
        <span class="alert-card-title"><i data-lucide="alert-octagon"></i> ${hotspot.name}</span>
        <span class="alert-time-badge">Detected just now</span>
      </div>
      <div class="alert-metrics">
        <div class="alert-metric ${badgeClass}">AQI: <span class="val">${hotspot.aqi}</span></div>
        <div class="alert-metric">Type: <span class="val" style="text-transform: capitalize;">${hotspot.actionType}</span></div>
      </div>
      <p class="alert-body-text">Correlated: <strong>${hotspot.trigger}</strong>. Immediate air quality threat requiring water-mist cannons or debris cleanup crews.</p>
      <div class="alert-actions">
        ${actionBtnHtml}
      </div>
    `;
    container.appendChild(card);
  });

  lucide.createIcons();
}

function addDispatchLog(message, isSuccess = false) {
  const logsFeed = document.getElementById("dispatch-logs");
  if (!logsFeed) return;

  const emptyLog = logsFeed.querySelector(".empty");
  if (emptyLog) {
    logsFeed.removeChild(emptyLog);
  }

  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  
  const logItem = document.createElement("div");
  logItem.className = "log-item" + (isSuccess ? " dispatch-success" : "");
  logItem.innerHTML = `<span class="time">${timeStr}</span> ${message}`;

  logsFeed.insertBefore(logItem, logsFeed.firstChild);
}

function renderReportsFeedUI() {
  const feed = document.getElementById("citizen-reports-feed");
  if (!feed) return;

  feed.innerHTML = "";
  
  if (state.citizenReports.length === 0) {
    feed.innerHTML = `
      <div class="card" style="grid-column: span 3; padding: 40px; text-align: center; color: var(--text-muted);">
        <i data-lucide="camera-off" style="width: 48px; height: 48px; margin: 0 auto 16px auto; color: var(--text-muted); opacity: 0.6;"></i>
        <h4 style="font-family: 'Outfit'; font-size: 1.2rem; color: var(--text-main); margin-bottom: 8px;">No Reports Logged</h4>
        <p style="font-size: 0.9rem; max-width: 400px; margin: 0 auto;">Citizen-sourced smog/smoke photos will appear here in real time once submitted using the map and portal above.</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  state.citizenReports.forEach(report => {
    let severityClass = "moderate";
    if (report.severity === "Severe") severityClass = "severe";
    if (report.severity === "Critical") severityClass = "critical";

    const card = document.createElement("div");
    card.className = "report-feed-card card";
    card.innerHTML = `
      <div class="feed-img-wrapper">
        <img src="${report.photo}" alt="${report.hazardLabel}">
        <span class="feed-severity-badge ${severityClass}">${report.severity}</span>
      </div>
      <div class="feed-card-body">
        <div class="feed-card-meta">
          <span><i data-lucide="map-pin"></i> [${report.coords[0].toFixed(3)}, ${report.coords[1].toFixed(3)}]</span>
          <span><i data-lucide="clock"></i> ${report.time}</span>
        </div>
        <h4 class="feed-card-title">${report.hazardLabel} Reported</h4>
        <p class="feed-card-desc">${report.description}</p>
        <div style="font-size: 0.75rem; color: var(--text-muted); display: flex; align-items: center; gap: 4px; border-top: 1px solid var(--border-color); padding-top: 10px; margin-top: 6px;">
          <i data-lucide="user" style="width: 12px; height: 12px;"></i> Submitted by: <strong>${report.reporter}</strong>
        </div>

        <!-- Replies / Comments Section -->
        <div class="replies-section" style="margin-top: 15px; border-top: 1px dashed var(--border-color); padding-top: 10px;">
          <h5 style="font-family: 'Outfit'; font-size: 0.85rem; color: var(--text-main); margin-bottom: 8px;">Comments & Actions</h5>
          <div class="replies-list" style="max-height: 120px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px;">
            ${(report.replies && report.replies.length > 0) 
              ? report.replies.map(rep => `
                  <div class="reply-bubble" style="background-color: var(--bg-main); padding: 6px 10px; border-radius: 8px; font-size: 0.8rem;">
                    <div style="display: flex; justify-content: space-between; font-weight: 600; font-size: 0.7rem; color: var(--text-muted); margin-bottom: 2px;">
                      <span>${rep.author}</span>
                      <span>${rep.time}</span>
                    </div>
                    <div>${rep.text}</div>
                  </div>
                `).join('')
              : `<div class="no-replies-placeholder" style="font-size: 0.75rem; color: var(--text-muted); font-style: italic;">No comments yet. Be the first to reply.</div>`
            }
          </div>
          <div class="reply-input-group" style="display: flex; gap: 8px;">
            <input type="text" placeholder="Write a reply..." class="comment-input" style="flex-grow: 1; padding: 6px 10px; border: 1px solid var(--border-color); border-radius: 6px; font-size: 0.8rem; outline: none;" id="comment-input-${report.id}">
            <button class="btn btn-sm btn-primary comment-btn" data-report-id="${report.id}" style="padding: 4px 10px; border-radius: 6px; font-size: 0.75rem;">Reply</button>
          </div>
        </div>
      </div>
    `;
    feed.appendChild(card);
  });

  // Attach event listeners to reply buttons
  feed.querySelectorAll(".comment-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const reportId = btn.getAttribute("data-report-id");
      const input = document.getElementById(`comment-input-${reportId}`);
      const text = input.value.trim();
      if (!text) return;

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'CREATE_REPLY',
          reportId: reportId,
          text: text,
          author: "Citizen Network"
        }));
      } else {
        handleLocalCreateReply(reportId, text, "Citizen Network");
      }

      input.value = "";
    });
  });

  // Attach keypress Enter to inputs as well
  feed.querySelectorAll(".comment-input").forEach(input => {
    input.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        const reportId = input.id.replace("comment-input-", "");
        const text = input.value.trim();
        if (!text) return;

        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'CREATE_REPLY',
            reportId: reportId,
            text: text,
            author: "Citizen Network"
          }));
        } else {
          handleLocalCreateReply(reportId, text, "Citizen Network");
        }

        input.value = "";
      }
    });
  });

  lucide.createIcons();
}

// Helpers
function getSeverityClass(aqi) {
  if (aqi <= 50) return "good";
  if (aqi <= 100) return "moderate";
  if (aqi <= 200) return "unhealthy";
  return "hazardous";
}

function getSeverityTextClass(aqi) {
  if (aqi <= 50) return "text-green";
  if (aqi <= 100) return "text-orange";
  if (aqi <= 200) return "text-orange";
  return "text-red";
}

// --- Authentication Management ---

// Open Authentication Dialog
function openAuthModal(warningMessage = "") {
  const modal = document.getElementById("auth-modal");
  const warningAlert = document.getElementById("auth-warning-alert");
  
  if (warningAlert) {
    if (warningMessage) {
      warningAlert.textContent = warningMessage;
      warningAlert.classList.remove("hidden");
    } else {
      warningAlert.classList.add("hidden");
    }
  }
  
  modal.classList.remove("hidden");
}

// Close Authentication Dialog
function closeAuthModal() {
  const modal = document.getElementById("auth-modal");
  modal.classList.add("hidden");
  
  // Reset fields
  document.getElementById("auth-identifier").value = "";
  document.getElementById("auth-otp-code").value = "";
  document.getElementById("auth-otp-step-1").classList.remove("hidden");
  document.getElementById("auth-otp-step-2").classList.add("hidden");
  
  if (state.otpTimerInterval) {
    clearInterval(state.otpTimerInterval);
  }
}

// Google Auth Simulation
function triggerGoogleAuth() {
  const btn = document.getElementById("btn-google-signin");
  const originalText = btn.innerHTML;
  btn.innerHTML = `<i data-lucide="loader" class="animate-spin"></i> Connecting to Google Account...`;
  lucide.createIcons();
  
  // Simulate Google OAuth Popup window
  setTimeout(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'AUTH_GOOGLE',
        name: 'Atharva K.'
      }));
    }
    btn.innerHTML = originalText;
    lucide.createIcons();
  }, 1500);
}

// Send OTP Simulation
function sendOtpCode() {
  const identifier = document.getElementById("auth-identifier").value.trim();
  if (!identifier) {
    alert("Please enter a valid phone number or email address.");
    return;
  }
  
  const btn = document.getElementById("btn-send-otp");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader" class="animate-spin"></i> Generating OTP...`;
  lucide.createIcons();

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'AUTH_SEND_OTP',
      identifier: identifier
    }));
  }
}

// Callback when server issues OTP
function handleOtpSentCallback(identifier, simulatedOtp) {
  const btn = document.getElementById("btn-send-otp");
  btn.disabled = false;
  btn.innerHTML = `Send OTP Code`;
  lucide.createIcons();

  state.otpIdentifier = identifier;
  state.simulatedOtp = simulatedOtp;

  // Transition to step 2
  document.getElementById("auth-otp-step-1").classList.add("hidden");
  document.getElementById("auth-otp-step-2").classList.remove("hidden");

  // Show dynamic Simulated OTP Toast
  showSimulatedOtpToast(identifier, simulatedOtp);

  // Start timer
  state.otpCountdown = 59;
  const timerDisplay = document.getElementById("otp-countdown");
  const resendBtn = document.getElementById("btn-resend-otp");
  resendBtn.disabled = true;
  
  if (state.otpTimerInterval) clearInterval(state.otpTimerInterval);
  state.otpTimerInterval = setInterval(() => {
    state.otpCountdown--;
    if (timerDisplay) timerDisplay.textContent = state.otpCountdown;
    
    if (state.otpCountdown <= 0) {
      clearInterval(state.otpTimerInterval);
      resendBtn.disabled = false;
      resendBtn.textContent = "Resend Code";
    }
  }, 1000);
}

// Verify OTP
function verifyOtpCode() {
  const code = document.getElementById("auth-otp-code").value.trim();
  if (code.length !== 6 || isNaN(code)) {
    alert("Please enter a valid 6-digit verification code.");
    return;
  }

  const btn = document.getElementById("btn-verify-otp");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader" class="animate-spin"></i> Verifying...`;
  lucide.createIcons();

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'AUTH_VERIFY_OTP',
      identifier: state.otpIdentifier,
      otp: code
    }));
  }
}

// Callback when verify succeeds
function handleAuthSuccessCallback(user) {
  state.user = user;
  
  // Close modal
  closeAuthModal();

  // Show Toast
  showSimulatedOtpToast(user.name, null, `Welcome back! Signed in as ${user.role}.`);

  // Update Navbar UI
  updateNavbarAuthUI();
}

// Callback when verify fails
function handleAuthErrorCallback(errorMsg) {
  const btnVerify = document.getElementById("btn-verify-otp");
  btnVerify.disabled = false;
  btnVerify.innerHTML = `Verify & Log In`;
  lucide.createIcons();

  alert(errorMsg || "Authentication failed. Please verify the code.");
}

// Dynamic Navbar Authentication UI
function updateNavbarAuthUI() {
  const authContainer = document.getElementById("nav-auth-container");
  if (!authContainer) return;

  if (state.user) {
    const initials = state.user.name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
    authContainer.innerHTML = `
      <div class="user-profile-menu" style="display: flex; align-items: center; gap: 12px;">
        <div class="user-avatar" style="width: 32px; height: 32px; background-color: var(--primary); color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.85rem;">${initials}</div>
        <span class="user-name" style="font-size: 0.9rem; font-weight: 600; color: var(--text-main);">${state.user.name}</span>
        <button class="btn btn-sm btn-secondary" id="nav-btn-signout" style="padding: 6px 12px; font-size: 0.8rem;">Sign Out</button>
      </div>
    `;
    
    // Bind signout
    document.getElementById("nav-btn-signout").addEventListener("click", signUserOut);
  } else {
    authContainer.innerHTML = `
      <a href="#" class="btn-link" id="nav-btn-signin">Sign In</a>
      <a href="#map-section" class="btn btn-primary">Get Started</a>
    `;
    
    // Bind signin
    document.getElementById("nav-btn-signin").addEventListener("click", () => openAuthModal());
  }

  // Update mobile sign in text
  const mobileBtn = document.getElementById("mobile-btn-signin");
  if (mobileBtn) {
    if (state.user) {
      mobileBtn.textContent = `Sign Out (${state.user.name})`;
      mobileBtn.onclick = signUserOut;
    } else {
      mobileBtn.textContent = "Sign In";
      mobileBtn.onclick = (e) => {
        e.preventDefault();
        openAuthModal();
      };
    }
  }
}

// Sign Out
function signUserOut(e) {
  if (e) e.preventDefault();
  state.user = null;
  updateNavbarAuthUI();
  showSimulatedOtpToast("", null, "Signed out successfully.");
}

// Render Toast Alert for OTP Simulation
function showSimulatedOtpToast(identifier, otpCode, directMessage = "") {
  const existing = document.getElementById("simulated-otp-toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.id = "simulated-otp-toast";
  toast.className = "otp-toast";

  let bodyHtml = "";
  if (directMessage) {
    bodyHtml = `
      <div class="otp-toast-title">Airway AI Notification</div>
      <div class="otp-toast-body">${directMessage}</div>
    `;
  } else {
    bodyHtml = `
      <div class="otp-toast-title">🔑 SMS/Email Simulator</div>
      <div class="otp-toast-body">
        OTP sent to <strong>${identifier}</strong>:<br>
        Code: <strong style="font-size: 1.1rem; color: var(--accent); letter-spacing: 1px;">${otpCode}</strong>
      </div>
    `;
  }

  toast.innerHTML = `
    <div style="flex-grow: 1;">
      ${bodyHtml}
    </div>
    <button class="otp-toast-close" onclick="this.parentElement.remove()"><i data-lucide="x" style="width: 14px; height: 14px;"></i></button>
  `;

  document.body.appendChild(toast);
  lucide.createIcons();

  setTimeout(() => {
    if (toast.parentElement) toast.remove();
  }, 10000);
}

// --- Local Simulation Fallback (Offline Sandbox Mode) ---

function startSimulationFallback() {
  if (state.isSimulationActive) return;
  state.isSimulationActive = true;
  console.log("⚠️ Local Simulation Fallback Active (WebSocket offline).");

  // Telemetry fluctuation loop
  if (state.simulationInterval) clearInterval(state.simulationInterval);
  state.simulationInterval = setInterval(() => {
    Object.values(state.sensors).forEach(sensor => {
      const isSuppressed = Object.values(state.activeDispatches).some(
        d => d.step >= 10 && d.hotspotId === (sensor.id === "sensor-4" ? "hotspot-1" : sensor.id === "sensor-2" ? "hotspot-2" : "")
      );
      if (isSuppressed) return;

      const change = Math.random() > 0.5 ? 1 : -1;
      sensor.aqi = Math.max(10, Math.min(250, sensor.aqi + change));
      
      const ratio = sensor.aqi / 100;
      sensor.pm25 = parseFloat((25 * ratio + (Math.random() * 0.8)).toFixed(1));
      sensor.pm10 = parseFloat((40 * ratio + (Math.random() * 1.5)).toFixed(1));
      sensor.co2 = Math.round(400 + (120 * ratio) + (Math.random() * 5));
      sensor.temp = parseFloat((sensor.temp + (Math.random() * 0.2 - 0.1)).toFixed(1));
      
      if (sensor.aqi <= 50) sensor.status = "Good";
      else if (sensor.aqi <= 100) sensor.status = "Moderate";
      else if (sensor.aqi <= 200) sensor.status = "Unhealthy";
      else sensor.status = "Hazardous";
    });

    updateDashboardUI();
    renderSensorMarkers();
  }, 3000);
}

function handleLocalReportCreation(reportData) {
  const newId = "report-" + (state.citizenReports.length + 1);
  const newReport = {
    id: newId,
    coords: [reportData.lat, reportData.lng],
    hazard: reportData.hazard,
    hazardLabel: reportData.hazard === 'smoke' ? "Industrial Smoke Plume" : reportData.hazard === 'dust' ? "Heavy Dust Leakage" : reportData.hazard === 'burning' ? "Illegal Garbage Burning" : "Severe Vehicle Smog",
    severity: reportData.severity,
    description: reportData.description,
    photo: reportData.photo,
    time: "Just now",
    reporter: reportData.reporter,
    verified: true,
    replies: []
  };

  state.citizenReports.unshift(newReport);
  renderReportMarkers();
  renderReportsFeedUI();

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
    renderHotspotHalos();
    renderHotspotsUI();

    addDispatchLog(`[Offline Mode] New hotspot detected at Sector coordinates [${reportData.lat.toFixed(4)}, ${reportData.lng.toFixed(4)}].`);
  }
}

function handleLocalCreateReply(reportId, text, author) {
  const report = state.citizenReports.find(r => r.id === reportId);
  if (!report) return;

  if (!report.replies) report.replies = [];
  report.replies.push({
    id: "reply-" + Date.now(),
    text: text,
    author: author,
    time: "Just now"
  });

  renderReportsFeedUI();
}

function handleLocalDispatchMitigation(hotspotId, actionType) {
  const hotspot = state.hotspots.find(h => h.id === hotspotId);
  if (!hotspot) return;

  state.activeDispatches[hotspotId] = {
    hotspotId: hotspotId,
    status: "En Route...",
    coords: [19.199, 72.974],
    step: 0,
    totalSteps: 15
  };

  renderHotspotsUI();
  syncReconstructDispatches();

  addDispatchLog(`[Offline Mode] Dispatching ${actionType === 'cannon' ? 'Water Mist Cannon #3' : 'Cleanup Crew #7'} to ${hotspot.name}...`);

  const dispatchInterval = setInterval(() => {
    const disp = state.activeDispatches[hotspotId];
    if (!disp) {
      clearInterval(dispatchInterval);
      return;
    }

    disp.step++;
    
    const t = disp.step / disp.totalSteps;
    const startLat = 19.199, startLng = 72.974;
    const endLat = hotspot.coords[0], endLng = hotspot.coords[1];
    disp.coords = [
      startLat + (endLat - startLat) * t,
      startLng + (endLng - startLng) * t
    ];

    if (disp.step >= 10) {
      disp.status = "Suppressing pollution...";
      const targetSensorId = hotspotId === "hotspot-1" ? "sensor-4" : hotspotId === "hotspot-2" ? "sensor-2" : "";
      if (targetSensorId && state.sensors[targetSensorId]) {
        state.sensors[targetSensorId].aqi = Math.max(15, state.sensors[targetSensorId].aqi - 8);
        updateDashboardUI();
        renderSensorMarkers();
      }
    }

    updateDispatchMarker(hotspotId, disp.coords, disp.step, disp.totalSteps);
    renderHotspotsUI();

    if (disp.step >= disp.totalSteps) {
      clearInterval(dispatchInterval);
      
      state.hotspots = state.hotspots.filter(h => h.id !== hotspotId);
      delete state.activeDispatches[hotspotId];

      if (mapOverlays.dispatches[hotspotId]) {
        mapOverlays.dispatches[hotspotId].onRemove();
        delete mapOverlays.dispatches[hotspotId];
      }

      renderHotspotHalos();
      renderHotspotsUI();
      addDispatchLog(`[Offline Mode] Pollution suppressed at ${hotspot.name}. Standards restored.`, true);
    }
  }, 300);
}
