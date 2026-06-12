"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

interface Assignee {
  id: string;
  name: string;
  avatar_url?: string;
}

interface AssigneeFilterBarProps {
  assignees: Assignee[];
  selectedAssignee: string | null;
  searchQuery: string;
  onAssigneeSelect: (id: string | null) => void;
  onSearchChange: (query: string) => void;
}

export function AssigneeFilterBar({
  assignees,
  selectedAssignee,
  searchQuery,
  onAssigneeSelect,
  onSearchChange,
}: AssigneeFilterBarProps) {
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <div className="flex items-center gap-4 py-3 mb-4">
      {/* Assignee Avatars */}
      {assignees.length > 0 && (
        <div className="flex items-center gap-1">
          {assignees.map((person) => (
            <button
              key={person.id}
              onClick={() =>
                onAssigneeSelect(selectedAssignee === person.id ? null : person.id)
              }
              title={person.name}
              className={cn(
                "rounded-full ring-2 ring-offset-2 ring-offset-background transition-all",
                selectedAssignee === person.id
                  ? "ring-primary"
                  : "ring-transparent hover:ring-muted-foreground/30"
              )}
            >
              <Avatar className="h-8 w-8">
                <AvatarImage src={person.avatar_url} alt={person.name} />
                <AvatarFallback className="text-xs">
                  {getInitials(person.name)}
                </AvatarFallback>
              </Avatar>
            </button>
          ))}
        </div>
      )}

      {/* Search */}
      <div className="relative flex-1 max-w-xs">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search board..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Clear Filters */}
      {(selectedAssignee || searchQuery) && (
        <button
          onClick={() => {
            onAssigneeSelect(null);
            onSearchChange("");
          }}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
