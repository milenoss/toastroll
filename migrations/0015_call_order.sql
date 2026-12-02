-- coordinators are called in this order (1 = first call). Only set for role coordinator
ALTER TABLE suppliers ADD COLUMN call_order INT;
