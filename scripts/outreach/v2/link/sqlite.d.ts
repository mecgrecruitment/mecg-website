// The repo pins Node 20 types; the outreach scripts run on Node 24.
declare module "node:sqlite" {
  type Row = Record<string, string | number | null>;
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    close(): void;
    prepare(sql: string): {
      get(...values: (string | number | null)[]): Row | undefined;
      all(...values: (string | number | null)[]): Row[];
      run(...values: (string | number | null)[]): { changes: number | bigint };
    };
  }
}
