import { useEffect, useRef, useState } from "react";
import { requestScentPort, ScentSerial } from "@/lib/scent-serial";

export function useScentHardware() {
  const device = useRef<ScentSerial | null>(null);
  const attempt = useRef(0);
  const [connection, setConnection] = useState<"idle" | "opening" | "ready">("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const stopOnHide = () => {
      if (document.visibilityState === "hidden") void device.current?.stop().catch(() => {});
    };
    document.addEventListener("visibilitychange", stopOnHide);
    return () => {
      document.removeEventListener("visibilitychange", stopOnHide);
      attempt.current++;
      const current = device.current;
      device.current = null;
      if (current) void current.stop().catch(() => {}).finally(() => current.close());
    };
  }, []);

  async function connect() {
    if (connection !== "idle") return;
    const id = ++attempt.current;
    setConnection("opening");
    setMessage("Select the ESP32 USB port…");
    try {
      const port = await requestScentPort();
      if (id !== attempt.current) return;
      let simulated = false;
      const opened = await ScentSerial.open(port, state => {
        if (id !== attempt.current) return;
        if (state === "DISCONNECTED") {
          const current = device.current;
          device.current = null;
          void current?.close();
          setConnection("idle");
          setMessage("ESP32 disconnected.");
        } else {
          setMessage(`${simulated ? "Simulation · " : "ESP32 · "}${state === "ON" ? "mix running" : "all channels off"}`);
        }
      });
      if (id !== attempt.current) { await opened.device.close(); return; }
      simulated = opened.mode === "SIM";
      device.current = opened.device;
      setConnection("ready");
      setMessage(simulated ? "ESP32 connected · simulation mode" : "ESP32 connected · all channels off");
    } catch (error) {
      if (id !== attempt.current) return;
      setConnection("idle");
      if (error instanceof DOMException && error.name === "NotFoundError") setMessage("No USB port selected.");
      else setMessage(error instanceof Error ? error.message : "Could not connect to the ESP32.");
    }
  }

  async function disconnect() {
    const current = device.current;
    if (!current) return;
    attempt.current++;
    device.current = null;
    setConnection("opening");
    try { await current.stop(); setMessage("ESP32 disconnected · all channels off"); }
    catch { setMessage("Stop could not be confirmed. The controller has a 2-second cutoff."); }
    finally { await current.close(); setConnection("idle"); }
  }

  function mix(channels: number[]) {
    void device.current?.mix(channels).catch(() => {
      setMessage("The scent mix was not confirmed. Check the USB connection.");
    });
  }

  function stop() {
    void device.current?.stop().catch(() => {
      setMessage("Stop could not be confirmed. The controller has a 2-second cutoff.");
    });
  }

  return { connection, message, connect, disconnect, mix, stop };
}
