-- buffer rows: spare time that running late uses up before later items move. A used-up buffer has len_min 0
ALTER TABLE moments ADD COLUMN buffer INT NOT NULL DEFAULT 0;
