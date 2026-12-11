import { execFile } from "node:child_process";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const MAX_CHARS = 2000;
const MIN_INTERVAL = 1;

interface Mon {
  command: string;
  intervalSeconds: number;
  maxFires?: number;
  fires: number;
  running: boolean;
  timer: ReturnType<typeof setInterval>;
}

export default function (pi: ExtensionAPI) {
  const monitors = new Map<string, Mon>();
  let ctx: ExtensionContext | undefined;

  const stop = (name: string) => {
    const m = monitors.get(name);
    if (!m) return false;
    clearInterval(m.timer);
    monitors.delete(name);
    return true;
  };
  const stopAll = () => [...monitors.keys()].forEach(stop);

  const text = (t: string) => ({ content: [{ type: "text" as const, text: t }], details: {} });

  const tick = (name: string, m: Mon) => {
    if (m.running || monitors.get(name) !== m) return;
    m.running = true;
    execFile("timeout", ["-k", "5", "10", "sh", "-c", m.command], { maxBuffer: 1 << 20 }, (_e, stdout) => {
      m.running = false;
      const out = String(stdout ?? "").trim();
      if (!out || monitors.get(name) !== m) return;
      let idle = false;
      try {
        idle = !!ctx?.isIdle();
      } catch {
        return; // stale ctx after shutdown/replacement
      }
      if (!idle) return;
      m.fires++;
      const body = out.length > MAX_CHARS ? out.slice(0, MAX_CHARS) + "\n…[truncated]" : out;
      const last = m.maxFires !== undefined && m.fires >= m.maxFires;
      pi.sendMessage(
        {
          customType: "monitor",
          content: `[monitor ${name}] (fire ${m.fires}${last ? ", final" : ""})\n${body}`,
          display: true,
        },
        { triggerTurn: true },
      );
      if (last) stop(name);
    });
  };

  pi.on("session_start", (_e, c) => {
    ctx = c;
  });
  pi.on("session_shutdown", () => {
    stopAll();
    ctx = undefined;
  });

  pi.registerTool({
    name: "monitor",
    label: "Monitor",
    description:
      "Start a background monitor: run a shell command every intervalSeconds; when it prints anything to stdout and the session is idle, the output is delivered to you as a message. Print nothing when there is nothing to report.",
    parameters: Type.Object({
      name: Type.String({ description: "Unique monitor name" }),
      command: Type.String({ description: "Shell command (10s timeout per run)" }),
      intervalSeconds: Type.Number({ description: "Seconds between runs (min 1)" }),
      maxFires: Type.Optional(Type.Number({ description: "Auto-stop after this many notifications" })),
    }),
    async execute(_id, p, _signal, _upd, c) {
      ctx = c;
      stop(p.name);
      const m: Mon = {
        command: p.command,
        intervalSeconds: Math.max(MIN_INTERVAL, p.intervalSeconds),
        maxFires: p.maxFires,
        fires: 0,
        running: false,
        timer: undefined as never,
      };
      m.timer = setInterval(() => tick(p.name, m), m.intervalSeconds * 1000);
      m.timer.unref?.();
      monitors.set(p.name, m);
      return text(`Monitor "${p.name}" started (every ${m.intervalSeconds}s${m.maxFires ? `, max ${m.maxFires} fires` : ""}).`);
    },
  });

  pi.registerTool({
    name: "monitor_stop",
    label: "Monitor Stop",
    description: "Stop a running monitor by name.",
    parameters: Type.Object({ name: Type.String() }),
    async execute(_id, p) {
      return text(stop(p.name) ? `Stopped "${p.name}".` : `No monitor named "${p.name}".`);
    },
  });

  pi.registerTool({
    name: "monitor_list",
    label: "Monitor List",
    description: "List active monitors.",
    parameters: Type.Object({}),
    async execute() {
      if (!monitors.size) return text("No active monitors.");
      return text(
        [...monitors]
          .map(([n, m]) => `${n}: every ${m.intervalSeconds}s, fires ${m.fires}${m.maxFires ? `/${m.maxFires}` : ""}, cmd: ${m.command}`)
          .join("\n"),
      );
    },
  });
}
