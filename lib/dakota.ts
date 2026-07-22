import "server-only";

import { DakotaClient, Environment } from "@dakota-xyz/ts-sdk";

let _client: DakotaClient | null = null;

export function isDakotaSandbox(): boolean {
  return process.env.DAKOTA_ENV !== "production";
}

export function getDakotaClient(): DakotaClient {
  if (!_client) {
    if (!process.env.DAKOTA_API_KEY) {
      throw new Error("DAKOTA_API_KEY is required");
    }
    _client = new DakotaClient({
      apiKey: process.env.DAKOTA_API_KEY,
      environment:
        process.env.DAKOTA_ENV === "production"
          ? Environment.Production
          : Environment.Sandbox,
    });
  }
  return _client;
}
