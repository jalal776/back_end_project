// why: operators need a stable event name they can alert on, without request secrets.
export function alert(event: string, details: Record<string, string | number | boolean | null> = {}): void {
  console.error(JSON.stringify({ alert: event, ...details }));
}
