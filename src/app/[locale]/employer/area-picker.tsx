"use client";

import { useState } from "react";
import styles from "@/shared/ui/form.module.css";

type Option = { id: string; label: string };

/** Case- and accent-blind, so "cote" finds "Côte d'Ivoire". */
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Where people can work from: the few regions as chips, the ~250 countries behind a search.
 * Only matches and countries already picked are on screen, so the list never needs its own
 * scroll box. Hidden chips stay in the form: their checkboxes still submit.
 */
export function AreaPicker({
  regions,
  countries,
  selected,
  t,
}: {
  regions: Option[];
  countries: Option[];
  selected: Set<string>;
  t: { find: string; hint: string; none: string };
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(selected);
  const q = fold(query.trim());
  const found = (o: Option) => q !== "" && fold(o.label).includes(q);
  const shown = (o: Option) => picked.has(o.id) || found(o);
  // Picked countries stay listed, but "nothing found" is about the search alone.
  const nothing = q !== "" && !countries.some(found);

  const chip = (o: Option, visible: boolean) => (
    <label key={o.id} className={styles.chip} hidden={!visible}>
      <input
        type="checkbox"
        name="areas"
        value={o.id}
        defaultChecked={selected.has(o.id)}
        onChange={(e) => {
          const next = new Set(picked);
          if (e.target.checked) next.add(o.id);
          else next.delete(o.id);
          setPicked(next);
        }}
      />
      {o.label}
    </label>
  );

  return (
    <>
      <div className={styles.pickList}>{regions.map((o) => chip(o, true))}</div>
      <label className={styles.field}>
        {t.find}
        <input
          className={styles.input}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // Enter here means "search", not "save the role".
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          aria-describedby="area-find-hint"
          autoComplete="off"
        />
      </label>
      <p id="area-find-hint" className={styles.hint}>
        {t.hint}
      </p>
      <div className={styles.pickList}>
        {countries.map((o) => chip(o, shown(o)))}
        <output className={styles.hint}>{nothing ? t.none : ""}</output>
      </div>
    </>
  );
}
