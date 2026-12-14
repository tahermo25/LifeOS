"use client";

import { isValidISODate } from "@/lib/dates";
import { CheckinPage } from "./checkin";
import { useProfile } from "./providers";

export function CheckinRoute({ date }: { date?: string }) {
  const { today } = useProfile();
  return <CheckinPage date={isValidISODate(date) ? date : today} />;
}
