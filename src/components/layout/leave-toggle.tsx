"use client";

import { useState } from "react";
import { Palmtree, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { togglePersonLeave } from "@/lib/actions/people";
import { toast } from "sonner";
import { useUserSafe } from "@/contexts/user-context";

export function LeaveToggle() {
  const ctx = useUserSafe();
  const user = ctx?.user;
  const [loading, setLoading] = useState(false);
  const [isOnLeave, setIsOnLeave] = useState(user?.is_on_leave ?? false);

  if (!user) return null;

  const handleToggle = async () => {
    setLoading(true);
    const newValue = !isOnLeave;
    const result = await togglePersonLeave(user.id, newValue);
    if (result.success) {
      setIsOnLeave(newValue);
      toast.success(
        newValue ? "Marked as on leave" : "Marked as back from leave",
      );
    } else {
      toast.error("Failed to update leave status", {
        description: result.error,
      });
    }
    setLoading(false);
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={isOnLeave ? "default" : "ghost"}
          size="icon"
          onClick={handleToggle}
          disabled={loading}
          className={
            isOnLeave ? "bg-warning hover:bg-warning text-white" : ""
          }
        >
          {isOnLeave ? (
            <Palmtree className="h-5 w-5" />
          ) : (
            <Briefcase className="h-5 w-5" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {isOnLeave
          ? "You're on leave — click to mark as back"
          : "Mark yourself as on leave"}
      </TooltipContent>
    </Tooltip>
  );
}
