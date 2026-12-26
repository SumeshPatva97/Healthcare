"use client";

import { useState } from "react";
import { addressFrom } from "@/lib/sections";
import { useFormResult } from "../ui/action-form";
import { Field } from "../ui/field";

/** The address follows the title until someone writes their own. */
export function TitleAndAddress() {
  const { fields, values } = useFormResult();
  const [title, setTitle] = useState(values?.title ?? "");
  const [own, setOwn] = useState<string | null>(null);
  return (
    <>
      <Field label="Title" name="title" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} error={fields?.title} />
      <Field label="Web address" name="slug" required maxLength={160} value={own ?? addressFrom(title)} onChange={(event) => setOwn(event.target.value)} onBlur={() => setOwn(own || null)} error={fields?.slug} hint="Made from the title. Small letters, numbers and hyphens, such as benefits-of-whey" />
    </>
  );
}
