-- when each supplier arrives and is ready, per plan day. off = days from the wedding date, like plan_days
CREATE TABLE call_times (
  supplier_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  off INT NOT NULL,
  arrive_min INT,
  ready_min INT,
  PRIMARY KEY (supplier_id, off)
);
CREATE INDEX call_times_event ON call_times (event_id);
-- the supplier who stops and hands over to this item's suppliers
ALTER TABLE moments ADD COLUMN handover_from TEXT;
