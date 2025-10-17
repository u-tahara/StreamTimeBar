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

const API_BASE = "http://localhost:3210";

const form = document.getElementById("stateForm") as HTMLFormElement;
const titleInput = document.getElementById("titleInput") as HTMLInputElement;
const modeRadios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="mode"]'));
const startInput = document.getElementById("startInput") as HTMLInputElement;
const endInput = document.getElementById("endInput") as HTMLInputElement;
const remainInput = document.getElementById("remainInput") as HTMLInputElement;
const rangeInputs = document.getElementById("rangeInputs") as HTMLDivElement;
const remainInputs = document.getElementById("remainInputs") as HTMLDivElement;
const extendInput = document.getElementById("extendInput") as HTMLInputElement;
const extendButton = document.getElementById("extendButton") as HTMLButtonElement;
const dropZone = document.getElementById("dropZone") as HTMLDivElement;
const fileInput = document.getElementById("fileInput") as HTMLInputElement;
const fileButton = document.getElementById("fileButton") as HTMLButtonElement;
const markerName = document.getElementById("markerName") as HTMLSpanElement;
const statusText = document.getElementById("status") as HTMLSpanElement;
const previewRoot = document.getElementById("previewRoot") as HTMLDivElement;
const previewProgress = document.getElementById("previewProgress") as HTMLDivElement;
const previewMarker = document.getElementById("previewMarker") as HTMLDivElement;
const previewTicks = document.getElementById("previewTicks") as HTMLDivElement;
const previewTitle = document.getElementById("previewTitle") as HTMLDivElement;
const previewRemain = document.getElementById("previewRemain") as HTMLSpanElement;
const previewEnd = document.getElementById("previewEnd") as HTMLSpanElement;

const toggleInputs = Array.from(
  document.querySelectorAll<HTMLInputElement>('.toggles input[type="checkbox"]')
);

let currentState: StreamState | null = null;
let markerUrl: string | undefined;
let previewInterval: number | null = null;
let previewTimeout: number | null = null;
let previewState: StreamState | null = null;

const socket = io(API_BASE, { transports: ["websocket", "polling"] });

socket.on("state", (state: StreamState) => {
  currentState = state;
  markerUrl = state.markerUrl;
  populateForm(state);
  updatePreviewState(state);
  schedulePreviewUpdates();
});

void loadInitialState();
attachEvents();

async function loadInitialState() {
  try {
    const response = await fetch(`${API_BASE}/api/state`);
    if (!response.ok) {
      throw new Error(`状態取得に失敗しました (${response.status})`);
    }
    const state = (await response.json()) as StreamState;
    currentState = state;
    markerUrl = state.markerUrl;
    populateForm(state);
    updatePreviewState(state);
    schedulePreviewUpdates();
  } catch (error) {
    console.error(error);
    setStatus("状態の取得に失敗しました", true);
  }
}

function attachEvents() {
  modeRadios.forEach((radio) => {
    radio.addEventListener("change", () => {
      toggleModeInputs(getSelectedMode());
      refreshPreviewFromForm();
    });
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await submitState();
  });

  extendButton.addEventListener("click", async () => {
    await extendEndTime();
  });

  fileButton.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (file) {
      await uploadMarker(file);
      fileInput.value = "";
    }
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      dropZone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      dropZone.classList.remove("dragover");
    });
  });

  dropZone.addEventListener("drop", async (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      await uploadMarker(file);
    }
  });

  toggleInputs.forEach((input) => {
    input.addEventListener("change", () => {
      refreshPreviewFromForm();
    });
  });

  [titleInput, startInput, endInput, remainInput].forEach((input) => {
    input.addEventListener("input", () => {
      refreshPreviewFromForm();
    });
  });
}

function getSelectedMode(): Mode {
  const checked = modeRadios.find((radio) => radio.checked);
  return (checked?.value as Mode) ?? "range";
}

function toggleModeInputs(mode: Mode) {
  if (mode === "range") {
    rangeInputs.classList.remove("hidden");
    remainInputs.classList.add("hidden");
  } else {
    rangeInputs.classList.add("hidden");
    remainInputs.classList.remove("hidden");
  }
}

