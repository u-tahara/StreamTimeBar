export type DisplayToggles = {
  title: boolean;
  remain: boolean;
  endtime: boolean;
  ticks: boolean;
};

export type Mode = "range" | "remain";

export type StreamState = {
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

const DEFAULT_STYLE = {
  accent: "#8F5BFF",
  fg: "#FFFFFF",
  height: 48,
  radius: 16,
};

const MINUTE_MS = 60_000;

function toISO(date: Date): string {
  return new Date(date.getTime()).toISOString();
}

function sanitizeRemainMinutes(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return fallback;
  }
  return Math.min(24 * 60, Math.round(num));
}

function sanitizeExtendMinutes(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return fallback;
  }
  return Math.min(24 * 60, Math.round(num));
}

function sanitizeMarkerUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return trimmed;
  }
  return `/uploads/${trimmed}`;
}

function sanitizeToggles(input?: Partial<DisplayToggles>): DisplayToggles {
  const defaults: DisplayToggles = { title: true, remain: true, endtime: true, ticks: true };
  if (!input) {
    return defaults;
  }
  return {
    title: input.title !== false,
    remain: input.remain !== false,
    endtime: input.endtime !== false,
    ticks: input.ticks !== false,
  };
}

function sanitizeStyle(style?: Partial<StreamState["style"]>): StreamState["style"] {
  const base = { ...DEFAULT_STYLE };
  if (!style) {
    return base;
  }
  return {
    accent: typeof style.accent === "string" && style.accent ? style.accent : base.accent,
    fg: typeof style.fg === "string" && style.fg ? style.fg : base.fg,
    height: Number.isFinite(style.height) ? Number(style.height) : base.height,
    radius: Number.isFinite(style.radius) ? Number(style.radius) : base.radius,
  };
}

function parseDate(input?: string): Date | undefined {
  if (!input) {
    return undefined;
  }
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  return date;
}

export function createDefaultState(now: Date = new Date()): StreamState {
  const start = new Date(now.getTime());
  const end = new Date(now.getTime() + 2 * 60 * MINUTE_MS);
  return {
    mode: "range",
    title: "",
    startISO: toISO(start),
    endISO: toISO(end),
    remainMinutes: 60,
    extendMinutesDefault: 5,
    markerUrl: undefined,
    toggles: { title: true, remain: true, endtime: true, ticks: true },
    style: { ...DEFAULT_STYLE },
  };
}

export function normalizeState(
  input: Partial<StreamState> | undefined,
  previous: StreamState,
  now: Date = new Date()
): StreamState {
  const next: StreamState = { ...previous, style: { ...previous.style }, toggles: { ...previous.toggles } };

  const mode: Mode = input?.mode === "remain" || input?.mode === "range" ? input.mode : previous.mode;
  next.mode = mode;

  const title = typeof input?.title === "string" ? input.title : previous.title;
  next.title = title.slice(0, 120);

  next.extendMinutesDefault = sanitizeExtendMinutes(
    input?.extendMinutesDefault,
    previous.extendMinutesDefault || 5
  );

  next.toggles = sanitizeToggles(input?.toggles || previous.toggles);

  next.style = sanitizeStyle({ ...previous.style, ...input?.style });

  const marker = input?.markerUrl !== undefined ? input.markerUrl : previous.markerUrl;
  next.markerUrl = sanitizeMarkerUrl(marker);

  if (mode === "remain") {
    const remain = sanitizeRemainMinutes(
      input?.remainMinutes !== undefined ? input.remainMinutes : previous.remainMinutes,
      previous.remainMinutes ?? 60
    );
    const start = now;
    const end = new Date(start.getTime() + remain * MINUTE_MS);
    next.remainMinutes = remain;
    next.startISO = toISO(start);
    next.endISO = toISO(end);
  } else {
    const startCandidate = input?.startISO ?? previous.startISO;
    const endCandidate = input?.endISO ?? previous.endISO;
    let start = parseDate(startCandidate) ?? now;
    let end = parseDate(endCandidate) ?? new Date(start.getTime() + MINUTE_MS);
    if (end.getTime() <= start.getTime()) {
      end = new Date(start.getTime() + MINUTE_MS);
    }
    next.startISO = toISO(start);
    next.endISO = toISO(end);
    const derivedRemain = Math.max(1, Math.round((end.getTime() - now.getTime()) / MINUTE_MS));
    next.remainMinutes = sanitizeRemainMinutes(
      input?.remainMinutes ?? previous.remainMinutes,
      derivedRemain
    );
  }

  return next;
}

export function normalizePersistedState(raw: unknown, now: Date = new Date()): StreamState {
  const defaults = createDefaultState(now);
  if (!raw || typeof raw !== "object") {
    return defaults;
  }
  return normalizeState(raw as Partial<StreamState>, defaults, now);
}
