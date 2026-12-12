import type { ClockPort, WebSocketPort } from 'lg-webos-remote/browser';
import type { ConnectTv } from '../../runtime/ports.ts';

/** מחבר את ספריית השלט ללקוח ה־WebSocket של השרת, שמקבל גם תעודה עצמית של המסך. */
export function webosPort(connectTv: ConnectTv): WebSocketPort {
  return (url, _kind, events) => {
    let ended = false;
    const closed = (cause?: unknown) => {
      if (ended) return;
      ended = true;
      events.closed(cause);
    };
    const socket = connectTv(new URL(url), {
      open: () => events.ready(),
      message: (data) => ended || events.message(String(data)),
      close: () => closed(),
      error: () => closed(new Error('TV socket error'))
    });
    return {
      send(text) {
        if (socket.readyState !== 1) throw new Error('WebSocket is not open');
        socket.send(text);
      },
      close: () => socket.close()
    };
  };
}

export const systemClock: ClockPort = {
  after(ms, callback) {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  }
};