function populateForm(state: StreamState) {
  titleInput.value = state.title ?? "";
  extendInput.value = String(state.extendMinutesDefault ?? 5);
  markerName.textContent = markerDisplayName(state.markerUrl);

  toggleInputs.forEach((input) => {
    const key = input.dataset.toggle as keyof DisplayToggles;
    input.checked = state.toggles[key];
  });

  modeRadios.forEach((radio) => {
    radio.checked = radio.value === state.mode;
  });
  toggleModeInputs(state.mode);

  startInput.value = state.startISO ? toLocalInput(state.startISO) : "";
  endInput.value = state.endISO ? toLocalInput(state.endISO) : "";
  remainInput.value = state.remainMinutes !== undefined ? String(state.remainMinutes) : "60";
}

function markerDisplayName(url?: string): string {
  if (!url) {
    return "未選択";
  }
  const parts = url.split("/");
  return parts[parts.length - 1] || url;
}

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

async function submitState() {
  const payload = collectFormState();
  try {
    const response = await fetch(`${API_BASE}/api/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`更新に失敗しました (${response.status})`);
    }
    const updated = (await response.json()) as StreamState;
    currentState = updated;
    markerUrl = updated.markerUrl;
    populateForm(updated);
    updatePreviewState(updated);
    schedulePreviewUpdates();
    setStatus("設定を更新しました", false);
  } catch (error) {
    console.error(error);
    setStatus("更新に失敗しました", true);
  }
}

async function extendEndTime() {
  if (!currentState?.endISO || !currentState.startISO) {
    setStatus("現在の状態に終了時刻がありません", true);
    return;
  }
  const extendMinutes = Number(extendInput.value);
  if (!Number.isFinite(extendMinutes) || extendMinutes <= 0) {
    setStatus("延長時間は1以上で入力してください", true);
    return;
  }
  const rounded = Math.round(extendMinutes);
  const toggles = getToggleState();
  let payload: Partial<StreamState>;
  if (currentState.mode === "remain") {
    const now = new Date();
    const end = new Date(currentState.endISO);
    const remainNow = Math.max(0, Math.round((end.getTime() - now.getTime()) / 60000));
    const nextRemain = Math.max(1, remainNow + rounded);
    payload = {
      mode: "remain",
      title: currentState.title,
      remainMinutes: nextRemain,
      extendMinutesDefault: rounded,
      markerUrl,
      toggles,
    };
  } else {
    const end = new Date(currentState.endISO);
    end.setMinutes(end.getMinutes() + rounded);
    payload = {
      mode: "range",
      title: currentState.title,
      startISO: currentState.startISO,
      endISO: end.toISOString(),
      extendMinutesDefault: rounded,
      markerUrl,
      toggles,
    };
  }
  try {
    const response = await fetch(`${API_BASE}/api/state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`延長に失敗しました (${response.status})`);
    }
    const updated = (await response.json()) as StreamState;
    currentState = updated;
    markerUrl = updated.markerUrl;
    populateForm(updated);
    updatePreviewState(updated);
    schedulePreviewUpdates();
    setStatus(`終了時刻を ${rounded} 分延長しました`, false);
  } catch (error) {
    console.error(error);
    setStatus("延長に失敗しました", true);
  }
}

function collectFormState(): Partial<StreamState> {
  const mode = getSelectedMode();
  const toggles = getToggleState();

  const payload: Partial<StreamState> = {
    mode,
    title: titleInput.value.trim(),
    extendMinutesDefault: Number(extendInput.value) || currentState?.extendMinutesDefault || 5,
    toggles,
    markerUrl,
  };

  if (mode === "range") {
    if (startInput.value) {
      payload.startISO = new Date(startInput.value).toISOString();
    }
    if (endInput.value) {
      payload.endISO = new Date(endInput.value).toISOString();
    }
  } else {
    const remainValue = Number(remainInput.value);
    if (Number.isFinite(remainValue) && remainValue > 0) {
      payload.remainMinutes = Math.round(remainValue);
    } else {
      payload.remainMinutes = currentState?.remainMinutes ?? 60;
    }
  }

  return payload;
}

function getToggleState(): DisplayToggles {
  const toggles: DisplayToggles = { title: true, remain: true, endtime: true, ticks: true };
  toggleInputs.forEach((input) => {
    const key = input.dataset.toggle as keyof DisplayToggles;
    toggles[key] = input.checked;
  });
  return toggles;
}

function refreshPreviewFromForm() {
  const preview = buildPreviewState();
  if (preview) {
    updatePreviewState(preview);
    schedulePreviewUpdates();
  }
}

