import { IconRepeat } from './Icons.jsx'

// Marks an inbox row as a step of a process: the process, which run it is, and how far through.
export default function ProcessTag({ step }) {
  return <span className="pr-tag"><IconRepeat /><b>{step.name}</b><span>Step {step.n} of {step.total}</span></span>
}
