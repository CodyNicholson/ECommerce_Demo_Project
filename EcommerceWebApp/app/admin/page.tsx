import { redirect } from "next/navigation";

// The admin area has one section today.
export default function AdminPage() {
  redirect("/admin/analytics");
}
