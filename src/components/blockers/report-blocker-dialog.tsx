"use client";

import { useState, useTransition } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { BlockerPriority, BLOCKER_PRIORITY_CONFIG } from "@/lib/types/blockers";
import { AlertTriangle, Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { createBlocker, createBlockerForTask } from "@/lib/actions/blockers";
import { useOrgConfig } from "@/contexts/org-config-context";

interface Task {
  id: string;
  title: string;
  status: string;
}

interface Team {
  id: string;
  name: string;
}

interface ReportBlockerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teams: Team[];
  tasks?: Task[];  // Available tasks for optional linking (standalone mode)
  preSelectedTask?: Task;  // When triggered from task status change
  onSuccess?: () => void;
  onCancel?: () => void;  // Called when user cancels (important for task status rollback)
}

export function ReportBlockerDialog({
  open,
  onOpenChange,
  teams,
  tasks = [],
  preSelectedTask,
  onSuccess,
  onCancel,
}: ReportBlockerDialogProps) {
  const { singular, plural } = useOrgConfig();
  const T = singular("Tasks");
  const tLow = T.toLowerCase();
  const tpLow = plural("Tasks").toLowerCase();
  const [isPending, startTransition] = useTransition();

  // Form state
  const [title, setTitle] = useState(preSelectedTask ? `Blocked: ${preSelectedTask.title}` : "");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<BlockerPriority>("medium");
  const [blockingTeamId, setBlockingTeamId] = useState<string>("");
  const [blockedTeamId, setBlockedTeamId] = useState<string>("");
  const [selectedTaskId, setSelectedTaskId] = useState<string>(preSelectedTask?.id || "");
  const [targetResolutionDate, setTargetResolutionDate] = useState<string>("");
  const [taskComboboxOpen, setTaskComboboxOpen] = useState(false);

  const isTaskLinked = !!preSelectedTask || !!selectedTaskId;
  const linkedTask = preSelectedTask || tasks.find(t => t.id === selectedTaskId);

  const resetForm = () => {
    setTitle(preSelectedTask ? `Blocked: ${preSelectedTask.title}` : "");
    setDescription("");
    setPriority("medium");
    setBlockingTeamId("");
    setBlockedTeamId("");
    setSelectedTaskId(preSelectedTask?.id || "");
    setTargetResolutionDate("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      toast.error("Title is required");
      return;
    }

    startTransition(async () => {
      let result;

      if (linkedTask) {
        // Create blocker linked to task (will also update task status to blocked)
        result = await createBlockerForTask(
          linkedTask.id,
          linkedTask.status,
          {
            title: title.trim(),
            description: description.trim() || undefined,
            priority,
            blocking_team_id: blockingTeamId && blockingTeamId !== "none" ? blockingTeamId : null,
          }
        );
      } else {
        // Standalone blocker creation
        result = await createBlocker({
          title: title.trim(),
          description: description.trim() || null,
          priority,
          blocking_team_id: blockingTeamId && blockingTeamId !== "none" ? blockingTeamId : null,
          blocked_team_id: blockedTeamId && blockedTeamId !== "none" ? blockedTeamId : null,
          target_resolution_date: targetResolutionDate || null,
        });
      }

      if (!result.success) {
        toast.error("Failed to create blocker", { description: result.error });
        return;
      }

      toast.success(linkedTask ? `Blocker created & ${tLow} blocked` : "Blocker reported");
      resetForm();
      onOpenChange(false);
      onSuccess?.();
    });
  };

  const handleCancel = () => {
    resetForm();
    onCancel?.();
    onOpenChange(false);
  };

  // Update title when preSelectedTask changes
  if (preSelectedTask && !title.startsWith("Blocked:")) {
    setTitle(`Blocked: ${preSelectedTask.title}`);
    setSelectedTaskId(preSelectedTask.id);
  }

  return (
    <Dialog open={open} onOpenChange={(newOpen) => {
      if (!newOpen) {
        handleCancel();
      } else {
        onOpenChange(newOpen);
      }
    }}>
      <DialogContent className="sm:max-w-[550px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-500" />
            {preSelectedTask ? `What's blocking this ${tLow}?` : "Report a Blocker"}
          </DialogTitle>
          <DialogDescription>
            {preSelectedTask ? (
              <>Moving <span className="font-medium text-foreground">"{preSelectedTask.title}"</span> to blocked. Please provide details about the blocker.</>
            ) : (
              "Create a new blocker to track an impediment affecting your team."
            )}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Blocker Title *</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What is the blocker?"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide more context about the blocker..."
              rows={3}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="priority">Priority *</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as BlockerPriority)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(BLOCKER_PRIORITY_CONFIG).map(([key, config]) => (
                    <SelectItem key={key} value={key}>
                      <div className="flex items-center gap-2">
                        <div className={`h-2 w-2 rounded-full ${config.dotColor}`} />
                        {config.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="blocking_team">Blocked By (Team)</Label>
              <Select value={blockingTeamId} onValueChange={setBlockingTeamId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select team..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None / External</SelectItem>
                  {teams.map((team) => (
                    <SelectItem key={team.id} value={team.id}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Only show these fields for standalone blocker creation */}
          {!preSelectedTask && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="blocked_team">Affected Team</Label>
                  <Select value={blockedTeamId} onValueChange={setBlockedTeamId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select team..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None specified</SelectItem>
                      {teams.map((team) => (
                        <SelectItem key={team.id} value={team.id}>
                          {team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="target_date">Target Resolution</Label>
                  <Input
                    id="target_date"
                    type="date"
                    value={targetResolutionDate}
                    onChange={(e) => setTargetResolutionDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Optional task linking for standalone mode */}
              {tasks.length > 0 && (
                <div className="space-y-2">
                  <Label htmlFor="linked_task">Link to {T} (Optional)</Label>
                  <Popover open={taskComboboxOpen} onOpenChange={setTaskComboboxOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        aria-expanded={taskComboboxOpen}
                        className="w-full justify-between font-normal"
                      >
                        <span className="truncate">
                          {selectedTaskId
                            ? tasks.find(t => t.id === selectedTaskId)?.title
                            : `Search and select a ${tLow}...`}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[400px] p-0" align="start">
                      <Command>
                        <CommandInput placeholder={`Search ${tpLow}...`} />
                        <CommandList>
                          <CommandEmpty>No {tLow} found.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              value="__no_task__"
                              onSelect={() => {
                                setSelectedTaskId("");
                                setTaskComboboxOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  !selectedTaskId ? "opacity-100" : "opacity-0"
                                )}
                              />
                              No task linked
                            </CommandItem>
                            {tasks.map((task) => (
                              <CommandItem
                                key={task.id}
                                value={`${task.id}-${task.title}`}
                                onSelect={() => {
                                  setSelectedTaskId(task.id);
                                  setTaskComboboxOpen(false);
                                }}
                              >
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4",
                                    selectedTaskId === task.id ? "opacity-100" : "opacity-0"
                                  )}
                                />
                                <span className="truncate">{task.title}</span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <p className="text-xs text-muted-foreground">
                    Linking a task will mark it as blocked
                  </p>
                </div>
              )}
            </>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={handleCancel} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !title.trim()}>
              {isPending
                ? "Creating..."
                : linkedTask
                  ? `Create Blocker & Block ${T}`
                  : "Report Blocker"
              }
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
