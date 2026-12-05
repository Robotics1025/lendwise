import type { Metadata } from "next";

import { Levels } from "@/components/lending/Levels";

export const metadata: Metadata = { title: "Borrowing levels" };

export default function LevelsPage() {
  return <Levels />;
}
