export const VERCEL_QUEUE_TOPICS = {
  uploadProcessor: 'by-camera-uploads',
  finalize: 'marathon-finalize',
  contactSheet: 'marathon-contact-sheet',
  votingSms: 'by-camera-sms',
} as const

/** Returns true when running on the Vercel deployment profile (AWS remains the default). */
export function isVercelDeployment() {
  const profile = process.env.DEPLOYMENT_PROFILE
  return profile === 'vercel' || profile === 'vercel-by-camera'
}

/** Alias kept for backwards compatibility with existing callers and env configs. */
export function isVercelByCamera() {
  return isVercelDeployment()
}
