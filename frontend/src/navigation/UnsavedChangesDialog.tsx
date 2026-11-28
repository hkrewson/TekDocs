import { useEffect, useRef, useState } from 'react'
import { translate } from '../i18n/localization'
import { lockBodyScroll } from '../shell/bodyScrollLock'
import './unsavedChanges.css'

export default function UnsavedChangesDialog({ dirty, busy, returnFocus = null, onKeep, onDiscard }: { dirty: boolean; busy: boolean; returnFocus?: HTMLElement | null; onKeep: () => void; onDiscard: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [previous] = useState(() => returnFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null))
  useEffect(() => {
    const dialog = dialogRef.current!
    const releaseScroll = lockBodyScroll()
    dialog.showModal()
    return () => {
      dialog.close()
      releaseScroll()
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [previous])
  return <dialog ref={dialogRef} className="unsaved-changes-dialog" aria-labelledby="unsaved-changes-title" aria-describedby="unsaved-changes-description" onKeyDown={(event) => {
    if (event.key !== 'Tab') return
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const first = buttons[0], last = buttons[buttons.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }} onCancel={(event) => { event.preventDefault(); onKeep() }}>
    <h2 id="unsaved-changes-title">{translate(dirty ? 'navigation.unsaved.title' : 'navigation.unsaved.ready')}</h2>
    <p id="unsaved-changes-description">{translate(busy ? 'navigation.unsaved.saving' : dirty ? 'navigation.unsaved.description' : 'navigation.unsaved.finished')}</p>
    <div className="form-actions">
      <button type="button" autoFocus className="primary-button" onClick={onKeep}>{translate('navigation.unsaved.keep')}</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={onDiscard}>{translate(dirty ? 'navigation.unsaved.discard' : 'navigation.unsaved.continue')}</button>
    </div>
  </dialog>
}
