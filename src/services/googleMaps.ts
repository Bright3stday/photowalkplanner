const GOOGLE_KEY_STORAGE = 'photowalk_google_api_key';

export function getStoredGoogleApiKey(): string {
  try {
    return localStorage.getItem(GOOGLE_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function saveGoogleApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(GOOGLE_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(GOOGLE_KEY_STORAGE);
    }
  } catch {
    // ignore storage restriction
  }
}

let loadedKey = '';
let mapsPromise: Promise<any> | null = null;

export function loadGoogleMapsScript(apiKey: string): Promise<any> {
  const key = apiKey.trim();
  if (!key) {
    return Promise.reject(new Error('Google Maps API key is required.'));
  }

  const win = window as any;
  if (win.google?.maps?.StreetViewPanorama && loadedKey === key) {
    return Promise.resolve(win.google);
  }

  if (mapsPromise && loadedKey === key) {
    return mapsPromise;
  }

  loadedKey = key;
  mapsPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('google-maps-js-sdk');
    if (existing) existing.remove();

    const script = document.createElement('script');
    script.id = 'google-maps-js-sdk';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly`;
    script.onload = () => {
      if ((window as any).google?.maps) {
        resolve((window as any).google);
      } else {
        reject(new Error('Google Maps loaded without maps namespace'));
      }
    };
    script.onerror = () => reject(new Error('Failed to load Google Maps JS API script'));
    document.head.appendChild(script);
  });

  return mapsPromise;
}
