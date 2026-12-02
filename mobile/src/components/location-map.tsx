import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/lib/theme';

const GOOGLE_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

// react-native-maps resolves its native module at import time and throws when the
// binary lacks it (Expo Go, or a dev client built before the map was added).
// Requiring lazily keeps the rest of the app alive and lets TileMap take over.
let mapsModule: typeof import('react-native-maps') | null | undefined;
function getMaps() {
  if (mapsModule === undefined) {
    try {
      mapsModule = require('react-native-maps');
    } catch {
      mapsModule = null;
    }
  }
  return mapsModule;
}

/**
 * Renders the clock location with react-native-maps (Google Maps on Android).
 * Android requires a Google Maps API key; when it is not configured the native
 * view would be blank, so we fall back to Esri raster tiles rendered with
 * expo-image (no key, works without the native module).
 */
export function LocationMap({
  latitude,
  longitude,
  width,
  height = 340,
}: {
  latitude: number;
  longitude: number;
  width: number;
  height?: number;
}) {
  const maps = Platform.OS === 'android' && !GOOGLE_KEY ? null : getMaps();
  if (!maps) {
    return (
      <TileMap latitude={latitude} longitude={longitude} width={width} height={height} />
    );
  }
  const { default: MapView, Marker } = maps;

  return (
    <MapView
      style={{ width, height }}
      initialRegion={{
        latitude,
        longitude,
        latitudeDelta: 0.004,
        longitudeDelta: 0.004,
      }}
      toolbarEnabled={false}
      showsUserLocation={false}>
      <Marker coordinate={{ latitude, longitude }} pinColor={colors.danger} />
    </MapView>
  );
}

const TILE_DP = 128;

interface Tile {
  key: string;
  uri: string;
  left: number;
  top: number;
}

function TileMap({
  latitude,
  longitude,
  width,
  height,
}: {
  latitude: number;
  longitude: number;
  width: number;
  height: number;
}) {
  const zoom = 16;
  const tiles = useMemo<Tile[]>(() => {
    const n = 2 ** zoom;
    const xf = ((longitude + 180) / 360) * n;
    const latRad = (latitude * Math.PI) / 180;
    const yf =
      ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
    const tileX = Math.floor(xf);
    const tileY = Math.floor(yf);
    const offsetX = (xf - tileX) * TILE_DP;
    const offsetY = (yf - tileY) * TILE_DP;

    const result: Tile[] = [];
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const x = ((tileX + i) % n + n) % n;
        const y = tileY + j;
        if (y < 0 || y >= n) continue;
        result.push({
          key: `${zoom}/${x}/${y}`,
          uri: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${y}/${x}`,
          left: width / 2 + i * TILE_DP - offsetX,
          top: height / 2 + j * TILE_DP - offsetY,
        });
      }
    }
    return result;
  }, [latitude, longitude, width, height]);

  return (
    <View style={[styles.container, { width, height }]}>
      {tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: tile.uri }}
          style={[styles.tile, { left: tile.left, top: tile.top }]}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ))}
      <View style={styles.marker}>
        <Ionicons name="location" size={36} color={colors.danger} />
      </View>
      <View style={styles.attribution}>
        <Text style={styles.attributionText}>Tiles © Esri, HERE, Garmin, OSM contributors</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
  },
  tile: {
    position: 'absolute',
    width: TILE_DP,
    height: TILE_DP,
  },
  marker: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    marginLeft: -18,
    marginTop: -34,
  },
  attribution: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.8)',
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  attributionText: {
    fontFamily: fonts.regular,
    fontSize: 9,
    color: '#374151',
  },
});
