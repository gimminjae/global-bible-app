// Static references to NEXT_PUBLIC_* can freeze build-time values in Next.js.
// Keep configuration on the server and allow the runtime to supply its own values.
export function serverEnv(name: `NEXT_PUBLIC_${string}`) {
  return process.env[name];
}
