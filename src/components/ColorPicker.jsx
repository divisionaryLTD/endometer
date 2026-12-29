import { useState } from 'react'
import { parseHex } from '../lib/color.js'
import { ORG_COLORS } from '../lib/constants.js'

// The ready-made colours, or any other by its hex code. `onChange` gets null while the code isn't a colour yet.
// With `fallback`, the organisation's own colour, there's also a choice to use that, given as ''.
export default function ColorPicker({ value, onChange, fallback }) {
  const [text, setText] = useState(value)
  const pick = (c) => { setText(c); onChange(c) }
  const type = (e) => { const v = e.target.value; setText(v); onChange(fallback && !v.trim() ? '' : parseHex(v)) }
  return (
    <fieldset className="colors">
      <legend>Colour</legend>
      {fallback && <button type="button" className="btn ghost sm" aria-pressed={value === ''} onClick={() => pick('')}>Organisation's</button>}
      {ORG_COLORS.map((c) => (
        <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Colour ${c}`} aria-pressed={c === value} onClick={() => pick(c)} />
      ))}
      <div className="hex">
        <input type="color" value={value || fallback || '#3a3a40'} aria-label="Pick any colour" title="Pick any colour" onChange={(e) => pick(e.target.value)} />
        <input className="input" value={text} onChange={type} onBlur={() => value && setText(value)} placeholder="#1e7bff" maxLength={9} aria-label="Hex code" aria-invalid={value === null} autoCapitalize="none" autoComplete="off" spellCheck={false} />
        <span>{value === null ? 'Use a code like #1e7bff' : 'Or type a hex code'}</span>
      </div>
    </fieldset>
  )
}
