import Link from "next/link";
import type { ComponentProps } from "react";
import { buttonClass, type ButtonVariant } from "./ui/button";

/** A link to the next step that looks like a button. */
export const LinkButton = ({ variant = "primary", ...props }: ComponentProps<typeof Link> & { variant?: ButtonVariant }) => <Link className={buttonClass(variant)} {...props} />;
