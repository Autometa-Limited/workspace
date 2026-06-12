"use client";

import { useState } from "react";
import { Plus, X, Pencil, Check, ThumbsUp, ThumbsDown, ListTodo, GripVertical, CheckSquare, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import type { Retro } from "@/lib/types/retros";
import {
  addRetroItem,
  removeRetroItem,
  updateRetroItem,
  moveRetroItem,
} from "@/lib/actions/retros";
import { createTask, createTaskReference } from "@/lib/actions/tasks";
import { useOrgConfig } from "@/contexts/org-config-context";

interface RetroBoardProps {
  retro: Retro;
  orgSlug: string;
}

type ColumnType = "what_went_well" | "what_didnt_go_well" | "action_items";

const columnConfig = {
  what_went_well: {
    title: "What Went Well",
    icon: ThumbsUp,
    color: "text-emerald-600 dark:text-emerald-400",
    bgColor: "bg-emerald-50/50 dark:bg-emerald-950/20",
    borderColor: "border-emerald-200/60 dark:border-emerald-800/40",
    cardBg: "bg-white dark:bg-emerald-900/30",
    dropHighlight: "ring-2 ring-emerald-400 ring-offset-2",
  },
  what_didnt_go_well: {
    title: "What Didn't Go Well",
    icon: ThumbsDown,
    color: "text-rose-600 dark:text-rose-400",
    bgColor: "bg-rose-50/50 dark:bg-rose-950/20",
    borderColor: "border-rose-200/60 dark:border-rose-800/40",
    cardBg: "bg-white dark:bg-rose-900/30",
    dropHighlight: "ring-2 ring-rose-400 ring-offset-2",
  },
  action_items: {
    title: "Action Items",
    icon: ListTodo,
    color: "text-violet-600 dark:text-violet-400",
    bgColor: "bg-violet-50/50 dark:bg-violet-950/20",
    borderColor: "border-violet-200/60 dark:border-violet-800/40",
    cardBg: "bg-white dark:bg-violet-900/30",
    dropHighlight: "ring-2 ring-violet-400 ring-offset-2",
  },
};

export function RetroBoard({ retro, orgSlug }: RetroBoardProps) {
  const [draggedItem, setDraggedItem] = useState<{
    column: ColumnType;
    index: number;
    text: string;
  } | null>(null);

  const handleDragStart = (column: ColumnType, index: number, text: string) => {
    setDraggedItem({ column, index, text });
  };

  const handleDragEnd = () => {
    setDraggedItem(null);
  };

  const handleDrop = async (toColumn: ColumnType) => {
    if (!draggedItem || draggedItem.column === toColumn) {
      setDraggedItem(null);
      return;
    }

    await moveRetroItem(retro.id, {
      fromColumn: draggedItem.column,
      toColumn,
      fromIndex: draggedItem.index,
    });

    setDraggedItem(null);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <RetroColumn
        retroId={retro.id}
        column="what_went_well"
        items={retro.what_went_well || []}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDrop={handleDrop}
        isDragging={!!draggedItem}
        draggedFromColumn={draggedItem?.column}
        orgSlug={orgSlug}
      />
      <RetroColumn
        retroId={retro.id}
        column="what_didnt_go_well"
        items={retro.what_didnt_go_well || []}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDrop={handleDrop}
        isDragging={!!draggedItem}
        draggedFromColumn={draggedItem?.column}
        orgSlug={orgSlug}
      />
      <RetroColumn
        retroId={retro.id}
        column="action_items"
        items={retro.action_items || []}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDrop={handleDrop}
        isDragging={!!draggedItem}
        draggedFromColumn={draggedItem?.column}
        orgSlug={orgSlug}
      />
    </div>
  );
}

function RetroColumn({
  retroId,
  column,
  items,
  onDragStart,
  onDragEnd,
  onDrop,
  isDragging,
  draggedFromColumn,
  orgSlug,
}: {
  retroId: string;
  column: ColumnType;
  items: string[];
  onDragStart: (column: ColumnType, index: number, text: string) => void;
  onDragEnd: () => void;
  onDrop: (toColumn: ColumnType) => void;
  isDragging: boolean;
  draggedFromColumn?: ColumnType;
  orgSlug: string;
}) {
  const [newItem, setNewItem] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const config = columnConfig[column];
  const Icon = config.icon;

  // Show drop highlight when dragging from a different column
  const showDropHighlight = isDragging && draggedFromColumn !== column;

  const handleAdd = async () => {
    if (!newItem.trim()) return;

    setLoading(true);
    await addRetroItem(retroId, { column, item: newItem.trim() });
    setNewItem("");
    setIsAdding(false);
    setLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleAdd();
    }
    if (e.key === "Escape") {
      setIsAdding(false);
      setNewItem("");
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (draggedFromColumn !== column) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDropOnColumn = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    onDrop(column);
  };

  return (
    <div
      className={cn(
        "rounded-lg border-2 p-3 sm:p-4 min-h-[140px] md:min-h-[400px] transition-all",
        config.bgColor,
        config.borderColor,
        isDragOver && showDropHighlight && config.dropHighlight
      )}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDropOnColumn}
    >
      <div className="flex items-center gap-2 mb-4">
        <Icon className={cn("h-5 w-5", config.color)} />
        <h3 className="font-semibold">{config.title}</h3>
        <span className="text-xs bg-muted px-2 py-0.5 rounded-full ml-auto">
          {items.length}
        </span>
      </div>

      <div className="space-y-2">
        {items.map((item, index) => (
          <RetroItem
            key={index}
            retroId={retroId}
            column={column}
            index={index}
            text={item}
            cardBg={config.cardBg}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            orgSlug={orgSlug}
          />
        ))}

        {isAdding ? (
          <div className="space-y-2">
            <textarea
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type your item..."
              autoFocus
              rows={2}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={handleAdd}
                disabled={loading || !newItem.trim()}
              >
                {loading ? "Adding..." : "Add"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setIsAdding(false);
                  setNewItem("");
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setIsAdding(true)}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-lg border-2 border-dashed border-muted-foreground/30 text-muted-foreground hover:border-muted-foreground/50 hover:text-foreground transition-colors"
          >
            <Plus className="h-4 w-4" />
            Add item
          </button>
        )}
      </div>
    </div>
  );
}

