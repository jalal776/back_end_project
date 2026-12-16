import { LoginScreen } from "@/components/auth/login-screen";

// why: login is outside the signed-in shell so a Redis outage can still show the form.
export default function LoginPage() {
  return <LoginScreen />;
}
