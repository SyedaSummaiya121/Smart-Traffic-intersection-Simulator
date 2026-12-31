import type { ConnectionStatus, SimulationEvent } from '../types/simulation';

type EventHandler = (event: SimulationEvent) => void;
type StatusHandler = (status: ConnectionStatus) => void;

function buildWebSocketUrl(): string {
  const customWs = import.meta.env.VITE_WS_URL;
  if (customWs) return customWs;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/simulation`;
}

export class SimulationWebSocketClient {
  private ws: WebSocket | null = null;
  private eventHandlers = new Set<EventHandler>();
  private statusHandlers = new Set<StatusHandler>();
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private attempt = 0;
  private disposed = false;
  private status: ConnectionStatus = 'disconnected';

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.disposed = false;
    this.updateStatus('connecting');

    const url = buildWebSocketUrl();
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.disposed) {
        socket.close();
        return;
      }
      this.attempt = 0;
      this.updateStatus('connected');
      this.startPing();
    };

    socket.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as SimulationEvent | { type: string };
        if (!parsed || parsed.type === 'pong') return;
        this.eventHandlers.forEach((handler) => handler(parsed as SimulationEvent));
      } catch {
        // Ignore malformed non-JSON messages.
      }
    };

    socket.onclose = () => {
      this.stopPing();
      this.ws = null;
      if (!this.disposed) {
        this.updateStatus('disconnected');
        this.scheduleReconnect();
      }
    };

    socket.onerror = () => {
      // onclose handles cleanup and reconnection.
      socket.close();
    };
  }

  disconnect(): void {
    this.disposed = true;
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.updateStatus('disconnected');
  }

  onEvent(handler: EventHandler): () => void {
    this.eventHandlers.add(handler);
    return () => {
      this.eventHandlers.delete(handler);
    };
  }

  onStatus(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler);
    handler(this.status);
    return () => {
      this.statusHandlers.delete(handler);
    };
  }

  private updateStatus(next: ConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.statusHandlers.forEach((handler) => handler(next));
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send('ping');
      }
    }, 15000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.disposed) return;
    const delayMs = Math.min(8000, 600 * Math.pow(1.5, this.attempt));
    this.attempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }
}
