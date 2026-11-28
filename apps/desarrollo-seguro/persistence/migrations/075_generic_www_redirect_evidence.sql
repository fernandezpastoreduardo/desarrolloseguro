-- Permit exact www aliases for every audited hostname at the persistence boundary.
-- Migration 031 added these fields for Grumphya only; the TypeScript contract is
-- already generic, so PostgreSQL must enforce the same exact pair without
-- accepting arbitrary subdomains or redirects to unrelated hosts.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    $old$WHEN 'requestedHostname' THEN CASE WHEN run_hostname IN ('grumphya.com', 'www.grumphya.com') THEN 'enum:grumphya.com,www.grumphya.com' ELSE NULL END$old$,
    $new$WHEN 'requestedHostname' THEN 'enum:' || run_hostname$new$
  );
  updated_definition := replace(
    updated_definition,
    $old$WHEN 'finalHostname' THEN CASE WHEN run_hostname IN ('grumphya.com', 'www.grumphya.com') THEN 'enum:grumphya.com,www.grumphya.com' ELSE NULL END$old$,
    $new$WHEN 'finalHostname' THEN 'enum:' || run_hostname || ',' || CASE WHEN run_hostname LIKE 'www.%' THEN substring(run_hostname FROM 5) ELSE 'www.' || run_hostname END$new$
  );
  updated_definition := replace(
    updated_definition,
    $old$WHEN 'canonicalHostname' THEN CASE WHEN run_hostname IN ('grumphya.com', 'www.grumphya.com') THEN 'enum:grumphya.com,www.grumphya.com' ELSE NULL END$old$,
    $new$WHEN 'canonicalHostname' THEN 'enum:' || run_hostname || ',' || CASE WHEN run_hostname LIKE 'www.%' THEN substring(run_hostname FROM 5) ELSE 'www.' || run_hostname END$new$
  );
  updated_definition := replace(
    updated_definition,
    $old$WHEN 'redirectFromHostname' THEN CASE WHEN run_hostname IN ('grumphya.com', 'www.grumphya.com') THEN 'enum:grumphya.com,www.grumphya.com' ELSE NULL END$old$,
    $new$WHEN 'redirectFromHostname' THEN 'enum:' || run_hostname || ',' || CASE WHEN run_hostname LIKE 'www.%' THEN substring(run_hostname FROM 5) ELSE 'www.' || run_hostname END$new$
  );
  updated_definition := replace(
    updated_definition,
    $old$WHEN 'redirectToHostname' THEN CASE WHEN run_hostname IN ('grumphya.com', 'www.grumphya.com') THEN 'enum:grumphya.com,www.grumphya.com' ELSE NULL END$old$,
    $new$WHEN 'redirectToHostname' THEN 'enum:' || run_hostname || ',' || CASE WHEN run_hostname LIKE 'www.%' THEN substring(run_hostname FROM 5) ELSE 'www.' || run_hostname END$new$
  );
  updated_definition := replace(
    updated_definition,
    $old$WHEN 'redirectStatusCode' THEN CASE WHEN run_hostname IN ('grumphya.com', 'www.grumphya.com') THEN 'http_status' ELSE NULL END$old$,
    $new$WHEN 'redirectStatusCode' THEN 'http_status'$new$
  );

  IF updated_definition = function_definition
    OR position('WHEN ''requestedHostname'' THEN ''enum:'' || run_hostname' IN updated_definition) = 0
    OR position('WHEN ''redirectStatusCode'' THEN ''http_status''' IN updated_definition) = 0
    OR position('run_hostname IN (''grumphya.com'', ''www.grumphya.com'')' IN updated_definition) > 0 THEN
    RAISE EXCEPTION 'generic_www_redirect_evidence_contract_update_failed';
  END IF;

  updated_definition := replace(
    updated_definition,
    $old$  IF NEW.control_id = 'DS-HTTP-01' AND
    (NEW.evidence_json ? 'requestedHostname' OR NEW.evidence_json ? 'finalHostname'
      OR NEW.evidence_json ? 'canonicalHostname' OR NEW.evidence_json ? 'redirectStatusCode'
      OR NEW.evidence_json ? 'redirectFromHostname' OR NEW.evidence_json ? 'redirectToHostname') AND
    NOT (
      NEW.evidence_json->>'requestedHostname' = run_hostname
      AND NEW.evidence_json->>'finalHostname' = NEW.evidence_json->>'redirectToHostname'
      AND NEW.evidence_json->>'redirectFromHostname' = NEW.evidence_json->>'requestedHostname'
      AND NEW.evidence_json->>'redirectFromHostname' <> NEW.evidence_json->>'redirectToHostname'
      AND (
        (NEW.evidence_json->>'redirectStatusCode' IN ('301', '308')
          AND NEW.evidence_json->>'canonicalHostname' = NEW.evidence_json->>'finalHostname')
        OR (NEW.evidence_json->>'redirectStatusCode' IN ('302', '303', '307')
          AND NOT (NEW.evidence_json ? 'canonicalHostname'))
      )
    ) THEN$old$,
    $new$  IF NEW.control_id = 'DS-HTTP-01' AND
    (NEW.evidence_json ? 'requestedHostname' OR NEW.evidence_json ? 'finalHostname'
      OR NEW.evidence_json ? 'canonicalHostname' OR NEW.evidence_json ? 'redirectStatusCode'
      OR NEW.evidence_json ? 'redirectFromHostname' OR NEW.evidence_json ? 'redirectToHostname') AND
    (
      NEW.evidence_json->>'requestedHostname' IS DISTINCT FROM run_hostname
      OR NEW.evidence_json->>'finalHostname' IS DISTINCT FROM NEW.evidence_json->>'redirectToHostname'
      OR NEW.evidence_json->>'redirectFromHostname' IS DISTINCT FROM NEW.evidence_json->>'requestedHostname'
      OR NEW.evidence_json->>'redirectFromHostname' IS NOT DISTINCT FROM NEW.evidence_json->>'redirectToHostname'
      OR NOT (
        (NEW.evidence_json->>'redirectFromHostname') = ('www.' || (NEW.evidence_json->>'redirectToHostname'))
        OR (NEW.evidence_json->>'redirectToHostname') = ('www.' || (NEW.evidence_json->>'redirectFromHostname'))
      )
      OR NEW.evidence_json->>'redirectStatusCode' NOT IN ('301', '302', '303', '307', '308')
      OR (NEW.evidence_json->>'redirectStatusCode' IN ('301', '308')
        AND NEW.evidence_json->>'canonicalHostname' IS DISTINCT FROM NEW.evidence_json->>'finalHostname')
      OR (NEW.evidence_json->>'redirectStatusCode' IN ('302', '303', '307')
        AND NEW.evidence_json ? 'canonicalHostname')
    ) THEN$new$
  );

  IF position('(NEW.evidence_json->>''redirectFromHostname'') = (''www.'' || (NEW.evidence_json->>''redirectToHostname''))' IN updated_definition) = 0
    OR position('NEW.evidence_json->>''requestedHostname'' IS DISTINCT FROM run_hostname' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'generic_www_redirect_evidence_guard_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
