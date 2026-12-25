import Link from "next/link";
import type { ComponentProps } from "react";

export const TextLink = (props: ComponentProps<typeof Link>) => <Link className="font-semibold text-accent-text underline underline-offset-4" {...props} />;
