"use client";

import { useId, type ReactNode } from "react";
import { useFormResult } from "@/components/ui/action-form";

/** The boxes for the units, with an error about all of them together, which belongs to no single box. */
export function ItemsGroup({ children }: { children: ReactNode }) {
  const id = useId();
  const problem = useFormResult().fields?.items;
  return (
    <div role="group" aria-label="Units to return" aria-describedby={problem && id} data-invalid={problem ? true : undefined} className="space-y-5">
      {children}
      {problem && <p id={id} className="text-sm text-danger">{problem}</p>}
    </div>
  );
}
