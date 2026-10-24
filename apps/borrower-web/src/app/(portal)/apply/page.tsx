import type { Metadata } from "next";
import { ApplyForm } from "@/components/ApplyForm";

export const metadata: Metadata = { title: "Apply for a loan" };

export default function ApplyPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Apply for a personal loan</h1>
        <p className="mt-2 text-text-muted">Tell us how much you need and over how long.</p>
      </div>
      <div className="card">
        <ApplyForm />
      </div>
    </div>
  );
}
