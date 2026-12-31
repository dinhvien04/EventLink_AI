import { Planner } from "@/components/planner";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string;draft?:string }>;
}) {
  const { eventId,draft } = await searchParams;
  return (
    <Planner fromConcierge={draft==="concierge"} eventId={typeof eventId === "string" ? eventId : undefined} />
  );
}
