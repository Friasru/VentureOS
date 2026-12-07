-- Persist the task-to-plan relationship before an agent starts work so a process
-- restart can close the exact interrupted task and reassess it safely.
ALTER TABLE tasks ADD COLUMN company_plan_item_id TEXT REFERENCES plan_items(id);
CREATE UNIQUE INDEX idx_tasks_company_plan_item ON tasks(company_plan_item_id) WHERE company_plan_item_id IS NOT NULL;
