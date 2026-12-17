// why: every auth key stays under one prefix so it cannot collide with other Redis users.
export const redisKeys = {
  session: (hash: string) => `auth:sess:${hash}`,
  userSessions: (userId: number) => `auth:user-sess:${userId}`,
  otp: (purpose: string, phone: string) => `auth:otp:${purpose}:${phone}`,
  otpCooldown: (purpose: string, phone: string) => `auth:otp-cd:${purpose}:${phone}`,
  otpSendPhone: (phone: string) => `auth:otp-send:${phone}`,
  otpSendIp: (ip: string) => `auth:otp-send-ip:${ip}`,
  otpFail: (phone: string) => `auth:otp-fail24h:${phone}`,
  smsGlobal: (date: string) => `auth:sms-day:global:${date}`,
  smsPhone: (phone: string, date: string) => `auth:sms-day:${phone}:${date}`,
  passwordFail: (phone: string) => `auth:pw-fail:${phone}`,
  passwordFailIp: (ip: string) => `auth:pw-fail-ip:${ip}`,
  passwordLock: (phone: string) => `auth:pw-lock:${phone}`,
  passwordLockIp: (ip: string) => `auth:pw-lock-ip:${ip}`,
  passwordLevel: (phone: string) => `auth:pw-level:${phone}`,
  reset: (hash: string) => `auth:reset:${hash}`,
};
