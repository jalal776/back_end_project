import { ResetScreen } from "@/components/auth/reset-screen";

// why: password recovery is available before a session exists.
export default function ResetPasswordPage() {
  return <ResetScreen />;
}
