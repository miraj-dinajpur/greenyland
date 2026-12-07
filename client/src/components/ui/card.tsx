import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({
  children,
  variant = "default",
  className,
}: {
  children: React.ReactNode;
  variant?: "default" | "sage" | "terracotta" | "danger" | "warning";
  className?: string;
}) {
  const styles = {
    default: "bg-sand text-ink border-border",
    sage: "bg-sage-soft text-forest border-sage/30",
    terracotta: "bg-terracotta/12 text-terracotta border-terracotta/30",
    danger: "bg-red-50 text-red-700 border-red-200",
    warning: "bg-amber-50 text-amber-800 border-amber-200",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-white shadow-2xs",
        className,
      )}
    >
      {children}
    </div>
  );
}
