-- Quote the same project-funded commitment that reserve_research enforces (0094).
-- Contributions keep their own model ledger, and project-funded meters still count.
BEGIN;
CREATE OR REPLACE FUNCTION sophia.native_static_design_available_cap(q sophia.native_static_design_grants) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT least(g.task_cap_usd,q.cap_usd-sophia.native_static_design_budget_used(q),
  g.total_cap_usd-((SELECT coalesce(sum(a.reserved_usd+a.spent_usd+a.uncertain_usd),0)
   FROM sophia.research_allowances a WHERE a.project_id=q.project_id)
   -sophia.contribution_project_committed(q.project_id)))
 FROM sophia.research_grants g WHERE g.project_id=q.project_id
$$;
COMMIT;
