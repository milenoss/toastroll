-- lookups of one supplier's tasks for the public supplier page
CREATE INDEX tasks_supplier ON tasks(supplier_id);
