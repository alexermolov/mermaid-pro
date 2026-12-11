import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type KeyboardEvent,
  type RefObject
} from 'react'
import { labelBreaksToNewlines } from '../lib/mermaid/text-utils'
import { escapeInlineHtml, inlineLabelToHtml } from '../lib/mermaid/inline-html'

type InlineLabelVariant = 'node' | 'edge'

type InlineLabelFieldProps = {
  /** Raw label value as stored (may contain inline markup and line breaks). */
  value: string
  onChange?: (value: string) => void
  readOnly?: boolean
  placeholder?: string
  variant: InlineLabelVariant
  /** Maximum number of rows a multiline editor grows to. */
  maxRows?: number
  /** Inline style applied to the rendered root (used for edge label positioning). */
  style?: CSSProperties
}

/**
 * Label editor for the visual canvas.
 *
 * When idle it renders the label as sanitized inline HTML so Mermaid markup
 * such as `<i>` or `<br/>` is displayed the way the Mermaid preview shows it.
 * Clicking the rendered label swaps in a real `<input>`/`<textarea>` so the raw
 * text (including the tags) can still be edited directly.
 */
export function InlineLabelField({
  value,
  onChange,
  readOnly = false,
  placeholder,
  variant,
  maxRows = 10,
  style
}: InlineLabelFieldProps): JSX.Element {
  const [isEditing, setIsEditing] = useState(false)
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const rawValue = value ?? ''
  const editValue = labelBreaksToNewlines(rawValue)
  const isMultiline = editValue.includes('\n')

  useEffect(() => {
    if (!isEditing) {
      return
    }

    const field = fieldRef.current
    if (!field) {
      return
    }

    field.focus()
    const end = field.value.length
    field.setSelectionRange(end, end)
  }, [isEditing])

  const finishEditing = (): void => setIsEditing(false)

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    onChange?.(event.target.value)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      finishEditing()
      return
    }
    if (event.key === 'Enter' && !isMultiline) {
      event.preventDefault()
      finishEditing()
    }
  }

  if (readOnly) {
    return renderDisplay()
  }

  if (isEditing) {
    const className =
      variant === 'node'
        ? `nodrag nopan editable-node__label${isMultiline ? ' editable-node__label--multiline' : ''}`
        : `edge-label-input nodrag nopan${isMultiline ? ' edge-label-input--multiline' : ''}`

    if (isMultiline) {
      return (
        <textarea
          ref={fieldRef as RefObject<HTMLTextAreaElement>}
          className={className}
          value={editValue}
          rows={Math.min(editValue.split('\n').length, maxRows)}
          placeholder={placeholder}
          onChange={handleChange}
          onBlur={finishEditing}
          onKeyDown={handleKeyDown}
          style={style}
        />
      )
    }

    return (
      <input
        ref={fieldRef as RefObject<HTMLInputElement>}
        className={className}
        value={editValue}
        placeholder={placeholder}
        onChange={handleChange}
        onBlur={finishEditing}
        onKeyDown={handleKeyDown}
        style={style}
      />
    )
  }

  return renderDisplay()

  function renderDisplay(): JSX.Element {
    const className =
      variant === 'node'
        ? `nodrag nopan editable-node__label-display${isMultiline ? ' editable-node__label-display--multiline' : ''}`
        : `edge-label-display nodrag nopan${isMultiline ? ' edge-label-display--multiline' : ''}`

    const content = rawValue.trim()
      ? `<span class="inline-label-content">${inlineLabelToHtml(rawValue)}</span>`
      : `<span class="inline-label-placeholder">${escapeInlineHtml(placeholder ?? '')}</span>`

    return (
      <div
        className={className}
        style={style}
        onClick={readOnly ? undefined : () => setIsEditing(true)}
        dangerouslySetInnerHTML={{ __html: content }}
      />
    )
  }
}
