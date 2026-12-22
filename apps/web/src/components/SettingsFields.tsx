import { useState } from 'react';

export function Snippet(props: { label: string; text: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="snippet">
      <div className="snippet-head">
        <span>{props.label}</span>
        <button
          type="button"
          className="link-button"
          onClick={() =>
            void navigator.clipboard.writeText(props.text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>{props.text}</pre>
      {props.note && <p className="muted">{props.note}</p>}
    </div>
  );
}

export function NumberField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        step={1}
        value={value}
        onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
      />
      {hint && <span className="muted field-hint">{hint}</span>}
    </label>
  );
}

/** An on/off switch: a checkbox with the switch role, named by a heading next to it. */
export function Switch(props: {
  labelledBy: string;
  on: boolean;
  disabled?: boolean;
  onChange(on: boolean): void;
}) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        aria-checked={props.on}
        aria-labelledby={props.labelledBy}
        checked={props.on}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span aria-hidden="true" className="switch-track" />
    </label>
  );
}
