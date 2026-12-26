-- Sello sin vencimiento propio y desligado del informe de emisión. Spec:
-- agentic-guidelines/desarrollo-seguro/report-badge-validity.md.
-- report_id queda como dato histórico: sin la clave foránea, la purga de informes ya no borra el sello.
-- expires_at queda sin uso (los sellos nuevos guardan NULL); no se concede UPDATE sobre ella.
ALTER TABLE public.ds_report_badges
  DROP CONSTRAINT IF EXISTS ds_report_badges_report_id_fkey;
ALTER TABLE public.ds_report_badges
  ALTER COLUMN expires_at DROP NOT NULL;
