import { getWorldProfile, type ObserverSitePreset, type ObserverWorldId } from './offWorldObserver';
import type { PlacePoint, WeatherInfo } from './places';

export interface ObservationSite {
  worldId: ObserverWorldId;
  place: PlacePoint;
  weather: WeatherInfo | null;
}

export function createObservationSite(
  worldId: ObserverWorldId,
  site: ObserverSitePreset | null,
  earthPlace: PlacePoint,
  earthWeather: WeatherInfo | null
): ObservationSite {
  if (worldId === 'earth') return { worldId, place: earthPlace, weather: earthWeather };

  const world = getWorldProfile(worldId);
  return {
    worldId,
    weather: null,
    place: {
      kind: 'celestial',
      nameEn: site ? `${world.nameEn} · ${site.nameEn}` : world.nameEn,
      nameZh: site ? `${world.nameZh} · ${site.nameZh}` : world.nameZh,
      lat: site?.lat ?? 0,
      lon: site?.lon ?? 0,
      elevationM: site?.elevationM,
      tz: 'UTC',
      source: 'celestial',
    },
  };
}
