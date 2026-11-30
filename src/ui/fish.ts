/* Fish pictures, shared by the home cards and the fish screens. Six are photos of the owner's own catches (EXIF and GPS
   stripped); the moray has no photo and is drawn by FishPic from the legacy FISH.moray SVG. Each URL is built with
   import.meta.url so Vite bundles the file and the path stays relative (the app may live under a subpath). */

const PHOTOS: Record<string, string> = {
  amberjack: new URL('../../img/amberjack.jpg', import.meta.url).href,
  barracuda: new URL('../../img/barracuda.jpg', import.meta.url).href,
  bluefish: new URL('../../img/bluefish.jpg', import.meta.url).href,
  bonito: new URL('../../img/bonito.jpg', import.meta.url).href,
  sargo: new URL('../../img/sargo.jpg', import.meta.url).href,
  veja: new URL('../../img/veja.jpg', import.meta.url).href,
};

/** The photo's URL for a species id, or null when there is none (the moray, or an unknown id). */
export function fishPhoto(id: string): string | null {
  return PHOTOS[id] ?? null;
}
