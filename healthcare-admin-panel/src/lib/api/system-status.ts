import createClient from "openapi-fetch";
import type { paths } from "./schema";

export type ServiceState = "up" | "down" | "unknown";
export type SystemStatus = { api: ServiceState; database: ServiceState; redis: ServiceState };

const UNREACHABLE: SystemStatus = { api: "down", database: "unknown", redis: "unknown" };

export async function getSystemStatus(baseUrl: string): Promise<SystemStatus> {
  try {
    const api = createClient<paths>({ baseUrl });
    // A 503 also carries the state of each service.
    const { data, error } = await api.GET("/v1/health/ready", { cache: "no-store", signal: AbortSignal.timeout(5_000) });
    const answer = data ?? error;
    return answer && "checks" in answer ? { api: "up", ...answer.checks } : UNREACHABLE;
  } catch {
    return UNREACHABLE;
  }
}
