import {
  createContext,
  useContext,
  useEffect,
  type Dispatch,
  type SetStateAction
} from 'react'

const DirtyContext = createContext<Dispatch<SetStateAction<boolean>> | null>(
  null
)

export const DirtyProvider = DirtyContext.Provider

export function useDirtyGuard(dirty: boolean): void {
  const setDirty = useContext(DirtyContext)
  useEffect(() => {
    if (!setDirty) return
    setDirty(dirty)
    return () => setDirty(false)
  }, [dirty, setDirty])
}
