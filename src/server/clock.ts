// App clock. Seeding overrides it so demo history is spread over time.
let override: (() => Date) | null = null;

export const now = (): Date => (override ? override() : new Date());
export const nowIso = (): string => now().toISOString();
export function setClock(fn: (() => Date) | null): void {
  override = fn;
}
