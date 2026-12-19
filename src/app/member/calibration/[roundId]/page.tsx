import type { Metadata } from "next";
import RoundCalibration from "./round-calibration";

export const metadata: Metadata = { title: "Round calibration" };

export default async function RoundCalibrationPage({ params, searchParams }: {
  params: Promise<{ roundId: string }>;
  searchParams: Promise<{ return?: string }>;
}) {
  const [{ roundId }, query] = await Promise.all([params, searchParams]);
  const returnPath = query.return === "/review" || query.return?.startsWith("/member") ? query.return : "/member";
  return <RoundCalibration roundId={roundId} returnPath={returnPath} />;
}
