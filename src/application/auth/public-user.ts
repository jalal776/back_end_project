import { maskPhone } from "@/domain/phone/mask-phone";

export type PublicUser = {
  id: number;
  phone: string;
  hasPassword: boolean;
  fullName: string | null;
  referralCode: string | null;
};

// why: API payloads keep the masked phone and never the password hash.
export function toPublicUser(user: {
  id: number;
  phone: string;
  passwordHash: string | null;
  fullName: string | null;
  referralCode: string | null;
}): PublicUser {
  return {
    id: user.id,
    phone: maskPhone(user.phone),
    hasPassword: user.passwordHash !== null,
    fullName: user.fullName,
    referralCode: user.referralCode,
  };
}
