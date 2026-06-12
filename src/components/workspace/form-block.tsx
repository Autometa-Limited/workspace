"use client";

import { createReactBlockSpec } from "@blocknote/react";
import { useState } from "react";

interface FormField {
  id: string;
  label: string;
  type: "text" | "email" | "number" | "textarea";
  required: boolean;
}

function parseFields(json: string): FormField[] {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (f) => f && typeof f.id === "string" && typeof f.label === "string",
    );
  } catch {
    return [];
  }
}

const DEFAULT_FIELDS: FormField[] = [
  { id: "name", label: "Name", type: "text", required: true },
  { id: "email", label: "Email", type: "email", required: true },
];

export const FormBlock = createReactBlockSpec(
  {
    type: "formBlock" as const,
    propSchema: {
      title: { default: "Untitled form" },
      submitLabel: { default: "Submit" },
      fields: { default: JSON.stringify(DEFAULT_FIELDS) },
    },
    content: "none",
  },
  {
    render: (props) => {
      const editable = props.editor.isEditable;
      const { title, submitLabel, fields: fieldsJson } = props.block.props;
      const fields = parseFields(fieldsJson) || DEFAULT_FIELDS;

      const [values, setValues] = useState<Record<string, string>>({});
      const [submitted, setSubmitted] = useState(false);
      const [editingFields, setEditingFields] = useState(false);

      const update = (
        patch: Partial<{ title: string; submitLabel: string; fields: string }>,
      ) => {
        props.editor.updateBlock(props.block, { props: patch } as any);
      };

      const onAddField = () => {
        const newField: FormField = {
          id: `field_${Date.now()}`,
          label: "New field",
          type: "text",
          required: false,
        };
        update({ fields: JSON.stringify([...fields, newField]) });
      };

      const onUpdateField = (idx: number, patch: Partial<FormField>) => {
        const next = fields.map((f, i) => (i === idx ? { ...f, ...patch } : f));
        update({ fields: JSON.stringify(next) });
      };

      const onDeleteField = (idx: number) => {
        update({ fields: JSON.stringify(fields.filter((_, i) => i !== idx)) });
      };

      const onSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        // Storage: form submissions are not persisted yet — see TODO in
        // workspace roadmap. For now we just acknowledge the submission
        // locally so the form is testable end-to-end.
        console.log("[form-block] submission", { title, values });
        setSubmitted(true);
        setValues({});
        setTimeout(() => setSubmitted(false), 4000);
      };

      return (
        <div
          contentEditable={false}
          className="my-1 px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
        >
          <div
            className="text-base font-semibold text-gray-900 dark:text-gray-50 mb-3"
            contentEditable={editable}
            suppressContentEditableWarning
            onBlur={(e) =>
              update({
                title: e.currentTarget.innerText.trim() || "Untitled form",
              })
            }
          >
            {title}
          </div>

          {editingFields && editable ? (
            <div className="flex flex-col gap-2 mb-3">
              {fields.map((f, idx) => (
                <div
                  key={f.id}
                  className="flex items-center gap-2 p-2 rounded border border-gray-200 dark:border-gray-700"
                >
                  <input
                    type="text"
                    value={f.label}
                    onChange={(e) =>
                      onUpdateField(idx, { label: e.target.value })
                    }
                    className="flex-1 px-2 py-1 text-sm rounded border border-gray-200 dark:border-gray-700 bg-transparent"
                    placeholder="Field label"
                  />
                  <select
                    value={f.type}
                    onChange={(e) =>
                      onUpdateField(idx, {
                        type: e.target.value as FormField["type"],
                      })
                    }
                    className="px-2 py-1 text-sm rounded border border-gray-200 dark:border-gray-700 bg-transparent"
                  >
                    <option value="text">Text</option>
                    <option value="email">Email</option>
                    <option value="number">Number</option>
                    <option value="textarea">Long text</option>
                  </select>
                  <label className="flex items-center gap-1 text-xs text-gray-500">
                    <input
                      type="checkbox"
                      checked={f.required}
                      onChange={(e) =>
                        onUpdateField(idx, { required: e.target.checked })
                      }
                    />
                    required
                  </label>
                  <button
                    type="button"
                    onClick={() => onDeleteField(idx)}
                    className="text-red-500 hover:text-red-600 text-sm px-2"
                  >
                    ×
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onAddField}
                  className="text-sm text-blue-600 hover:underline"
                >
                  + Add field
                </button>
                <button
                  type="button"
                  onClick={() => setEditingFields(false)}
                  className="text-sm text-gray-500 hover:underline ml-auto"
                >
                  Done editing
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="flex flex-col gap-2 mb-2">
              {fields.map((f) => (
                <div key={f.id} className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-gray-700 dark:text-gray-300">
                    {f.label}
                    {f.required && (
                      <span className="text-red-500 ml-0.5">*</span>
                    )}
                  </label>
                  {f.type === "textarea" ? (
                    <textarea
                      value={values[f.id] || ""}
                      onChange={(e) =>
                        setValues({ ...values, [f.id]: e.target.value })
                      }
                      required={f.required}
                      rows={3}
                      className="px-2 py-1 text-sm rounded border border-gray-200 dark:border-gray-700 bg-transparent"
                    />
                  ) : (
                    <input
                      type={f.type}
                      value={values[f.id] || ""}
                      onChange={(e) =>
                        setValues({ ...values, [f.id]: e.target.value })
                      }
                      required={f.required}
                      className="px-2 py-1 text-sm rounded border border-gray-200 dark:border-gray-700 bg-transparent"
                    />
                  )}
                </div>
              ))}
              <div className="flex items-center gap-2 mt-2">
                <button
                  type="submit"
                  className="px-3 py-1.5 text-sm font-medium rounded bg-gray-900 text-white hover:bg-gray-800 dark:bg-gray-50 dark:text-gray-900 dark:hover:bg-gray-200"
                >
                  {submitLabel}
                </button>
                {submitted && (
                  <span className="text-sm text-green-600">
                    ✓ Submitted (not saved yet)
                  </span>
                )}
              </div>
            </form>
          )}

          {editable && !editingFields && (
            <button
              type="button"
              onClick={() => setEditingFields(true)}
              className="text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              Edit fields
            </button>
          )}
        </div>
      );
    },
  },
);
