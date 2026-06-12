"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, Building2, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface KeyResultOption {
  id: string;
  title: string;
  type: "company" | "team";
  okr_objective: string;
  team_name?: string;
  is_in_active_sprint?: boolean;
}

interface KeyResultComboboxProps {
  value: string | null;
  onChange: (value: string | null) => void;
  keyResults: KeyResultOption[];
  placeholder?: string;
  disabled?: boolean;
}

export function KeyResultCombobox({
  value,
  onChange,
  keyResults,
  placeholder = "Select key result...",
  disabled = false,
}: KeyResultComboboxProps) {
  const [open, setOpen] = useState(false);
  const selectedKR = keyResults.find((kr) => kr.id === value);
  const sortActive = (a: KeyResultOption, b: KeyResultOption) => {
    const aA = a.is_in_active_sprint ? 0 : 1;
    const bA = b.is_in_active_sprint ? 0 : 1;
    return aA - bA;
  };
  const companyKRs = keyResults
    .filter((kr) => kr.type === "company")
    .sort(sortActive);
  const teamKRs = keyResults
    .filter((kr) => kr.type === "team")
    .sort(sortActive);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {selectedKR ? selectedKR.title : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search key results..." />
          <CommandList>
            <CommandEmpty>No key result found.</CommandEmpty>
            <CommandItem
              value="__no_kr__"
              onSelect={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              <Check
                className={cn(
                  "mr-2 h-4 w-4",
                  !value ? "opacity-100" : "opacity-0",
                )}
              />
              No Key Result
            </CommandItem>
            {companyKRs.length > 0 && (
              <CommandGroup heading="Company KRs">
                {companyKRs.map((kr) => (
                  <CommandItem
                    key={kr.id}
                    value={`company-${kr.id}-${kr.title}`}
                    onSelect={() => {
                      onChange(kr.id);
                      setOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4 shrink-0",
                        value === kr.id ? "opacity-100" : "opacity-0",
                      )}
                    />
                    <Building2 className="mr-2 h-3 w-3 shrink-0 text-muted-foreground" />
                    <div className="flex flex-col overflow-hidden">
                      <span className="truncate flex items-center gap-1">
                        {kr.title}
                        {kr.is_in_active_sprint && (
                          <span className="text-[9px] text-green-600 font-semibold shrink-0">
                            ● Active
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground truncate">
                        {kr.okr_objective}
                      </span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {teamKRs.length > 0 && (
              <CommandGroup heading="Team KRs">
                {teamKRs.map((kr) => (
                  <CommandItem
                    key={kr.id}
                    value={`team-${kr.id}-${kr.title}-${kr.team_name || ""}`}
                    onSelect={() => {
                      onChange(kr.id);
                      setOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4 shrink-0",
                        value === kr.id ? "opacity-100" : "opacity-0",
                      )}
                    />
                    <Target className="mr-2 h-3 w-3 shrink-0 text-muted-foreground" />
                    <div className="flex flex-col overflow-hidden">
                      <span className="truncate flex items-center gap-1">
                        {kr.title}
                        {kr.is_in_active_sprint && (
                          <span className="text-[9px] text-green-600 font-semibold shrink-0">
                            ● Active
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground truncate">
                        {kr.team_name}: {kr.okr_objective}
                      </span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
