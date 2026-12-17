import { redirect } from "next/navigation";

// why: there is no product screen, so the root address opens the API docs.
export default function HomePage() {
  redirect("/docs");
}
