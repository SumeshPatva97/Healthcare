"use client";

import { Check, Minus } from "lucide-react";
import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import type { FormAction } from "@/lib/api/form";
import type { components } from "@/lib/api/schema";

type Matrix = components["schemas"]["PermissionMatrix"];
type PermissionMatrixProps = { role: components["schemas"]["Role"]; modules: Matrix["modules"]; action?: FormAction };

const actions = [
  ["create", "Create"],
  ["read", "View"],
  ["update", "Change"],
  ["delete", "Delete"],
  ["export", "Export"],
  ["approve", "Approve"],
  ["assign", "Assign"],
] as const;

export function PermissionMatrix({ role, modules, action }: PermissionMatrixProps) {
  const [granted, setGranted] = useState(() => new Set<string>(role.permissions));
  const toggle = (key: string) =>
    setGranted((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const table = (
    <div role="region" aria-label={`${role.name} permissions`} tabIndex={0} className="relative max-h-[70vh] scroll-pt-12 overflow-auto rounded-xl border border-line">
      <table className="w-full border-collapse">
        <caption className="sr-only">{role.name} permissions</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky top-0 bg-raised px-4 py-3 text-left text-sm font-semibold">Module</th>
            {actions.map(([key, label]) => <th key={key} scope="col" className="sticky top-0 bg-raised px-2 py-3 text-sm font-semibold">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {modules.map((module) => (
            <tr key={module.key} className="border-t border-line">
              <th scope="row" className="min-w-48 px-4 py-1 text-left font-semibold">{module.label}</th>
              {actions.map(([key, label]) => {
                const permission = module.permissions.find((item) => item.key === `${module.key}:${key}`);
                const on = permission && granted.has(permission.key);
                return (
                  <td key={key} className="px-2 py-1 text-center">
                    {permission && !permission.superadminOnly && action ? (
                      <label className="inline-flex size-11 items-center justify-center">
                        <span className="sr-only">{module.label}: {label}</span>
                        <input type="checkbox" checked={Boolean(on)} onChange={() => toggle(permission.key)} className="size-5 accent-accent" />
                      </label>
                    ) : on ? (
                      <><Check aria-hidden className="mx-auto size-5 text-success" /><span className="sr-only">Yes</span></>
                    ) : (
                      <><Minus aria-hidden className="mx-auto size-4 text-muted" /><span className="sr-only">{permission?.superadminOnly ? "Superadmin only" : permission ? "No" : "Does not apply"}</span></>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (!action) return table;
  return (
    <ActionForm action={action} submitLabel={`Save ${role.name} permissions`} keepValues>
      {table}
      <input type="hidden" name="role" value={role.id} />
      {[...granted].map((key) => <input key={key} type="hidden" name="permissions" value={key} />)}
    </ActionForm>
  );
}
