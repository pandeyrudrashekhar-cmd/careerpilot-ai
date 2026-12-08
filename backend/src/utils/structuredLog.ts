export function logStructured(
  event: string,
  fields: Record<string, string | number | boolean | undefined>,
  level: 'info' | 'error' = 'info',
): void {
  const record = JSON.stringify({ event, ...fields })
  if (level === 'error') {
    console.error(record)
  } else {
    console.info(record)
  }
}