function buildPreviewState(): StreamState | null {
  const base = previewState ?? currentState;
  if (!base) {
    return null;
  }
  const mode = getSelectedMode();
  const toggles = getToggleState();
  const title = titleInput.value.trim();
  const extendDefault = Number(extendInput.value);
  const extendMinutesDefault =
    Number.isFinite(extendDefault) && extendDefault > 0
      ? Math.round(extendDefault)
      : base.extendMinutesDefault;

  let startISO = base.startISO;
  let endISO = base.endISO;
  let remainMinutes = base.remainMinutes;

  if (mode === "range") {
    if (startInput.value) {
      startISO = new Date(startInput.value).toISOString();
    }
    if (endInput.value) {
      endISO = new Date(endInput.value).toISOString();
    }
  } else {
    const remainValue = Number(remainInput.value);
    const remain =
      Number.isFinite(remainValue) && remainValue > 0
        ? Math.round(remainValue)
        : base.remainMinutes ?? 60;
    const now = new Date();
    startISO = now.toISOString();
    endISO = new Date(now.getTime() + remain * 60000).toISOString();
    remainMinutes = remain;
  }

  if (!startISO || !endISO) {
    return null;
  }

  return {
    mode,
    title,
    startISO,
    endISO,
    remainMinutes,
    extendMinutesDefault,
    markerUrl,
    toggles,
    style: base.style,
  };
}

function setStatus(message: string, isError: boolean) {
  statusText.textContent = message;
  statusText.style.color = isError ? "#ff8080" : "var(--fg-muted)";
}

async function uploadMarker(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  try {
    const response = await fetch(`${API_BASE}/api/upload`, {
      method: "POST",
      body: formData,
    });
    if (!response.ok) {
      throw new Error(`アップロードに失敗しました (${response.status})`);
    }
    const data = (await response.json()) as { url: string };
    markerUrl = data.url;
    markerName.textContent = file.name;
    setStatus("マーカー画像をアップロードしました", false);
    refreshPreviewFromForm();
  } catch (error) {
    console.error(error);
    setStatus("マーカーのアップロードに失敗しました", true);
  }
}

function updatePreviewState(state: StreamState) {
  if (!state.startISO || !state.endISO) {
    return;
  }
  previewState = {
    ...state,
    toggles: { ...state.toggles },
  };
  previewRoot.classList.toggle("hide-title", !state.toggles.title);
  previewRoot.classList.toggle("hide-remain", !state.toggles.remain);
  previewRoot.classList.toggle("hide-end", !state.toggles.endtime);
  previewRoot.classList.toggle("hide-ticks", !state.toggles.ticks);
  previewTitle.textContent = state.title ?? "";
  updatePreviewMetrics(previewState);
}

function schedulePreviewUpdates() {
  if (previewInterval) {
    window.clearInterval(previewInterval);
    previewInterval = null;
  }
  if (previewTimeout) {
    window.clearTimeout(previewTimeout);
    previewTimeout = null;
  }
  if (!previewState?.startISO || !previewState.endISO) {
    return;
  }
  const now = Date.now();
  const delay = 1000 - (now % 1000);
  previewTimeout = window.setTimeout(() => {
    if (previewState) {
      updatePreviewMetrics(previewState);
    }
    previewInterval = window.setInterval(() => {
      if (previewState) {
        updatePreviewMetrics(previewState);
      }
    }, 1000);
  }, delay);
}

function updatePreviewMetrics(state: StreamState) {
  const start = state.startISO ? new Date(state.startISO) : null;
  const end = state.endISO ? new Date(state.endISO) : null;
  if (!start || !end) {
    return;
  }
  const now = new Date();
  const duration = end.getTime() - start.getTime();
  const elapsed = now.getTime() - start.getTime();
  const progress = duration > 0 ? Math.min(1, Math.max(0, elapsed / duration)) : 0;
  const remainMs = end.getTime() - now.getTime();
  const percent = progress * 100;
  previewProgress.style.width = `${percent}%`;
  previewRemain.textContent = formatRemain(remainMs);
  previewEnd.textContent = formatEnd(end);

  if (markerUrl) {
    previewMarker.style.left = `${percent}%`;
    previewMarker.classList.add("visible");
  } else {
    previewMarker.classList.remove("visible");
  }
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

window.addEventListener("beforeunload", () => {
  if (previewInterval) {
    window.clearInterval(previewInterval);
  }
  if (previewTimeout) {
    window.clearTimeout(previewTimeout);
  }
  socket.disconnect();
});
