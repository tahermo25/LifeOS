import { CheckinRoute } from "@/components/checkin-route";
export const metadata = { title: "Daily Check-in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  return <CheckinRoute date={date} />;
}
