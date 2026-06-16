"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type {
  DatabaseProperty,
  DatabaseTemplate,
  WorkspaceTemplate,
} from "@/lib/actions/workspace";
import {
  getTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  createDatabaseProperty,
  deleteDatabaseProperty,
} from "@/lib/actions/workspace";
import { parsePropertyOptions } from "./property-utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Layout as LayoutTemplate } from "@phosphor-icons/react/dist/csr/Layout";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { PencilSimple as Pencil } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { Trash as Trash2 } from "@phosphor-icons/react/dist/csr/Trash";
import { ArrowLeft } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { Star as StarOff } from "@phosphor-icons/react/dist/csr/Star";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Files } from "@phosphor-icons/react/dist/csr/Files";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { IconPicker } from "./icon-picker";
import { useConfirm } from "./confirm-dialog";

interface TemplateManagerProps {
  databaseId: string;
  templates: DatabaseTemplate[];
  properties: DatabaseProperty[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type ViewMode = "list" | "edit";

export function TemplateManager({
  databaseId,
  templates: initialTemplates,
  properties,
  open,
  onOpenChange,
}: TemplateManagerProps) {
  const router = useRouter();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();
  const [view, setView] = useState<ViewMode>("list");
  const [editingTemplate, setEditingTemplate] =
    useState<WorkspaceTemplate | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [defaultProperties, setDefaultProperties] = useState<
    Record<string, string>
  >({});
  const [childPages, setChildPages] = useState<{ title: string }[]>([]);
  const [newChildTitle, setNewChildTitle] = useState("");

  // Content blocks state for template body
  const [contentBlocks, setContentBlocks] = useState<
    { type: "heading1" | "heading2" | "paragraph" | "bullet"; text: string }[]
  >([]);
  const [newBlockType, setNewBlockType] = useState<
    "heading1" | "heading2" | "paragraph" | "bullet"
  >("paragraph");
  const [newBlockText, setNewBlockText] = useState("");

  function addContentBlock() {
    if (!newBlockText.trim()) return;
    setContentBlocks([
      ...contentBlocks,
      { type: newBlockType, text: newBlockText.trim() },
    ]);
    setNewBlockText("");
  }

  function removeContentBlock(index: number) {
    setContentBlocks(contentBlocks.filter((_, i) => i !== index));
  }

  function contentBlocksToJson(
    blocks: { type: string; text: string }[],
  ): unknown[] {
    return blocks.map((b) => {
      if (b.type === "heading1") return { type: "heading_1", text: b.text };
      if (b.type === "heading2") return { type: "heading_2", text: b.text };
      if (b.type === "bullet")
        return { type: "bulleted_list_item", text: b.text };
      return { type: "paragraph", text: b.text };
    });
  }

  function jsonToContentBlocks(json: unknown[]): {
    type: "heading1" | "heading2" | "paragraph" | "bullet";
    text: string;
  }[] {
    return (json || []).map((b) => {
      const block = b as { type: string; text?: string };
      if (block.type === "heading_1")
        return { type: "heading1" as const, text: block.text || "" };
      if (block.type === "heading_2")
        return { type: "heading2" as const, text: block.text || "" };
      if (block.type === "bulleted_list_item")
        return { type: "bullet" as const, text: block.text || "" };
      return { type: "paragraph" as const, text: block.text || "" };
    });
  }

  // Filter properties that can have default values (all meaningful types)
  const editableProperties = properties.filter(
    (p) =>
      p.type === "select" ||
      p.type === "status" ||
      p.type === "multi_select" ||
      p.type === "text" ||
      p.type === "number" ||
      p.type === "date" ||
      p.type === "url" ||
      p.type === "email" ||
      p.type === "phone" ||
      p.type === "person",
  );

  function resetForm() {
    setName("");
    setIcon("");
    setIsDefault(false);
    setDefaultProperties({});
    setChildPages([]);
    setNewChildTitle("");
    setContentBlocks([]);
    setNewBlockText("");
    setEditingTemplate(null);
  }

  function handleNew() {
    resetForm();
    setView("edit");
  }

  function handleEdit(templateId: string) {
    startTransition(async () => {
      const t = await getTemplate(templateId);
      if (t) {
        setEditingTemplate(t);
        setName(t.name);
        setIcon(t.icon || "");
        setIsDefault(t.is_default);
        setDefaultProperties(t.default_properties || {});
        setChildPages((t.child_pages || []).map((c) => ({ title: c.title })));
        setContentBlocks(jsonToContentBlocks(t.content || []));
        setView("edit");
      }
    });
  }

  function handleBack() {
    resetForm();
    setView("list");
  }

  function handleSave() {
    if (!name.trim()) return;

    const payload = {
      database_id: databaseId,
      name: name.trim(),
      icon: icon.trim() || undefined,
      default_properties: defaultProperties,
      child_pages: childPages.filter((c) => c.title.trim()),
      is_default: isDefault,
      content: contentBlocksToJson(contentBlocks),
    };

    startTransition(async () => {
      if (editingTemplate) {
        await updateTemplate(editingTemplate.id, payload);
      } else {
        await createTemplate(payload);
      }
      router.refresh();
      resetForm();
      setView("list");
    });
  }

  function handleDelete(templateId: string) {
    startTransition(async () => {
      await deleteTemplate(templateId);
      router.refresh();
    });
  }

  function handleToggleDefault(templateId: string, currentlyDefault: boolean) {
    startTransition(async () => {
      await updateTemplate(templateId, {
        is_default: !currentlyDefault,
      });
      router.refresh();
    });
  }

  function addChildPage() {
    if (!newChildTitle.trim()) return;
    setChildPages([...childPages, { title: newChildTitle.trim() }]);
    setNewChildTitle("");
  }

  function removeChildPage(index: number) {
    setChildPages(childPages.filter((_, i) => i !== index));
  }

  function updateDefaultProperty(propName: string, value: string) {
    setDefaultProperties((prev) => {
      if (!value) {
        const next = { ...prev };
        delete next[propName];
        return next;
      }
      return { ...prev, [propName]: value };
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px] max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {view === "edit" && (
              <button
                onClick={handleBack}
                className="p-1 rounded-md hover:bg-muted/80 transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <LayoutTemplate className="h-4 w-4" />
            {view === "list"
              ? "Templates"
              : editingTemplate
                ? "Edit Template"
                : "New Template"}
          </DialogTitle>
        </DialogHeader>

        {view === "list" ? (
          <div className="flex-1 overflow-y-auto space-y-1 py-2">
            {initialTemplates.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                <LayoutTemplate className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p>No templates yet</p>
                <p className="text-xs mt-1">
                  Create a template to speed up adding new rows
                </p>
              </div>
            ) : (
              initialTemplates.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-md hover:bg-muted/50 group transition-colors"
                >
                  <span className="text-base shrink-0 w-6 text-center">
                    {t.icon || (
                      <FileText className="h-4 w-4 text-muted-foreground inline" />
                    )}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium truncate">
                        {t.name}
                      </span>
                      {t.is_default && (
                        <Badge
                          variant="outline"
                          className="text-[10px] py-0 h-4"
                        >
                          default
                        </Badge>
                      )}
                    </div>
                    {t.child_pages_count > 0 && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Files className="h-3 w-3" />
                        {t.child_pages_count} sub-page
                        {t.child_pages_count !== 1 ? "s" : ""}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleToggleDefault(t.id, t.is_default)}
                      className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                      title={t.is_default ? "Remove default" : "Set as default"}
                      disabled={isPending}
                    >
                      {t.is_default ? (
                        <StarOff className="h-3.5 w-3.5" />
                      ) : (
                        <Star className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => handleEdit(t.id)}
                      className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                      title="Edit"
                      disabled={isPending}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(t.id)}
                      className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-destructive"
                      title="Delete"
                      disabled={isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
            <Button
              variant="ghost"
              size="sm"
              className="w-full mt-2 text-muted-foreground"
              onClick={handleNew}
            >
              <Plus className="h-4 w-4 mr-1" />
              New Template
            </Button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            {/* Name & Icon */}
            <div className="grid grid-cols-[1fr_80px] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="tpl-name" className="text-xs">
                  Name
                </Label>
                <Input
                  id="tpl-name"
                  placeholder="Template name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Icon</Label>
                <IconPicker value={icon} onChange={(v) => setIcon(v || "")} />
              </div>
            </div>

            {/* Is Default */}
            <div className="flex items-center gap-2">
              <Checkbox
                id="tpl-default"
                checked={isDefault}
                onCheckedChange={(v) => setIsDefault(v === true)}
              />
              <Label htmlFor="tpl-default" className="text-sm cursor-pointer">
                Set as default template
              </Label>
            </div>

            {/* Default Properties */}
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                Default Property Values
              </Label>
              <div className="space-y-2 rounded-md border border-border/50 p-3">
                {editableProperties.map((prop) => (
                  <div key={prop.id} className="flex items-start gap-1">
                    <div className="flex-1 min-w-0">
                      <DefaultPropertyField
                        property={prop}
                        value={defaultProperties[prop.id] || ""}
                        onChange={(v) => updateDefaultProperty(prop.id, v)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (
                          !(await confirm({
                            title: `Delete property "${prop.name}"?`,
                            description:
                              "This removes it from the whole database and clears its values on all rows.",
                            destructive: true,
                            confirmLabel: "Delete",
                          }))
                        )
                          return;
                        startTransition(async () => {
                          const ok = await deleteDatabaseProperty(prop.id);
                          if (ok) {
                            // Clear any template-local default for this property
                            setDefaultProperties((prev) => {
                              const next = { ...prev };
                              delete next[prop.id];
                              return next;
                            });
                            router.refresh();
                          }
                        });
                      }}
                      disabled={isPending}
                      title="Delete property from database"
                      className="mt-1 p-1 rounded text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {editableProperties.length === 0 && (
                  <p className="text-xs text-muted-foreground/60 py-1">
                    No properties yet. Add one below.
                  </p>
                )}

                {/* Add new property row */}
                <AddPropertyInline
                  databaseId={databaseId}
                  onCreated={() => router.refresh()}
                />
              </div>
            </div>

            {/* Template Body Content */}
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                Template Body Content
              </Label>
              <div className="space-y-1.5 rounded-md border border-border/50 p-3">
                {contentBlocks.length === 0 && (
                  <p className="text-xs text-muted-foreground/60 py-1">
                    Add sections that will appear in every new row's page body
                  </p>
                )}
                {contentBlocks.map((block, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 px-2 py-1 rounded-md bg-muted/30 border border-border/30"
                  >
                    <span className="text-[10px] text-muted-foreground/60 mt-1 w-12 shrink-0 capitalize">
                      {block.type === "heading1"
                        ? "H1"
                        : block.type === "heading2"
                          ? "H2"
                          : block.type === "bullet"
                            ? "• list"
                            : "text"}
                    </span>
                    <span
                      className={`text-sm flex-1 truncate ${
                        block.type === "heading1"
                          ? "font-bold"
                          : block.type === "heading2"
                            ? "font-semibold"
                            : block.type === "bullet"
                              ? "before:content-['•'] before:mr-1"
                              : ""
                      }`}
                    >
                      {block.text}
                    </span>
                    <button
                      onClick={() => removeContentBlock(i)}
                      className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-destructive transition-colors shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-2 mt-2">
                  <select
                    value={newBlockType}
                    onChange={(e) =>
                      setNewBlockType(
                        e.target.value as
                          | "heading1"
                          | "heading2"
                          | "paragraph"
                          | "bullet",
                      )
                    }
                    className="h-8 text-xs rounded-md border border-input bg-background px-2 shrink-0 w-24"
                  >
                    <option value="heading1">H1</option>
                    <option value="heading2">H2</option>
                    <option value="paragraph">Text</option>
                    <option value="bullet">• Bullet</option>
                  </select>
                  <Input
                    placeholder="Content..."
                    value={newBlockText}
                    onChange={(e) => setNewBlockText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addContentBlock();
                      }
                    }}
                    className="h-8 text-sm flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addContentBlock}
                    disabled={!newBlockText.trim()}
                    className="h-8 shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Child Pages */}
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Sub-Pages</Label>
              <div className="space-y-1.5">
                {childPages.map((cp, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 px-2 py-1 rounded-md bg-muted/30 border border-border/30"
                  >
                    <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="text-sm flex-1 truncate">{cp.title}</span>
                    <button
                      onClick={() => removeChildPage(i)}
                      className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-destructive transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <Input
                    placeholder="Sub-page title"
                    value={newChildTitle}
                    onChange={(e) => setNewChildTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addChildPage();
                      }
                    }}
                    className="h-8 text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addChildPage}
                    disabled={!newChildTitle.trim()}
                    className="h-8 shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {view === "edit" && (
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={handleBack}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={isPending || !name.trim()}
            >
              {isPending ? "Saving..." : editingTemplate ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Per-property field for setting default values
function DefaultPropertyField({
  property,
  value,
  onChange,
}: {
  property: DatabaseProperty;
  value: string;
  onChange: (value: string) => void;
}) {
  const options = parsePropertyOptions(property);

  if (
    property.type === "select" ||
    property.type === "status" ||
    property.type === "multi_select"
  ) {
    return (
      <div className="flex items-center gap-2">
        <Label className="text-xs w-28 shrink-0 truncate" title={property.name}>
          {property.name}
          {property.type === "multi_select" && (
            <span className="text-muted-foreground/50 ml-1">(multi)</span>
          )}
        </Label>
        <Select
          value={value || "__none__"}
          onValueChange={(v) => onChange(v === "__none__" ? "" : v)}
        >
          <SelectTrigger className="h-7 text-xs flex-1">
            <SelectValue placeholder="None" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">
              <span className="text-muted-foreground">None</span>
            </SelectItem>
            {options.map((opt) => (
              <SelectItem key={opt.label} value={opt.label}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }

  if (property.type === "person") {
    return (
      <div className="flex items-center gap-2">
        <Label className="text-xs w-28 shrink-0 truncate" title={property.name}>
          {property.name}
        </Label>
        <Input
          className="h-7 text-xs flex-1"
          placeholder="Person name or ID"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Label className="text-xs w-28 shrink-0 truncate" title={property.name}>
        {property.name}
      </Label>
      <Input
        className="h-7 text-xs flex-1"
        placeholder={`Default ${property.name.toLowerCase()}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type={
          property.type === "number"
            ? "number"
            : property.type === "date"
              ? "date"
              : property.type === "url"
                ? "url"
                : property.type === "email"
                  ? "email"
                  : "text"
        }
      />
    </div>
  );
}

const NEW_PROP_TYPES: { value: string; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "select", label: "Select" },
  { value: "status", label: "Status" },
  { value: "multi_select", label: "Multi-select" },
  { value: "date", label: "Date" },
  { value: "person", label: "Person" },
  { value: "url", label: "URL" },
];

function AddPropertyInline({
  databaseId,
  onCreated,
}: {
  databaseId: string;
  onCreated: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("text");
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setName("");
    setType("text");
    setEditing(false);
  };

  const handleSave = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    const created = await createDatabaseProperty(databaseId, {
      name: name.trim(),
      type,
    });
    setSaving(false);
    if (created) {
      reset();
      onCreated();
    }
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="flex items-center gap-2 w-full px-1.5 py-1.5 text-xs text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/40 rounded-md transition-colors"
      >
        <Plus className="h-3.5 w-3.5" />
        Add new property
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1.5 pt-1">
      <Input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Property name"
        className="h-8 text-sm flex-1"
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSave();
          if (e.key === "Escape") reset();
        }}
      />
      <select
        value={type}
        onChange={(e) => setType(e.target.value)}
        className="h-8 rounded-md border border-input bg-background px-2 text-xs shrink-0"
      >
        {NEW_PROP_TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        onClick={handleSave}
        disabled={!name.trim() || saving}
        className="h-8"
      >
        Add
      </Button>
      <button
        type="button"
        onClick={reset}
        className="p-1 rounded hover:bg-muted text-muted-foreground"
        title="Cancel"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
