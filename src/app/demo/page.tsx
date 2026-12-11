import Workspace from "@/components/workspace";
import type { CaseKey } from "@/lib/cases";

export const dynamic = "force-dynamic";
export default async function Demo({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams;
  const caseKey: CaseKey = query.case === "photo" || query.case === "tutor" || query.case === "general" ? query.case : "editing";
  return <Workspace demo view={query.view || "intake"} orderId={query.id} initialCase={caseKey} initialStatus={query.status} />;
}
