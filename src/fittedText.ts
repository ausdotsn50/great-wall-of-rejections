import { useLayoutEffect, type RefObject } from 'react'

/**
 * For an element with a fixed size: a long text gets smaller until it fits. The CSS multiplies the
 * font size by `--text-scale`. Give another `content` when the text or the size changes.
 */
export function useFittedText(ref: RefObject<HTMLElement | null>, content: string, isOn = true) {
  useLayoutEffect(() => {
    if (!isOn) return
    const fit = () => fitText(ref.current!)
    fit()
    // A font that arrives later changes the size of the text.
    document.fonts.addEventListener('loadingdone', fit)
    return () => document.fonts.removeEventListener('loadingdone', fit)
  }, [ref, content, isOn])
}

function fitText(element: HTMLElement) {
  const setScale = (percent: number) => element.style.setProperty('--text-scale', `${percent / 100}`)
  setScale(100)
  if (!isTooFull(element)) return

  // A binary search, because each try costs a new layout and a Wall can have many long texts.
  let fits = 20
  let tooBig = 100
  while (tooBig - fits > 4) {
    const middle = Math.round((fits + tooBig) / 2)
    setScale(middle)
    if (isTooFull(element)) tooBig = middle
    else fits = middle
  }
  setScale(fits)
}

function isTooFull(element: HTMLElement) {
  return element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth
}
