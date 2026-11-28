import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useBlocker } from 'react-router'
import type { Blocker } from 'react-router'
import { NavigationGuardContext } from './navigationGuard'
import type { EditState } from './navigationGuard'
import UnsavedChangesDialog from './UnsavedChangesDialog'

export function NavigationGuardProvider({ children }: { children: ReactNode }) {
  const [editors, setEditors] = useState<Record<string, EditState>>({})
  const [pending, setPending] = useState<null | (() => void)>(null)
  const [dismissedBlocker, setDismissedBlocker] = useState<Blocker | null>(null)
  const interaction = useRef<HTMLElement | null>(null)
  const [returnFocus, setReturnFocus] = useState<HTMLElement | null>(null)
  const dirty = Object.values(editors).some((editor) => editor.dirty || editor.busy)
  const busy = Object.values(editors).some((editor) => editor.busy)
  const blocker = useBlocker(dirty)
  const register = useCallback((id: string, state: EditState | null) => {
    setEditors((current) => {
      if (state) return { ...current, [id]: state }
      const next = { ...current }
      delete next[id]
      return next
    })
  }, [])
  const attempt = useCallback((action: () => void) => {
    if (dirty) {
      setReturnFocus(interaction.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null))
      setPending((current) => current ?? action)
    }
    else {
      for (const editor of Object.values(editors)) if (editor.active) editor.discard?.()
      action()
    }
  }, [dirty, editors])
  const value = useMemo(() => ({ register, attempt, isGuarded: dirty }), [register, attempt, dirty])

  useEffect(() => {
    if (!dirty) return
    const remember = (event: Event) => {
      if (!(event.target instanceof HTMLElement)) return
      interaction.current = event.target.closest<HTMLElement>('button, a, input, select, textarea, [tabindex]')
      setReturnFocus(interaction.current)
    }
    document.addEventListener('pointerdown', remember, true)
    document.addEventListener('keydown', remember, true)
    return () => {
      document.removeEventListener('pointerdown', remember, true)
      document.removeEventListener('keydown', remember, true)
    }
  }, [dirty])

  useEffect(() => {
    if (!dirty) return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [dirty])

  function keepEditing() {
    setPending(null)
    setReturnFocus(null)
    if (blocker.state === 'blocked') {
      // Router reset is a transition. Dismiss urgently so delayed focus restoration
      // cannot steal focus from the next field the technician starts editing.
      setDismissedBlocker(blocker)
      blocker.reset()
    }
  }
  function discard() {
    if (busy) return
    for (const editor of Object.values(editors)) if (editor.active) editor.discard?.()
    const action = pending
    setPending(null)
    setReturnFocus(null)
    if (blocker.state === 'blocked') { setDismissedBlocker(blocker); blocker.proceed() }
    else action?.()
  }

  return <NavigationGuardContext.Provider value={value}>
    {children}
    {(pending || (blocker.state === 'blocked' && blocker !== dismissedBlocker)) &&
      <UnsavedChangesDialog dirty={dirty} busy={busy} returnFocus={returnFocus} onKeep={keepEditing} onDiscard={discard} />}
  </NavigationGuardContext.Provider>
}
