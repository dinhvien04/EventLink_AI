import { Planner } from "@/components/planner";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string }>;
}) {
  const { eventId } = await searchParams;
  return (
    <Planner eventId={typeof eventId === "string" ? eventId : undefined} />
  );
}
