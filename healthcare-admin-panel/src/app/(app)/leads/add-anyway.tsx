"use client";

import { useFormResult } from "@/components/ui/action-form";
import { Tick } from "@/components/ui/tick";

/** Appears once the API has said that an open lead has the same contact. */
export function AddAnyway() {
  const { values } = useFormResult();
  return values?.anyway ? <Tick name="anyway" label="Add it anyway" hint="Only if this really needs a lead of its own." defaultChecked={values.anyway === "yes"} /> : null;
}
