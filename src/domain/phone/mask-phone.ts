// why: phone numbers are PII and must not appear raw in logs or API payloads.
export function maskPhone(phone: string): string {
  if (!/^09\d{9}$/.test(phone)) return "***";
  return `${phone.slice(0, 4)}***${phone.slice(7)}`;
}
