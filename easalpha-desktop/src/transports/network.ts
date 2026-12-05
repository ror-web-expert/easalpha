import net from "node:net";

/**
 * Send raw bytes to host:port (default 9100). The connection is closed gently: we send everything, half-close (FIN)
 * and wait for the printer to close its side, up to `drainMs`. Destroying the socket 150 ms after the write (as
 * before) could drop the tail of a long receipt, cut included, on a printer still reading its buffer.
 */
export function sendToNetworkPrinter(host: string, port: number, data: Buffer, timeoutMs = 5000, drainMs = 3000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!host) return reject(new Error("Network printer has no host address"));
    const socket = new net.Socket();
    let done = false;
    let drainTimer: NodeJS.Timeout | undefined;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      if (drainTimer) clearTimeout(drainTimer);
      socket.destroy();
      err ? reject(err) : resolve();
    };
    socket.setTimeout(timeoutMs);
    socket.once("timeout", () => finish(new Error(`Timed out after ${timeoutMs / 1000} s talking to the printer at ${host}:${port || 9100}. Is it on and on the same network?`)));
    socket.once("error", (e) => finish(new Error(`Cannot reach printer at ${host}:${port || 9100}: ${e.message}`)));
    // Most printers close as soon as they have the job; some never do, so the drain timer ends it all the same.
    socket.once("close", () => finish());
    socket.connect(port || 9100, host, () => {
      socket.end(data, () => {
        socket.setTimeout(0);
        drainTimer = setTimeout(() => finish(), drainMs);
      });
    });
  });
}
