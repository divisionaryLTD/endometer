import { useState } from 'react'
import { Link } from 'react-router-dom'
import { INSIGHTS } from '../lib/insights.js'
import { IconChevron } from './Icons.jsx'

// A section's title. Press it to see the thinking behind the section. Plain words if there's nothing written for it.
export function InsightTitle({ id, open, onToggle, children, ...rest }) {
  if (!INSIGHTS[id]) return <h1 {...rest}>{children}</h1>
  return (
    <h1 {...rest}>
      <button type="button" className="in-title" aria-expanded={open} title={open ? 'Hide how it works' : 'See how it works'} onClick={onToggle}>{children}<IconChevron /></button>
    </h1>
  )
}

function InsightTable({ title, head, rows }) {
  return (
    <table className="in-table">
      <caption>{title}</caption>
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={head[i]}>{Array.isArray(c) ? <span className="in-dot"><i className={c[0]} aria-hidden="true" />{c[1]}</span> : c}</td>)}</tr>)}</tbody>
    </table>
  )
}

export function InsightPanel({ id, title, onClose }) {
  const x = INSIGHTS[id]
  if (!x) return null
  return (
    <section className="card in-panel" aria-label={`How ${title} works`}>
      <div className="in-head"><p className="in-idea">{x.idea}</p><button type="button" className="x" aria-label="Close" onClick={onClose}>×</button></div>
      {x.flow && <ol className="in-flow">{x.flow.map((s) => <li key={s}>{s}</li>)}</ol>}
      {x.numbers && <dl className="in-nums">{x.numbers.map(([n, what]) => <div key={what}><dt>{what}</dt><dd>{n}</dd></div>)}</dl>}
      {x.tables && <div className="in-cols">{x.tables.map((t) => <InsightTable key={t.title} {...t} />)}</div>}
      <div className="in-cols">
        <div>
          <h2>Decisions made</h2>
          <ul>{x.decisions.map(([what, why, when]) => <li key={what}><b>{what}</b><span>{why}</span>{when && <small>{when}</small>}</li>)}</ul>
        </div>
        <div>
          <h2>Worth knowing</h2>
          <ul>{x.know.map((k) => <li key={k}><span>{k}</span></li>)}</ul>
        </div>
      </div>
    </section>
  )
}

// The top of a page: the way back, its title, and a line about it. The panel opens underneath.
export default function PageHead({ id, title, sub, back = ['/more', 'More'] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div>{back && <Link className="back" to={back[0]}>← {back[1]}</Link>}<InsightTitle id={id} open={open} onToggle={() => setOpen(!open)}>{title}</InsightTitle>{sub && <p className="sub">{sub}</p>}</div>
      {open && <InsightPanel id={id} title={title} onClose={() => setOpen(false)} />}
    </>
  )
}