function RetroItem({
  retroId,
  column,
  index,
  text,
  cardBg,
  onDragStart,
  onDragEnd,
  orgSlug,
}: {
  retroId: string;
  column: ColumnType;
  index: number;
  text: string;
  cardBg: string;
  onDragStart: (column: ColumnType, index: number, text: string) => void;
  onDragEnd: () => void;
  orgSlug: string;
}) {
  const { toast } = useToast();
  const { singular } = useOrgConfig();
  const T = singular("Tasks");
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(text);
  const [loading, setLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [converted, setConverted] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);

  const isActionItem = column === "action_items";

  const handleUpdate = async () => {
    if (!editText.trim()) return;

    setLoading(true);
    await updateRetroItem(retroId, { column, index, newText: editText.trim() });
    setIsEditing(false);
    setLoading(false);
  };

  const handleDelete = async () => {
    setLoading(true);
    await removeRetroItem(retroId, { column, index });
    setLoading(false);
  };

  const handleConvertToTask = async () => {
    setLoading(true);

    // Create the task
    const result = await createTask({
      title: text,
      description: `Action item from retrospective.`,
      status: "backlog",
      priority: "p2",
      tags: ["retro-action-item"],
    });

    if (result.success) {
      const newTaskId = result.data.id;
      setTaskId(newTaskId);

      // Create a reference linking the task to the retro
      await createTaskReference({
        task_id: newTaskId,
        type: "retro",
        url: `/org/${orgSlug}/retros/${retroId}`,
        title: "Source Retrospective",
      });

      setConverted(true);

      toast({
        title: `${T} created`,
        description: (
          <a
            href={`/org/${orgSlug}/tasks/${newTaskId}`}
            className="underline hover:no-underline"
          >
            View {T.toLowerCase()}
          </a>
        ),
      });
    } else {
      toast({
        title: "Error",
        description: `Failed to create ${T.toLowerCase()}`,
        variant: "destructive",
      });
    }
    setLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleUpdate();
    }
    if (e.key === "Escape") {
      setIsEditing(false);
      setEditText(text);
    }
  };

  const handleDragStart = (e: React.DragEvent) => {
    setIsDragging(true);
    e.dataTransfer.effectAllowed = "move";
    onDragStart(column, index, text);
  };

  const handleDragEnd = () => {
    setIsDragging(false);
    onDragEnd();
  };

  if (isEditing) {
    return (
      <div className={cn("rounded-lg p-3", cardBg)}>
        <textarea
          value={editText}
          onChange={(e) => setEditText(e.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
          rows={2}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none mb-2"
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={handleUpdate}
            disabled={loading || !editText.trim()}
          >
            <Check className="h-3 w-3 mr-1" />
            Save
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setIsEditing(false);
              setEditText(text);
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      className={cn(
        "group rounded-lg p-3 relative cursor-grab active:cursor-grabbing",
        cardBg,
        isDragging && "opacity-50"
      )}
    >
      <div className="flex items-start gap-2">
        <GripVertical className="h-4 w-4 text-muted-foreground/50 shrink-0 mt-0.5" />
        <p className="text-sm flex-1 pr-16 whitespace-pre-wrap">{text}</p>
      </div>
      <div className="absolute top-2 right-2 flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        {isActionItem && !converted && (
          <button
            onClick={handleConvertToTask}
            className="p-1 hover:bg-background/50 rounded text-primary"
            disabled={loading}
            title={`Convert to ${T.toLowerCase()}`}
          >
            <CheckSquare className="h-3 w-3" />
          </button>
        )}
        {isActionItem && converted && (
          <span className="p-1 text-green-600" title={`Converted to ${T.toLowerCase()}`}>
            <Check className="h-3 w-3" />
          </span>
        )}
        <button
          onClick={() => setIsEditing(true)}
          className="p-1 hover:bg-background/50 rounded"
          disabled={loading}
        >
          <Pencil className="h-3 w-3" />
        </button>
        <button
          onClick={handleDelete}
          className="p-1 hover:bg-background/50 rounded text-destructive"
          disabled={loading}
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
