/**
 * lendwise-api: a thin Worker in front of the FastAPI backend, which runs as a Cloudflare
 * Container built from backend/Dockerfile (`lending.main:create_production_app` on port 8000).
 *
 * Every request, including /healthz and /readyz, is forwarded unchanged to one container
 * instance. The container sleeps after SLEEP_AFTER without traffic; the next request starts it
 * again (a cold start, plus `migrate` while MIGRATE_ON_START=1).
 *
 * Settings reach the container as process environment variables: the Container class passes
 * `envVars` when it starts the container, and they are copied here from the Worker's own vars
 * (wrangler.jsonc and `--var`) and secrets (`--secrets-file` / `wrangler secret put`).
 * A cron trigger (wrangler.jsonc, every five minutes) runs `scheduled`, which POSTs
 * /internal/jobs/run to the container with the `JOBS_SECRET` secret in `X-Jobs-Secret`.
 *
 * Runbook: docs/deploy/cloudflare.md.
 */
import { Container, getContainer } from "@cloudflare/containers";

// Only the Durable Object class and the default handler may be exported from a Worker entry.

/** Names copied from the Worker's environment into the container's environment, when set. */
const CONTAINER_ENV_NAMES = [
  // Secrets.
  "DATABASE_URL",
  "KYC_ENCRYPTION_KEY",
  "SMTP_PASSWORD",
  "JOBS_SECRET",
  "FCM_SERVICE_ACCOUNT_JSON",
  // Account-specific settings (secrets or vars).
  "SMTP_USER",
  "SMTP_FROM",
  "FIREBASE_PROJECT_ID",
  "BORROWER_PORTAL_URL",
  "ADMIN_PORTAL_URL",
  // Fixed settings (wrangler.jsonc vars).
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_STARTTLS",
  "KYC_STORAGE",
  "MIGRATE_ON_START",
  "WEB_CONCURRENCY",
  "DATABASE_POOL_SIZE",
  "DATABASE_MAX_OVERFLOW",
  // Notification channels (ADR 0012); the backend has defaults.
  "NOTIFY_PUSH",
  "NOTIFY_SMS",
  "NOTIFY_EMAIL",
  // Optional policy settings; the backend has defaults.
  "KYC_REQUIRE_SELFIE",
  "INTEREST_CAP_MONTHLY",
] as const;

type ContainerEnvName = (typeof CONTAINER_ENV_NAMES)[number];

interface Env extends Partial<Record<ContainerEnvName, string>> {
  API: DurableObjectNamespace<LendwiseApi>;
}

/** Port the backend listens on inside the container (backend/Dockerfile, PORT). */
const CONTAINER_PORT = 8000;

/** One named instance: the backend keeps no state in the container, Supabase holds it all. */
const INSTANCE_NAME = "primary";

/**
 * How long a cold start may take before the request fails: image start, `migrate` (while
 * MIGRATE_ON_START=1) and uvicorn binding the port.
 */
const PORT_READY_TIMEOUT_MS = 300_000;

/** The container environment: the listed names that are set, plus the fixed port. */
function containerEnv(env: Env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of CONTAINER_ENV_NAMES) {
    const value = env[name];
    if (typeof value === "string" && value !== "") out[name] = value;
  }
  out.PORT = String(CONTAINER_PORT);
  return out;
}

export class LendwiseApi extends Container<Env> {
  defaultPort = CONTAINER_PORT;
  // Stop the container after this long without a request; the next request starts it again.
  sleepAfter = "15m";
  // The backend reaches Supabase, SMTP and Google's public keys on the internet.
  enableInternet = true;
  // Start-up probe: liveness only, never touches the database.
  pingEndpoint = "localhost/healthz";

  constructor(ctx: DurableObjectState<{}>, env: Env) {
    super(ctx, env);
    this.envVars = containerEnv(env);
  }

  override onStart(): void {
    console.log("lendwise-api container started");
  }

  override onStop(): void {
    console.log("lendwise-api container stopped");
  }

  override onError(error: unknown): unknown {
    console.error("lendwise-api container error", error instanceof Error ? error.message : String(error));
    throw error;
  }

  override async fetch(request: Request): Promise<Response> {
    // Wake a sleeping container with a timeout long enough for migrations (the library default
    // is 20 seconds). `ctx.container.running` can still say true just after the container went
    // to sleep, so a "not running" failure wakes it and retries the request once.
    const wake = () =>
      this.startAndWaitForPorts(CONTAINER_PORT, { portReadyTimeoutMS: PORT_READY_TIMEOUT_MS });
    if (!this.ctx.container?.running) {
      await wake();
      return super.fetch(request);
    }
    try {
      return await super.fetch(request.clone());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/not running|start\(\)/i.test(message)) throw error;
      console.warn("lendwise-api: container was asleep; waking it", message);
      await wake();
      return super.fetch(request);
    }
  }
}

/** Internal URL for the scheduled jobs; the host is ignored by the container. */
const JOBS_URL = "http://lendwise-api.internal/internal/jobs/run";

export default {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const secret = env.JOBS_SECRET;
    if (!secret) {
      console.warn("lendwise-api: JOBS_SECRET is not set; scheduled jobs skipped");
      return;
    }
    const run = async () => {
      const response = await getContainer(env.API, INSTANCE_NAME).fetch(
        new Request(JOBS_URL, { method: "POST", headers: { "X-Jobs-Secret": secret } }),
      );
      const body = await response.text();
      if (!response.ok) console.error("lendwise-api: scheduled jobs failed", response.status, body);
      else console.log("lendwise-api: scheduled jobs", body);
    };
    ctx.waitUntil(run());
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await getContainer(env.API, INSTANCE_NAME).fetch(request);
    } catch (error) {
      console.error("lendwise-api: container unavailable", error instanceof Error ? error.message : String(error));
      return Response.json(
        { error: "backend_unavailable", detail: "The lending service is starting or unavailable. Try again." },
        { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "10" } },
      );
    }
  },
} satisfies ExportedHandler<Env>;
