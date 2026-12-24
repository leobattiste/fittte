import * as React from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
export type ButtonSize = "default" | "sm" | "lg" | "icon";

const variants: Record<ButtonVariant, string> = {
  default: "bg-ink text-paper",
  destructive: "bg-danger text-paper",
  outline: "bg-chip text-ink",
  secondary: "bg-chip text-ink",
  ghost: "text-ink hover:bg-fill",
  link: "text-ink underline-offset-4 hover:underline",
};
const sizes: Record<ButtonSize, string> = {
  default: "min-h-[50px] px-5 py-2.5",
  sm: "min-h-[44px] px-4 py-2",
  lg: "min-h-[50px] px-7 py-2.5",
  icon: "h-[46px] w-[46px]",
};

export function buttonVariants({ variant = "default", size = "default", className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn("pressable inline-flex items-center justify-center gap-2 rounded-full text-body font-normal disabled:pointer-events-none disabled:opacity-40", variants[variant], sizes[size], className);
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...props }, ref) => (
  <button ref={ref} className={buttonVariants({ variant, size, className })} {...props} />
));
Button.displayName = "Button";
