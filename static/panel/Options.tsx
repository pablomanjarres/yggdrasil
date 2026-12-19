export function Options<T extends string>({ label, value, choices, select }: {
  label: string; value: T; choices: Record<T, string>; select: (value: T) => void;
}) {
  return <fieldset><legend>{label}</legend>
    <div className="choices">{(Object.keys(choices) as T[]).map(k =>
      <button type="button" key={k} aria-pressed={value === k} onClick={() => select(k)}>{choices[k]}</button>)}</div>
  </fieldset>;
}
