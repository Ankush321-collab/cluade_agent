import { spawn, type ChildProcess } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { getEnv } from "@/config/env";

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Failed to allocate port")));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on("error", reject);
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 25_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Test server did not become healthy at ${baseUrl}`);
}

export interface StartedTestServer {
  baseUrl: string;
  close: () => Promise<void>;
}

/**
 * Starts the compiled Next.js server bound strictly to TEST_DATABASE_URL.
 */
export async function startTestAppServer(): Promise<StartedTestServer> {
  const env = getEnv();
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const nextBin = path.resolve(
    process.cwd(),
    "node_modules",
    "next",
    "dist",
    "bin",
    "next"
  );

  const child: ChildProcess = spawn(
    process.execPath,
    [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: env.TEST_DATABASE_URL,
        TEST_DATABASE_URL: env.TEST_DATABASE_URL,
        APP_BASE_URL: baseUrl,
      },
      stdio: "pipe",
    }
  );

  let logs = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    logs += chunk.toString("utf8");
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    logs += chunk.toString("utf8");
  });

  try {
    await waitForHealth(baseUrl);
  } catch (error) {
    child.kill();
    throw new Error(
      `Failed starting test Next server: ${(error as Error).message}\n${logs}`
    );
  }

  return {
    baseUrl,
    close: async () => {
      if (child.exitCode === null) {
        child.kill();
        await new Promise((resolve) => {
          child.once("exit", resolve);
          setTimeout(resolve, 2000);
        });
      }
    },
  };
}
