/**
 * The few places the Android app differs from the website.
 *
 * Everything else is the same React code: Capacitor runs the built patient
 * app inside an Android WebView and lets it reach native features through
 * plugins.
 */

/**
 * True inside the Android app. Capacitor's native bridge defines
 * window.Capacitor before any app code runs, so this needs no import - and
 * the websites never download the plugin code at all.
 */
export const IS_NATIVE =
  typeof window !== 'undefined' &&
  Boolean(window.Capacitor?.isNativePlatform?.() || window.androidBridge)

/**
 * The device's position. On Android this goes through the native plugin, which
 * asks for the location permission properly; the WebView's own geolocation
 * does not always surface that prompt.
 */
export async function getPosition() {
  if (IS_NATIVE) {
    const { Geolocation } = await import('@capacitor/geolocation')
    const permission = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] })
    if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') {
      throw new Error('Location permission was not granted.')
    }
    const position = await Geolocation.getCurrentPosition({ timeout: 10000, maximumAge: 60000 })
    return { latitude: position.coords.latitude, longitude: position.coords.longitude }
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This device cannot share a location.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      reject,
      { timeout: 8000, maximumAge: 60000 },
    )
  })
}
