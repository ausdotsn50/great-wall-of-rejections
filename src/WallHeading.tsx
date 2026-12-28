import { useRef } from 'react'
import { useFittedText } from './fittedText'

type Props = {
  /** Undefined until the saved Wall is read, so that the page never shows a wrong title. */
  title: string | undefined
  /** Undefined until the saved Wall is read. */
  count: number | undefined
  /** The CSS gives the title a fixed height, and a long title gets smaller. Otherwise it takes more lines. */
  hasFixedHeight?: boolean
}

/** The title of the Wall and its total count. */
export function WallHeading({ title, count, hasFixedHeight = false }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useFittedText(heading, title ?? '', hasFixedHeight)

  return (
    <>
      <h1 ref={heading}>{title ?? '\u00a0'}</h1>
      <p className="count" role="status">
        {count !== undefined && `${count} ${count === 1 ? 'rejection' : 'rejections'}`}
      </p>
    </>
  )
}
