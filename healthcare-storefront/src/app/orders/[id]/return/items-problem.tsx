"use client";

import { useFormResult } from "@/components/ui/action-form";

/** An error about the products together, which belongs to no single box. */
export function ItemsProblem() {
  const problem = useFormResult().fields?.items;
  return problem ? <p className="text-sm text-danger">{problem}</p> : null;
}
