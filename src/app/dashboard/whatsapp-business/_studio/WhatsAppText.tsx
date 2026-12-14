import { Fragment } from 'react'

/** Testo con la formattazione di WhatsApp: *grassetto*, _corsivo_, ~barrato~, ```monospazio```. Non annidata. */

const TOKEN = /(```[\s\S]+?```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g

export function WhatsAppText({ text }: { text: string }) {
  const parts = text.split(TOKEN)
  return (
    <>
      {parts.map((part, index) => {
        if (index % 2 === 0) return <Fragment key={index}>{part}</Fragment>
        if (part.startsWith('```')) return <code key={index} className="font-mono">{part.slice(3, -3)}</code>
        const inner = part.slice(1, -1)
        if (part[0] === '*') return <strong key={index} className="font-semibold">{inner}</strong>
        if (part[0] === '_') return <em key={index}>{inner}</em>
        return <s key={index}>{inner}</s>
      })}
    </>
  )
}
