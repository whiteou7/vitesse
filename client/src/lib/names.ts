// Why a new lift or variation name can't be used, or '' when it can.
export function nameError(name: string, taken: string[]) {
  if (!name) return 'Enter a name'
  if (name.length > 40) return 'Use 40 characters or fewer'
  return taken.some((x) => x.toLowerCase() === name.toLowerCase()) ? `${name} already exists` : ''
}
