import { redirect } from "next/navigation";

// why: the signed-in home is the dashboard, and the app layout sends anonymous users to login.
export default function HomePage() {
  redirect("/dashboard");
}
