import { redirect } from "next/navigation";

// No-login test home → the workspace dashboard (clean URL, no /org segment).
export default function Home() {
  redirect("/workspace");
}
