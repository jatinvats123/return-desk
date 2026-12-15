import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { loadSavedPasses, removePass, savePass, SavedPassState } from './saved-passes'

const KEY = ['saved-passes'] as const

/** Saved public receipt locators on this phone. Nothing here is tied to a wallet. */
export function useSavedPasses() {
  return useQuery({ queryKey: KEY, queryFn: loadSavedPasses, retry: false, staleTime: 0 })
}

export function useSavedPassActions() {
  const client = useQueryClient()
  const done = (passes: SavedPassState['passes']) => client.setQueryData<SavedPassState>(KEY, { passes, problem: null })
  const save = useMutation({ mutationFn: (code: string) => savePass(code), onSuccess: done })
  const remove = useMutation({ mutationFn: (code: string) => removePass(code), onSuccess: done })
  return { save, remove }
}
