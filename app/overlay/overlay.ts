import { io } from "socket.io-client";

type Mode = "range" | "remain";

type DisplayToggles = {
  title: boolean;
  remain: boolean;
  endtime: boolean;
  ticks: boolean;
};

type StreamState = {
  mode: Mode;
  title: string;
  startISO?: string;
  endISO?: string;
  remainMinutes?: number;
  extendMinutesDefault: number;
  markerUrl?: string;
  toggles: DisplayToggles;
  style: {
    accent: string;
    fg: string;
    height: number;
    radius: number;
  };
};

const progressFill = document.getElementById("progressFill") as HTMLDivElement;
const progressMask = document.getElementById("progressMask") as HTMLDivElement;
const markerImage = document.getElementById("markerImage") as HTMLImageElement;
const titleText = document.getElementById("titleText") as HTMLDivElement;
const remainText = document.getElementById("remainText") as HTMLSpanElement;
const endText = document.getElementById("endText") as HTMLSpanElement;
const overtimeBadge = document.getElementById("overtimeBadge") as HTMLDivElement;
const overlayRoot = document.getElementById("overlay-root") as HTMLDivElement;
const tickContainer = document.getElementById("tickContainer") as HTMLDivElement;

let currentState: StreamState | null = null;
let updateInterval: number | null = null;
let startTimeout: number | null = null;

const socket = io("http://localhost:3210", {
  transports: ["websocket", "polling"],
});

socket.on("state", (state: StreamState) => {
  currentState = state;
  applyStyle(state);
  ensureTicks();
  updateStaticVisibility(state);
  updateOnce();
  startAlignedTimer();
});

function applyStyle(state: StreamState) {
  const root = document.documentElement;
  root.style.setProperty("--accent", state.style.accent);
  root.style.setProperty("--fg", state.style.fg);
  root.style.setProperty("--bar-height", `${state.style.height}px`);
  root.style.setProperty("--bar-radius", `${state.style.radius}px`);
}

function ensureTicks() {
  if (tickContainer.childElementCount > 0) {
    return;
  }
  for (let i = 0; i <= 10; i += 1) {
    const tick = document.createElement("div");
    tick.className = "tick";
    tick.style.left = `${i * 10}%`;
    const label = document.createElement("span");
    label.className = "tick-label";
    label.textContent = `${i * 10}%`;
    tick.appendChild(label);
    tickContainer.appendChild(tick);
  }
}

function updateStaticVisibility(state: StreamState) {
  overlayRoot.classList.toggle("hide-title", !state.toggles.title);
  overlayRoot.classList.toggle("hide-remain", !state.toggles.remain);
  overlayRoot.classList.toggle("hide-end", !state.toggles.endtime);
  overlayRoot.classList.toggle("hide-ticks", !state.toggles.ticks);
}

function startAlignedTimer() {
  if (updateInterval) {
    window.clearInterval(updateInterval);
    updateInterval = null;
  }
  if (startTimeout) {
    window.clearTimeout(startTimeout);
    startTimeout = null;
  }
  const now = Date.now();
  const delay = 1000 - (now % 1000);
  startTimeout = window.setTimeout(() => {
    updateOnce();
    updateInterval = window.setInterval(updateOnce, 1000);
  }, delay);
}

function updateOnce() {
  if (!currentState) {
    return;
  }
  const start = currentState.startISO ? new Date(currentState.startISO) : null;
  const end = currentState.endISO ? new Date(currentState.endISO) : null;
  const now = new Date();
  let progress = 0;
  let remainMs = 0;
  if (start && end) {
    const duration = end.getTime() - start.getTime();
    const elapsed = now.getTime() - start.getTime();
    progress = duration > 0 ? Math.min(1, Math.max(0, elapsed / duration)) : 0;
    remainMs = end.getTime() - now.getTime();
  }

  const overtime = remainMs < 0;
  overlayRoot.classList.toggle("overtime", overtime);
  overtimeBadge.setAttribute("aria-hidden", overtime ? "false" : "true");

  const percent = progress * 100;
  progressFill.style.width = `${percent}%`;
  progressMask.style.width = `${percent}%`;

  if (currentState.markerUrl) {
    const url = resolveMarkerUrl(currentState.markerUrl);
    markerImage.src = url;
    markerImage.classList.remove("hidden");
    markerImage.style.left = `${percent}%`;
  } else {
    markerImage.classList.add("hidden");
  }

  titleText.textContent = currentState.title ?? "";
  remainText.textContent = formatRemain(remainMs);
  endText.textContent = end ? formatEnd(end) : "";
}

function formatRemain(remainMs: number): string {
  const abs = Math.abs(remainMs);
  const sign = remainMs < 0 ? "-" : "";
  const totalSeconds = Math.floor(abs / 1000);
  const hours = Math.floor(totalSeconds / 3600)
    .toString()
    .padStart(2, "0");
  const minutes = Math.floor((totalSeconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const seconds = Math.floor(totalSeconds % 60)
    .toString()
    .padStart(2, "0");
  return `${sign}${hours}:${minutes}:${seconds}`;
}

function formatEnd(date: Date): string {
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  return `${hours}:${minutes}`;
}

function resolveMarkerUrl(url: string): string {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  return `http://localhost:3210${url}`;
}

window.addEventListener("beforeunload", () => {
  if (updateInterval) {
    window.clearInterval(updateInterval);
  }
  if (startTimeout) {
    window.clearTimeout(startTimeout);
  }
  socket.disconnect();
});
