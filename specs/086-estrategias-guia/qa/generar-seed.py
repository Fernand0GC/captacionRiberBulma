"""Genera la carga 086 desde el artefacto, sin corregir ni normalizar sus textos."""
import json
from pathlib import Path

SPEC = Path(__file__).resolve().parents[1]
OUTPUT = SPEC.parents[1] / "supabase/migrations/20270102000200_strategy_guide_seed.sql"


def guide(row):
    kind = row["t"]
    if kind not in ("capt", "lista", "comp", "texto"):
        raise ValueError(kind)
    contacts = kind in ("capt", "lista")
    return {
        "e": row["e"], "c": row["c"], "s": row["s"],
        "instructions": row["x"] or None,
        "result_example": row["r"] or None,
        "when_due": row["cu"] or None,
        "list_per_hour": (row["lh"] or None) if kind == "lista" else None,
        "goal_per_hour": (row["mh"] or None) if contacts else None,
        "goal_fixed": (row["fija"] or None) if contacts else None,
        "share_per_hour": (row["mh"] or None) if kind == "comp" else None,
        "share_fixed": (row["fija"] or None) if kind == "comp" else None,
        "place_required": row["e"] == "Calle" and not row["fija"],
    }


SQL = """-- Spec 086 · Generado por specs/086-estrategias-guia/qa/generar-seed.py.
-- D16: conservar los textos originales. La carga no crea ni reactiva subcanales.
do $seed$
declare
  v_input constant jsonb := $data$[
@ROWS@
  ]$data$;
  v_loaded integer;
  v_missing text[];
  v_pending integer;
begin
  if jsonb_array_length(v_input) <> 141 or
    (select count(distinct (x.e, x.c, x.s)) from jsonb_to_recordset(v_input) x(e text, c text, s text)) <> 141 then
    raise exception '086: se esperaban 141 guías distintas';
  end if;

  with guides as (
    select x.*, sc.id, sc.instructions is null as pending
    from jsonb_to_recordset(v_input) x(e text, c text, s text, instructions text, result_example text,
      when_due text, list_per_hour numeric, goal_per_hour numeric, goal_fixed smallint,
      share_per_hour numeric, share_fixed smallint, place_required boolean)
    left join public.org_strategies st on st.name = x.e
    left join public.org_channels ch on ch.strategy_id = st.id and ch.name = x.c
    left join public.org_subchannels sc on sc.channel_id = ch.id and sc.name = x.s
  ), loaded as (
    update public.org_subchannels sc set
      instructions = g.instructions, result_example = g.result_example, when_due = g.when_due,
      list_per_hour = g.list_per_hour, goal_per_hour = g.goal_per_hour, goal_fixed = g.goal_fixed,
      share_per_hour = g.share_per_hour, share_fixed = g.share_fixed, place_required = g.place_required
    from guides g where sc.id = g.id and sc.instructions is null
    returning sc.instructions
  )
  select (select count(instructions) from loaded), count(*) filter (where id is not null and pending),
    array_agg(e || ' / ' || c || ' / ' || s order by e, c, s) filter (where id is null)
  into v_loaded, v_pending, v_missing from guides;
  if v_loaded <> v_pending then raise exception '086: cargadas % de % pendientes', v_loaded, v_pending; end if;
  raise notice '086: % guías cargadas. Sin coincidencia (%): %', v_loaded,
    coalesce(cardinality(v_missing), 0), coalesce(array_to_string(v_missing, ' | '), 'ninguna');
end;
$seed$;
"""


if __name__ == "__main__":
    rows = json.loads((SPEC / "insumo-estrategias.json").read_text(encoding="utf-8"))
    data = ",\n".join("    " + json.dumps(guide(row), ensure_ascii=False) for row in rows)
    if "$data$" in data or "$seed$" in data:
        raise ValueError("El texto contiene un delimitador SQL")
    OUTPUT.write_text(SQL.replace("@ROWS@", data), encoding="utf-8")
