import type { ButtonHTMLAttributes } from "react";

const variants = {
  primary: "bg-accent text-on-accent shadow-[inset_0_1px_0_rgb(255_255_255/0.35)] hover:bg-accent-hover",
  secondary: "border border-control bg-surface text-ink shadow-[inset_0_1px_0_var(--glass-shine)] hover:border-gold hover:bg-raised",
  danger: "border border-danger bg-surface text-danger hover:bg-raised",
};

export type ButtonVariant = keyof typeof variants;
export const buttonClass = (variant: ButtonVariant) =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-6 font-semibold transition-[background-color,border-color,translate] duration-200 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${variants[variant]}`;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
};

export function Button({ variant = "primary", loading = false, onClick, className = "", type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      onClick={loading ? undefined : onClick}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      className={`${buttonClass(variant)} ${className}`}
      {...props}
    />
  );
}
