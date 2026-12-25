"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getToken, WS_BASE } from "@/lib/api";
import type { WsEvent } from "@/types";

export interface ApiState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: React.Dispatch<React.SetStateAction<T | null>>;
}

/** Small data-fetching hook with stale-response protection and manual reload. */
export function useApi<T>(loader: () => Promise<T>, deps: unknown[] = [], enabled = true): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    loaderRef
      .current()
      .then((result) => {
        if (alive) setData(result);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "Something went wrong");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, enabled]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload, setData };
}

export type WsStatus = "connecting" | "connected" | "disconnected";

/** WebSocket subscription with auto-reconnect. Demo Mode allows anonymous read-only subscriptions. */
export function useWs(channel: "agents" | "incidents", onEvent?: (event: WsEvent) => void, enabled = true): WsStatus {
  const [status, setStatus] = useState<WsStatus>("connecting");
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      setStatus("disconnected");
      return;
    }
    let closedByUs = false;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const connect = () => {
      const token = getToken();
      const url = `${WS_BASE}/ws/${channel}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
      setStatus("connecting");
      try {
        socket = new WebSocket(url);
      } catch {
        setStatus("disconnected");
        scheduleReconnect();
        return;
      }
      socket.onopen = () => {
        attempt = 0;
        setStatus("connected");
        pingTimer = setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) socket.send("ping");
        }, 25000);
      };
      socket.onmessage = (message) => {
        try {
          const parsed = JSON.parse(message.data as string) as WsEvent;
          if (parsed.type === "pong") return;
          handlerRef.current?.(parsed);
        } catch {
          /* ignore malformed frames */
        }
      };
      socket.onclose = () => {
        if (pingTimer) clearInterval(pingTimer);
        if (closedByUs) return;
        setStatus("disconnected");
        scheduleReconnect();
      };
      socket.onerror = () => {
        socket?.close();
      };
    };

    const scheduleReconnect = () => {
      if (closedByUs) return;
      const delay = Math.min(10000, 1500 * 2 ** Math.min(attempt, 3));
      attempt += 1;
      retryTimer = setTimeout(connect, delay);
    };

    connect();
    return () => {
      closedByUs = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (pingTimer) clearInterval(pingTimer);
      socket?.close();
    };
  }, [channel, enabled]);

  return status;
}

/** Client-only clock to avoid server/client hydration mismatches. */
export function useNow(intervalMs = 30000): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
