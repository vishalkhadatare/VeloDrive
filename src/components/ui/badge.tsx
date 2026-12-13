import * as React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "outline" | "solid";
}

export function Badge({
  className,
  variant = "default",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors",
        variant === "default" &&
          "bg-bg-secondary text-text-secondary border border-border",
        variant === "outline" &&
          "bg-transparent text-text-secondary border border-border",
        variant === "solid" &&
          "bg-btn-primary text-btn-primary-text border border-transparent",
        className
      )}
      {...props}
    />
  );
}
