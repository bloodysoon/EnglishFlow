import { redirect } from "next/navigation";

// Inventory moved into Profile, Achievements and Statistics; old links land on the titles and frames.
export default function InventoryPage() {
  redirect("/profile#equipped");
}
