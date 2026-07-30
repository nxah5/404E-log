import PortalClient from "../portal-client";
import { currentSessionUser } from "../../lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Four04EsportsHome() {
  const user = await currentSessionUser();

  if (!user) redirect("/login");
  return <PortalClient />;
}
