"use client";

import { Eye, MessageSquare, MoreHorizontal, Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { dialable } from "./QuickView";

/**
 * The row's ⋯ menu (shadcn DataTableRowActions): open the side panel, call and SMS. Call and SMS
 * show only when the whole number is visible to this person (Operations); masked numbers can't be
 * dialled.
 */
export function RowActions({ name, phone, onView }: { name: string; phone: string | null | undefined; onView: () => void }) {
  const tel = dialable(phone) ? phone.replace(/\s+/g, "") : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground data-[state=open]:bg-muted">
          <MoreHorizontal aria-hidden="true" />
          <span className="sr-only">Open menu for {name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onSelect={onView}>
          <Eye aria-hidden="true" className="text-muted-foreground" />
          Details for {name}
        </DropdownMenuItem>
        {tel ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <a href={`tel:${tel}`}>
                <Phone aria-hidden="true" className="text-muted-foreground" />
                Call {name}
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={`sms:${tel}`}>
                <MessageSquare aria-hidden="true" className="text-muted-foreground" />
                Send an SMS to {name}
              </a>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
