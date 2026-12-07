"use client";

import { useState } from "react";

export interface TaskRoleOption {
  id: string;
  name: string;
  taskLabel: string;
  roleKey: string;
  paused: boolean;
}

export function TaskProviderFields({
  roles,
  anthropicConfigured,
  model,
}: {
  roles: TaskRoleOption[];
  anthropicConfigured: boolean;
  model: string;
}) {
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const [provider, setProvider] = useState<"demo" | "anthropic">("demo");

  function changeProvider(next: "demo" | "anthropic") {
    setProvider(next);
  }

  function changeRole(nextId: string) {
    setRoleId(nextId);
  }

  return (
    <>
      <div>
        <label htmlFor="roleId">Agent role</label>
        <select id="roleId" name="roleId" value={roleId} onChange={(e) => changeRole(e.target.value)} required>
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name} — {role.taskLabel}{role.paused ? " (paused)" : ""}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="provider">Agent provider</label>
        <select id="provider" name="provider" value={provider} onChange={(e) => changeProvider(e.target.value as "demo" | "anthropic")}>
          <option value="demo">Demo provider (offline, no cost)</option>
          <option value="anthropic" disabled={!anthropicConfigured}>
            Anthropic API — all agent roles{anthropicConfigured ? ` (${model})` : " (not configured)"}
          </option>
        </select>
      </div>
    </>
  );
}
