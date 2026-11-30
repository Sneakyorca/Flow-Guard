import type { Metadata } from "next";
import { Builder } from "./builder";

export const metadata: Metadata = { title: "New flow" };

// ?template=checkout|signup|login|contact pre-fills the steps (links from the first-run panel).
export default async function NewFlowPage({ searchParams }: { searchParams: Promise<{ template?: string }> }) {
  const { template } = await searchParams;
  return <Builder template={template} />;
}
