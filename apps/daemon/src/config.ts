export interface DaemonConfig {
  host: string;
  port: number;
}

export const config: DaemonConfig = {
  host: process.env.DAEMON_HOST ?? "127.0.0.1",
  port: Number(process.env.DAEMON_PORT ?? "8787"),
};
