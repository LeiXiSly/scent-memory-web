export interface ScentPort {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
}

type SerialNavigator = Navigator & { serial?: { requestPort(): Promise<ScentPort> } };

export function requestScentPort() {
  const serial = (navigator as SerialNavigator).serial;
  if (!serial) throw new Error("Open the local website in desktop Edge or Chrome to connect USB.");
  return serial.requestPort();
}

type Pending = { resolve: (value: string) => void; reject: (error: Error) => void };
export type ScentMode = "GPIO" | "SIM";

export class ScentSerial {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private port: ScentPort;
  private report: (state: "ON" | "OFF" | "DISCONNECTED") => void;
  private pending = new Map<number, Pending>();
  private sequence = 0;
  private closing = false;

  private constructor(port: ScentPort, report: ScentSerial["report"]) {
    if (!port.readable || !port.writable) throw new Error("The USB port is unavailable.");
    this.port = port;
    this.reader = port.readable.getReader();
    this.writer = port.writable.getWriter();
    this.report = report;
    void this.readReplies();
  }

  static async open(port: ScentPort, report: ScentSerial["report"]) {
    await port.open({ baudRate: 115200 });
    let device: ScentSerial | undefined;
    try {
      device = new ScentSerial(port, report);
      // Some USB to UART bridges reset the board when the port opens.
      await new Promise(resolve => setTimeout(resolve, 1000));
      const ready = await device.send("HELLO");
      if (ready !== "READY GPIO" && ready !== "READY SIM") throw new Error("The board did not identify itself as the scent controller.");
      const mode: ScentMode = ready === "READY GPIO" ? "GPIO" : "SIM";
      return { device, mode };
    } catch (error) {
      if (device) await device.close();
      else await port.close().catch(() => {});
      throw error;
    }
  }

  async mix(channels: number[]) {
    if (await this.send(`MIX ${channels.join(" ")}`) !== "ON") throw new Error("The device rejected the scent mix.");
  }

  async stop() {
    if (await this.send("STOP") !== "OFF") throw new Error("The device did not confirm stop.");
  }

  async close() {
    if (this.closing) return;
    this.closing = true;
    this.rejectPending();
    await Promise.allSettled([this.reader.cancel(), this.writer.abort()]);
    this.writer.releaseLock();
    await this.port.close().catch(() => {});
  }

  private send(command: string) {
    if (this.closing) return Promise.reject(new Error("The USB port is closed."));
    const id = ++this.sequence;
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("The ESP32 did not reply. Check the USB connection and controller sketch."));
      }, 2400);
      this.pending.set(id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); },
      });
      void this.writer.write(new TextEncoder().encode(`SCENT1 ${id} ${command}\n`)).catch(() => {
        this.pending.get(id)?.reject(new Error("The USB write failed."));
        this.pending.delete(id);
      });
    });
  }

  private async readReplies() {
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!this.closing) {
        const { value, done } = await this.reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        if (buffer.length > 256) buffer = "";
        for (const line of lines) {
          const match = /^SCENT1 (\d+) (READY GPIO|READY SIM|ON|OFF|ERROR)$/.exec(line.trim());
          if (!match) continue;
          const id = Number(match[1]);
          const reply = match[2];
          const pending = this.pending.get(id);
          pending?.resolve(reply);
          this.pending.delete(id);
          if ((pending || id === 0) && (reply === "ON" || reply === "OFF")) this.report(reply);
        }
      }
    } catch {
      // A disconnected serial device rejects its read.
    } finally {
      this.reader.releaseLock();
      this.rejectPending();
      if (!this.closing) this.report("DISCONNECTED");
    }
  }

  private rejectPending() {
    for (const reply of this.pending.values()) reply.reject(new Error("The USB connection closed."));
    this.pending.clear();
  }
}
