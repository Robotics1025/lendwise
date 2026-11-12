"use client"

import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

import { useTheme } from "@/lib/use-theme"

/**
 * shadcn/ui's Toaster. LendWise change: the theme comes from the `dark` class that the console's
 * theme script and theme menu put on <html> (lib/theme.ts), not from next-themes.
 */
const TONE: Record<string, string> = {
  success: "bg-status-success/12 text-status-success",
  info: "bg-status-info/12 text-status-info",
  warning: "bg-status-warning/12 text-status-warning",
  danger: "bg-status-danger/12 text-status-danger",
}

function ToastIcon({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`flex size-8 items-center justify-center rounded-full ${TONE[tone]}`}>{children}</span>
}

const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useTheme()

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      // LendWise: each icon sits in a tinted circle, and the toast gets a coloured edge (below).
      icons={{
        success: <ToastIcon tone="success"><CircleCheckIcon className="size-4" /></ToastIcon>,
        info: <ToastIcon tone="info"><InfoIcon className="size-4" /></ToastIcon>,
        warning: <ToastIcon tone="warning"><TriangleAlertIcon className="size-4" /></ToastIcon>,
        error: <ToastIcon tone="danger"><OctagonXIcon className="size-4" /></ToastIcon>,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "cn-toast font-sans !items-start !gap-3 !rounded-2xl !border !border-border !bg-popover !p-4 !pl-5 !shadow-[0_12px_32px_-12px_rgba(7,33,60,0.35)] relative overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-1.5",
          title: "!text-[15px] !font-semibold !text-foreground",
          description: "!text-sm !text-muted-foreground !mt-0.5",
          icon: "!mt-0 !size-8 !m-0",
          closeButton: "!bg-popover !border-border",
          success: "before:bg-status-success",
          info: "before:bg-status-info",
          warning: "before:bg-status-warning",
          error: "before:bg-status-danger",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
