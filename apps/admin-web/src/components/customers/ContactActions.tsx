"use client";

import { MessageSquareText, Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** A number staff can dial: the API masks numbers ("*******123") for roles that may not see them. */
export function dialable(number: string | null | undefined): string | null {
  if (!number) return null;
  const clean = number.replace(/[\s()-]/g, "");
  return /^\+?\d{7,15}$/.test(clean) ? clean : null;
}

/**
 * Call and SMS buttons that open the staff member's own phone or computer (tel: and sms: links).
 * Nothing is sent by the console itself. Shows nothing when the number is masked or missing.
 */
export function ContactActions({ name, phone, message, size = "icon", className }: { name: string; phone: string | null | undefined; message?: string; size?: "icon" | "full"; className?: string }) {
  const number = dialable(phone);
  if (!number) return null;
  const sms = `sms:${number}${message ? `?body=${encodeURIComponent(message)}` : ""}`;
  if (size === "full")
    return (
      <span className={cn("grid grid-cols-2 gap-2", className)}>
        <Button asChild>
          <a href={`tel:${number}`}>
            <Phone aria-hidden="true" />
            Call
          </a>
        </Button>
        <Button asChild variant="outline">
          <a href={sms}>
            <MessageSquareText aria-hidden="true" />
            SMS
          </a>
        </Button>
      </span>
    );
  return (
    <span className={cn("flex gap-1.5", className)}>
      <Button asChild variant="outline" size="icon" className="size-9 rounded-lg text-muted-foreground hover:text-primary">
        <a href={`tel:${number}`} aria-label={`Call ${name}`} title="Call">
          <Phone aria-hidden="true" />
        </a>
      </Button>
      <Button asChild variant="outline" size="icon" className="size-9 rounded-lg text-muted-foreground hover:text-primary">
        <a href={sms} aria-label={`Send an SMS to ${name}`} title="SMS">
          <MessageSquareText aria-hidden="true" />
        </a>
      </Button>
    </span>
  );
}
