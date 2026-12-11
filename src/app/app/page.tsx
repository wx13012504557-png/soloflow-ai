import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Workspace from "@/components/workspace";
import { identify } from "@/lib/store";

export const dynamic = "force-dynamic";
export default async function AppPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams;
  const cookieJar = await cookies();
  if (!identify("app", cookieJar.get("sf_user")?.value)) {
    const params = new URLSearchParams();
    for (const key of ["view", "id", "status"]) if (query[key]) params.set(key, String(query[key]));
    const destination = params.size ? `/app?${params.toString()}` : "/app";
    redirect(`/login?returnTo=${encodeURIComponent(destination)}`);
  }
  return <Workspace demo={false} view={query.view || "overview"} orderId={query.id} initialStatus={query.status} />;
}
