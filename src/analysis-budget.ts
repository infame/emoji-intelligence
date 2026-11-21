import { DurableObject } from "cloudflare:workers";

export const deadlineMs = 60000;
export type Admission = "allowed" | "budget" | "rate";

interface Counter {
  day: string;
  reserved: number;
  minute: number;
  clients: Record<string, number>;
}

export class AnalysisBudget extends DurableObject {
  async reserve(neurons: number, limit: number, client: string): Promise<Admission> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 9000 ||
        !Number.isSafeInteger(neurons) || neurons < 1 || !/^[a-f0-9]{64}$/u.test(client)) return "budget";
    // One object serializes reservations across modes, visitors and Cloudflare locations.
    return this.ctx.storage.transaction(async storage => {
      const now = Date.now();
      const day = new Date(now).toISOString().slice(0, 10);
      if (new Date(now + deadlineMs).toISOString().slice(0, 10) !== day) return "budget";
      const minute = Math.floor(now / 60000);
      const saved = await storage.get<Counter>("counter");
      const current: Counter = saved?.day === day ? saved : { day, reserved: 0, minute, clients: {} };
      if (current.reserved + neurons > limit) return "budget";
      if (current.minute !== minute) {
        current.minute = minute;
        current.clients = {};
      }
      const attempts = current.clients[client] ?? 0;
      if (attempts >= 3) return "rate";
      current.reserved += neurons;
      current.clients[client] = attempts + 1;
      await storage.put("counter", current);
      return "allowed";
    });
  }
}
